import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { cityModule } from './helpers/city-modules.mjs';

const { ChristmasLayer } = await import(cityModule('christmas'));
const { SnowCover } = await import(cityModule('snow-cover'));
const { streetLampInstances } = await import(cityModule('street-fixtures'));

function cityForChristmas() {
  return {
    scene: new T.Scene(),
    camera: new T.PerspectiveCamera(),
    roads: new T.Group(),
    renderer: { shadowMap: {} },
    snowCover: new SnowCover(),
    uniforms: { night: { value: 0 }, time: { value: 0 } },
  };
}

void test('Christmas keeps its plazas through handoff and only decorates nearby, intact poles', () => {
  const opening = new T.Scene();
  const city = cityForChristmas();
  const layer = new ChristmasLayer(city, opening);
  const { lamps, lightCaps } = streetLampInstances(8);
  const block = new T.Group();
  block.add(lamps);
  opening.add(block);
  for (let i = 0; i < lamps.count; i++)
    lamps.setMatrixAt(i, new T.Matrix4().makeTranslation(15 * i, 8, 0));

  const sites = [
    'Art Gallery',
    'Jack Poole Plaza',
    'Robson',
    'Victory Square',
    'English Bay',
    'Granville Island',
    'Yaletown',
    'Stanley Park',
  ].map((name) => layer.group.getObjectByName(name));
  const wreaths = layer.group.getObjectByName('Lamp wreaths');
  city.camera.position.set(0, 2000, 0);
  layer.update();
  assert.equal(sites.filter((node) => node.visible).length, 2);
  assert.equal(wreaths.count, 0);
  for (const site of sites) {
    const { x, z } = site.position;
    assert.ok(layer.blocked(x, z, 0.35));
    assert.ok(!layer.blocked(x + 6, z, 0.35));
  }

  const travel = new T.PerspectiveCamera();
  travel.position.set(0, 9, 0);
  layer.update(travel);
  const decorated = wreaths.count;
  assert.ok(decorated > 0 && decorated < lamps.count);
  const expected = wreaths.instanceMatrix.array.slice();
  block.removeFromParent();
  layer.update(travel);
  assert.equal(wreaths.count, 0);

  city.traffic = { lampPoles: lamps };
  city.navigation = { groundSurface: {}, groundHeight: () => 9.35 };
  city.scene.add(layer.group);
  city.roads.add(lamps);
  city.camera.position.copy(travel.position);
  city.snowCover.depth.value = 1;
  layer.update();
  assert.equal(wreaths.count, decorated);
  assert.deepEqual(wreaths.instanceMatrix.array, expected);
  assert.ok(sites.every((site) => site.position.y === 9.35));

  const matrix = new T.Matrix4();
  wreaths.getMatrixAt(0, matrix);
  lamps.setMatrixAt(
    matrix.elements[12] / 15,
    new T.Matrix4().makeScale(0, 0, 0),
  );
  lamps.instanceMatrix.needsUpdate = true;
  layer.update();
  assert.equal(wreaths.count, decorated - 1);
  layer.dispose();
  assert.equal(layer.group.parent, null);
  assert.equal(lamps.parent, city.roads);
  city.snowCover.dispose();
  for (const item of [lamps, lightCaps]) {
    item.dispose();
    item.geometry.dispose();
    item.material.dispose();
  }
});

