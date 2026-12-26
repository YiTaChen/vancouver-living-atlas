import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import * as THREE from 'three';
import { cityModule } from './helpers/city-modules.mjs';
import { cityElevation } from './helpers/city-elevation.mjs';
import { createStationSignCanvas } from './helpers/station-sign-canvas.mjs';

const { buildPassageFinishes } = await import(
  cityModule('skytrain-passage-finishes')
);
const { adaptSkyTrainStationFrame } = await import(
  cityModule('skytrain-ride-path')
);
const { SkyTrainStationOwner } = await import(cityModule('skytrain-stations'));
const { makeStationStreetAccess } = await import(
  cityModule('skytrain-street-access')
);
const routes = JSON.parse(readFileSync('public/models/skytrain-routes.json'));
const source = (id) =>
  adaptSkyTrainStationFrame(
    JSON.parse(readFileSync(`public/models/skytrain-stations/${id}.json`)),
    routes,
  );
const occupied = (id) =>
  makeStationStreetAccess(source(id), cityElevation).geometry;
const plane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1e7);
const meshName = 'station-passage-finishes';

function clearBox(geometry, bounds, label, transform = (p) => p) {
  const points = geometry.attributes.position;
  const face = new THREE.Triangle();
  const indices = geometry.index.array;
  for (let i = 0; i < indices.length; i += 3) {
    transform(face.a.fromBufferAttribute(points, indices[i]));
    transform(face.b.fromBufferAttribute(points, indices[i + 1]));
    transform(face.c.fromBufferAttribute(points, indices[i + 2]));
    if (bounds.intersectsTriangle(face))
      assert.fail(`${label}, triangle ${i / 3}`);
  }
}

for (const id of [
  'granville',
  'burrard',
  'waterfront',
  'stadium-chinatown',
  'yaletown-roundhouse',
  'vancouver-city-centre',
  'main-street-science-world',
]) {
  test(`${id} has one finite, clipped batch with unobstructed stair lanes`, () => {
    const data = occupied(id);
    const mesh = buildPassageFinishes(data, plane);
    assert.equal(mesh.name, meshName);
    assert.equal(mesh.material.clippingPlanes[0], plane);
    assert.equal(mesh.material.map, null);
    assert.equal(mesh.userData.cameraCollision, false);
    assert.equal(mesh.userData.stationCutawayPlane, plane);
    const g = mesh.geometry;
    assert(!g.groups.length && g.index.array instanceof Uint16Array);
    assert(g.index.count > 0 && g.index.count / 3 < 24000);
    assert(g.attributes.position.array.every(Number.isFinite));
    assert(g.attributes.color.array.every(Number.isFinite));
    assert.equal(g.attributes.position.count, g.attributes.color.count);
    assert(g.index.array.every((i) => i < g.attributes.position.count));
    mesh.material.dispose();
    g.dispose();

    const flights = data.connections.filter((c) =>
      ['escalator', 'stairs'].includes(c.type),
    );
    assert(flights.length);
    for (const c of flights) {
      // Include both neighbouring divider housings when present. Preserve all
      // but 13 cm of the tread at each edge from ankle to overhead height.
      const siblings = flights.filter(
        (f) =>
          f === c ||
          (c.type === 'escalator' && f.id.slice(0, -1) === c.id.slice(0, -1)),
      );
      const detail = buildPassageFinishes(
        { ...data, connections: siblings, parts: [] },
        plane,
      );
      assert(detail, c.id);
      const axis = new THREE.Vector3(...c.end).sub(
        new THREE.Vector3(...c.start),
      );
      const rise = axis.y;
      const length = axis.setY(0).length();
      axis.normalize();
      const across = new THREE.Vector3(axis.z, 0, -axis.x);
      const a = new THREE.Vector3(...c.start);
      const center = new THREE.Vector3();
      for (const v of c.treads[0].vertices) center.add(new THREE.Vector3(...v));
      a.addScaledVector(across, center.multiplyScalar(0.25).sub(a).dot(across));
      const half = c.width / 2 - 0.13;
      const clearance = new THREE.Box3(
        new THREE.Vector3(-half, 0.25, 0),
        new THREE.Vector3(half, 2.25, length),
      );
      clearBox(detail.geometry, clearance, c.id, (p) => {
        p.sub(a);
        const along = p.dot(axis);
        p.set(p.dot(across), p.y - (rise * along) / length, along);
      });
      detail.geometry.dispose();
      detail.material.dispose();
    }
  });
}

test('Main Street canopy frames leave both 3.2 m by 3 m train openings clear', () => {
  const data = occupied('main-street-science-world');
  const deck = data.parts.find((p) => p.id === 'floor-main-expo');
  const mesh = buildPassageFinishes(
    { ...data, connections: [], parts: [deck] },
    plane,
  );
  assert(
    mesh.geometry.boundingBox.min.x < -7 && mesh.geometry.boundingBox.max.x > 7,
  );
  for (const platform of data.platforms) {
    const [x, , z] = platform.position;
    const y = platform.floorHeight;
    clearBox(
      mesh.geometry,
      new THREE.Box3(
        new THREE.Vector3(x - 1.6, y - 0.2, z - 60),
        new THREE.Vector3(x + 1.6, y + 3, z + 60),
      ),
      platform.id,
    );
  }
  mesh.geometry.dispose();
  mesh.material.dispose();
});

