import * as THREE from 'three';
import bay from './lookout-bay.json';

type Batch = {
  add(geometry: THREE.BufferGeometry): void;
};

/** One 7.5 degree Blender bay. Expand the shared structure into four of the
 * landmark's existing renderer batches, on both the main and worker paths. */
export function addLookoutBays(
  cx: number,
  cz: number,
  finishes: readonly Batch[],
) {
  const pools = finishes.map(() => ({
    positions: [] as number[],
    colours: [] as number[],
  }));
  const pigments = bay.palette.map(([, rgb]) => new THREE.Color(rgb));
  for (let k = 0; k < bay.count; k++) {
    const angle = (k * Math.PI * 2) / bay.count;
    const c = 0.001 * Math.cos(angle),
      s = 0.001 * Math.sin(angle);
    const points = bay.points.map(([x, y, z]) => [
      cx + c * x + s * z,
      y / 1000,
      cz - s * x + c * z,
    ]);
    for (const [slot, a, b, d] of bay.triangles) {
      const family = bay.palette[slot][0];
      const rgb = pigments[slot];
      const scale =
        family === 2
          ? 0.75 + 0.23 * Math.sin(k * 13.21) + 0.12 * Math.cos(k * 2.27)
          : 1;
      const pool = pools[family];
      for (const i of [a, b, d]) {
        pool.positions.push(...points[i]);
        pool.colours.push(rgb.r * scale, rgb.g * scale, rgb.b * scale);
      }
    }
  }
  pools.forEach(({ positions, colours }, i) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
    g.computeVertexNormals();
    finishes[i].add(g);
  });
}
