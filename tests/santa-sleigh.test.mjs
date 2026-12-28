import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { cityModule } from './helpers/city-modules.mjs';

const { makeSleigh, makeGift, sleighSteps } = await import(
  cityModule('santa-sleigh')
);

void test('staged sleigh publishes only the complete sculpt with the original vertex and joint order', () => {
  const staged = sleighSteps();
  let count = 0;
  let result = staged.next();
  while (!result.done) {
    assert.equal(result.value, undefined);
    count++;
    result = staged.next();
  }
  assert.ok(count >= 12, 'carriage details and driver are interruptible');
  const cancelled = sleighSteps();
  for (let i = 0; i < count - 1; i++) cancelled.next();
  cancelled.return();
  assert.deepEqual(cancelled.next(), { done: true, value: undefined });

  const actual = result.value;
  const expected = makeSleigh();
  const parts = (model) => {
    const all = [];
    model.group.traverse((node) => {
      if (node.isMesh) all.push(node);
    });
    return all;
  };
  try {
    const reference = parts(expected);
    const built = parts(actual);
    assert.deepEqual(
      built.map((m) => [m.name, m.parent.name]),
      reference.map((m) => [m.name, m.parent.name]),
    );
    built.forEach(({ geometry }, index) => {
      const original = reference[index].geometry;
      assert.deepEqual(geometry.index.array, original.index.array);
      for (const name of ['position', 'normal', 'pigment', 'finish'])
        assert.deepEqual(
          geometry.attributes[name].array,
          original.attributes[name].array,
        );
    });
  } finally {
    actual.dispose();
    expected.dispose();
  }
});

void test('Sleigh rests on the shoes and keeps the reins and lanterns on the team mounts', () => {
  const { group, update, dispose } = makeSleigh();
  update(0, 0, 0, 0);
  const body = group.getObjectByName('Gilded sleigh and driver');
  const g = body.geometry;
  g.computeBoundingBox();
  const { min, max } = g.boundingBox;
  assert.ok(Math.abs(min.y) < 1e-6);
  assert.ok(min.x >= -1.65 && max.x <= 1.65);
  assert.ok(min.z >= -0.79 && max.z <= 0.79);
  const p = g.attributes.position,
    finish = g.attributes.finish;
  for (const sign of [-1, 1]) {
    let ring = false,
      glass = false;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        y = p.getY(i),
        z = p.getZ(i) * sign;
      if (Math.hypot(x - 1.42, y - 0.87, z - 0.59) < 0.02) ring = true;
      if (finish.getY(i) > 1.2 && Math.hypot(x - 1.2, y - 1.34, z - 0.65) < 0.2)
        glass = true;
    }
    assert.ok(ring && glass);
  }
  let draws = 0,
    geometryCount = 0,
    materials = 0;
  group.traverse((m) => {
    if (!m.isMesh) return;
    draws++;
    for (const attr of Object.values(m.geometry.attributes))
      assert.ok(attr.array.every(Number.isFinite));
    assert.equal(m.material, body.material);
    m.geometry.addEventListener('dispose', () => geometryCount++);
  });
  assert.ok(draws <= 6);
  body.material.addEventListener('dispose', () => materials++);
  update(2, 1, 1, 0);
  assert.equal(body.material.uniforms.night.value, 1);
  dispose();
  dispose();
  assert.equal(geometryCount, draws);
  assert.equal(materials, 1);
});

void test('The parcel rides in a connected mitten and matches the free gift at release', () => {
  const { group, update, dispose } = makeSleigh();
  const box = group.getObjectByName('Parcel in hand');
  const palm = group.getObjectByName('Waving mitten');
  const shoulder = group.getObjectByName('Velvet sleeve');
  const free = makeGift(0);
  const target = new T.Vector3(0.16, 1.94, 1.12);
  const p = new T.Vector3();
  for (let i = 0; i <= 300; i++) {
    const d = i / 300;
    update(2 * d, 0, 1, d);
    assert.ok(
      Math.abs(shoulder.position.distanceTo(palm.position) - 0.37) < 1e-5,
    );
    if (box.visible) {
      p.set(0, 0.441, 0).applyQuaternion(palm.quaternion).add(palm.position);
      p.y += 0.127;
      p.z += 0.143 * box.scale.x;
      assert.ok(p.distanceTo(box.position) < 1e-5);
    }
  }
  update(0.999998, 0, 1, 0.499999);
  assert.ok(box.visible);
  assert.ok(box.position.distanceTo(target) < 1e-5);
  assert.equal(box.scale.x, 1);
  const gift = free.children[0];
  for (const field of ['position', 'pigment'])
    assert.deepEqual(
      gift.geometry.attributes[field].array,
      box.geometry.attributes[field].array,
    );
  update(1, 0, 1, 0.5);
  assert.equal(box.visible, false);
  const bounds = new T.Box3().setFromObject(free);
  assert.ok(Math.abs(bounds.min.y) < 1e-6);
  assert.ok(Math.abs(bounds.max.x - bounds.min.x - 0.85) < 0.01);
  gift.geometry.dispose();
  gift.material.dispose();
  dispose();
});
