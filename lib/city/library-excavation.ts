import { CIVIC_LANDMARK_SITES } from './civic-landmark-sites';
import { project } from './geo';
import { landmarkLocalXZ } from './landmark-ground';
import { LIBRARY_CONCOURSE_STATIONS } from './library-concourse';
import { LIBRARY_CORE } from './assets/library-interior-layout';

type Point = [number, number];
type Vertex = number[]; // World XYZ followed by the original terrain's linear RGB.
const site = CIVIC_LANDMARK_SITES['central-library'].placement;
const origin = project([site.lon, site.lat]);

function footprint(points: Point[]) {
  const ring = points.map(([x, z]) => landmarkLocalXZ(origin, site.yaw, x, z));
  const sides = ring.map(([ax, az], i) => {
    const [bx, bz] = ring[(i + 1) % ring.length];
    return (v: Vertex) => (bx - ax) * (v[2] - az) - (bz - az) * (v[0] - ax);
  });
  return { ring, sides };
}

const { minX, maxX, minZ, maxZ } = LIBRARY_CORE;
const cuts = [
  footprint([
    [minX, minZ],
    [maxX, minZ],
    [maxX, maxZ],
    [minX, maxZ],
  ]),
];
for (let i = 1; i < LIBRARY_CONCOURSE_STATIONS.length; i++) {
  const a = LIBRARY_CONCOURSE_STATIONS[i - 1],
    b = LIBRARY_CONCOURSE_STATIONS[i];
  cuts.push(
    footprint([
      [a.x, a.minZ],
      [b.x, b.minZ],
      [b.x, b.maxZ],
      [a.x, a.maxZ],
    ]),
  );
}
const corners = cuts.flatMap((cut) => cut.ring);
const west = Math.min(...corners.map((p) => p[0])),
  east = Math.max(...corners.map((p) => p[0]));
const north = Math.min(...corners.map((p) => p[1])),
  south = Math.max(...corners.map((p) => p[1]));

/** Keep both the displayed city terrain and its physical raycast surface out of
 * the lower reading rooms. Boundary crossings retain the source triangle's
 * interpolated height and colour. Only triangles around Library Square are split. */
export function trimLibraryTerrainTriangle(
  positions: number[],
  colors: number[],
  cover: { positions: number[]; colors: number[] },
) {
  const i = positions.length - 9;
  const ax = positions[i],
    az = positions[i + 2],
    bx = positions[i + 3],
    bz = positions[i + 5],
    cx = positions[i + 6],
    cz = positions[i + 8];
  if (
    Math.max(ax, bx, cx) < west ||
    Math.min(ax, bx, cx) > east ||
    Math.max(az, bz, cz) < north ||
    Math.min(az, bz, cz) > south
  )
    return;

  const triangle = [0, 3, 6].map((k) => [
    ...positions.slice(i + k, i + k + 3),
    ...colors.slice(i + k, i + k + 3),
  ]);
  let pieces = [triangle];
  const removed: Vertex[][] = [];
  for (const cut of cuts) {
    const next: Vertex[][] = [];
    for (const polygon of pieces) {
      if (
        cut.sides.some((distance) => polygon.every((v) => distance(v) <= 0))
      ) {
        next.push(polygon);
        continue;
      }
      let inside = polygon;
      for (const distance of cut.sides) {
        if (inside.length < 3) break;
        const outside: Vertex[] = [],
          remaining: Vertex[] = [];
        for (let j = 0; j < inside.length; j++) {
          const a = inside[j],
            b = inside[(j + 1) % inside.length];
          const da = distance(a),
            db = distance(b);
          if (da >= 0) remaining.push(a);
          if (da <= 0) outside.push(a);
          if ((da > 0 && db < 0) || (da < 0 && db > 0)) {
            const t = da / (da - db),
              intersection = a.map((v, k) => v + (b[k] - v) * t);
            remaining.push(intersection);
            outside.push(intersection);
          }
        }
        if (outside.length >= 3) next.push(outside);
        inside = remaining;
      }
      if (inside.length >= 3) removed.push(inside);
    }
    pieces = next;
  }
  if (pieces.length === 1 && pieces[0] === triangle) return;
  positions.length = colors.length = i;
  appendPolygons(pieces, positions, colors);
  appendPolygons(removed, cover.positions, cover.colors);
}

function appendPolygons(
  polygons: Vertex[][],
  positions: number[],
  colors: number[],
) {
  for (const polygon of polygons) {
    for (let j = 1; j + 1 < polygon.length; j++) {
      const [a, b, c] = [polygon[0], polygon[j], polygon[j + 1]];
      if (
        Math.abs(
          (b[0] - a[0]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[0] - a[0]),
        ) < 1e-9
      )
        continue;
      for (const vertex of [a, b, c]) {
        positions.push(vertex[0], vertex[1], vertex[2]);
        colors.push(vertex[3], vertex[4], vertex[5]);
      }
    }
  }
}
