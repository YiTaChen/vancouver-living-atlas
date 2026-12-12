import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { cityModule } from './helpers/city-modules.mjs';
const { STREET_FLEET, makeStreetCar, streetCar } = await import(
  cityModule('street-fleet')
);
const { buildStreetBody } = await import(cityModule('assets/street-car'));
const { TrafficVehicleAssets } = await import(cityModule('traffic-vehicles'));
const { TrafficNightLights } = await import(cityModule('traffic-night-lights'));
const { garageProjection } = await import(cityModule('garage-projection'));
const civilian = STREET_FLEET.filter((v) => v.id !== 'patrol');
const digest = (data) => createHash('sha256').update(data).digest('hex');
const load = async (url) => {
  const buffer = readFileSync(
    new URL('../public' + url.split('?')[0], import.meta.url),
  );
  return new GLTFLoader().parseAsync(
    buffer.buffer.slice(
      buffer.byteOffset,
      buffer.byteOffset + buffer.byteLength,
    ),
    '',
  );
};
const fleetOf = async (count) => {
  const routes = Array.from({ length: count }, (_, i) => ({
    a: [i * 4, 0],
    b: [i * 4, 100],
    length: 100,
    speed: 9,
    phase: 0.23,
  }));
  const fleet = new TrafficVehicleAssets(routes, new THREE.Group(), load, true);
  await fleet.ready;
  return { fleet, routes };
};

test('all street designs have independent player shells, four driven wheels, shared finishes and bounded NPC LODs', () => {
  assert.equal(civilian.length, 12);
  assert.throws(() => streetCar('missing'), RangeError);
  const shapes = new Set();
  for (const spec of STREET_FLEET) {
    const car = makeStreetCar(spec.id, 0x119988);
    const [body, ...wheels] = car.group.children;
    assert.equal(wheels.length, 4);
    assert.equal(new Set(wheels.map((w) => w.geometry)).size, 1);
    assert.equal(new Set(car.group.children.map((m) => m.material)).size, 1);
    assert.equal(car.group.userData.paint, 0x119988);
    const bounds = new THREE.Box3().setFromObject(car.group);
    assert(Math.abs(bounds.min.y) < 1e-5);
    assert(bounds.max.y >= spec.height - 0.001 && bounds.max.y < 2.5);
    assert(bounds.getSize(new THREE.Vector3()).x < 2.32);
    assert(bounds.getSize(new THREE.Vector3()).z < 5);
    assert(
      spec.width <= 2 && spec.length <= 4.8 && spec.eyeHeight < spec.height,
    );
    shapes.add(digest(body.geometry.attributes.position.array));
    car.update(3, 0.5);
    for (const wheel of wheels) {
      assert.equal(wheel.rotation.x, 3 / spec.radius);
      assert.equal(wheel.rotation.y, wheel.position.z > 0 ? 0.21 : 0);
    }
    let disposals = 0;
    for (const resource of [body.geometry, body.material, wheels[0].geometry])
      resource.addEventListener('dispose', () => disposals++);
    car.dispose();
    car.dispose();
    assert.equal(disposals, 3);
    for (const [detail, limit] of [
      ['near', 1252],
      ['mid', 564],
    ]) {
      const geometry = buildStreetBody(spec, detail);
      assert(geometry.index.count / 3 <= limit);
      for (const attr of Object.values(geometry.attributes))
        assert(attr.array.every(Number.isFinite));
      const pivots = new Set();
      const {
        trafficWheel: anchors,
        normal,
        fleetFinish,
      } = geometry.attributes;
      const coatings = new Set();
      for (let i = 0; i < anchors.count; i++) {
        assert(
          Math.abs(
            Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)) - 1,
          ) < 1e-4,
        );
        coatings.add(fleetFinish.getX(i));
        if (!anchors.getW(i)) continue;
        assert(Math.abs(anchors.getW(i) - spec.radius) < 1e-5);
        assert(Math.abs(anchors.getY(i) - spec.radius) < 1e-5);
        pivots.add([anchors.getX(i), anchors.getZ(i)].join(','));
      }
      assert.equal(pivots.size, 4);
      assert.equal(coatings.size, 2);
      geometry.dispose();
    }
  }
  assert.equal(shapes.size, STREET_FLEET.length);
});

