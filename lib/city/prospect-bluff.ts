import * as THREE from 'three';
import contour from './prospect-bluff-contours.json';
import { project } from './geo';

const [west, north] = project([contour.bounds[0], contour.bounds[3]]);
const [east, south] = project([contour.bounds[2], contour.bounds[1]]);
const dx = (east - west) / (contour.columns - 1),
  dz = (south - north) / (contour.rows - 1);
const stone = new THREE.Color(0x807b6d),
  shaded = new THREE.Color(0x65685e);

// Consecutive vertices of the mapped waterfront walking route, joining OSM
// ways 381179591, 1227211748, 1224865633, 1227211749 and 1224865632.
// The underlying ~3m contour raster resolves the cliff but can put a crossing
// triangle of the narrow, engineered path on its wall. Give only the actual
// beachside corridor a level bed and a feathered inland shoulder.
const seawall = [
  [-123.1433653, 49.3137322],
  [-123.1431286, 49.3137919],
  [-123.1428763, 49.3138908],
  [-123.1425994, 49.3139636],
  [-123.142347, 49.3139767],
  [-123.1421704, 49.3139768],
  [-123.1420531, 49.3139708],
  [-123.1418889, 49.3139869],
  [-123.1415654, 49.3140466],
  [-123.1414091, 49.3140568],
  [-123.1413258, 49.3140155],
  [-123.1412955, 49.3139648],
  [-123.1412751, 49.3139196],
  [-123.1412606, 49.3138773],
  [-123.1411403, 49.3135611],
  [-123.1409255, 49.3133642],
  [-123.1407448, 49.3132807],
  [-123.1403501, 49.3131856],
].map(project);
const shoreSegments = seawall.slice(1).map((b, i) => {
  const a = seawall[i],
    sx = b[0] - a[0],
    sz = b[1] - a[1];
  return { x: a[0], z: a[1], sx, sz, lengthSq: sx * sx + sz * sz };
});
const shoreWest = seawall[0][0] - 14,
  shoreEast = seawall.at(-1)![0] + 14,
  shoreNorth = Math.min(...seawall.map((p) => p[1])) - 14,
  shoreSouth = Math.max(...seawall.map((p) => p[1])) + 14;
const shoreIds = new Set([
  381179591, 381179593, 863811845, 1227211747, 1227211748, 1224865633,
  1227211749, 1224865632, 1224865634,
]);

function shoreGrade(x: number, z: number, base: number, offset = 0) {
  if (x < shoreWest || x > shoreEast || z < shoreNorth || z > shoreSouth)
    return base;
  let distSq = 196;
  for (const s of shoreSegments) {
    const ax = x - s.x,
      az = z - s.z,
      t = THREE.MathUtils.clamp((ax * s.sx + az * s.sz) / s.lengthSq, 0, 1);
    distSq = Math.min(distSq, (ax - t * s.sx) ** 2 + (az - t * s.sz) ** 2);
  }
  const weight = 1 - THREE.MathUtils.smoothstep(distSq, 30.25, 196);
  // Height is representative within the measured 2–4 m coastal contours.
  return THREE.MathUtils.lerp(base, 2.48 + offset, weight);
}
function alignShorePath(id: number, g: THREE.BufferGeometry) {
  if (!shoreIds.has(id)) return;
  const a = g.getAttribute('position');
  let changed = false;
  for (let i = 0; i < a.count; i++) {
    const before = a.getY(i),
      after = shoreGrade(a.getX(i), a.getZ(i), before, 1.08);
    if (after !== before) {
      changed = true;
      a.setY(i, after);
    }
  }
  if (changed) {
    a.needsUpdate = true;
    g.computeVertexNormals();
    g.computeBoundingSphere();
  }
}

