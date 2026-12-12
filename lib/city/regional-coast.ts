import * as THREE from 'three';
import { MX, MZ, project } from './geo';

/** The 100 m relief grid selects whole land squares by centre; from above
 * that can turn a diagonal shoreline into stair steps. Pull the exterior
 * corners toward the closest segment in the existing OSM land mask. Each
 * duplicated corner gets one shared displacement, never the city seam,
 * interior vertices or the outer extent. Source GIS, flight elevations and
 * the gameplay water polygons stay unchanged. */
export function coastalOffsets(
  ids: Uint32Array,
  xs: number[],
  zs: number[],
  core: number[],
  mask: number[][][][],
) {
  // The farthest corner of a ~100 m DEM cell is 71 m from its centre.
  const reach = 78;
  const n = xs.length * zs.length;
  const count = new Uint8Array(n);
  const corner = new Int8Array(n * 3);
  for (const id of ids) count[id]++;
  for (let id = 0; id < n; id++) {
    // Each interior corner belongs to 6 triangles.
    if (!count[id] || count[id] === 6) continue;
    const i = id % xs.length,
      j = Math.floor(id / xs.length);
    if (i === 0 || j === 0 || i === xs.length - 1 || j === zs.length - 1)
      continue;
    const lon = xs[i],
      lat = zs[j];
    if (lon >= core[0] && lon <= core[2] && lat >= core[1] && lat <= core[3])
      continue;
    const [x, z] = project([lon, lat]);
    let distance = reach * reach,
      dx = 0,
      dz = 0;
    for (const poly of mask)
      for (const ring of poly)
        for (let k = 1; k < ring.length; k++) {
          const a = ring[k - 1],
            b = ring[k];
          const u = b[0] - a[0],
            v = b[1] - a[1];
          if (
            Math.max(a[0], b[0]) + reach < x ||
            Math.min(a[0], b[0]) - reach > x
          )
            continue;
          const t = Math.max(
            0,
            Math.min(
              1,
              ((x - a[0]) * u + (z - a[1]) * v) / Math.max(0.01, u * u + v * v),
            ),
          );
          const sx = a[0] + u * t - x,
            sz = a[1] + v * t - z;
          const d = sx * sx + sz * sz;
          if (d < distance) {
            distance = d;
            dx = sx;
            dz = sz;
          }
        }
    if (distance === reach * reach) continue;
    // In unit-cell coordinates every source triangle has minimum altitude
    // 1/sqrt(2). Bound each shift below half that altitude so adjacent
    // vertices cannot reverse a triangle, even at narrow core-grid seams.
    const sx = MX * Math.min(xs[i + 1] - lon, lon - xs[i - 1]);
    const sz = MZ * Math.min(zs[j + 1] - lat, lat - zs[j - 1]);
    if (sx <= 0 || sz <= 0) continue;
    const weight = Math.min(
      0.96,
      0.33 / Math.max(0.001, Math.hypot(dx / sx, dz / sz)),
    );
    corner[id * 3] = Math.trunc(dx * weight);
    corner[id * 3 + 1] = 1;
    corner[id * 3 + 2] = Math.trunc(dz * weight);
  }
  const shifts = new Int8Array(ids.length * 3);
  for (let i = 0; i < ids.length; i++) {
    const j = ids[i] * 3;
    shifts[i * 3] = corner[j];
    shifts[i * 3 + 1] = corner[j + 1];
    shifts[i * 3 + 2] = corner[j + 2];
  }
  return new THREE.BufferAttribute(shifts, 3);
}
