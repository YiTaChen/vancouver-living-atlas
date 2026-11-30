import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { cityModule } from './helpers/city-modules.mjs';
import { cityElevation } from './helpers/city-elevation.mjs';
import { createStationSignCanvas } from './helpers/station-sign-canvas.mjs';

const { SkyTrainStationOwner } = await import(cityModule('skytrain-stations'));
const { adaptSkyTrainStationFrame } = await import(
  cityModule('skytrain-ride-path')
);
const { stationWalkingSigns } = await import(
  cityModule('skytrain-walking-signs')
);
const routes = JSON.parse(readFileSync('public/models/skytrain-routes.json'));

for (const [id, street, exitZ] of [
  ['main-street-science-world', 'Terminal Avenue', 1],
  ['vancouver-city-centre', 'Granville / W Georgia', -1],
]) {
  test(`${id}: named walking signs lead away from both trains toward the real street passage`, () => {
    const data = adaptSkyTrainStationFrame(
      JSON.parse(readFileSync(`public/models/skytrain-stations/${id}.json`)),
      routes,
    );
    globalThis.document = { createElement: createStationSignCanvas };
    let owner;
    try {
      owner = new SkyTrainStationOwner(data, cityElevation, 'balanced', true);
      assert(!owner.group.getObjectByName('station-walking-direction-signs'));
      owner.showPassengerSigns(true);
    } finally {
      delete globalThis.document;
    }
    try {
      const { signs, street: label } = stationWalkingSigns(owner.streetAccess);
      assert(label.includes(street));
      assert(owner.group.getObjectByName('station-walking-direction-signs'));
      assert(
        !owner.group.children.some((mesh) =>
          mesh.name.includes('EXIT / SORTIE'),
        ),
      );
      for (const platform of owner.geometryData.platforms) {
        for (const door of owner.boardingDoors(
          platform.line,
          platform.direction,
        )) {
          const p = new THREE.Vector3(...door.waiting.position);
          const eye = p.clone().add(new THREE.Vector3(0, 1.65, 0));
          const across = new THREE.Vector3(-Math.sign(p.x), 0, 0);
          const sign = signs.find((s) => {
            const dv = s.point
              .clone()
              .add(new THREE.Vector3(0, 2.1, 0))
              .sub(eye);
            return (
              s.exit &&
              !s.floorArrow &&
              s.normal.dot(across) < -0.99 &&
              dv.length() < 4 &&
              dv.normalize().dot(across) > 0.94
            );
          });
          assert(
            sign,
            `${id}: no face readable across the island at ${p.toArray()}`,
          );
          assert(
            sign.onward.z * exitZ > 0.99,
            'arrow points toward the physical platform access end',
          );
          assert.equal(sign.arrow, across.x * exitZ > 0 ? '→' : '←');
        }
      }
      const route = owner.streetRoutes()[0],
        entry = owner.streetEntrances()[0];
      const outward = new THREE.Vector3(...entry.localDirection).negate();
      const threshold = owner.toLocal(entry.threshold);
      assert(
        signs.some(
          (s) =>
            s.exit &&
            s.floorArrow &&
            s.point.distanceTo(new THREE.Vector3(...threshold)) < 1.1 &&
            s.onward.dot(outward) > 0.99,
        ),
      );
      // Every perpendicular change of heading has a face for both approaching directions.
      const path = route.points.map((p) => new THREE.Vector3(...p));
      for (let i = 1; i < path.length - 1; i++) {
        const p = path[i],
          inc = p
            .clone()
            .sub(path[i - 1])
            .setY(0),
          out = path[i + 1].clone().sub(p).setY(0);
        if (inc.length() < 0.4 || out.length() < 0.4) continue;
        inc.normalize();
        out.normalize();
        if (Math.abs(inc.dot(out)) > 0.65) continue;
        for (const exit of [false, true]) {
          const direction = exit ? inc.clone().negate() : out;
          // Collinear slab overlaps can remove waypoints that only exist
          // for connecting floors; physical turns still share the same X/Z.
          const boards = signs.filter(
            (s) => s.exit === exit && s.floorArrow && s.point.distanceTo(p) < 1,
          );
          assert(boards.length, `missing turn at ${p.toArray()}`);
          assert(
            boards.some((s) => Math.abs(s.onward.dot(direction)) > 0.98),
            `misoriented turn at ${p.toArray()}`,
          );
        }
      }
      assert.equal(
        owner.group.getObjectByName('station-walking-direction-signs').userData
          .cameraCollision,
        false,
      );
    } finally {
      owner.dispose();
    }
  });
}

test('approach signage follows the authored station landings and releases its GPU atlas on departure', async () => {
  const { concourseSignLayouts } = await import(cityModule('skytrain-concourse-signs'));
  for (const [id, streets] of Object.entries({
    waterfront: ['Howe Street', 'Granville Street'],
    burrard: ['Burrard / Dunsmuir'],
    granville: ['Dunsmuir Street'],
    'stadium-chinatown': ['Beatty Street'],
    'yaletown-roundhouse': ['Davie / Mainland'],
  })) {
    const data = JSON.parse(readFileSync('public/models/skytrain-stations/' + id + '.json'));
    const owner = new SkyTrainStationOwner(adaptSkyTrainStationFrame(data, routes), cityElevation, 'balanced', true);
    try {
      const layouts = concourseSignLayouts(owner.geometryData);
      assert.deepEqual(layouts.map(l => l.street), streets);
      for (const layout of layouts) {
        assert(layout.signs.some(s => !s.exit && s.floorArrow));
        assert(layout.signs.some(s => s.exit && !s.floorArrow));
        for (const sign of layout.signs) {
          assert(Math.abs(sign.normal.length() - 1) < 1e-6);
          assert(Math.abs(sign.onward.length() - 1) < 1e-6);
        }
      }
      assert(!owner.group.getObjectByName('station-walking-direction-signs'));
      globalThis.document = { createElement: createStationSignCanvas };
      owner.showPassengerSigns(true);
      const atlases = owner.group.children.filter(item => item.name === 'station-walking-direction-signs');
      assert.equal(atlases.length, streets.length);
      let released = 0;
      for (const {material} of atlases) material.map.addEventListener('dispose', () => released++);
      owner.showPassengerSigns(true);
      owner.showPassengerSigns(false);
      assert.equal(released, atlases.length);
      assert(!owner.group.getObjectByName('station-walking-direction-signs'));
    } finally {
      delete globalThis.document;
      owner.dispose();
    }
  }
});
