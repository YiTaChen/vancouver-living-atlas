// A water-level horizon at the Coal Harbour quick launch. See DATA_SOURCES.md
// for the City's building/elevation, OSM and regional elevation attributions.
import { readFileSync, writeFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const sources = [
  'public/data/terrain.json',
  'public/data/context-terrain.json',
  'public/data/buildings.geojson',
];
const [core, regional, buildings] = sources.map((file) =>
  JSON.parse(readFileSync(new URL(file, root))),
);
const anchor = [-123.1225, 49.293];
const bins = 512,
  turn = 2 * Math.PI;
const mx = 111320 * Math.cos((49.286 * Math.PI) / 180),
  mz = 111320;
const rays = Array.from({ length: bins }, (_, i) => {
  const bearing = ((i + 0.5) * turn) / bins;
  return [Math.sin(bearing), -Math.cos(bearing)];
});
const terrain = new Float64Array(bins),
  roofs = new Float64Array(bins);

function elevation(grid, lon, lat) {
  const [west, south, east, north] = grid.bounds;
  if (lon < west || lon > east || lat < south || lat > north) return null;
  const u = ((lon - west) / (east - west)) * (grid.width - 1);
  const v = ((north - lat) / (north - south)) * (grid.height - 1);
  const x = Math.min(Math.floor(u), grid.width - 2),
    y = Math.min(Math.floor(v), grid.height - 2);
  const at = (dx, dy) => grid.heights[(y + dy) * grid.width + x + dx];
  const top = at(0, 0) + (u - x) * (at(1, 0) - at(0, 0));
  const bottom = at(0, 1) + (u - x) * (at(1, 1) - at(0, 1));
  return top + (v - y) * (bottom - top);
}
for (let i = 0; i < bins; i++) {
  const [x, z] = rays[i];
  // Half the spacing of each source grid resolves the tops of ridgelines.
  for (let range = 10; ;) {
    const lon = anchor[0] + (range * x) / mx,
      lat = anchor[1] - (range * z) / mz;
    const local = elevation(core, lon, lat),
      h = local ?? elevation(regional, lon, lat);
    if (h === null) break;
    terrain[i] = Math.max(terrain[i], (h - 0.1) / range);
    range += local === null ? 50 : 10;
  }
}
for (const feature of buildings.features) {
  const height = feature.properties.base + feature.properties.height - 0.1;
  const polygons =
    feature.geometry.type === 'Polygon'
      ? [feature.geometry.coordinates]
      : feature.geometry.coordinates;
  for (const [exterior] of polygons) {
    const vertices = exterior.map(([lon, lat]) => [
      (lon - anchor[0]) * mx,
      (anchor[1] - lat) * mz,
    ]);
    for (let j = 1; j < vertices.length; j++) {
      const [ax, az] = vertices[j - 1],
        [bx, bz] = vertices[j];
      const start = Math.atan2(ax, -az),
        end = Math.atan2(bx, -bz);
      // Rasterize only bearings subtended by the edge, including across north.
      const span = end - start - turn * Math.round((end - start) / turn);
      const first = Math.ceil(
        (Math.min(start, start + span) * bins) / turn - 0.5,
      );
      const last = Math.floor(
        (Math.max(start, start + span) * bins) / turn - 0.5,
      );
      for (let k = first; k <= last; k++) {
        const i = (k + bins) % bins,
          [x, z] = rays[i];
        const distance = (ax * bz - az * bx) / (x * (bz - az) - z * (bx - ax));
        if (distance > 0.01) roofs[i] = Math.max(roofs[i], height / distance);
      }
    }
  }
}
const maxSine = 0.6;
function encode(slope) {
  const sine = slope / Math.hypot(1, slope);
  if (sine > maxSine || !Number.isFinite(sine))
    throw new RangeError('Horizon exceeds encoded range');
  return Math.round((sine / maxSine) * 255);
}
const profile = {
  anchor,
  sources,
  maxSine,
  // RG texels, north at 0 and clockwise. Each byte holds sin(elevation).
  terrainRoofs: rays.flatMap((_, i) => [encode(terrain[i]), encode(roofs[i])]),
};
const data = JSON.stringify(profile) + '\n';
const output = new URL('lib/city/coal-harbour-horizon.json', root);
if (process.argv.includes('--check')) {
  if (readFileSync(output, 'utf8') !== data)
    throw new Error('Regenerate the Coal Harbour horizon');
} else {
  writeFileSync(output, data);
}
