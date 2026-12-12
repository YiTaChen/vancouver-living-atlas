import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { cityModule } from './helpers/city-modules.mjs';
const { StreetPursuit } = await import(cityModule('street-pursuit'));

function street(t) {
  const storage = new Map();
  for (const [key, value] of Object.entries({
    document: { hidden: false },
    localStorage: {
      setItem: (k, v) => storage.set(k, v),
      getItem: (k) => storage.get(k) ?? null,
    },
  })) {
    const prev = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, {
      value,
      writable: true,
      configurable: true,
    });
    t.after(() => {
      if (prev) Object.defineProperty(globalThis, key, prev);
      else delete globalThis[key];
    });
  }
  let offer,
    taken = false,
    released = 0;
  const vehicle = {
    index: 3,
    id: 'pickup',
    paint: 0xeb3567,
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    speed: 0,
  };
  const pool = {
    nearestCar: () => (taken ? null : { ...vehicle }),
    takeCar: (i) => {
      if (taken || i !== vehicle.index) return false;
      return (taken = true);
    },
    returnCar: (i) => {
      assert.equal(i, vehicle.index);
      taken = false;
      released++;
    },
    cancelTake: () => {
      taken = false;
    },
  };
  const n = {
    position: new THREE.Vector3(1, 0, 0),
    speed: 0,
    yaw: 0,
    cameraDistances: {},
    surface: 'ground',
    mode: 'walk',
    clearGround: () => true,
    groundHeight: () => 0,
    roadHeight: () => 0,
    condition: { damage: { zones: { front: 0 } }, repair() {} },
    startAt: (mode, p) => {
      n.mode = mode;
      n.position.set(p.x, p.y, p.z);
      return true;
    },
    useStreetVehicle: (profile, model) => {
      n.streetVehicle?.model.dispose();
      n.streetVehicle = { profile, model };
    },
    setCarModel: () => {
      n.streetVehicle?.model.dispose();
      n.streetVehicle = null;
    },
    update() {},
    blur() {
      n.speed = 0;
    },
  };
  const city = {
    settings: { mode: 'walk', traffic: true },
    navigation: n,
    traffic: { vehicleAssets: pool },
    scene: new THREE.Scene(),
    interactions: {
      registerProvider: (id, fn) => {
        offer = fn;
        return () => {
          offer = null;
        };
      },
    },
    onTravelResume() {},
    closeBusVisit: () => true,
    applySettings: (s) => {
      city.settings = s;
      n.mode = s.mode;
    },
  };
  n.e = city;
  const chase = new StreetPursuit(city);
  t.after(() => {
    chase.dispose();
    n.setCarModel();
  });
  return {
    city,
    n,
    vehicle,
    chase,
    storage,
    offer: () => offer(),
    released: () => released,
  };
}
test('take rechecks the visible actor, claims it once and restores it if placement was cancelled', (t) => {
  const { offer, vehicle, n, chase, city, storage } = street(t);
  const candidate = offer()[0];
  vehicle.index++;
  assert.equal(candidate.execute(), false);
  n.startAt = () => false;
  assert.equal(offer()[0].execute(), false);
  assert.ok(offer()[0]);
  assert.equal(chase.active, false);
  assert.equal(storage.size, 0);
  assert.equal(city.scene.children.length, 0);
});
test('drive away from an actual patrol, reload and select the saved car with its original paint', (t) => {
  const { offer, n, city, chase, vehicle, storage, released } = street(t);
  assert.equal(offer()[0].execute(), true);
  assert.equal(offer().length, 0);
  assert.equal(chase.select('pickup'), false);
  assert.equal(city.scene.children.length, 1);
  for (let i = 0; i < 270 && chase.active; i++) {
    n.speed = 28;
    n.position.z += 1.4;
    chase.update(0.05);
  }
  assert.equal(chase.snapshot().result, 'escaped');
  assert.equal(storage.size, 1);
  assert.equal(released(), 1);
  assert.equal(city.scene.children.length, 0);
  const restored = new StreetPursuit(city);
  assert.equal(restored.snapshot().garage.length, 1);
  assert.equal(restored.select('patrol'), false);
  assert.equal(restored.select('pickup'), true);
  assert.equal(n.streetVehicle.model.group.userData.paint, vehicle.paint);
  restored.dispose();
});
for (const reason of ['caught', 'wrecked', 'abandoned']) {
  test('failed attempt never enters the garage — ' + reason, (t) => {
    const { offer, n, city, chase, storage, released } = street(t);
    assert.equal(offer()[0].execute(), true);
    if (reason === 'abandoned') n.position.x += 80;
    if (reason === 'wrecked') n.condition.damage.zones.front = 0.95;
    if (reason === 'caught') {
      n.surface = 'bridge';
      n.groundHeight = () => -15;
    }
    for (let i = 0; i < 390 && chase.active; i++) chase.update(0.05);
    assert.equal(chase.snapshot().result, reason);
    assert.equal(chase.snapshot().garage.length, 0);
    assert.equal(storage.size, 0);
    assert.equal(released(), 1);
    assert.equal(city.scene.children.length, 0);
    assert.equal(n.streetVehicle, null);
  });
}
