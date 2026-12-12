import * as THREE from 'three';
import type { CityEngine } from './engine';
import { MX, MZ, project, hash, inPolygon } from './geo';
import { projectStartupPolygons } from './startup-data-polygons';
export function makeContext(e: CityEngine) {
  const d = e.data.contextTerrain;
  if (!d) return;
  const b = d.bounds,
    w = d.width,
    h = d.height,
    core = [-123.165, 49.267, -123.095, 49.315];
  const sample = (lon: number, lat: number) => {
    const u = THREE.MathUtils.clamp(
        ((lon - b[0]) / (b[2] - b[0])) * (w - 1),
        0,
        w - 1,
      ),
      v = THREE.MathUtils.clamp(
        ((b[3] - lat) / (b[3] - b[1])) * (h - 1),
        0,
        h - 1,
      ),
      i = Math.min(w - 2, Math.floor(u)),
      j = Math.min(h - 2, Math.floor(v)),
      a = u - i,
      c = v - j;
    return (
      (d.heights[j * w + i] * (1 - a) + d.heights[j * w + i + 1] * a) *
        (1 - c) +
      (d.heights[(j + 1) * w + i] * (1 - a) +
        d.heights[(j + 1) * w + i + 1] * a) *
        c
    );
  };
  const xs = Array.from(
      { length: w },
      (_, i) => b[0] + ((b[2] - b[0]) * i) / (w - 1),
    )
      .concat([core[0], core[2]])
      .sort((a, c) => a - c),
    zs = Array.from(
      { length: h },
      (_, i) => b[1] + ((b[3] - b[1]) * i) / (h - 1),
    )
      .concat([core[1], core[3]])
      .sort((a, c) => a - c);
  const mask = projectStartupPolygons(e.data['context-land']);
  const pos: number[] = [],
    col: number[] = [];
  const color = new THREE.Color(),
    baseColor = new THREE.Color(),
    highColor = new THREE.Color(0x89968c);
  // Colour the existing elevation samples once at startup. Concave valleys
  // carry darker forest, while steep upper ridges expose lighter rock.
  const forest = new THREE.Color(0x284947),
    upland = new THREE.Color(0x576968),
    rock = new THREE.Color(0xa59f91),
    slopeColor = new THREE.Color();
  const relief = new Float32Array(xs.length * zs.length * 3);
  const corners = [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 0],
    [1, 1],
    [0, 1],
  ] as const;
  const sampleRadius = 180;
  for (let i = 0; i < xs.length - 1; i++)
    for (let j = 0; j < zs.length - 1; j++) {
      const lon = (xs[i] + xs[i + 1]) / 2,
        lat = (zs[j] + zs[j + 1]) / 2;
      if (lon > core[0] && lon < core[2] && lat > core[1] && lat < core[3])
        continue;
      const center = project([lon, lat]);
      if (!mask.some((p) => inPolygon(center, p))) continue;
      baseColor.setHex(lat > 49.32 ? 0x416753 : 0x8f9b86);
      const shade = 0.95 + hash(i * 421 + j) * 0.06;
      for (const [di, dj] of corners) {
        const ix = i + di,
          iz = j + dj;
        const c = [xs[ix], zs[iz]];
        const [x, z] = project(c);
        let y = Math.max(2, sample(c[0], c[1]));
        if (
          ((c[0] === core[0] || c[0] === core[2]) &&
            c[1] >= core[1] &&
            c[1] <= core[3]) ||
          ((c[1] === core[1] || c[1] === core[3]) &&
            c[0] >= core[0] &&
            c[0] <= core[2])
        )
          y = e.onLand(x, z) ? e.elevation(x, z) : 0;
        pos.push(x, Math.max(0, y) - 0.5, z);
        color
          .copy(baseColor)
          .lerp(highColor, Math.max(0, y - 750) / 1500)
          .multiplyScalar(shade);
        if (c[1] > 49.32 && y > 75) {
          const key = (iz * xs.length + ix) * 3;
          if (!relief[key]) {
            const east = sample(c[0] + sampleRadius / MX, c[1]),
              west = sample(c[0] - sampleRadius / MX, c[1]),
              north = sample(c[0], c[1] + sampleRadius / MZ),
              south = sample(c[0], c[1] - sampleRadius / MZ);
            const slope =
              Math.hypot(east - west, north - south) / (2 * sampleRadius);
            const convexity = y - (east + west + north + south) / 4;
            const crown = THREE.MathUtils.smoothstep(convexity, -15, 22);
            const exposed =
              THREE.MathUtils.smoothstep(slope, 0.46, 0.95) *
              THREE.MathUtils.smoothstep(y, 430, 1100);
            slopeColor
              .copy(forest)
              .lerp(
                upland,
                0.14 +
                  0.42 * crown +
                  0.36 * THREE.MathUtils.smoothstep(y, 550, 1250),
              )
              .lerp(rock, exposed * (0.48 + 0.52 * crown))
              .multiplyScalar(0.76 + 0.3 * crown);
            slopeColor.toArray(relief, key);
          }
          slopeColor.fromArray(relief, key);
          color.lerp(
            slopeColor,
            THREE.MathUtils.smoothstep(y, 75, 245) *
              THREE.MathUtils.smoothstep(c[1], 49.32, 49.335),
          );
        }
        col.push(color.r, color.g, color.b);
      }
    }
  const mesh = new THREE.Mesh(
    e.geometry(pos, undefined, col),
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 1,
      side: THREE.DoubleSide,
    }),
  );
  mesh.receiveShadow = true;
  mesh.userData.regionalTerrain = true;
  e.scene.add(mesh);
}
