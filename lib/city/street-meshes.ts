import * as THREE from 'three';
import { finishSteps } from './startup-steps';
import type { CityEngine } from './engine';

/** Railing beams emit faces as ABC, ACD. Each triangle is assigned to a
 * street cell separately, so neighbours can disappear at cell boundaries.
 * Compare actual corners after flat normals are computed. This keeps every
 * crease and needs no whole-bridge vertex table. */
function* indexRailFaces(geometry: THREE.BufferGeometry) {
  const { position, normal } = geometry.attributes;
  if (
    geometry.index ||
    !normal ||
    Object.keys(geometry.attributes).length !== 2
  )
    return;
  const p = position.array,
    n = normal.array,
    count = position.count;
  const indices =
    count < 65535 ? new Uint16Array(count) : new Uint32Array(count);
  let unique = 0;
  for (let i = 0; i < count; i++) {
    if (i && i % 24576 === 0) yield;
    const src = 3 * i;
    if (i >= 3 && i % 3 !== 2) {
      const previous = indices[i - (i % 3 === 0 ? 3 : 2)];
      const other = 3 * previous;
      if (
        p[src] === p[other] &&
        p[src + 1] === p[other + 1] &&
        p[src + 2] === p[other + 2] &&
        n[src] === n[other] &&
        n[src + 1] === n[other + 1] &&
        n[src + 2] === n[other + 2]
      ) {
        indices[i] = previous;
        continue;
      }
    }
    const dst = 3 * unique;
    indices[i] = unique++;
    for (let k = 0; k < 3; k++) {
      p[dst + k] = p[src + k];
      n[dst + k] = n[src + k];
    }
  }
  if (unique === count) return;
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.setAttribute(
    'position',
    new THREE.BufferAttribute(p.slice(0, unique * 3), 3),
  );
  geometry.setAttribute(
    'normal',
    new THREE.BufferAttribute(n.slice(0, unique * 3), 3),
  );
}

/** Share materials, but give static road geometry local bounds. A street camera
 * should not submit every newly detailed road triangle across the peninsula. */
export function addStreetMeshes(...args: Parameters<typeof streetMeshSteps>) {
  return finishSteps(streetMeshSteps(...args));
}

export function* streetMeshSteps(
  e: CityEngine,
  positions: number[],
  material: THREE.Material,
  name: string,
  uv?: number[],
  walkSurface = false,
  asphaltSurface = false,
  protectedSurface = false,
  castShadow = protectedSurface,
  attributes: Record<string, { array: number[]; itemSize: number }> = {},
  topology: 'triangles' | 'rail-quads' = 'triangles',
) {
  const cells = new Map<
    string,
    { positions: number[]; uv: number[]; attributes: Record<string, number[]> }
  >();
  for (let i = 0; i < positions.length; i += 9) {
    if (i && i % (9 * 4096) === 0) yield;
    const x = (positions[i] + positions[i + 3] + positions[i + 6]) / 3,
      z = (positions[i + 2] + positions[i + 5] + positions[i + 8]) / 3,
      key = `${Math.floor(x / 600)},${Math.floor(z / 600)}`;
    let cell = cells.get(key);
    if (!cell) {
      cell = {
        positions: [],
        uv: [],
        attributes: Object.fromEntries(
          Object.keys(attributes).map((name) => [name, []]),
        ),
      };
      cells.set(key, cell);
    }
    for (let j = 0; j < 9; j++) cell.positions.push(positions[i + j]);
    if (uv) for (let j = 0; j < 6; j++) cell.uv.push(uv[(i / 3) * 2 + j]);
    for (const [name, attribute] of Object.entries(attributes)) {
      const start = (i / 3) * attribute.itemSize;
      cell.attributes[name].push(
        ...attribute.array.slice(start, start + 3 * attribute.itemSize),
      );
    }
  }
  const meshes: THREE.Mesh[] = [];
  for (const [key, cell] of cells) {
    yield;
    const mesh = new THREE.Mesh(
      e.geometry(
        cell.positions,
        undefined,
        undefined,
        uv ? cell.uv : undefined,
      ),
      material,
    );
    for (const [attributeName, attribute] of Object.entries(attributes))
      mesh.geometry.setAttribute(
        attributeName,
        new THREE.Float32BufferAttribute(
          cell.attributes[attributeName],
          attribute.itemSize,
        ),
      );
    mesh.name = `${name} ${key}`;
    mesh.receiveShadow = true;
    mesh.userData.walkSurface = walkSurface;
    mesh.userData.asphaltSurface = asphaltSurface;
    mesh.userData.protectedSurface = protectedSurface;
    mesh.castShadow = castShadow;
    if (topology === 'rail-quads') yield* indexRailFaces(mesh.geometry);
    mesh.geometry.computeBoundingSphere();
    e.roads.add(mesh);
    meshes.push(mesh);
  }
  return meshes;
}
