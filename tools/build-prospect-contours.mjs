// Resample the City's 2002 one-metre contour vertices around the Prospect bluff.
// Run offline with a saved API response as argv[2], or use the public API.
import fs from 'node:fs/promises';
import { createHash } from 'node:crypto';
import Delaunator from 'delaunator';

const west = -123.14322,
  south = 49.31302,
  east = -123.14108,
  north = 49.31416;
const columns = 53,
  rows = 43;
const dataset =
  'https://opendata.vancouver.ca/api/explore/v2.1/catalog/datasets/elevation-contour-lines-1-metre-contours/records';
const query = new URL(dataset);
query.searchParams.set(
  'where',
  "intersects(geom, geom'POLYGON ((-123.1434 49.3130, -123.1408 49.3130, -123.1408 49.31418, -123.1434 49.31418, -123.1434 49.3130))')",
);
query.searchParams.set('limit', '100');
const result = process.argv[2]
  ? JSON.parse(await fs.readFile(process.argv[2], 'utf8'))
  : await fetch(query).then((r) => {
      if (!r.ok) throw Error(String(r.status));
      return r.json();
    });
if (result.total_count !== result.results.length)
  throw Error('Incomplete contour records');
const mx = 111320 * Math.cos((49.286 * Math.PI) / 180),
  mz = 111320;
const points = [];
for (const { geom, elevation } of result.results) {
  const g = geom.geometry;
  for (const line of g.type === 'LineString'
    ? [g.coordinates]
    : g.coordinates) {
    for (const [x, y] of line) {
      if (
        x >= west - 0.0005 &&
        x <= east + 0.0005 &&
        y >= south - 0.0003 &&
        y <= north + 0.0003
      )
        points.push([(x - west) * mx, (north - y) * mz, elevation]);
    }
  }
}
// Constrain the foreshore to the existing detailed City land polygon.
const land = JSON.parse(
  await fs.readFile(
    new URL('../public/data/land.geojson', import.meta.url),
    'utf8',
  ),
);
for (const f of land.features) {
  const g = f.geometry;
  for (const polygon of g.type === 'Polygon' ? [g.coordinates] : g.coordinates)
    for (const ring of polygon)
      for (const [x, y] of ring)
        if (
          x >= west - 0.0005 &&
          x <= east + 0.0005 &&
          y >= south - 0.0003 &&
          y <= north + 0.0003
        )
          points.push([(x - west) * mx, (north - y) * mz, 1.2]);
}
points.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
const sourceHash = createHash('sha256')
  .update(JSON.stringify(points))
  .digest('hex');
const heights = Array.from({ length: rows }, () => Array(columns).fill(12));
const { triangles } = Delaunator.from(points);
const du = ((east - west) * mx) / (columns - 1),
  dv = ((north - south) * mz) / (rows - 1);
for (let i = 0; i < triangles.length; i += 3) {
  const [a, b, c] = [0, 1, 2].map((k) => points[triangles[i + k]]);
  const den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
  if (Math.abs(den) < 1e-9) continue;
  const left = Math.max(0, Math.ceil(Math.min(a[0], b[0], c[0]) / du)),
    right = Math.min(columns - 1, Math.floor(Math.max(a[0], b[0], c[0]) / du));
  const top = Math.max(0, Math.ceil(Math.min(a[1], b[1], c[1]) / dv)),
    bottom = Math.min(rows - 1, Math.floor(Math.max(a[1], b[1], c[1]) / dv));
  for (let j = top; j <= bottom; j++)
    for (let k = left; k <= right; k++) {
      const x = k * du - c[0],
        y = j * dv - c[1],
        p = ((b[1] - c[1]) * x + (c[0] - b[0]) * y) / den,
        q = ((c[1] - a[1]) * x + (a[0] - c[0]) * y) / den;
      if (Math.min(p, q, 1 - p - q) >= -1e-8)
        heights[j][k] = Math.round(
          10 * Math.max(1.2, p * a[2] + q * b[2] + (1 - p - q) * c[2]),
        );
    }
}
const out = {
  source:
    'City of Vancouver one-metre contours (2002) and City shoreline, OGL Vancouver',
  sourceUrl:
    'https://opendata.vancouver.ca/explore/dataset/elevation-contour-lines-1-metre-contours/',
  sourceHash,
  bounds: [west, south, east, north],
  columns,
  rows,
  units: 'decimetres; first row north',
  heights,
};
await fs.writeFile(
  new URL('../lib/city/prospect-bluff-contours.json', import.meta.url),
  JSON.stringify(out).replaceAll('],[', '],\n[') + '\n',
);
