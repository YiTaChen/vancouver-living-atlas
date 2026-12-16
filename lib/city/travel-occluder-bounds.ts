import * as THREE from 'three';
import { finishSteps } from './startup-steps';

export const OCCLUDER_MIN = 'aTravelOccluderMin';
export const OCCLUDER_MAX = 'aTravelOccluderMax';

export interface TravelOcclusionPart {
  start: number;
  count: number;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  minY: number;
  maxY: number;
}

/** An explicit sentinel enrolls a real terrain surface without assigning one
 * city-sized logical object. Its render-only cutaway is bounded per fragment. */
export function terrainOccluderBounds(geometry: THREE.BufferGeometry) {
  return finishSteps(terrainOccluderBoundsSteps(geometry));
}

export function* terrainOccluderBoundsSteps(geometry: THREE.BufferGeometry) {
  const count = geometry.getAttribute('position')?.count ?? 0;
  const min = new Float32Array(count * 3);
  const chunk = 256 * 1024;
  for (let i = 0; i < min.length; i += chunk) {
    if (i) yield;
    min.fill(1, i, i + chunk);
  }
  return {
    min: new THREE.BufferAttribute(min, 3),
    max: new THREE.BufferAttribute(new Float32Array(count * 3), 3),
    pieces: count ? 1 : 0,
  };
}

/** Repeated per-vertex bounds identify logical pieces without splitting a draw.
 * An absent/all-zero pair is deliberately ineligible in the SSAO override. */
export function occluderBounds(
  geometry: THREE.BufferGeometry,
  parts?: readonly TravelOcclusionPart[],
) {
  return finishSteps(occluderBoundsSteps(geometry, parts));
}

/** Yield inside large merged draws, including a single connected mesh. Only
 * publish attributes after every connected piece has a consistent box. */
export function* occluderBoundsSteps(
  geometry: THREE.BufferGeometry,
  parts?: readonly TravelOcclusionPart[],
) {
  const positions = geometry.getAttribute('position');
  const count = positions?.count ?? 0;
  const min = new Float32Array(count * 3);
  const max = new Float32Array(count * 3);
  let pieces = 0;
  const valid = (lower: number[], upper: number[]) =>
    lower.every(Number.isFinite) &&
    upper.every(Number.isFinite) &&
    lower.every((n, i) => n <= upper[i]) &&
    lower.some((n, i) => n !== upper[i]);
  // Direct writes avoid two TypedArray.set conversions and one iterator
  // allocation per vertex of a merged building or landmark draw.
  const write = (index: number, lower: number[], upper: number[]) => {
    const i = index * 3;
    min[i] = lower[0];
    min[i + 1] = lower[1];
    min[i + 2] = lower[2];
    max[i] = upper[0];
    max[i + 1] = upper[1];
    max[i + 2] = upper[2];
  };
  let work = 0;
  if (parts !== undefined) {
    // The measured city already supplies exact source part spans. Do not build
    // a city-sized welding graph, nor merge adjacent buildings at shared walls.
    for (const part of parts) {
      if (
        !Number.isInteger(part.start) ||
        !Number.isInteger(part.count) ||
        part.start < 0 ||
        part.count <= 0 ||
        part.start + part.count > count
      )
        continue;
      const lower = [part.bounds.minX, part.minY, part.bounds.minZ],
        upper = [part.bounds.maxX, part.maxY, part.bounds.maxZ];
      if (!valid(lower, upper)) continue;
      pieces++;
      const end = part.start + part.count;
      for (let i = part.start; i < end; i++) {
        if (++work % 8192 === 0) yield;
        write(i, lower, upper);
      }
    }
  } else if (count) {
    // Weld coincident positions across UV/normal seams, then union triangle
    // islands. Merged landmark material batches retain independent buildings.
    const parent = new Uint32Array(count);
    // Hash quantized coordinates, but verify all three components in
    // each chain. A hash collision must never weld unrelated buildings.
    const buckets = new Uint32Array(
      1 << Math.min(24, Math.ceil(Math.log2(count))),
    );
    const next = new Uint32Array(count);
    const keys = new Float64Array(count * 3);
    const find = (input: number) => {
      let index = input;
      while (parent[index] !== index) {
        parent[index] = parent[parent[index]];
        index = parent[index];
      }
      return index;
    };
    const union = (a: number, b: number) => {
      const x = find(a),
        y = find(b);
      if (x !== y) parent[y] = x;
    };
    for (let i = 0; i < count; i++) {
      if (++work % 8192 === 0) yield;
      parent[i] = i;
      const x = Math.round(positions.getX(i) * 1e4),
        y = Math.round(positions.getY(i) * 1e4),
        z = Math.round(positions.getZ(i) * 1e4);
      const hash =
        (Math.imul(x, 73856093) ^
          Math.imul(y, 19349663) ^
          Math.imul(z, 83492791)) &
        (buckets.length - 1);
      let entry = buckets[hash];
      while (entry) {
        const k = (entry - 1) * 3;
        if (keys[k] === x && keys[k + 1] === y && keys[k + 2] === z) {
          union(entry - 1, i);
          break;
        }
        entry = next[entry - 1];
      }
      if (!entry) {
        next[i] = buckets[hash];
        buckets[hash] = i + 1;
        keys[3 * i] = x;
        keys[3 * i + 1] = y;
        keys[3 * i + 2] = z;
      }
    }
    const index = geometry.index;
    const indexCount = index?.count ?? count;
    for (let i = 0; i + 2 < indexCount; i += 3) {
      if (++work % 8192 === 0) yield;
      const a = index ? index.getX(i) : i;
      const b = index ? index.getX(i + 1) : i + 1;
      const c = index ? index.getX(i + 2) : i + 2;
      union(a, b);
      union(a, c);
    }
    const islands = new Map<
      number,
      { vertices: number[]; min: number[]; max: number[] }
    >();
    for (let i = 0; i < count; i++) {
      if (++work % 8192 === 0) yield;
      const key = find(i);
      let island = islands.get(key);
      if (!island) {
        island = {
          vertices: [],
          min: [Infinity, Infinity, Infinity],
          max: [-Infinity, -Infinity, -Infinity],
        };
        islands.set(key, island);
      }
      island.vertices.push(i);
      const point = [positions.getX(i), positions.getY(i), positions.getZ(i)];
      for (let axis = 0; axis < 3; axis++) {
        island.min[axis] = Math.min(island.min[axis], point[axis]);
        island.max[axis] = Math.max(island.max[axis], point[axis]);
      }
    }
    for (const island of islands.values()) {
      if (!valid(island.min, island.max)) continue;
      pieces++;
      for (const vertex of island.vertices) {
        if (++work % 8192 === 0) yield;
        write(vertex, island.min, island.max);
      }
    }
  }
  return {
    min: new THREE.BufferAttribute(min, 3),
    max: new THREE.BufferAttribute(max, 3),
    pieces,
  };
}
