import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { cityModule } from './helpers/city-modules.mjs';
const { AutoSceneTracker } = await import(cityModule('auto-scene'));
globalThis.window = { devicePixelRatio: 1 };
function fixture() {
  const city = {
    settings: { buildings: true, trees: true, traffic: true },
    season: { snow: true, christmas: true },
    uniforms: { night: { value: 1 } },
    controls: { state: -1, target: new T.Vector3(582, 43, 311) },
    camera: new T.PerspectiveCamera(),
    container: { clientWidth: 1360, clientHeight: 800 },
  };
  city.camera.position.set(618, 35, 311);
  const tracker = new AutoSceneTracker();
  const at = (ms, mode = 'orbit') => tracker.sample(city, mode, ms);
  return { city, tracker, at };
}
test('large drags, pure rotation, wheel inertia and a preset during cooldown', () => {
  const { city, tracker, at } = fixture();
  const entry = at(0);
  assert.equal(entry.interacting, false);
  city.controls.state = 0;
  city.controls.target.z -= 625;
  city.camera.position.z -= 625;
  assert.deepEqual(at(200), { ...entry, interacting: true });
  assert.deepEqual(at(940), { ...entry, interacting: true });
  city.controls.state = -1;
  assert.equal(at(1580).interacting, true);
  assert.equal(at(1600).key, entry.key);
  const different = at(2600);
  assert.notEqual(different.key, entry.key);
  city.camera.rotateY(0.1);
  assert.equal(at(2700).interacting, true);
  tracker.gesture(3250);
  assert.equal(at(3700).interacting, true);
  city.controls.target.z += 625;
  city.camera.position.z += 625;
  tracker.cut();
  assert.deepEqual(at(3710), entry);
});
test('an animated camera samples a single destination, then settles without changing profiles', () => {
  const { city, at } = fixture();
  const gallery = at(0);
  city.transition = {
    toTarget: new T.Vector3(723, 7, -369),
    to: new T.Vector3(724, 9, -351),
  };
  const flight = at(16);
  assert.equal(flight.interacting, true);
  assert.notEqual(flight.key, gallery.key);
  for (let i = 1; i <= 12; i++) {
    city.camera.position.lerp(city.transition.to, i / 12);
    city.controls.target.lerp(city.transition.toTarget, i / 12);
    assert.deepEqual(at(16 + 100 * i), flight);
  }
  city.transition = null;
  assert.deepEqual(at(1300), { ...flight, interacting: false });
});
test('weather, time, travel, platform, display and graphics are separate budgets', () => {
  const { city, at, tracker } = fixture();
  let ms = 0;
  const keys = new Set();
  function visit(mode = 'orbit') {
    tracker.cut();
    const key = at((ms += 200), mode).key;
    assert.ok(!keys.has(key), key);
    keys.add(key);
  }
  visit();
  city.season.snow = false;
  visit();
  city.season.christmas = false;
  visit();
  city.uniforms.night.value = 0;
  visit();
  city.container.clientWidth = 750;
  visit();
  city.compatibleGraphics = true;
  visit();
  visit('walk');
  visit('drive');
  visit('flight');
  city.skyTrainTravel = { active: true, aboard: false };
  visit('walk');
  city.skyTrainTravel.aboard = true;
  visit('drive');
});
test('normal walking across a boundary does not thrash; turning in place is motion', () => {
  const { city, at } = fixture();
  city.camera.position.x = 599.9;
  const start = at(0, 'walk');
  for (let i = 1; i <= 12; i++) {
    city.camera.position.x = i % 2 ? 600.1 : 599.9;
    assert.deepEqual(at(i * 300, 'walk'), start);
  }
  city.camera.position.x = 602;
  at(4000, 'walk');
  assert.notEqual(at(5000, 'walk').key, start.key);
  city.camera.rotateY(0.01);
  assert.equal(at(5016, 'walk').interacting, true);
});
