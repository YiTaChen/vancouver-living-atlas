import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { cityModule } from './helpers/city-modules.mjs';

const { SnowTracks } = await import(cityModule('snow-tracks'));
const { TRACK_CAPACITY } = await import(cityModule('snow-tracks-renderer'));
const { createTeslaRoadsterShape } = await import(cityModule('tesla-shape'));

function fixture(mode = 'walk', ownerDocument) {
  const nav = {
    mode,
    surface: 'ground',
    keys: new Set(),
    walker: { group: new T.Group() },
    car: new T.Group(),
    carModel: 'roadster',
    position: new T.Vector3(0, 0.2, 0),
    yaw: 0,
    groundHeight: () => 0,
    clearGround: () => true,
  };
  const e = {
    settings: { mode },
    season: { accumulation: 78, snowfall: 60 },
    scene: new T.Scene(),
    camera: new T.PerspectiveCamera(),
    renderer: { domElement: { ownerDocument } },
    snowCover: { night: { value: 0 } },
    uniforms: { time: { value: 0 } },
    data: { roadSurface: { sample: () => 0 } },
    navigation: nav,
    elevation: () => -1.05,
  };
  const fx = new SnowTracks(e);
  const { geometry } = fx.mesh;
  const count = () => geometry.drawRange.count / 6;
  const step = (dz, dt = 0.05) => {
    nav.position.z += dz;
    nav.walker.group.position.z += dz;
    fx.update(dt, true);
  };
  return { e, nav, fx, count, step, ...geometry.attributes };
}

void test('walked distance produces alternating mirrored soles, even with the first-person walker hidden', () => {
  const { nav, fx, step, count, position, imprint } = fixture();
  nav.walker.group.visible = false;
  nav.walker.group.userData.strideMetres = 1.35;
  step(0);
  for (let i = 0; i < 27; i++) step(0.1);
  assert.equal(count(), 4);
  for (let i = 0; i < 4; i++) {
    const sign = i % 2 ? -1 : 1;
    assert.equal(imprint.getX(i * 4), sign);
    assert.equal(
      Math.sign(position.getX(i * 4) + position.getX(i * 4 + 1)),
      sign,
    );
    const z = (position.getZ(i * 4) + position.getZ(i * 4 + 3)) / 2;
    assert.ok(Math.abs(z - (i + 0.5) * 0.675) < 1e-5);
  }
  step(0);
  nav.walkSeat = {};
  step(0.6);
  assert.equal(count(), 4);
  fx.dispose();
});

void test('sideways steps in snow follow the walker while the camera looks ahead', () => {
  const { nav, fx, step, count, position } = fixture();
  nav.walker.group.rotation.y = -Math.PI / 2;
  nav.yaw = 0;
  step(0);
  nav.position.x = nav.walker.group.position.x = -0.5;
  step(0);
  assert.equal(count(), 1);
  assert(position.getX(2) < position.getX(0) - 0.3);
  assert(Math.abs(position.getZ(0) + position.getZ(1) - 0.22) < 0.05);
  fx.dispose();
});

void test('each road car follows the actual rear axle and leaves seamless twin tracks on a slope, around a bend and in reverse', () => {
  for (const model of ['roadster', 'classic']) {
    const { e, nav, fx, step, count, position, uv } = fixture('drive');
    nav.carModel = model;
    e.data.roadSurface.sample = (x, z) => x * 0.02 + z * 0.01;
    step(0);
    step(0.5);
    step(0.5);
    assert.equal(count(), 4);
    assert.ok(
      Math.abs(
        position.getX(4) -
          position.getX(0) -
          (model === 'classic' ? 2.04 : 1.88),
      ) < 1e-5,
    );
    for (const i of [2, 3, 6, 7]) {
      assert.equal(position.getX(i), position.getX(i + 6));
      assert.equal(position.getY(i), position.getY(i + 6));
      assert.equal(position.getZ(i), position.getZ(i + 6));
      assert.equal(uv.getY(i), uv.getY(i + 6));
    }
    nav.car.rotation.y = 0.12;
    step(0.6);
    step(-0.6);
    assert.ok(count() >= 8);
    for (let i = 0; i < count() * 4; i++) {
      const above =
        position.getY(i) -
        e.data.roadSurface.sample(position.getX(i), position.getZ(i));
      assert.ok(above > 0 && above < 0.04);
    }
    fx.dispose();
  }
});

