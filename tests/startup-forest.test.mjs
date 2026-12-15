import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { cityModule } from './helpers/city-modules.mjs';

const { StartupForest } = await import(cityModule('startup-forest'));

await test('a visible cell gets lit trees and shares its textured pool with the city', (t) => {
  const loads = [];
  t.mock.method(THREE.ImageLoader.prototype, 'load', (path, ok) => {
    loads.push({ path, ok });
    return {};
  });
  const city = {
    settings: { trees: true, quality: 'high' },
    camera: new THREE.PerspectiveCamera(),
    vegetation: new THREE.Group(),
    renderer: { shadowMap: {}, capabilities: { getMaxAnisotropy: () => 4 } },
    extraTextures: new Set(),
    data: {},
    elevation: () =>
      assert.fail('regional trees must not require city elevation'),
  };
  const scene = new THREE.Scene(),
    camera = new THREE.PerspectiveCamera();
  camera.position.set(-1215, 15, -612);
  const forest = new StartupForest(city, scene, () => {});
  const packet = new ArrayBuffer(24),
    view = new DataView(packet);
  view.setFloat32(0, -1210, true);
  view.setFloat32(4, 8, true);
  view.setFloat32(8, -610, true);
  view.setFloat32(12, -16, true);
  view.setFloat64(16, -13210.123456789, true);
  const cell = forest.create(packet, 1, -1200, -600);
  const tree = cell.trees[0];
  assert.equal(tree.conifer, true);
  assert.equal(tree.seed, -13210.123456789);
  assert.equal(tree.slots[0].mesh.material.isMeshStandardMaterial, true);
  assert.equal(tree.slots[0].mesh.castShadow, true);
  forest.show([cell]);
  forest.update(camera);
  const detail = city.detailedTrees;
  assert.equal(loads.length, 2);
  assert.equal(detail.detailReady, false);
  assert.equal(detail.trees.length, 0, 'city gameplay cannot see local trees');
  assert.equal(detail.hidden.size, 0, 'far instances cover pending textures');
  for (const request of loads) request.ok({ width: 256, height: 256 });
  for (let i = 0; i < 6; i++) forest.update(camera);
  assert.equal(detail.detailReady, true);
  const near = detail.pools.find((p) => p.count);
  assert.ok(near.foliage.material.map && near.trunk.material.map);
  assert.ok(detail.hidden.has(tree));
  assert.equal(detail.group.parent.parent, scene);

  const full = { ...tree, slots: undefined };
  city.elevation = () => tree.y;
  detail.installCity([full]);
  detail.update(true);
  assert.ok(
    detail.hidden.has(tree),
    'background preparation cannot steal the preview camera',
  );
  camera.position.y = 500;
  forest.update(camera);
  assert.equal(detail.hidden.size, 0);
  camera.position.y = 15;
  forest.update(camera);
  assert.ok(detail.hidden.has(tree));
  city.camera.position.copy(camera.position);
  forest.show([]);
  assert.equal(detail.hidden.size, 0);
  const restored = new THREE.Matrix4();
  tree.slots[0].mesh.getMatrixAt(0, restored);
  assert.equal(restored.elements[12], tree.x);
  assert.equal(restored.elements[13], tree.y);
  assert.equal(restored.elements[14], tree.z);
  forest.release(cell);
  forest.dispose();
  assert.equal(detail.group.parent, city.vegetation);
  assert.equal(
    detail.pools.find((p) => p.count),
    near,
  );
  assert.ok(detail.hidden.has(full));
  assert.ok(!detail.hidden.has(tree));
  assert.equal(loads.length, 2, 'handoff requires no second texture request');
  detail.dispose();
  for (const texture of city.extraTextures) texture.dispose();
});