void test('a promenade cable follows the grade between two aligned, nearby, intact poles', () => {
  const city = cityForChristmas();
  const layer = new ChristmasLayer(city);
  const { lamps, lightCaps } = streetLampInstances(2);
  city.roads.add(lamps);
  city.traffic = { lampPoles: lamps };
  const spans = layer.group.getObjectByName('Promenade snowflake lights');
  const yaw = Math.atan2(27, 36);
  const place = (i, x, y, z, angle = yaw) => {
    lamps.setMatrixAt(
      i,
      new T.Matrix4().makeRotationY(angle).setPosition(x, y, z),
    );
    lamps.instanceMatrix.needsUpdate = true;
  };
  const expectSpans = (count) => {
    layer.update();
    assert.equal(spans.count, count);
    assert.equal(spans.visible, count > 0);
  };
  city.camera.position.set(165, 9, 323);
  place(0, 165, 8, 323);
  place(1, 192, 10, 359);
  expectSpans(1);
  const matrix = new T.Matrix4();
  spans.getMatrixAt(0, matrix);
  assert.ok(
    new T.Vector3(0, 0, 0)
      .applyMatrix4(matrix)
      .distanceTo(new T.Vector3(165, 8, 323)) < 1e-4,
  );
  assert.ok(
    new T.Vector3(45, 0, 0)
      .applyMatrix4(matrix)
      .distanceTo(new T.Vector3(192, 10, 359)) < 1e-4,
  );
  city.camera.position.y = 100;
  expectSpans(0);
  city.camera.position.set(0, 9, 0);
  expectSpans(0);
  city.camera.position.set(165, 9, 323);
  expectSpans(1);
  lamps.visible = false;
  expectSpans(0);
  lamps.visible = true;
  expectSpans(1);
  city.roads.visible = false;
  expectSpans(0);
  city.roads.visible = true;
  expectSpans(1);
  lamps.count = 1;
  expectSpans(0);
  lamps.count = 2;
  expectSpans(1);
  lamps.setMatrixAt(1, new T.Matrix4().makeScale(0, 0, 0));
  lamps.instanceMatrix.needsUpdate = true;
  expectSpans(0);
  // Excessive grade, different direction, lateral offset, excessive length.
  for (const endpoint of [
    [192, 13, 359],
    [192, 10, 359, yaw + Math.PI / 2],
    [195, 10, 359],
    [195, 10, 363],
  ]) {
    place(1, ...endpoint);
    expectSpans(0);
  }
  // Valid geometry outside the chosen promenades.
  place(0, 0, 8, 0);
  place(1, 27, 10, 36);
  city.camera.position.set(0, 9, 0);
  expectSpans(0);
  layer.dispose();
  city.snowCover.dispose();
  for (const item of [lamps, lightCaps]) {
    item.dispose();
    item.geometry.dispose();
    item.material.dispose();
  }
});

void test('waterfront sculpture retries on re-entry and never appears from a stale camera sample', async () => {
  const city = cityForChristmas();
  const stag = new T.Group();
  const second = Promise.withResolvers();
  let attempts = 0,
    releases = 0;
  const layer = new ChristmasLayer(city, city.scene, () => {
    attempts++;
    return attempts === 1
      ? Promise.reject(new Error('offline'))
      : second.promise;
  });
  const enter = () => city.camera.position.set(733, 6, -344);
  const leave = () => city.camera.position.set(0, 6, 0);
  enter();
  layer.update();
  await new Promise((resolve) => setImmediate(resolve));
  for (let i = 0; i < 8; i++) layer.update();
  assert.equal(attempts, 1);
  assert.equal(layer.blocked(733, -344, 0.3), false);
  leave();
  layer.update();
  enter();
  layer.update();
  layer.update();
  assert.equal(attempts, 2);
  leave();
  layer.update();
  second.resolve({ makeStag: () => stag, disposeStag: () => releases++ });
  await second.promise;
  assert.equal(stag.parent, layer.group);
  assert.equal(stag.visible, false);
  layer.update();
  assert.equal(stag.visible, false);
  enter();
  layer.update();
  assert.equal(stag.visible, true);
  assert.equal(layer.blocked(733, -344, 0.3), true);
  layer.dispose();
  layer.dispose();
  assert.equal(releases, 1);

  let builds = 0;
  const late = Promise.withResolvers();
  const abandoned = new ChristmasLayer(city, city.scene, () => late.promise);
  abandoned.update();
  abandoned.dispose();
  late.resolve({
    makeStag: () => {
      builds++;
      return stag;
    },
  });
  await late.promise;
  abandoned.update();
  assert.equal(builds, 0);
  city.snowCover.dispose();
});