function height(x: number, z: number, base: number) {
  if (x <= west || x >= east || z <= north || z >= south)
    return shoreGrade(x, z, base);
  const u = (x - west) / dx,
    v = (z - north) / dz;
  const i = Math.floor(u),
    j = Math.floor(v),
    fx = u - i,
    fz = v - j;
  const grid = contour.heights;
  const upper = THREE.MathUtils.lerp(grid[j][i], grid[j][i + 1], fx);
  const lower = THREE.MathUtils.lerp(grid[j + 1][i], grid[j + 1][i + 1], fx);
  const border = Math.min(x - west, east - x, z - north, south - z);
  return shoreGrade(
    x,
    z,
    THREE.MathUtils.lerp(
      base,
      THREE.MathUtils.lerp(upper, lower, fz) / 10,
      THREE.MathUtils.smoothstep(border, 0, 12),
    ),
  );
}

type Vertex = number[]; // X, Y, Z and linear vertex colour of the coarse triangle.
const midpoint = (a: Vertex, b: Vertex) => a.map((v, i) => (v + b[i]) * 0.5);

/** Subdivide only original, already accepted land triangles. Their footprints,
 * coastline and all source-indexed beach replacement IDs remain identical. At
 * the boundary every new vertex lies on the existing coarse triangle plane. */
function refineLast(positions: number[], colors: number[]) {
  const n = positions.length - 9;
  const minX = Math.min(positions[n], positions[n + 3], positions[n + 6]);
  const maxX = Math.max(positions[n], positions[n + 3], positions[n + 6]);
  const minZ = Math.min(positions[n + 2], positions[n + 5], positions[n + 8]);
  const maxZ = Math.max(positions[n + 2], positions[n + 5], positions[n + 8]);
  if (
    (maxX <= west || minX >= east || maxZ <= north || minZ >= south) &&
    (maxX <= shoreWest ||
      minX >= shoreEast ||
      maxZ <= shoreNorth ||
      minZ >= shoreSouth)
  )
    return;
  const v = [0, 3, 6].map((k) => [
    ...positions.slice(n + k, n + k + 3),
    ...colors.slice(n + k, n + k + 3),
  ]);
  positions.length = colors.length = n;
  function sub(a: Vertex, b: Vertex, c: Vertex, depth: number) {
    if (depth) {
      const ab = midpoint(a, b),
        bc = midpoint(b, c),
        ca = midpoint(c, a);
      sub(a, ab, ca, depth - 1);
      sub(ab, b, bc, depth - 1);
      sub(ca, bc, c, depth - 1);
      sub(ab, bc, ca, depth - 1);
      return;
    }
    const ay = height(a[0], a[2], a[1]),
      by = height(b[0], b[2], b[1]),
      cy = height(c[0], c[2], c[1]);
    const ux = b[0] - a[0],
      uy = by - ay,
      uz = b[2] - a[2],
      vx = c[0] - a[0],
      vy = cy - ay,
      vz = c[2] - a[2];
    const nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    const steepness =
      1 - Math.abs(ny) / Math.max(1e-12, Math.hypot(nx, ny, nz));
    const midY = (ay + by + cy) / 3;
    const tone =
      Math.sin(midY * 1.4 + (a[0] + b[0] + c[0]) * 0.007) > -0.2
        ? stone
        : shaded;
    const exposure =
      THREE.MathUtils.smoothstep(steepness, 0.2, 0.75) *
      THREE.MathUtils.smoothstep(midY, 4, 14);
    for (const [p, y] of [
      [a, ay],
      [b, by],
      [c, cy],
    ] as const) {
      positions.push(p[0], y, p[2]);
      const edge = THREE.MathUtils.smoothstep(
        Math.min(p[0] - west, east - p[0], p[2] - north, south - p[2]),
        0,
        12,
      );
      const f = exposure * edge;
      colors.push(
        THREE.MathUtils.lerp(p[3], tone.r, f),
        THREE.MathUtils.lerp(p[4], tone.g, f),
        THREE.MathUtils.lerp(p[5], tone.b, f),
      );
    }
  }
  sub(v[0], v[1], v[2], 3);
}

export const prospectBluff = { height, refineLast, shoreGrade, alignShorePath };
