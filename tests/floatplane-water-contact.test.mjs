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
  assert.equal(geometry.drawRange.count, 72);
  const pos = geometry.getAttribute('position');
  assert.ok(pos.getX(1) < 0 && pos.getX(9) > 0);
  state.yaw = Math.PI / 2;
  state.x = 2;
  wake.update(state, 0.1, 0.55, 0);
  assert.ok(
    Math.abs(pos.getZ(0) + 0.55) < 0.001,
    'earlier row stays where the floats passed',
  );
  state.x = 100;
  wake.update(state, null, 0.85, 0);
  assert.equal(geometry.drawRange.count, 144);
  assert.ok(geometry.boundingSphere.center.x < 3, 'no airborne trail');
  wake.update(state, null, 4, 0);
  assert.equal(wake.mesh.visible, false);
  wake.update(state, 0.1, 4.1, 0);
  assert.equal(wake.mesh.visible, false, 'no bridge from the previous landing');
});

test('the outside float banks spray higher on a turn and both fans settle back to surface foam', () => {
  const wake = new FloatplaneWake();
  const state = { x: 0, z: 0, yaw: 0, speed: 18, vy: 0 };
  for (let i = 0; i <= 5; i++) {
    state.yaw = i * 0.07;
    state.x += Math.sin(state.yaw) * 1.8;
    state.z -= Math.cos(state.yaw) * 1.8;
    wake.update(state, 0.1, i * 0.1, 0);
  }
  const geo = wake.mesh.geometry,
    pos = geo.getAttribute('position');
  const left = 3 * 16 + 7,
    right = left + 8;
  assert(
    pos.getY(left) > pos.getY(right) + 0.15,
    'raised spray reflects the outside float load',
  );
  assert(
    pos.getY(left) > 0.7,
    'spray stands clear of the float, visible from alongside',
  );
  assert(wake.mesh.material.forceSinglePass && !wake.mesh.material.depthWrite);
  assert.equal(wake.mesh.material.map.image.data.byteLength, 8192);
  wake.update(state, null, 1.6, 0);
  assert.equal(
    geo.drawRange.count,
    5 * 48,
    'only the water-surface quads remain',
  );
  assert.equal(geo.groups.length, 0, 'all wake layers share one draw');
});

test('touchdown strengthens the new fan and rapid intermittent contact stays inside the vertex budget', () => {
  const taxi = new FloatplaneWake(),
    landing = new FloatplaneWake();
  const state = { x: 0, z: 0, yaw: 0, speed: 12, vy: -4.2 };
  landing.update(state, null, 0, 0);
  for (let i = 1; i <= 5; i++) {
    state.z -= 1.2;
    for (const w of [landing, taxi]) w.update(state, 0.1, i * 0.1, 0);
  }
  const y = (w) => w.mesh.geometry.getAttribute('position').getY(2 * 16 + 7);
  assert(y(landing) > y(taxi) + 0.1);
  for (let i = 0; i < 600; i++) {
    state.z -= 0.05;
    landing.update(state, i % 4 === 0 ? null : 0.1, 0.6 + i / 300, 0);
    const g = landing.mesh.geometry;
    assert(g.drawRange.count <= g.index.count);
  }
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
