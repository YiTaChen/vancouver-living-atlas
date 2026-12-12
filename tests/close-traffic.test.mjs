import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { Worker as NodeWorker } from 'node:worker_threads';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { cityModule } from './helpers/city-modules.mjs';
const { TrafficVehicleAssets } = await import(cityModule('traffic-vehicles'));
const { buildStreetBody, buildStreetWheel } = await import(
  cityModule('assets/street-car')
);
const { streetCar } = await import(cityModule('street-car-specs'));

const load = async (url) => {
  const bytes = await readFile(
    new URL('../public' + url.split('?')[0], import.meta.url),
  );
  return new GLTFLoader().parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length),
    '',
  );
};
async function setup(t, positions) {
  const routes = positions.map(([x, z]) => ({
    a: [x, z],
    b: [x, z + 80],
    phase: 0,
    speed: 6,
    length: 80,
    odometer: 7.384,
  }));
  const parent = new THREE.Group();
  const fleet = new TrafficVehicleAssets(routes, parent, load, true);
  t.after(() => fleet.dispose());
  await fleet.ready;
  assert.equal(fleet.stats.status, 'ready');
  const view = (x = 0, y = 1.6, z = 0) => {
    const camera = new THREE.PerspectiveCamera(85, 1.8, 0.1, 700);
    camera.position.set(x, y, z);
    camera.lookAt(x, y, z + 1);
    return camera;
  };
  const close = () =>
    fleet.group.children.filter((o) => o.name.endsWith(' close'));
  return { fleet, view, close, routes, parent };
}

test('the module worker transfers the player shell, untinted trim and four independently anchored wheels', async (t) => {
  // Exercise the same worker entry and transfer list used by Vite.
  const source = `
    import {parentPort} from 'node:worker_threads';
    import {cityModule} from '${new URL('./helpers/city-modules.mjs', import.meta.url)}';
    globalThis.postMessage=(result,transfer)=>parentPort.postMessage(result,transfer);
    await import(cityModule('assets/street-close.worker'));
    parentPort.once('message',data=>globalThis.onmessage({data}));
  `;
  const worker = new NodeWorker(
    new URL('data:text/javascript,' + encodeURIComponent(source)),
  );
  t.after(() => worker.terminate());
  worker.postMessage('sport');
  const [packet] = await once(worker, 'message');
  const spec = streetCar('sport');
  const body = buildStreetBody(spec, 'player', 0xffffff),
    wheel = buildStreetWheel(spec);
  t.after(() => {
    body.dispose();
    wheel.dispose();
  });
  for (const key of ['position', 'normal', 'color', 'fleetFinish']) {
    const attribute = body.attributes[key];
    assert.deepEqual(
      packet[key].subarray(0, attribute.array.length),
      attribute.array,
    );
    assert.ok(packet[key].every(Number.isFinite));
  }
  assert.equal(packet.index.length, body.index.count + 4 * wheel.index.count);
  assert.deepEqual(
    packet.index.subarray(0, body.index.count),
    body.index.array,
  );
  const pivots = new Set(),
    n = packet.position.length / 3;
  assert.ok(packet.index.every((i) => i < n));
  const anchors = packet.trafficWheel;
  for (let i = 0; i < n; i++) {
    if (i < body.attributes.position.count) {
      assert.equal(anchors[4 * i + 3], 0);
      continue;
    }
    const x = anchors[4 * i],
      y = anchors[4 * i + 1],
      z = anchors[4 * i + 2];
    assert.ok(
      Math.abs(y - spec.radius) < 1e-6 &&
        Math.abs(y - anchors[4 * i + 3]) < 1e-6,
    );
    assert.ok(Math.abs(Math.abs(x) - spec.track) < 1e-6);
    assert.ok(Math.abs(Math.abs(z - spec.axleOffset) - spec.axle) < 1e-6);
    pivots.add(x + ',' + z);
  }
  assert.equal(pivots.size, 4);
});

test('offset axles hold every wheel on a slope while the body stays centred on its route', async (t) => {
  const { fleet, routes } = await setup(
    t,
    Array.from({ length: 12 }, (_, i) => [i - 6, i + 3]),
  );
  const road = (x, z) => 4 + x * 0.075 - z * 0.16;
  const poses = [];
  fleet.update(0, new THREE.Vector3(), road, (_, matrix, index) => {
    poses[index] = matrix.clone();
  });
  for (const [i, route] of routes.entries()) {
    const car = fleet.carAt(i);
    const { track, axle, axleOffset } = streetCar(car.id);
    assert.deepEqual([car.x, car.z], route.a);
    assert.ok(Math.abs(car.y - road(car.x, car.z)) < 1e-9);
    for (const x of [-track, track])
      for (const z of [axleOffset - axle, axleOffset + axle]) {
        const patch = new THREE.Vector3(x, 0, z).applyMatrix4(poses[i]);
        assert.ok(Math.abs(patch.y - road(patch.x, patch.z)) < 1e-9);
      }
  }
});

