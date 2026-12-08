import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { cityModule } from './helpers/city-modules.mjs';

const { addBrocktonLighthouse } = await import(
  cityModule('brockton-lighthouse')
);
const { project } = await import(cityModule('geo'));
const { StanleyParkObstacleIndex, parkRailObstacle } = await import(
  cityModule('stanley-park-obstacles')
);
const centre = project([-123.1169953, 49.3008938]);

function fixture() {
  const e = {
    roads: new THREE.Group(),
    terrain: new THREE.Group(),
    landmarks: new THREE.Group(),
    data: {},
    elevation: () => 2,
    geometry: (v) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
      g.computeVertexNormals();
      return g;
    },
  };
  addBrocktonLighthouse(e);
  e.terrain.updateMatrixWorld(true);
  e.landmarks.updateMatrixWorld(true);
  return e;
}

test('Brockton connects both mapped Seawall approaches under an open stone arch', () => {
  const e = fixture(),
    tower = e.landmarks.children[0],
    ground = e.terrain.children[0];
  const index = new StanleyParkObstacleIndex(e.data.stanleyParkObstacles);
  const [west, turn, east] = [
    [-123.1170213, 49.3008966],
    [-123.1169952, 49.3008935],
    [-123.1169641, 49.3008853],
  ].map(project);
  const floorRay = new THREE.Raycaster(undefined, new THREE.Vector3(0, -1, 0));
  for (const [from, to] of [
    [west, turn],
    [turn, east],
  ])
    for (let n = 0; n <= 20; n++) {
      const t = n / 20,
        x = from[0] * (1 - t) + to[0] * t,
        z = from[1] * (1 - t) + to[1] * t;
      floorRay.ray.origin.set(x, 9, z);
      const hit = floorRay.intersectObject(ground)[0];
      assert.ok(hit && Math.abs(hit.point.y - 3.545) < 0.001);
      assert.equal(
        index.blocked(x, z, () => hit.point.y, 1.68),
        false,
      );
    }
  // Looking down the path at eye level must see daylight through both portals.
  for (const side of [-1, 1]) {
    const origin = tower.localToWorld(new THREE.Vector3(0, 1.68, side * 3.5));
    const direction = new THREE.Vector3(0, 0, -side).applyQuaternion(
      tower.quaternion,
    );
    assert.deepEqual(
      new THREE.Raycaster(origin, direction, 0, 7).intersectObject(tower),
      [],
    );
  }
  const pier = tower.localToWorld(new THREE.Vector3(2.18, 0, 1.93));
  assert.equal(
    index.blocked(pier.x, pier.z, () => 3.545, 1.68),
    true,
  );
  // Each air/sea view has one batched tower and a separate floor, no texture fetches.
  assert.equal(tower.children.length, 1);
  const mesh = tower.children[0];
  assert.equal(mesh.material.map, null);
  assert.ok(mesh.geometry.index.count / 3 < 4000);
  const towardsRoof = new THREE.Raycaster(
    new THREE.Vector3(centre[0], 30, centre[1]),
    new THREE.Vector3(0, -1, 0),
  );
  assert.ok(towardsRoof.intersectObject(mesh)[0].point.y > 15);
});

test('a railing on the bluff does not obstruct the lower Seawall in the same XZ column', () => {
  const index = new StanleyParkObstacleIndex([
    parkRailObstacle([-2, 0], [2, 0], 0.24, 59.8, 61.2),
  ]);
  assert.equal(
    index.blocked(0.1, 0, () => 2.1, 1.7),
    false,
  );
  assert.equal(
    index.blocked(0.1, 0, () => 60.0, 1.7),
    true,
  );
  assert.equal(
    index.blocked(0.1, 0.55, () => 60.0, 1.7),
    false,
  );
  assert.equal(
    index.blocked(1000, 1000, () => assert.fail('off-site ground query'), 1.7),
    false,
  );
});

test('the pier-to-tide rock apron replaces only local shore triangles, including an indexed, partly split source', async () => {
  const { addBrocktonForeshore } = await import(
    cityModule('brockton-foreshore')
  );
  const { unproject } = await import(cityModule('geo'));
  const [cx, cz] = centre,
    e = fixture();
  e.terrain.clear();
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(110, 110).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial(),
  );
  ground.position.set(cx, 2, cz);
  ground.userData.walkSurface = true;
  e.terrain.add(ground);
  const pts = new Float32Array([
    cx,
    2,
    cz - 8,
    cx + 6,
    2,
    cz - 8,
    cx,
    2,
    cz - 13,
    cx + 230,
    2,
    cz,
    cx + 230,
    2,
    cz + 5,
    cx + 235,
    2,
    cz,
  ]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pts, 3));
  g.setIndex([0, 1, 2, 5, 4, 3, 5, 3, 4]);
  const old = new THREE.Mesh(g, new THREE.MeshBasicMaterial());
  old.userData.groundShoreKind = 'seawall';
  e.terrain.add(old);
  e.data.beachCoast = {
    shoreline: {
      features: [
        {
          geometry: {
            type: 'LineString',
            coordinates: [
              unproject(cx - 8, cz - 12),
              unproject(cx + 8, cz - 12),
            ],
          },
        },
      ],
    },
  };
  addBrocktonForeshore(e, [
    new THREE.Vector3(cx - 8, 3.5, cz),
    new THREE.Vector3(cx + 8, 3.5, cz),
  ]);
  assert.deepEqual(Array.from(old.geometry.index.array), [5, 4, 3, 5, 3, 4]);
  const apron = e.terrain.children.at(-1);
  assert.equal(apron.userData.walkSurface, true);
  apron.geometry.computeBoundingBox();
  assert.ok(apron.geometry.boundingBox.min.y < 0.1);
  assert.ok(apron.geometry.boundingBox.max.y >= 3.5);
  assert.ok(
    Array.from(apron.geometry.attributes.position.array).every(Number.isFinite),
  );
  const view = new THREE.Raycaster(
    new THREE.Vector3(cx, 12, cz - 5),
    new THREE.Vector3(0, -1, 0),
  );
  const rockHeight = view.intersectObject(apron)[0]?.point.y;
  assert.ok(rockHeight >= 2.035 && rockHeight < 2.13);
});