test('traffic colour, route, wheel phase and lamp poses match the cars available to a player', async () => {
  const { fleet, routes } = await fleetOf(12);
  const observer = new THREE.Vector3(0, 2, 20);
  const lamps = new TrafficNightLights(new THREE.Group());
  const callbacks = [];
  try {
    lamps.beginFrame(observer, {
      nightAmount: 1,
      quality: 'high',
      downtownAt: () => 0,
      roadHeight: () => 0,
    });
    for (const route of routes) route.odometer = 4.123;
    fleet.update(
      95,
      observer,
      () => 2,
      (model, matrix, i) => {
        callbacks.push(i);
        lamps.addVehicle(model, matrix);
      },
      undefined,
      false,
      (_, route) => route.phase,
    );
    lamps.endFrame();
    assert.equal(lamps.stats.vehicles, 12);
    assert.equal(callbacks.length, 12);
    assert.equal(fleet.stats.drawCalls, 12);
    assert.equal(fleet.stats.assetBytes, 18484 + 18468);
    const cars = routes.map((r, i) => fleet.carAt(i));
    assert.deepEqual(
      new Set(cars.map((v) => v.id)),
      new Set(civilian.map((c) => c.id)),
    );
    for (const car of cars) {
      const spec = streetCar(car.id);
      assert.equal(fleet.nearestCar(car.x, 2, 23, 1).id, car.id);
      assert.equal(fleet.nearestCar(car.x, 6, 23, 1), null);
      assert.equal(car.speed, 9);
      assert.equal(car.z, 23);
      const mesh = fleet.group.getObjectByName(
        'Traffic ' + car.id + ' LOD0 fleet',
      );
      const color = new THREE.Color();
      mesh.getColorAt(0, color);
      assert.equal(color.getHex(), car.paint);
      assert(
        Math.abs(
          mesh.geometry.attributes.trafficTravel.getX(0) -
            (4.123 % (2 * Math.PI * spec.radius)),
        ) < 1e-6,
      );
      const matrix = new THREE.Matrix4();
      lamps.group.children[0].getMatrixAt(car.index * 2, matrix);
      assert(
        Math.abs(matrix.elements[14] - car.z - spec.length / 2 - 0.022) < 1e-5,
      );
      const shader = {
        vertexShader: THREE.ShaderLib.standard.vertexShader,
        fragmentShader: THREE.ShaderLib.standard.fragmentShader,
        uniforms: {},
      };
      mesh.material.onBeforeCompile(shader);
      assert.match(shader.vertexShader, /rotateTrafficWheel/);
      assert.match(
        shader.vertexShader,
        /mix\(color.rgb, vColor.rgb, fleetFinish.x\)/,
      );
      assert.match(shader.fragmentShader, /vFleetSurface.y/);
    }
    fleet.update(0, new THREE.Vector3(0, 1200, 0), () => 2);
    assert.equal(fleet.stats.triangles, 116 * 12);
    assert.deepEqual(
      cars,
      routes.map((r, i) => fleet.carAt(i)),
    );
  } finally {
    fleet.dispose();
    lamps.dispose();
  }
});

test('taking is atomic, cancels on failed entry and returns only outside both the view and the nearby radius', async () => {
  const { fleet, routes } = await fleetOf(1);
  const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 500);
  camera.position.set(0, 1, 20);
  camera.lookAt(0, 1, 100);
  const count = () => {
    let visits = 0;
    fleet.update(
      0,
      camera.position,
      () => 0,
      () => visits++,
      camera,
    );
    return visits;
  };
  try {
    assert.equal(fleet.takeCar(0), false);
    assert.equal(count(), 1);
    assert.equal(fleet.takeCar(0), true);
    assert.equal(fleet.takeCar(0), false);
    assert.equal(fleet.carAt(0), null);
    assert.equal(fleet.nearestCar(0, 0, 23), null);
    fleet.cancelTake(0);
    assert.equal(fleet.carAt(0).index, 0);
    assert.equal(fleet.takeCar(0), true);
    fleet.returnCar(0);
    assert.equal(count(), 0);
    assert.equal(fleet.stats.drawCalls, 0);
    camera.lookAt(0, 1, 0);
    count();
    assert.equal(count(), 0);
    camera.lookAt(0, 1, 100);
    count();
    routes[0].phase = 0.96;
    assert.equal(count(), 0, 'distant but visible');
    camera.lookAt(0, 1, 0);
    count();
    assert.equal(count(), 1);
    assert.equal(fleet.isTaken(0), false);
    assert.equal(fleet.stats.renderedActors, 0);
    assert.equal(fleet.carAt(0).z, 96);
  } finally {
    fleet.dispose();
  }
  assert.equal(fleet.carAt(0), null);
});

test('garage previews are deterministic, distinguish all profiles, rotate and use the acquired paint', () => {
  const previews = new Set();
  for (const spec of STREET_FLEET) {
    const make = (paint) => garageProjection(spec.id, paint, 240, 120);
    const scene = make(spec.paint);
    const pixels = scene.render(-0.973);
    const visible = pixels.filter((v, i) => i % 4 === 3 && v > 0).length;
    assert(visible > 3500 && visible < 20000);
    const first = digest(pixels);
    previews.add(first);
    assert.notEqual(digest(scene.render(1.5)), first);
    assert.equal(digest(scene.render(-0.973)), first);
    const changed = make(0x123456);
    assert.notEqual(digest(changed.render(-0.973)), first);
    scene.dispose();
    changed.dispose();
  }
  assert.equal(previews.size, STREET_FLEET.length);
});
