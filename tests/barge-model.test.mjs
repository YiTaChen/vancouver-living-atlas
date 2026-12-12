import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { cityModule } from './helpers/city-modules.mjs';

const { createFestivalBarge } = await import(cityModule('bay-barge'));
const { BARGE_LENGTH, BARGE_WIDTH, PAD_X, PAD_Y } = await import(
  cityModule('bay-stage')
);

test('both scows and the centre joint support every show origin at deck height', () => {
  const model = createFestivalBarge();
  try {
    const mesh = model.root.children.find(
      (o) => o.material instanceof THREE.MeshStandardMaterial,
    );
    // Decorative scenery deliberately opts out of gameplay raycasting.
    const surface = new THREE.Mesh(mesh.geometry, mesh.material);
    const size = new THREE.Box3()
      .setFromObject(surface)
      .getSize(new THREE.Vector3());
    assert(Math.abs(size.x - BARGE_LENGTH) < 0.2);
    // The hanging rubber fenders extend a little outside each gunwale.
    assert(size.z >= BARGE_WIDTH && size.z < BARGE_WIDTH + 1);
    for (const x of PAD_X) {
      const probe = new THREE.Raycaster(
        new THREE.Vector3(x, 20, 0),
        new THREE.Vector3(0, -1, 0),
      );
      const hit = probe.intersectObject(surface)[0];
      assert(
        hit && Math.abs(hit.point.y - PAD_Y) < 1e-5,
        'unsupported mark ' + x,
      );
      assert.deepEqual(probe.intersectObject(model.root, true), []);
    }
  } finally {
    model.dispose();
  }
});

test('model stays within three batches and releases materials, buffers and grain exactly once', () => {
  const { root, dispose } = createFestivalBarge();
  const scene = new THREE.Scene();
  scene.add(root);
  const resources = new Set();
  let triangles = 0;
  assert.equal(root.children.length, 3);
  for (const object of root.children) {
    assert(object.userData.appearanceOnly);
    for (const attr of Object.values(object.geometry.attributes))
      assert(attr.array.every(Number.isFinite));
    if (object.isMesh) triangles += object.geometry.index.count / 3;
    resources.add(object.geometry);
    resources.add(object.material);
    if (object.material.map) resources.add(object.material.map);
  }
  assert(triangles < 10000);
  const released = [];
  for (const resource of resources)
    resource.addEventListener('dispose', () => released.push(resource));
  dispose();
  dispose();
  assert.equal(root.parent, null);
  assert.equal(released.length, resources.size);
  assert.deepEqual(new Set(released), resources);
});
