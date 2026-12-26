import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { cityModule } from './helpers/city-modules.mjs';

const { createRocketModel, disposeRocketObject } = await import(
  cityModule('assets/rocket')
);
const { createRocket } = await import(cityModule('rocket-state'));
const { RocketReturn } = await import(cityModule('rocket-return'));

function start(kind = 'super-heavy', time = 0, aspect = 16 / 9) {
  const city = {
    scene: new THREE.Scene(),
    camera: new THREE.PerspectiveCamera(45, aspect, 0.1, 120000),
    renderer: { shadowMap: {} },
    controls: { target: new THREE.Vector3() },
    season: { snow: false, accumulation: 75 },
    uniforms: { night: { value: 0 } },
  };
  const space = {
    scene: new THREE.Scene(),
    camera: new THREE.PerspectiveCamera(45, aspect, 0.000001, 100),
    update() {},
  };
  const model = createRocketModel(kind);
  model.build(1);
  city.scene.add(model.group);
  model.group.position.set(3, 46000, 12);
  model.upper.visible = true;
  for (const side of model.strapOns) side.visible = false;
  const state = {
    ...createRocket(kind, 0, 3, 0, { kind: 'platform' }),
    elapsed: 31,
    altitude: 121000,
  };
  const director = new RocketReturn(city, space, model, state, time);
  const pads = director.hardware.ship.getObjectByName('Titan landing zones');
  const advance = (seconds, ...args) =>
    director.update(seconds - director.frame.time, ...args);
  const finish = () => {
    director.dispose();
    disposeRocketObject(model.group);
  };
  return { city, space, model, pads, director, advance, finish };
}

test('Titan lands its original four external boosters in pairs before the tower catches its core', () => {
  const { city, model, pads, director, advance, finish } = start();
  const arms = pads.getObjectByName('Sixteen hinged landing legs');
  const plumeCount = () =>
    pads.getObjectsByProperty('name', 'Landing burn').filter((g) => g.visible)
      .length;
  const caps = pads.getObjectByName('Snow on landing zone barriers');
  const vertices = arms.geometry.getAttribute('position');
  const matrix = new THREE.Matrix4(),
    point = new THREE.Vector3();
  function underside(i) {
    arms.getMatrixAt(i, matrix);
    let min = Infinity;
    for (let j = 0; j < vertices.count; j++)
      min = Math.min(
        min,
        point.fromBufferAttribute(vertices, j).applyMatrix4(matrix).y,
      );
    return min;
  }
  assert.equal(arms.count, 16);
  assert.equal(director.hardware.ship.visible, false);
  advance(4);
  assert.equal(plumeCount(), 4);
  assert.equal(caps.visible, false);
  city.season.snow = true;
  city.uniforms.night.value = 1;
  const landed = new Set();
  for (let frame = 0; frame < 85; frame++) {
    const t = 4.1 + frame / 20;
    advance(t);
    for (const [i, side] of model.strapOns.entries()) {
      assert.equal(side.visible, true);
      assert.equal(side.parent.parent, pads);
      const feet = Array.from({ length: 4 }, (_, j) => underside(i * 4 + j));
      assert.ok(Math.min(...feet) > -1e-5, 'leg cannot enter the deck');
      if (Math.max(...feet) < 1e-5) landed.add(i);
      if (landed.has(i))
        assert.ok(Math.max(...feet) < 1e-5, 'no drift after touchdown');
    }
    if (t < 6.8) assert.equal(landed.size, 0);
    if (t > 7.4) assert.equal(landed.size, 4);
  }
  assert.equal(caps.visible, true);
  assert.equal(plumeCount(), 0);
  assert.equal(new Set(model.strapOns.map((s) => s.parent.position.z)).size, 4);
  const positions = model.strapOns.map((s) =>
    s.getWorldPosition(new THREE.Vector3()),
  );
  for (const time of [10.25, 29, 41, 44]) {
    const frame = advance(time);
    if (time === 10.25 || time === 41) assert.equal(frame.arms, 1);
    for (const [i, side] of model.strapOns.entries()) {
      assert.ok(side.getWorldPosition(point).distanceTo(positions[i]) < 1e-6);
    }
  }
  finish();
});

test('both live and replay directors release the borrowed meshes and can skip the core pass safely', () => {
  for (const time of [0, 12]) {
    const { model, city, pads, director, advance, finish } = start(
      'super-heavy',
      time,
    );
    let disposed = 0,
      released = 0;
    for (const stage of model.strapOns)
      stage
        .getObjectByName('Titan external booster tank')
        .geometry.addEventListener('dispose', () => disposed++);
    pads
      .getObjectByName('Sixteen hinged landing legs')
      .addEventListener('dispose', () => released++);
    assert.equal(director.frame.time, time);
    if (time === 12) {
      assert.equal(director.frame.booster, false);
      advance(40);
      assert.ok(
        pads
          .getObjectsByProperty('name', 'Landing burn')
          .every((g) => !g.visible),
      );
    } else advance(6.84);
    director.dispose();
    director.dispose();
    assert.equal(released, 1);
    assert.equal(disposed, 0);
    assert.equal(model.group.parent, city.scene);
    assert.deepEqual(model.group.position.toArray(), [3, 46000, 12]);
    assert.equal(model.upper.visible, true);
    for (const side of model.strapOns) {
      assert.equal(side.parent, model.group);
      assert.equal(side.visible, false);
      assert.equal(side.scale.x, 1);
      assert.ok(Math.abs(side.position.length() - 1.7 * model.radius) < 1e-5);
    }
    finish();
    assert.equal(disposed, 4);
  }
});

test('wide camera holds the side stages during landing in landscape and portrait; manual orbit is reversible', () => {
  for (const aspect of [21 / 9, 16 / 9, 390 / 844]) {
    const { model, city, advance, finish } = start('super-heavy', 0, aspect);
    for (const time of [3.5, 4.5, 5.5, 6.3, 7.3, 7.55, 44]) {
      advance(time);
      for (const side of model.strapOns)
        for (const y of [0, model.height * 0.6]) {
          const ndc = side
            .localToWorld(new THREE.Vector3(0, y, 0))
            .project(city.camera);
          assert.ok(
            Math.abs(ndc.x) < 1 && Math.abs(ndc.y) < 1,
            'stage centerline in frame at ' +
              time +
              ' aspect ' +
              aspect +
              ' ' +
              ndc.toArray(),
          );
        }
    }
    const pos = city.camera.position.clone();
    const target = city.controls.target.clone();
    advance(44, 0.53, 0.17, 0.7);
    assert.ok(city.camera.position.distanceTo(pos) > 20);
    assert.ok(
      Math.abs(
        city.camera.position.distanceTo(target) / pos.distanceTo(target) - 0.7,
      ) < 1e-5,
    );
    advance(44);
    assert.ok(city.camera.position.distanceTo(pos) < 1e-5);
    finish();
  }
  for (const kind of ['small', 'large']) {
    const { pads, finish } = start(kind);
    assert.equal(pads, undefined);
    finish();
  }
});
