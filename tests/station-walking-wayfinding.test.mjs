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
      for (const flight of owner.geometryData.connections.filter(c => c.type === 'stairs')) {
        const sides = [-1, 1].map(side => owner.collisionObstacles.find(
          p => p.id === `${flight.id}-handrail-0-${side}`,
        ));
        assert(sides.every(Boolean));
        const [left, right] = sides;
        const clear = Math.hypot(left.position[0] - right.position[0],
          left.position[2] - right.position[2]) - (left.size[0] + right.size[0]) / 2;
        assert(clear > 2.20 && clear <= flight.width,
          `${flight.id}: ${clear} m between inner rail faces on a ${flight.width} m fixed stair`);
      }
      if (id === 'main-street-science-world') {
        const mesh = owner.group.getObjectByName('station-walking-direction-signs');
        const vertices = mesh.geometry.getAttribute('position');
        const flights = owner.geometryData.connections.filter(c => c.type === 'stairs');
        for (const end of flights.flatMap(c => [c.start, c.end])) {
          const anchor = new THREE.Vector3(...end);
          const walkingFaces = signs.filter(s => s.floorArrow && s.point.distanceTo(anchor) < 0.5);
          assert.equal(walkingFaces.length, 2, 'entry and exit both have clearance at each flight end');
          for (const s of walkingFaces) {
            const support = owner.floorAt(s.point.toArray());
            assert(support);
            const faceIndex = signs.slice(0, signs.indexOf(s))
              .reduce((n, prior) => n + (prior.floorArrow ? 10 : 4), 0);
            const soffit = vertices.getY(faceIndex);
            assert(soffit - support.position[1] > 2.2,
              `panel blocks the walking eye above ${support.surfaceId}`);
            assert(Math.abs(vertices.getY(faceIndex + 4) - (s.point.y + 0.035)) < 1e-5,
              'the painted chevron stays on the landing');
          }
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
      if (id === 'burrard') {
        const bank = owner.geometryData.connections.find(c => c.id === 'burrard-main-escalator-bank-2');
        const stair = owner.geometryData.connections.find(c => c.id === 'burrard-street-stairs');
        const halfway = new THREE.Vector3(...bank.start).lerp(new THREE.Vector3(...stair.end), 0.5);
        assert(layouts[0].signs.some(s =>
          s.exit && s.normal.x > 0.9 && s.onward.x < -0.9 && s.point.distanceTo(halfway) < 1.5),
        'the landing faces a street exit confirmation before the mall passage');
      }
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

test('Main east stairs stay between operating tracks and only cross the guideway at street level', async () => {
  const { SKYTRAIN_WORLD_STOCK } = await import(cityModule('skytrain-world-exterior'));
  const id = 'main-street-science-world';
  const data = adaptSkyTrainStationFrame(
    JSON.parse(readFileSync('public/models/skytrain-stations/' + id + '.json')), routes);
  const owner = new SkyTrainStationOwner(data, cityElevation, 'balanced', true, () => 6.05);
  try {
    const geometry = owner.geometryData;
    const flights = geometry.connections.filter(c => c.id.includes('east-public-stairs-flight-'));
    assert.equal(flights.length, 3);
    assert(flights.every(c => c.width >= 2.4 && c.treads.length >= 12));
    const surfaces = [
      ...geometry.floors.filter(f => f.id !== 'main-expo'),
      ...flights.flatMap(c => c.treads),
    ];
    const lowerTracks = new Set();
    const margin = SKYTRAIN_WORLD_STOCK.expo.width / 2 + 0.22;
    for (const rail of geometry.platforms) {
      const [trackX, railY] = rail.position;
      for (const floor of surfaces) {
        const xs = floor.vertices.map(p => p[0]), ys = floor.vertices.map(p => p[1]);
        if (Math.min(...xs) > trackX + margin || Math.max(...xs) < trackX - margin) continue;
        // Testing the maximum over the whole incident slab is conservative
        // for a sloping triangle that only partly enters a train envelope.
        const highest = Math.max(...ys);
        assert(highest + 2.4 < railY, `${rail.direction}: ${floor.id} enters train headroom`);
        if (floor.id.endsWith('east-ground-passage-floor')) lowerTracks.add(rail.direction);
      }
    }
    assert(lowerTracks.has('westbound'), 'the real street approach passes below the west guideway');
    const canopy = geometry.parts.find(p => p.id === 'main-east-lobby-canopy');
    const foyer = geometry.floors.find(f => f.id.endsWith('east-stair-foyer'));
    assert(canopy && canopy.position[1] - canopy.size[1] / 2 - foyer.vertices[0][1] > 3.9);
    const signs = stationWalkingSigns(owner.streetAccess).signs;
    const stairHead = signs.find(s => s.exit && s.arrow === '↑' &&
      s.normal.z < -0.99 && s.point.y > 7.99 && s.boardHeight !== undefined);
    assert(stairHead, 'downhill riders must see a sign at the actual stair head');
    const angleFromFiveMetres = Math.atan2(stairHead.boardHeight - 1.65, 5);
    assert(angleFromFiveMetres < THREE.MathUtils.degToRad(15),
      'the sign stays in front of an approaching passenger looking level');
  } finally {
    owner.dispose();
  }
});