test('a final street camera admits three nearest visible cars at one new model per frame and no extra pose work', async (t) => {
  const { fleet, view, close, routes } = await setup(t, [
    [0, 13],
    [0, 10],
    [3, 8],
    [0, -9],
    [0, 5],
    [-2, 7],
    [0, 15],
  ]);
  const camera = view();
  let samples = 0,
    visits = 0;
  fleet.update(
    0,
    camera.position,
    () => {
      samples++;
      return 0;
    },
    () => visits++,
  );
  const initial = samples;
  assert.equal(close().length, 0);
  assert.equal(fleet.stats.closeActors, 0);
  assert.equal(fleet.stats.renderedActors, routes.length);
  const order = [4, 5, 2];
  for (const [i, index] of order.entries()) {
    fleet.prepareRender(camera);
    assert.equal(fleet.stats.closeActors, i + 1);
    assert.equal(fleet.stats.closeModels, i + 1);
    assert.equal(fleet.stats.renderedActors, 6);
    assert.equal(fleet.stats.drawCalls, 6);
    assert.equal(fleet.stats.culledActors, 1);
    assert.deepEqual(fleet.stats.lodCounts, [6, 0, 0]);
    const original = fleet.carAt(index);
    const m = fleet.group.getObjectByName(
      'Traffic ' + original.id + ' LOD0 close',
    );
    const normal = fleet.group.getObjectByName(
      'Traffic ' + original.id + ' LOD0 fleet',
    );
    assert.equal(m.count, 1);
    assert.equal(normal.count, 0);
    assert.equal(m.material, normal.material);
    const paint = new THREE.Color();
    m.getColorAt(0, paint);
    assert.equal(paint.getHex(), original.paint);
    const matrix = new THREE.Matrix4();
    m.getMatrixAt(0, matrix);
    assert.equal(matrix.elements[14], original.z);
    assert.ok(
      Math.abs(
        m.geometry.attributes.trafficTravel.getX(0) -
          (7.384 % (Math.PI * 2 * streetCar(original.id).radius)),
      ) < 1e-6,
    );
    assert.ok(m.geometry.index.count > normal.geometry.index.count * 3);
  }
  fleet.prepareRender(camera);
  assert.equal(close().length, 3);
  assert.equal(fleet.stats.closeActors, 3);
  const claimed = fleet.carAt(4);
  assert.equal(fleet.takeCar(4), true);
  fleet.prepareRender(camera);
  assert.equal(
    fleet.group.getObjectByName('Traffic ' + claimed.id + ' LOD0 close').count,
    0,
  );
  assert.equal(fleet.stats.renderedActors, 5);
  assert.equal(fleet.stats.closeActors, 3);
  fleet.prepareRender(view(0, 7));
  assert.equal(fleet.stats.closeActors, 0);
  fleet.prepareRender();
  assert.equal(fleet.stats.closeActors, 0);
  assert.equal(fleet.stats.renderedActors, 6);
  assert.equal(samples, initial);
  assert.equal(visits, routes.length);
});

test('camera movement evicts unused templates at six, releases buffers once and retains the shared finish', async (t) => {
  const { fleet, close, view, routes, parent } = await setup(
    t,
    Array.from({ length: 9 }, (_, i) => [i * 32, 6]),
  );
  let geometries = 0,
    meshes = 0,
    materials = 0;
  const seen = new Set();
  for (const r of routes) {
    const camera = view(r.a[0]);
    fleet.update(0, camera.position, () => 0, undefined, camera);
    assert.equal(fleet.stats.closeActors, 1);
    assert.ok(fleet.stats.closeModels <= 6);
    assert.equal(fleet.stats.closeModels, close().length);
    for (const mesh of close()) {
      if (seen.has(mesh)) continue;
      if (!seen.size)
        mesh.material.addEventListener('dispose', () => materials++);
      seen.add(mesh);
      mesh.geometry.addEventListener('dispose', () => geometries++);
      mesh.addEventListener('dispose', () => meshes++);
    }
  }
  assert.equal(seen.size, 9);
  assert.equal(geometries, 3);
  assert.equal(meshes, 3);
  assert.equal(materials, 0);
  fleet.dispose();
  fleet.dispose();
  assert.equal(fleet.stats.closeModels, 0);
  assert.equal(parent.children.length, 0);
  assert.equal(meshes, 9);
  assert.equal(geometries, 9);
  assert.equal(materials, 1);
});

test('two instances of one template share a draw even after the near quota is consumed offscreen', async (t) => {
  const positions = Array.from({ length: 76 }, () => [0, -30]);
  const { fleet, view, close, routes } = await setup(t, positions);
  const camera = view();
  fleet.update(0, camera.position, () => 0);
  const id = fleet.carAt(0).id;
  const overflow = routes.findIndex(
    (_, i) => i >= 64 && fleet.carAt(i).id === id,
  );
  assert.ok(overflow >= 64);
  for (const [i, z] of [
    [0, 6],
    [overflow, 11],
  ]) {
    routes[i].a[1] = z;
    routes[i].b[1] = z + 80;
  }
  fleet.update(0, camera.position, () => 0, undefined, camera);
  assert.equal(fleet.stats.renderedActors, 2);
  assert.equal(fleet.stats.closeActors, 2);
  assert.equal(fleet.stats.drawCalls, 1);
  assert.equal(close().length, 1);
  assert.equal(close()[0].count, 2);
});