test('Both legacy islands have twin bench supports contacting their deck', () => {
  for (const id of ['main-street-science-world', 'vancouver-city-centre']) {
    const data = occupied(id);
    const benches = data.parts.filter((p) => /-bench-\d+$/.test(p.id));
    assert(benches.length);
    const mesh = buildPassageFinishes(data, plane);
    const v = mesh.geometry.attributes.position;
    for (const seat of benches) {
      const [x, , z] = seat.position;
      for (const sign of [-1, 1]) {
        const near = z + sign * seat.size[2] * 0.33;
        let touched = false;
        for (let i = 0; i < v.count; i++) {
          if (
            Math.abs(v.getX(i) - x) < 0.3 &&
            Math.abs(v.getZ(i) - near) < 0.16 &&
            Math.abs(v.getY(i) - data.platforms[0].floorHeight) < 0.01
          )
            touched = true;
        }
        assert(touched, seat.id);
      }
    }
    mesh.geometry.dispose();
    mesh.material.dispose();
  }
});

test('Passenger visibility owns creation, cutaway, disposal and re-entry', () => {
  const data = source('main-street-science-world');
  const canvasDocument = { createElement: createStationSignCanvas };
  globalThis.document = canvasDocument;
  let owner;
  try {
    owner = new SkyTrainStationOwner(data, cityElevation, 'balanced', true);
    const meshes = () =>
      owner.group.children.filter((p) => p.name === meshName);
    const obstacleCount = owner.collisionObstacles.length;
    assert.equal(meshes().length, 0);
    let disposals = 0;
    for (let i = 0; i < 2; i++) {
      owner.showPassengerSigns(true);
      owner.showPassengerSigns(true);
      assert.equal(meshes().length, 1);
      const [mesh] = meshes();
      assert.equal(owner.collisionObstacles.length, obstacleCount);
      const cutaway = mesh.material.clippingPlanes[0];
      owner.setCutaway(8);
      assert(cutaway.constant < 1e7);
      owner.setCutaway(null);
      assert.equal(cutaway.constant, 1e7);
      mesh.geometry.addEventListener('dispose', () => disposals++);
      mesh.material.addEventListener('dispose', () => disposals++);
      if (i === 0) owner.showPassengerSigns(false);
      else owner.dispose();
      assert.equal(meshes().length, 0);
      assert.equal(disposals, 2 * (i + 1));
    }
  } finally {
    delete globalThis.document;
    owner?.dispose();
  }
});

test('Wayfinding backs and hardware attach to a pitched ceiling without obscuring the print', async () => {
  const { buildWalkingSignMesh, stationSignSupports, walkingSignAt } =
    await import(cityModule('skytrain-walking-signs'));
  const angle = 0.08;
  const support = stationSignSupports({
    platforms: [],
    floors: [],
    connections: [],
    parts: [
      {
        role: 'ceiling',
        material: 'glass',
        size: [8, 0.18, 8],
        position: [0, 3.14, 0],
        quaternion: new THREE.Quaternion()
          .setFromAxisAngle(new THREE.Vector3(0, 0, 1), angle)
          .toArray(),
      },
    ],
  });
  const forward = new THREE.Vector3(0, 0, -1);
  const sign = walkingSignAt(new THREE.Vector3(), forward, forward, true);
  const canvasDocument = { createElement: createStationSignCanvas };
  globalThis.document = canvasDocument;
  let bank;
  try {
    bank = buildWalkingSignMesh(
      { line: 'Test', street: 'Exit', signs: [sign] },
      plane,
      support,
    );
    const v = bank.geometry.attributes.position;
    assert(
      Math.abs(v.getY(4) - 0.035) < 1e-6,
      'painted chevron follows its board',
    );
    for (const side of [-1, 1]) {
      const camera = new THREE.Vector3(0, 2.1, side);
      const ray = new THREE.Raycaster(camera, new THREE.Vector3(0, 0, -side));
      const [hit] = ray.intersectObject(bank.mesh);
      assert(Math.abs(hit.point.z - (side === 1 ? 0 : -0.062)) < 1e-5);
      const x = 1.05 * 0.69 * side;
      const y = 3.14 - 0.09 / Math.cos(angle) + x * Math.tan(angle);
      let highest = -Infinity;
      for (let i = 10; i < v.count; i++)
        if (Math.abs(v.getX(i) - x) < 0.06)
          highest = Math.max(highest, v.getY(i));
      assert(Math.abs(highest - y) < 0.02, 'mounting plate touches the roof');
    }
  } finally {
    delete globalThis.document;
    bank?.material.dispose();
    bank?.geometry.dispose();
    bank?.texture.dispose();
  }
});
