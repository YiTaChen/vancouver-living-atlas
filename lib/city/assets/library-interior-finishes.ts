import * as THREE from 'three';
import {
  LIBRARY_CORE,
  LIBRARY_ROOF_VOID,
  LIBRARY_STAIRS,
} from './library-interior-layout';

const S = LIBRARY_STAIRS,
  regularWell = { minX: S.minX, maxX: S.maxX, minZ: S.topZ, maxZ: S.bottomZ };

/** A 32 KiB original material study. The left tile is carpet weave; the right is a mineral-fibre acoustic panel. */
export function libraryFinishMaterial() {
  const w = 128,
    h = 64,
    pixels = new Uint8Array(w * h * 4);
  let seed = 451;
  for (let z = 0; z < h; z++)
    for (let i = 0; i < w; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const x = i % 64,
        noise = (seed >>> 27) - 16,
        edge = Math.min(x, 63 - x, z, 63 - z);
      const weave =
        237 + (x % 3 === 0 ? -9 : 3) + (z % 4 === 0 ? -4 : 1) + noise * 0.42;
      const fibre = 247 + noise * 0.25 - ((seed >>> 25) % 41 === 0 ? 15 : 0);
      const value = Math.round(
        (i < 64 ? weave : fibre) - (edge === 0 ? (i < 64 ? 11 : 29) : 0),
      );
      pixels.set([value, value, value, 255], 4 * (z * w + i));
    }
  const map = new THREE.DataTexture(pixels, w, h);
  map.colorSpace = THREE.SRGBColorSpace;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return new THREE.MeshLambertMaterial({
    map,
    vertexColors: true,
    emissive: 0x282826,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
  });
}

export function libraryFloorFinish(
  level: number,
  y: number,
  material: THREE.Material,
) {
  const pos: number[] = [],
    uv: number[] = [],
    colour: number[] = [],
    idx: number[] = [];
  const bounds = LIBRARY_CORE;
  // Smaller carpet squares at the entrance, by the counters and in the stack bays help judge distance at eye level.
  const floorColours =
    level === 2
      ? [0xa59f85, 0x989782, 0x939585, 0xa19c89]
      : level === 8
        ? [0x97948c, 0x9e9a90, 0x959188, 0x9b978d]
        : [0x858984, 0x89908c, 0x838882, 0x8e9086];
  const ceilingColours = [0xf5f2e6, 0xecece0, 0xf1eee4, 0xefefe4];
  const colours = [...floorColours, ...ceilingColours, 0xa29b86, 0x9b9784].map(
    (c) => new THREE.Color(c),
  );

  function surface(ceiling: boolean) {
    if (ceiling && level === 9) return;
    const hole =
      (ceiling ? level + 1 : level) === 9 ? LIBRARY_ROOF_VOID : regularWell;
    const hasHole = ceiling || level > 1;
    const sizeX = ceiling ? 2.4 : 2,
      sizeZ = ceiling ? 1.2 : 1.75;
    const ay = ceiling ? y + 4.575 : y + 0.018;
    const boundsZ = level === 9 ? -1.82 : bounds.maxZ;
    for (
      let i = 0, l = bounds.minX;
      l < bounds.maxX;
      i++, l = bounds.minX + i * sizeX
    ) {
      const r = Math.min(l + sizeX, bounds.maxX);
      for (
        let j = 0, n = bounds.minZ;
        n < boundsZ;
        j++, n = bounds.minZ + j * sizeZ
      ) {
        const f = Math.min(n + sizeZ, boundsZ);
        // At the flight edges the plain structural finish continues to the exact opening.
        if (
          hasHole &&
          l < hole.maxX &&
          r > hole.minX &&
          n < hole.maxZ &&
          f > hole.minZ
        )
          continue;
        const k = pos.length / 3;
        const tile = ceiling
          ? 4 + ((i * 3 + j * 5) % 4)
          : level === 2 &&
              ((l >= -4 && r <= 4 && n >= -3) || (n >= 3 && f <= 6.8))
            ? 8 + ((i + j) % 2)
            : (i * 3 + j * 7 + Math.floor(i / 3)) % 4;
        const c = colours[tile],
          x0 = ceiling ? 0.504 : 0.004,
          x1 = ceiling ? 0.996 : 0.496;
        pos.push(l, ay, n, l, ay, f, r, ay, f, r, ay, n);
        if ((i + j) % 2 === 0 && !ceiling)
          uv.push(x0, 0.009, x1, 0.009, x1, 0.991, x0, 0.991);
        else uv.push(x0, 0.009, x0, 0.991, x1, 0.991, x1, 0.009);
        for (let j = 0; j < 4; j++) colour.push(c.r, c.g, c.b);
        if (ceiling) idx.push(k + 2, k + 1, k, k + 3, k + 2, k);
        else idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
      }
    }
  }
  surface(false);
  surface(true);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  const mesh = new THREE.Mesh(g, material);
  mesh.userData.cameraCollision = false;
  mesh.name = 'Carpet, circulation paving and acoustic panels · ' + level;
  return mesh;
}
