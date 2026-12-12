import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { cityModule } from './helpers/city-modules.mjs';
const { BusRelief } = await import(cityModule('bus-relief'));
const { BusWorldService } = await import(cityModule('bus-world-service'));
const { BusRouteRuntime } = await import(cityModule('bus-route-runtime'));
const { project } = await import(cityModule('geo'));
const { TrafficFlow } = await import(cityModule('traffic-flow'));
const { cityRoadGraph } = await import(cityModule('street-layout'));
const packet = JSON.parse(
  await readFile(
    new URL('../public/data/transit/bus-world-routes.json', import.meta.url),
    'utf8',
  ),
);
const route = packet.routes[0];
const target = route.stops.findIndex((s) => s.stopCode === '50030');
function at(stop) {
  const [x, z] = project(stop.lonLat);
  return { x, z };
}
const walker = at(route.stops[target]);

test('all 51 real stops get variable, short upstream runs with full braking and dwell', () => {
  let sampled = 0;
  for (const r of packet.routes)
    for (const stop of r.stops) {
      sampled++;
      const waits = [0, 0.5, 0.999].map((seed) => {
        const planner = new BusRelief(packet.routes, () => seed);
        let run;
        for (let i = 0; i < 500; i++) {
          const now = i * 0.05;
          if (!run) run = planner.update(now, at(stop), [], true, () => true);
          if (!run) continue;
          const previous = run.frame();
          const frame = run.update(0.05);
          assert.ok(
            Math.hypot(frame.x - previous.x, frame.z - previous.z) < 1,
            'no visible jumps',
          );
          if (frame.phase === 'dwell') {
            assert.equal(frame.stop.id, stop.id);
            assert.equal(frame.speedMps, 0);
            assert.equal(frame.doorProgress, 1);
            for (let j = 0; j < 199; j++)
              assert.equal(run.update(0.05).phase, 'dwell');
            return now;
          }
        }
        assert.fail('no arrival for ' + stop.stopCode);
      });
      assert.ok(waits[0] > 9 && waits[2] < 22);
      assert.ok(waits[0] < waits[1] && waits[1] < waits[2]);
    }
  assert.equal(sampled, 51);
});

test('nearby regular service wins, cancelling a wait is safe and an occupied approach never duplicates', () => {
  const planner = new BusRelief(packet.routes, () => 0);
  const due = BusRouteRuntime.enterService(
    route,
    'regular',
    route.stops[target].stationM - 4.6,
  ).update(0.05);
  const yes = () => true;
  assert.equal(planner.update(0, walker, [], true, yes), null);
  assert.equal(planner.update(1, null, [], true, yes), null);
  assert.equal(planner.update(2, walker, [], true, yes), null);
  assert.equal(planner.update(4, walker, [due], true, yes), null);
  assert.equal(planner.update(8, walker, [], true, yes), null);
  assert.equal(planner.update(10, walker, [], false, yes), null);
  assert.equal(
    planner.update(12, walker, [], true, () => false),
    null,
  );
  const run = planner.update(
    13,
    walker,
    [],
    true,
    (f) => f.stationM < due.stationM - 200,
  );
  assert.ok(run);
  for (let i = 0; i < 40; i++) {
    assert.equal(
      planner.update(14 + i, walker, [run.frame()], true, yes),
      null,
    );
  }
});

async function makeService(t) {
  const { document, fetch } = globalThis;
  globalThis.document = { hidden: false };
  globalThis.fetch = async () => ({
    ok: true,
    json: async () => structuredClone(packet),
  });
  t.after(() => {
    globalThis.document = document;
    globalThis.fetch = fetch;
  });
  const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 2500);
  camera.position.set(walker.x, 2, walker.z);
  camera.lookAt(walker.x, 2, walker.z - 1);
  const city = {
    scene: new THREE.Scene(),
    camera,
    controls: { target: new THREE.Vector3() },
    settings: { traffic: true, quality: 'balanced', mode: 'walk' },
    navigation: {
      mode: 'walk',
      surface: 'ground',
      position: new THREE.Vector3(walker.x, 0, walker.z),
      clearGround: () => true,
      groundHeight: () => 0,
    },
    data: {},
    get clock() {
      return assert.fail('daylight clock must not control transit');
    },
  };
  const cabin = {
    aboard: false,
    serviceVehicleId: null,
    serviceDetailReady: false,
    current: null,
    prepareService: async function (frame) {
      this.serviceVehicleId = frame.vehicleId;
      this.serviceDetailReady = true;
      return true;
    },
    applyServiceFrame(frame) {
      this.current = frame;
    },
    releaseService() {
      assert.ok(!this.aboard);
      this.serviceVehicleId = null;
      this.serviceDetailReady = false;
    },
    serviceDepartureReady() {
      return true;
    },
  };
  const service = new BusWorldService(city, {}, cabin, () => 0.5);
  t.after(() => service.dispose());
  assert.equal(await service.load(), true);
  const tick = (seconds) => {
    for (let i = 0; i < seconds * 20; i++) service.update(0.05);
  };
  return { city, camera, cabin, service, tick };
}

