import assert from 'node:assert/strict';
import test from 'node:test';
import { cityModule } from './helpers/city-modules.mjs';

const { trimLibraryTerrainTriangle } = await import(
  cityModule('library-excavation')
);
const { CIVIC_LANDMARK_SITES } = await import(
  cityModule('civic-landmark-sites')
);
const { landmarkLocalXZ } = await import(cityModule('landmark-ground'));
const { project } = await import(cityModule('geo'));
const site = CIVIC_LANDMARK_SITES['central-library'].placement;
const origin = project([site.lon, site.lat]);
const world = (x, z) => landmarkLocalXZ(origin, site.yaw, x, z);
const grade = (x, z) => 24 + (x - origin[0]) * 0.016 - (z - origin[1]) * 0.033;
const area = (a, b, c) =>
  (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
function triangles(list) {
  const faces = [];
  for (let i = 0; i < list.length; i += 9)
    faces.push([i, i + 3, i + 6].map((j) => [list[j], list[j + 2]]));
  return faces;
}

test('the physical terrain stops at the library walls and both plaza aprons, and the hidden-buildings ground restores its original grade', () => {
  const retained = [],
    colors = [],
    cover = { positions: [], colors: [] };
  const corners = [
    [-90, -70],
    [90, -70],
    [90, 70],
    [-90, 70],
  ].map(([x, z]) => world(x, z));
  for (const indexes of [
    [0, 2, 1],
    [0, 3, 2],
  ]) {
    for (const j of indexes) {
      const [x, z] = corners[j];
      retained.push(x, grade(x, z), z);
      colors.push(x * 0.0007, z * 0.0008, 0.4);
    }
    trimLibraryTerrainTriangle(retained, colors, cover);
  }
  const land = triangles(retained),
    lid = triangles(cover.positions);
  const includes = (faces, p) =>
    faces.some(([a, b, c]) =>
      [area(a, b, p), area(b, c, p), area(c, a, p)].every((v) => v <= 1e-7),
    );
  for (const [x, z] of [
    [0, 0],
    [-22, -15],
    [5, 19],
    [-50, 8],
    [50, 8],
  ]) {
    assert.equal(includes(land, world(x, z)), false);
    assert.equal(includes(lid, world(x, z)), true);
  }
  for (const [x, z] of [
    [-60, -3],
    [-35, -16],
    [12, -30],
    [0, 34],
    [60, 17],
  ]) {
    assert.equal(includes(land, world(x, z)), true);
    assert.equal(includes(lid, world(x, z)), false);
  }
  assert.ok(
    Math.abs(
      [...land, ...lid].reduce((sum, [a, b, c]) => sum - area(a, b, c) / 2, 0) -
        180 * 140,
    ) < 1e-6,
  );
  for (const [vertices, tints] of [
    [retained, colors],
    [cover.positions, cover.colors],
  ]) {
    for (let i = 0; i < vertices.length; i += 3) {
      assert.ok(
        Math.abs(vertices[i + 1] - grade(vertices[i], vertices[i + 2])) < 1e-6,
      );
      assert.ok(Math.abs(tints[i] - vertices[i] * 0.0007) < 1e-7);
    }
  }
});
