import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { cityModule } from './helpers/city-modules.mjs';

const { galleryBlocked, plazaWorld } = await import(cityModule('gallery-site'));
const { makeVisitors } = await import(cityModule('gallery-crowd'));

void test('winter visitors keep the plaza entrance clear and follow independent terrain samples', () => {
  const group = makeVisitors();
  const { visitors, updateNight } = group.userData;
  assert.ok(visitors.length >= 47 && visitors.length <= 57);
  for (const [index, { position }] of visitors.entries()) {
    if (index < 27) {
      assert.ok(position.length() >= 7.8 && position.length() <= 16);
      assert.ok(Math.abs(position.x) >= 3);
      if (position.z < 0) assert.ok(Math.abs(position.x) <= 11);
    }
    assert.equal(
      galleryBlocked(...plazaWorld(position.x, position.z), 0.18, true, true),
      false,
    );
    for (const other of visitors.slice(0, index))
      assert.ok(
        Math.hypot(
          position.x - other.position.x,
          position.z - other.position.z,
        ) > 0.6,
      );
    position.y = (index - 10) * 0.02;
  }
  updateNight(1, 0.2);
  assert.ok(group.children.length <= 7);
  const matrix = new T.Matrix4();
  const placements = new Set();
  for (const mesh of group.children) {
    assert.ok(mesh.isInstancedMesh);
    assert.ok(mesh.geometry.attributes.position.array.every(Number.isFinite));
    const revision = mesh.instanceMatrix.version;
    updateNight(0, 0.2);
    assert.equal(mesh.instanceMatrix.version, revision);
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, matrix);
      const p = new T.Vector3().setFromMatrixPosition(matrix);
      const visitor = visitors.find((v) => v.position.distanceTo(p) < 1e-4);
      assert.ok(visitor);
      if (!mesh.material.transparent) placements.add(visitor);
    }
    mesh.dispose();
    mesh.geometry.dispose();
    mesh.material.dispose();
  }
  assert.equal(placements.size, visitors.length);
});

void test('three walking pairs turn smoothly, pause facing the tree, and follow the sloped paving', () => {
  const group = makeVisitors(true);
  const { visitors, updateNight, setFloor } = group.userData;
  const walking = group.getObjectByName('Plaza visitors / stroll');
  const triangles = group.children.reduce(
    (sum, m) => sum + (m.count * m.geometry.index.count) / 3,
    0,
  );
  assert.ok(triangles < 145000);
  assert.equal(walking.count, 6);
  const pairs = visitors.slice(-walking.count);
  const { gait, admire } = walking.geometry.attributes;
  const floor = (x, z) => -0.006 * x - 0.023 * z;
  const last = pairs.map((v) => v.position.clone());
  const initial = pairs.map((v) => v.position.clone());
  const stopped = new Set(),
    stepping = new Set();
  setFloor(floor);
  for (let i = 0; i <= 680; i++) {
    updateNight(0.7, i / 10);
    pairs.forEach(({ position }, index) => {
      const { x, y, z } = position;
      assert.ok(x >= -13 && x <= 12 && z >= 12 && z <= 20);
      assert.equal(y, floor(x, z));
      assert.equal(
        galleryBlocked(...plazaWorld(x, z), 0.31, true, true),
        false,
      );
      if (i) assert.ok(last[index].distanceTo(position) < 0.106);
      if (admire.getX(index) > 0.99) {
        stopped.add(index);
        assert.ok(last[index].distanceTo(position) < 1e-6);
        assert.ok(
          Math.abs(gait.getY(index)) + Math.abs(gait.getW(index)) < 1e-6,
        );
      }
      if (gait.getY(index) > 0.08) stepping.add(index);
      last[index].copy(position);
    });
  }
  assert.equal(stopped.size, 6);
  assert.equal(stepping.size, 6);
  for (const [i, v] of pairs.entries())
    assert.ok(
      Math.hypot(v.position.x - initial[i].x, v.position.z - initial[i].z) <
        1e-6,
    );
  for (const mesh of group.children) {
    mesh.dispose();
    mesh.geometry.dispose();
    mesh.material.dispose();
  }
});

void test('market shoppers stand clear of concessions and leave the walk to the seawall open', async () => {
  const { makeHarbourMarket } = await import(cityModule('harbour-market'));
  const market = makeHarbourMarket({
    renderer: { domElement: { height: 800 }, shadowMap: {} },
    snowCover: { night: { value: 1 }, watch() {} },
  });
  const camera = new T.PerspectiveCamera();
  camera.position.copy(market.group.position);
  market.update(camera);
  const origin = market.group.position;
  assert.ok(market.blocked(origin.x + 12.5, origin.z + 10.6, 0.1));
  assert.ok(market.blocked(origin.x - 8, origin.z - 11.4, 0.1));
  assert.equal(market.blocked(origin.x, origin.z, 0.4), false);
  assert.equal(market.group.children.length, 2);
  camera.position.y += 200;
  for (let frame = 0; frame < 10; frame++) market.update(camera);
  assert.equal(market.group.children.length, 2);
  assert.equal(market.blocked(origin.x + 12.5, origin.z + 10.6, 0.1), false);
  camera.position.copy(origin);
  for (let frame = 0; frame < 128; frame++) {
    market.update(camera);
    if (market.group.getObjectByName('Harbour market shoppers')) break;
  }

  const group = makeVisitors('market');
  assert.equal(group.name, 'Harbour market shoppers');
  const staged = market.group.getObjectByName(group.name);
  assert.deepEqual(
    staged.children.map((mesh) => [mesh.name, mesh.count]),
    group.children.map((mesh) => [mesh.name, mesh.count]),
  );
  for (const [index, mesh] of staged.children.entries()) {
    const other = group.children[index].geometry;
    assert.deepEqual(mesh.geometry.index.array, other.index.array);
    for (const [key, attribute] of Object.entries(mesh.geometry.attributes))
      assert.deepEqual(attribute.array, other.attributes[key].array);
  }
  const { visitors, setFloor, updateNight } = group.userData;
  assert.ok(visitors.length >= 25 && visitors.length <= 32);
  const floor = (x, z) => -0.003 * x + 0.01 * z;
  setFloor(floor);
  updateNight(1, 3);
  for (const [i, { position }] of visitors.entries()) {
    const { x, y, z } = position;
    assert.equal(y, floor(x, z));
    assert.equal(market.blocked(origin.x + x, origin.z + z, 0.42), false);
    for (const other of visitors.slice(0, i))
      assert.ok(Math.hypot(x - other.position.x, z - other.position.z) > 0.69);
  }
  assert.ok(group.children.length <= 6);
  const matrix = new T.Matrix4();
  for (const mesh of group.children) {
    assert.ok(mesh.isInstancedMesh && mesh.count > 0);
    mesh.geometry.computeBoundingBox();
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, matrix);
      const bounds = mesh.geometry.boundingBox.clone().applyMatrix4(matrix);
      assert.ok(bounds.max.x < -1.6 || bounds.min.x > 1.6);
      const p = new T.Vector3().setFromMatrixPosition(matrix);
      assert.ok(Math.abs(p.y - floor(p.x, p.z)) < 1e-6);
    }
    mesh.dispose();
    mesh.geometry.dispose();
    mesh.material.dispose();
  }
  market.dispose();
});
