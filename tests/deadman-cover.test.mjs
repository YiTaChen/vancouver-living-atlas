import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cityModule } from './helpers/city-modules.mjs';

const { deadmanCanopy, deadmanGroundColour } = await import(
  cityModule('deadman-cover')
);
const { project, rings, inPolygon } = await import(cityModule('geo'));
const data = JSON.parse(
  readFileSync(new URL('../lib/city/deadman-cover.json', import.meta.url)),
);

test('Deadman Island classified cover stays on the source grid and leaves city fallback intact', () => {
  const lookup = (col, row) =>
    deadmanGroundColour(data.x + col * data.cell, data.z + row * data.cell);
  assert.equal(lookup(12, 10), 0x898d88); // mapped paved/built land
  assert.equal(lookup(6, 21), 0x84955d); // mapped grass
  assert.equal(lookup(15, 16), 0x61754f); // broadleaf canopy
  assert.equal(lookup(0, 0), undefined); // water outside island land mask
  assert.equal(deadmanGroundColour(...project([-123.12, 49.285])), undefined);
});

test('representative island crowns have mapped canopy, existing dry land and clear buildings', () => {
  const read = (name) =>
    JSON.parse(
      readFileSync(
        new URL('../public/data/' + name + '.geojson', import.meta.url),
      ),
    );
  const polygons = (file) =>
    read(file).features.flatMap((f) =>
      rings(f).map((p) => p.map((r) => r.map(project))),
    );
  const land = polygons('land');
  const nearby = polygons('buildings').filter((p) =>
    p[0].some(([x, z]) => x >= 200 && x <= 560 && z >= -1200 && z <= -800),
  );
  const trees = deadmanCanopy();
  assert.equal(trees.length, 27);
  for (const [i, t] of trees.entries()) {
    const p = [t.x, t.z];
    assert(land.some((polygon) => inPolygon(p, polygon)));
    assert(!nearby.some((polygon) => inPolygon(p, polygon)));
    assert.equal(
      data.rows[(t.z - data.z) / data.cell][(t.x - data.x) / data.cell],
      t.conifer ? 'c' : 'd',
    );
    assert(t.h >= 8 && t.h <= 14);
    assert(
      trees.slice(0, i).every((o) => Math.hypot(t.x - o.x, t.z - o.z) >= 15),
    );
  }
});
