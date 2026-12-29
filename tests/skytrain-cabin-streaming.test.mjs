import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { cityModule } from './helpers/city-modules.mjs';

const { SkyTrainWorldTravel } = await import(
  cityModule('skytrain-world-travel')
);

function fixture() {
  const started = [];
  const observer = new THREE.Vector3();
  const fleet = [100, 60, 20, 40].map((x) => {
    const proxy = new THREE.Group();
    proxy.position.x = x;
    const state = {
      phase: 'moving',
      stopIndex: 0,
      nextStopIndex: 1,
      route: {
        lineId: 'expo',
        direction: 'westbound',
        stops: [{ stationId: 'waterfront' }, { stationId: 'burrard' }],
      },
    };
    return {
      proxy,
      state,
      run: { advance: () => state },
      detail: null,
      loading: false,
      prepared: false,
      retryAt: 0,
    };
  });
  const travel = Object.assign(Object.create(SkyTrainWorldTravel.prototype), {
    city: { settings: { mode: 'walk', trains: true }, uniforms: {} },
    phase: 'idle',
    fleet,
    worldTime: 0,
    exteriors: { setNight() {} },
    applyPose() {},
    detail(v) {
      started.push(v.proxy.position.x);
      v.loading = true;
      v.detail = { group: new THREE.Group(), ready: true, dispose() {} };
    },
  });
  function tick() {
    travel.worldTime += 0.1;
    travel.updateFleet(0.1, observer);
  }
  return { travel, started, fleet, observer, tick };
}

test('background cabins wait for preparation, recheck proximity and keep the three-cabin cap', () => {
  const { travel, started, fleet, observer, tick } = fixture();
  const [far, second, first, third] = fleet;
  tick();
  assert.deepEqual(started, [20]);
  observer.x = 95;
  tick();
  assert.deepEqual(started, [20], 'approaching another train cannot pile up work');
  assert.ok(first.proxy.visible && !first.detail.group.visible);
  first.loading = false;
  first.prepared = true;
  far.retryAt = 5;
  tick();
  assert.deepEqual(started, [20, 60], 'nearest eligible train after movement');
  assert.ok(!first.proxy.visible && first.detail.group.visible);
  second.loading = false;
  second.prepared = true;
  tick();
  third.loading = false;
  third.prepared = true;
  travel.worldTime = 6;
  tick();
  assert.deepEqual(started, [20, 60, 40], 'no fourth cabin');
  travel.city.settings.trains = false;
  tick();
  assert.ok(fleet.every((v) => !v.detail && !v.proxy.visible));
});

test('an approaching train on the boarding side does not wait for a background cabin', () => {
  const { travel, started, fleet, tick } = fixture();
  tick();
  Object.assign(travel, {
    phase: 'station',
    level: 'platform',
    station: 'burrard',
    line: 'expo',
    direction: 'eastbound',
  });
  tick();
  assert.deepEqual(started, [20], 'opposite direction remains background');
  fleet[0].state.route.direction = 'eastbound';
  tick();
  tick();
  assert.deepEqual(started, [20, 100]);
  assert.ok(fleet[0].proxy.visible && !fleet[0].detail.group.visible);
});