test('walkers get a boardable vehicle on the normal service clock, retained when occupied and retired only off camera', async (t) => {
  const { city, camera, cabin, service, tick } = await makeService(t);
  globalThis.document.hidden = true;
  tick(20);
  assert.equal(service.frames.length, 4);
  globalThis.document.hidden = false;
  city.navigation.surface = 'bridge';
  tick(10);
  assert.equal(service.frames.length, 4);
  city.navigation.surface = 'ground';
  tick(17);
  assert.equal(service.frames.length, 5);
  assert.equal(cabin.current.stop?.stopCode, '50030');
  assert.equal(cabin.current.phase, 'dwell');
  assert.equal(cabin.serviceVehicleId, service.snapshot().reliefVehicleIds[0]);
  const rider = cabin.serviceVehicleId;
  cabin.aboard = true;
  city.navigation.position.set(5000, 0, 5000);
  tick(39.5);
  assert.equal(cabin.current.vehicleId, rider);
  assert.equal(cabin.current.stop?.stopCode, '50031');
  assert.equal(cabin.current.phase, 'dwell');
  assert.equal(service.frames.length, 5);
  cabin.aboard = false;
  camera.lookAt(cabin.current.x, 2, cabin.current.z);
  tick(2);
  assert.equal(service.frames.length, 5);
  camera.lookAt(walker.x, 2, walker.z + 1);
  tick(2);
  assert.equal(service.frames.length, 4);
  assert.deepEqual(service.snapshot().reliefVehicleIds, []);
});

test('following a traffic queue does not open the doors away from a stop or skip it', () => {
  const bus = BusRouteRuntime.enterService(
    route,
    'held',
    route.stops[target].stationM - 64.6,
  );
  const start = bus.frame().stationM;
  for (let i = 0; i < 120; i++)
    bus.update(
      0.05,
      undefined,
      true,
      Math.max(0, start + 15 - bus.frame().stationM),
    );
  assert.equal(bus.frame().speedMps, 0);
  assert.equal(bus.frame().phase, 'moving');
  assert.equal(bus.frame().doorProgress, 0);
  assert.ok(bus.frame().stationM <= start + 15 + 1e-5);
  for (let i = 0; i < 275; i++) bus.update(0.05);
  assert.equal(bus.frame().stop.stopCode, '50030');
  assert.equal(bus.frame().phase, 'dwell');
});

test('facing straight upstream at 50030 with live city traffic fades a distant bus into the same boardable run', async (t) => {
  const { city, camera, cabin, service } = await makeService(t);
  const roads = JSON.parse(
    await readFile(
      new URL('../public/data/roads.geojson', import.meta.url),
      'utf8',
    ),
  );
  const flow = new TrafficFlow(cityRoadGraph(roads), () => true);
  city.traffic = { flow };
  camera.fov = 60;
  camera.aspect = 1.5;
  camera.updateProjectionMatrix();
  camera.lookAt(walker.x - 1, 2, walker.z);
  let opacity = -1,
    count = 0,
    run = null,
    before;
  for (let i = 0; i < 440; i++) {
    service.update(0.05);
    const frames = service.frames;
    flow.update(
      i / 20,
      [
        ...frames.map((f) => ({ ...f, halfWidth: 1.4, halfLength: 6.2 })),
        { ...walker, yaw: 0, halfWidth: 0.45, halfLength: 0.45 },
      ],
      () => false,
    );
    const entering = city.scene.getObjectByName('Distant approaching bus');
    const bus = frames.find((f) => f.vehicleId.startsWith('relief-'));
    if (!bus) continue;
    if (!run) {
      run = bus.vehicleId;
      assert.ok(Math.hypot(walker.x - bus.x, walker.z - bus.z) >= 70);
      assert.equal(entering?.material.opacity, 0);
    }
    assert.equal(bus.vehicleId, run);
    if (before) {
      // The outside lane swings farther than the centreline on corners.
      assert.ok(bus.stationM - before.stationM <= 7.5 * 0.05 + 1e-6);
      assert.ok(Math.hypot(before.x - bus.x, before.z - bus.z) < 1);
    }
    before = bus;
    if (entering) {
      assert.notEqual(cabin.serviceVehicleId, run);
      assert.ok(entering.material.opacity > opacity);
      assert.equal(entering.position.x, bus.x);
      assert.equal(entering.position.z, bus.z);
      opacity = entering.material.opacity;
      count++;
    }
    if (bus.phase === 'dwell') break;
  }
  assert.ok(count >= 26 && opacity > 0.98);
  assert.equal(
    city.scene.getObjectByName('Distant approaching bus'),
    undefined,
  );
  assert.equal(cabin.serviceVehicleId, run);
  assert.equal(cabin.current.stop.stopCode, '50030');
  assert.equal(cabin.current.phase, 'dwell');
  assert.equal(cabin.current.doorProgress, 1);
  assert.equal(service.frames.length, 5);
});

test('scheduled service brakes for the player driving a claimed car and restarts when it leaves the ground lane', async (t) => {
  const { city, service, tick } = await makeService(t);
  city.settings.mode = city.navigation.mode = 'drive';
  city.traffic = {
    flow: new TrafficFlow({ nodes: [], edges: [] }, () => true),
  };
  const bus = () => service.frames[0];
  tick(14);
  const start = bus();
  assert.equal(start.phase, 'moving');
  const dx = Math.sin(start.yaw),
    dz = Math.cos(start.yaw);
  city.navigation.yaw = start.yaw;
  city.navigation.position.set(start.x + dx * 18, 0, start.z + dz * 18);
  tick(8);
  const stopped = bus();
  assert.equal(stopped.phase, 'moving');
  assert.equal(stopped.speedMps, 0);
  assert.ok(Math.hypot(stopped.x - start.x, stopped.z - start.z) > 6);
  assert.ok(
    Math.hypot(
      stopped.x - city.navigation.position.x,
      stopped.z - city.navigation.position.z,
    ) > 10,
  );
  city.navigation.surface = 'bridge';
  tick(5);
  assert.ok(bus().speedMps > 4);
  assert.ok(Math.hypot(bus().x - stopped.x, bus().z - stopped.z) > 10);
});
