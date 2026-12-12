import * as THREE from 'three';
import type { RoadGraph } from './road-graph';

// Bake signed cross-street distance, half width and clearance to each junction
// after terrain clipping. Use a single local frame for all three corners so a
// triangle spanning both lanes still interpolates through zero at the centre.
export function roadWearBaker(graph: RoadGraph) {
  const cell = 32;
  const grid = new Map<number, number[]>();
  const key = (x: number, z: number) => x * 65536 + z;
  const frames = graph.edges.map((edge) => {
    const a = graph.nodes[edge.a],
      b = graph.nodes[edge.b];
    const [x, z] = a.point,
      [u, v] = b.point;
    const half = edge.width / 2,
      length = Math.hypot(u - x, v - z);
    if (length < 0.1 || half < 2) return null;
    const dx = (u - x) / length,
      dz = (v - z) / length;
    const begin = a.edgeIds.length > 2 ? half : 0,
      end = b.edgeIds.length > 2 ? half : 0;
    return { x, z, u, v, half, length, dx, dz, begin, end };
  });
  frames.forEach((frame, id) => {
    if (!frame) return;
    const { x, z, u, v, half } = frame;
    for (
      let i = Math.floor((Math.min(x, u) - half) / cell);
      i <= Math.floor((Math.max(x, u) + half) / cell);
      i++
    )
      for (
        let j = Math.floor((Math.min(z, v) - half) / cell);
        j <= Math.floor((Math.max(z, v) + half) / cell);
        j++
      ) {
        const k = key(i, j);
        const list = grid.get(k);
        if (list) list.push(id);
        else grid.set(k, [id]);
      }
  });
  return (geometry: THREE.BufferGeometry) => {
    const position = geometry.getAttribute('position');
    const packed = new Int16Array(position.count * 4);
    const encode = (v: number) =>
      Math.round(Math.min(31, Math.max(-31, v)) * 512);
    if (!geometry.index)
      for (let i = 0; i + 2 < position.count; i += 3) {
        const x =
          (position.getX(i) + position.getX(i + 1) + position.getX(i + 2)) / 3;
        const z =
          (position.getZ(i) + position.getZ(i + 1) + position.getZ(i + 2)) / 3;
        const candidates = grid.get(
          key(Math.floor(x / cell), Math.floor(z / cell)),
        );
        if (!candidates) continue;
        let nearest = null,
          best = Infinity;
        for (const id of candidates) {
          const frame = frames[id]!;
          const { dx, dz, length, half } = frame;
          const rx = x - frame.x,
            rz = z - frame.z;
          const along = dx * rx + dz * rz,
            side = dz * rx - dx * rz;
          const beyond = Math.max(0, -along, along - length);
          const distance = side * side + beyond * beyond;
          if (distance < best && distance <= half * half) {
            nearest = frame;
            best = distance;
          }
        }
        if (!nearest) continue;
        const { dx, dz, length, half, begin, end } = nearest;
        for (let j = i; j < i + 3; j++) {
          const rx = position.getX(j) - nearest.x,
            rz = position.getZ(j) - nearest.z;
          const along = dx * rx + dz * rz;
          packed[4 * j] = encode(dz * rx - dx * rz);
          packed[4 * j + 1] = encode(half);
          packed[4 * j + 2] = encode(along - begin);
          packed[4 * j + 3] = encode(length - along - end);
        }
      }
    return new THREE.BufferAttribute(packed, 4);
  };
}
