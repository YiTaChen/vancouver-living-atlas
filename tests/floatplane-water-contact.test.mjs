import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { cityModule } from './helpers/city-modules.mjs';
const { FloatplaneWake } = await import(cityModule('floatplane-wake'));
const { updateFloatplaneReflection } = await import(
  cityModule('floatplane-reflection')
);

test('twin float tracks follow contact through a turn, linger in the water after liftoff, then expire', () => {
  const wake = new FloatplaneWake();
  const state = { x: 0, z: 0, yaw: 0, speed: 0 };
  wake.update(state, 0.1, 0, 0);
  assert.equal(wake.mesh.visible, false);
  state.speed = 12;
  wake.update(state, 0.1, 0.2, 0);
  state.z = -2;
  wake.update(state, 0.1, 0.36, 0);
  const { geometry } = wake.mesh;
  assert.equal(geometry.drawRange.count, 12);
  const pos = geometry.getAttribute('position');
  assert.ok(pos.getX(1) < 0 && pos.getX(2) > 0);
  state.yaw = Math.PI / 2;
  state.x = 2;
  wake.update(state, 0.1, 0.55, 0);
  assert.ok(
    Math.abs(pos.getZ(0) - 1.8) < 0.001,
    'earlier row stays where the floats passed',
  );
  state.x = 100;
  wake.update(state, null, 0.85, 0);
  assert.equal(geometry.drawRange.count, 24);
  assert.ok(geometry.boundingSphere.center.x < 3, 'no airborne trail');
  wake.update(state, null, 4, 0);
  assert.equal(wake.mesh.visible, false);
  wake.update(state, 0.1, 4.1, 0);
  assert.equal(wake.mesh.visible, false, 'no bridge from the previous landing');
});

test('local aircraft reflection is limited to a low floatplane over the mapped sea', () => {
  const pose = new THREE.Vector4();
  const state = {
    kind: 'seaplane',
    phase: 'grounded',
    x: 8,
    y: 0.1,
    z: -3,
    yaw: 1,
  };
  const ocean = { at: () => ({ id: 'sea' }) };
  updateFloatplaneReflection(pose, state, ocean);
  assert.deepEqual(pose.toArray(), [8, -3, 1, 0.1]);
  for (const patch of [
    { kind: 'helicopter' },
    { phase: 'crashed' },
    { y: 10 },
  ]) {
    updateFloatplaneReflection(pose, { ...state, ...patch }, ocean);
    assert.equal(pose.w, -1);
  }
  updateFloatplaneReflection(pose, state, { at: () => ({ id: 'lake-1' }) });
  assert.equal(pose.w, -1);
  updateFloatplaneReflection(pose, null, ocean);
  assert.equal(pose.w, -1);
});