void test('teleports, passenger transfers, indoor floors and water interrupt strokes, without losing prior tracks', () => {
  const { e, nav, fx, step, count } = fixture('drive');
  step(0);
  step(0.5);
  step(100);
  assert.equal(count(), 2);
  e.interiors = { height: () => 0 };
  step(1);
  e.interiors = null;
  nav.surface = 'water';
  step(0.5);
  nav.surface = 'ground';
  for (const mode of ['walk', 'boat', 'flight', 'orbit', 'rocket']) {
    e.settings.mode = nav.mode = mode;
    e.busVisit = { aboard: mode === 'walk' };
    step(0.5);
    step(0.5);
  }
  e.skyTrainTravel = { active: true };
  e.settings.mode = nav.mode = 'walk';
  step(1);
  step(1);
  assert.equal(count(), 2);
  fx.dispose();
});

void test('protected bridge marks use only the accepted surface and layer, never the road underneath', () => {
  const { e, nav, fx, step, count, position } = fixture('drive');
  nav.position.y = 12;
  nav.surface = 'bridge';
  nav.surfaceId = 'lions:road';
  nav.surfaceLayer = 1;
  const hit = {
    surfaceId: 'lions:road',
    layer: 1,
    allowedModes: ['drive'],
    y: 12,
  };
  e.data.travelSurfaces = { lookup: () => [hit] };
  step(0);
  step(0.5);
  assert.equal(count(), 2);
  assert.ok(position.getY(0) > 12);
  hit.layer = 0;
  step(1);
  step(1);
  assert.equal(count(), 2);
  fx.dispose();
});

void test('Tesla uses grounded contacts outside drift and breaks tracks for wall, flight and roof travel', () => {
  const { e, fx, count, position } = fixture('tesla');
  const shape = createTeslaRoadsterShape();
  const state = {
    mode: 'ground',
    position: [0, -shape.groundSupport.wheelContacts[0][1], 0],
    quaternion: [0, 0, 0, 1],
    contact: { kind: 'ground', normal: [0, 1, 0] },
  };
  e.tesla = {
    active: true,
    state,
    shape,
    world: { identity: () => ({ surfaceId: 'ground', layer: 0 }) },
  };
  fx.update(0, true);
  state.position[2] = 0.5;
  fx.update(0.05, true);
  assert.equal(count(), 2);
  assert.ok(Math.abs(position.getX(4) - position.getX(0) - 1.68) < 1e-5);
  for (const mode of ['wall', 'flight', 'ground']) {
    state.mode = mode;
    state.contact.kind = mode === 'ground' ? 'roof' : 'ground';
    state.position[2] += 0.5;
    fx.update(0.05, true);
  }
  assert.equal(count(), 2);
  fx.dispose();
});

void test('shared preview marks persist into the city, stop ageing at zero snowfall, fade faster in a storm and clear on thaw', () => {
  const { e, fx, count, step } = fixture();
  const preview = fixture();
  preview.fx.dispose();
  preview.e.scene.add(fx.mesh);
  fx.update(0, true, preview.e);
  preview.nav.walker.group.position.z = 0.5;
  fx.update(0.05, true, preview.e);
  assert.equal(count(), 1);
  e.scene.add(fx.mesh);
  e.settings.mode = 'orbit';
  e.season.snowfall = 0;
  e.season.accumulation = 10;
  fx.update(60, true);
  assert.equal(count(), 1);
  assert.ok(fx.mesh.material.uniforms.coverage.value < 0.5);
  e.season.snowfall = 100;
  fx.update(34, true);
  assert.equal(count(), 0);
  e.settings.mode = 'walk';
  step(0);
  step(1);
  assert.ok(count() > 0);
  e.season.accumulation = 0;
  step(0);
  assert.equal(count(), 0);
  assert.equal(fx.mesh.visible, false);
  fx.dispose();
  assert.equal(e.scene.children.length, 0);
});

