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
      if (id === 'main-street-science-world') {
        // At the outer edge of the upper gallery, the immediate turn board
        // was already beside the rider. Both edges must still see a left
        // turn face ahead at head height above this same deck.
        for (const x of [-0.8, 2.46]) {
          const eye = new THREE.Vector3(x, 9.65, 63.3);
          assert(signs.some(s => {
            const to = s.point.clone().add(new THREE.Vector3(0, s.boardHeight ?? 2.1, 0)).sub(eye);
            // The 844 x 390 touch HUD covers the first 102 CSS px.
            const upperEdgeAngle = Math.atan2(to.y + 0.27, Math.hypot(to.x, to.z));
            const topPx = 195 * (1 - Math.tan(upperEdgeAngle + 0.197) /
              Math.tan(65 * Math.PI / 360));
            return s.exit && !s.floorArrow && s.arrow === '←' &&
              s.normal.z < -0.99 && to.z > 3 && to.length() < 8 &&
              Math.abs(Math.atan2(to.x, to.z)) < 0.38 && topPx > 102;
          }), 'upper gallery lacks a readable far-side turn board');
        }
      }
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
    waterfront: ['Howe Street', 'Granville Street', 'Cordova Street'],
    burrard: ['Burrard / Dunsmuir'],
    granville: ['Dunsmuir Street', 'Granville Street'],
    'stadium-chinatown': ['Beatty Street'],
    'yaletown-roundhouse': ['Davie / Mainland'],
  })) {
    const data = JSON.parse(readFileSync('public/models/skytrain-stations/' + id + '.json'));
    const owner = new SkyTrainStationOwner(adaptSkyTrainStationFrame(data, routes), cityElevation, 'balanced', true);
    try {
      const layouts = concourseSignLayouts(owner.geometryData);
      assert.deepEqual(layouts.map(l => l.street), streets);
      if (id === 'waterfront') {
        const [, south, north] = layouts;
        for (const [layout, signOfDirection] of [[south, 1], [north, -1]]) {
          const boardingFaces = layout.signs.filter(s => s.exit && !s.floorArrow);
          assert(boardingFaces.length >= 2);
          assert(boardingFaces.every(s => s.onward.x * signOfDirection > 0.5));
        }
        const gate = new THREE.Vector3(48, 0.2, 85.3);
        assert(north.signs.some(s => s.exit && s.floorArrow &&
          s.point.distanceTo(gate) < 2 && s.onward.x < -0.9),
        'north hall gate opening must lead onto the Cordova passage');
        for (const sign of north.signs.filter(s => s.floorArrow)) {
          const support = owner.floorAt(sign.point.toArray());
          assert(support, 'street arrow must sit inside the walking corridor');
          assert(Math.abs(sign.point.y - support.position[1]) < 0.02,
            'street arrow must follow the actual passage slope');
        }
      }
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
