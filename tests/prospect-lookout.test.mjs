import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { cityModule } from './helpers/city-modules.mjs';
import { cityElevation } from './helpers/city-elevation.mjs';
const { project } = await import(cityModule('geo'));
const { prospectBluff } = await import(cityModule('prospect-bluff'));
const { addProspectLookout, PROSPECT_SITES, prospectTreeClearance } =
  await import(cityModule('prospect-lookout'));
const { walkableGroundMeshes, GroundSurfaceIndex } = await import(
  cityModule('ground-surface')
);
const { StanleyParkObstacleIndex } = await import(
  cityModule('stanley-park-obstacles')
);

test('local contour grades distinguish the top, upper cliff, Seawall and the foot of Prospect Point Light', () => {
  const at = (coord) => cityElevation(...project(coord));
  assert.ok(at(PROSPECT_SITES.lookout) > 64 && at(PROSPECT_SITES.lookout) < 66);
  assert.ok(at([-123.1423388, 49.3136423]) > 63);
  assert.ok(at([-123.14233, 49.31372]) < 58);
  assert.ok(at(PROSPECT_SITES.light) > 2 && at(PROSPECT_SITES.light) < 4);
  assert.ok(at([-123.1415654, 49.3140466]) < 3);
  // This bend previously rendered at 13.4 m on the cliff despite the survey
  // showing 2–4 m of shore. A path should share the prepared road surface.
  const bend = project([-123.1417808, 49.3139945]);
  const geometry = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(bend[0], 13.4, bend[1]),
    new THREE.Vector3(bend[0] + 1, 13.4, bend[1]),
    new THREE.Vector3(bend[0], 13.4, bend[1] + 1),
  ]);
  prospectBluff.alignShorePath(1224865633, geometry);
  assert.ok(
    Math.abs(
      geometry.getAttribute('position').getY(0) -
        (prospectBluff.shoreGrade(...bend, 12.5) + 1.08),
    ) < 0.01,
  );
  assert.ok(geometry.getAttribute('position').getY(0) < 4);
  const bridge = project([-123.1403, 49.3137]);
  assert.equal(prospectBluff.height(...bridge, 38.57), 38.57);
  const untouched = [0, 1, 0, 0, 4, 12, 5, 3, 0],
    colors = untouched.map(() => 0.2);
  const copy = untouched.slice();
  prospectBluff.refineLast(untouched, colors);
  assert.deepEqual(untouched, copy);
});

test('upper deck is a walkable upward-facing floor with an open approach, railings and a separate solid shore workroom', () => {
  const e = {
    terrain: new THREE.Group(),
    data: {},
    elevation: cityElevation,
    uniforms: { time: { value: 0 } },
  };
  addProspectLookout(e);
  const floors = walkableGroundMeshes(e.terrain);
  assert.equal(floors.length, 1);
  const index = new GroundSurfaceIndex(floors),
    obstacles = new StanleyParkObstacleIndex(e.data.stanleyParkObstacles);
  for (const coord of [
    [-123.142529, 49.31338],
    [-123.14249, 49.31345],
    [-123.14244, 49.3135],
    PROSPECT_SITES.lookout,
  ]) {
    const [x, z] = project(coord);
    const base = cityElevation(x, z),
      floor = index.sample(x, z, base + 1.25);
    assert.ok(floor > 65 && floor < 68, `${coord} floor ${floor}`);
    const ray = new THREE.Raycaster(
      new THREE.Vector3(x, floor + 2, z),
      new THREE.Vector3(0, -1, 0),
    );
    assert.ok(ray.intersectObject(floors[0])[0]?.point.y >= floor - 0.005);
    assert.equal(
      obstacles.blocked(x, z, () => floor, 1.7),
      false,
    );
  }
  const rail = project([-123.1423388, 49.3136423]);
  assert.ok(obstacles.blocked(...rail, () => 66, 1.7));
  assert.equal(
    obstacles.blocked(...rail, () => 2, 1.7),
    false,
  );
  assert.ok(
    obstacles.blocked(...project(PROSPECT_SITES.light), () => 3.5, 1.7),
  );
  assert.equal(
    obstacles.blocked(...project([-123.1414091, 49.3140568]), () => 3, 1.7),
    false,
  );
  assert.ok(prospectTreeClearance(...project(PROSPECT_SITES.lookout), 5));
  const origin = project(PROSPECT_SITES.lookout);
  assert.ok(
    prospectTreeClearance(origin[0] + 22, origin[1] + 3, 7),
    'tower-facing crown',
  );
  assert.equal(
    prospectTreeClearance(origin[0] + 85, origin[1] - 27, 5),
    false,
    'lower shoreline forest',
  );
  assert.equal(
    prospectTreeClearance(...project([-123.145, 49.313]), 10),
    false,
  );
  let n = 0,
    tris = 0;
  e.terrain.traverse((o) => {
    if (o.isMesh) {
      n++;
      tris +=
        (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3;
    }
  });
  assert.ok(n <= 4 && tris < 3500, `${n} meshes, ${tris} triangles`);
});