void test('a nearby service bus and car leave road treads, while hidden traffic and the high overview do not', () => {
  const { e, fx, count } = fixture('orbit');
  e.settings.traffic = true;
  const bus = { vehicleId: '5', x: 5, z: 0, yaw: 0 };
  e.busWorldService = { frames: [bus] };
  e.traffic = {
    routes: [{ a: [0, 0], b: [0, 100], length: 100, speed: 6, phase: 0 }],
  };
  fx.update(0, true);
  bus.z = 0.6;
  e.uniforms.time.value = 0.13;
  fx.update(0.13, true);
  assert.equal(count(), 4);
  e.settings.traffic = false;
  bus.z = 1.2;
  fx.update(0.13, true);
  e.settings.traffic = true;
  e.camera.position.y = 250;
  fx.update(0.13, true);
  assert.equal(count(), 4);
  fx.dispose();
});

void test('one bounded GPU batch survives a long drive, toggles off and releases resources', () => {
  const { e, fx, count, step, position } = fixture('drive');
  step(0);
  for (let i = 0; i < 5000; i++) step(1.5);
  assert.equal(count(), TRACK_CAPACITY);
  assert.equal(e.scene.children.length, 1);
  assert.ok(position.data.array.every(Number.isFinite));
  assert.ok(position.data.updateRanges.length <= 2);
  fx.update(0, false);
  assert.equal(count(), 0);
  step(1);
  assert.equal(count(), 0);
  fx.dispose();
  fx.dispose();
  assert.equal(e.scene.children.length, 0);
});

void test('low frame rates follow accepted movement on parkland but never across water or missing support', () => {
  for (const mode of ['walk', 'drive']) {
    const { e, nav, fx, step, count } = fixture(mode);
    e.data.roadSurface.sample = () => undefined;
    nav.groundSurface = { sample: () => 0 };
    nav.position.y = 1.25;
    step(0, 1);
    step(0.5, 1);
    const marks = count();
    assert.ok(marks > 0);
    nav.clearGround = () => false;
    step(1, 1);
    step(1, 1);
    assert.equal(count(), marks);
    fx.dispose();
  }
});

void test('resuming a hidden tab or cached page preserves prints without joining unobserved travel', (t) => {
  const page = Object.assign(new EventTarget(), {
    hidden: false,
    defaultView: new EventTarget(),
  });
  const { fx, step, count, e } = fixture('drive', page);
  t.after(() => fx.dispose());
  step(0);
  step(0.5);
  assert.equal(count(), 2);
  const { weatherTime, coverage } = fx.mesh.material.uniforms;
  const before = weatherTime.value;
  page.hidden = true;
  page.dispatchEvent(new Event('visibilitychange'));
  step(0.55, 1);
  assert.equal(count(), 2);
  page.hidden = false;
  page.dispatchEvent(new Event('visibilitychange'));
  e.season.accumulation = 25;
  step(0.6, 100);
  assert.equal(count(), 2);
  assert.equal(weatherTime.value, before);
  assert.equal(coverage.value, 0.5);
  step(0.6);
  assert.equal(count(), 4);
  page.defaultView.dispatchEvent(new Event('pagehide'));
  step(0.65, 2);
  assert.equal(count(), 4);
  step(0.5);
  assert.equal(count(), 6);
  // A genuine, visible snowstorm still fills in all the tracks.
  step(0, 60);
  assert.equal(count(), 0);
});
