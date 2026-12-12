import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { cityModule } from './helpers/city-modules.mjs';
const { NeighbourhoodDetails, CURB_SLOTS } = await import(
  cityModule('neighbourhood-details')
);
const { TrafficStop } = await import(cityModule('traffic-stop'));
const { project } = await import(cityModule('geo'));
const { streetCar } = await import(cityModule('street-car-specs'));

test('parked player meshes stream once, share paint-safe geometry and release their cache', () => {
  const city = {
    scene: new THREE.Scene(),
    camera: new THREE.PerspectiveCamera(),
    uniforms: { night: { value: 0 }, time: { value: 0 } },
    settings: { traffic: true, buildings: false, terrain: true },
    data: {},
    elevation: () => 0,
  };
  const district = new NeighbourhoodDetails(city);
  const spec = streetCar('hatch');
  const slots = CURB_SLOTS.filter((slot) => slot[4] === spec.id);
  assert.equal(district.root.children.length, 0);
  for (const [, x, z] of slots) {
    city.camera.position.set(x, 2, z);
    district.update();
  }
  const meshes = district.root.children.filter(
    (m) => m.name === 'Curbside ' + spec.name,
  );
  assert.equal(meshes.length, 2);
  const g = meshes[0].geometry;
  assert.equal(g, meshes[1].geometry);
  assert(g.index.count > 10000);
  const { color, fleetFinish } = g.attributes;
  const tint = new THREE.Color(spec.paint);
  const v =
    fleetFinish.array.findIndex((mask, i) => i % 3 === 0 && mask === 1) / 3;
  assert(Math.abs(color.getX(v) / tint.r - color.getY(v) / tint.g) < 1e-5);
  let released = 0;
  g.addEventListener('dispose', () => released++);
  district.dispose();
  assert.equal(released, 1);
});

test('the original speeding patrol loads on approach and opens its real front door', () => {
  const e = {
    scene: new THREE.Scene(),
    uniforms: { night: { value: 0 } },
    settings: { mode: 'drive' },
  };
  e.neighbourhoodDetails = new NeighbourhoodDetails(e);
  const [x, z] = project([-123.1258, 49.2831]);
  const nav = {
    e,
    mode: 'drive',
    surface: 'ground',
    speed: 32,
    yaw: 0,
    position: new THREE.Vector3(x, 0, z),
    clearGround: () => true,
    groundHeight: () => 0,
    keys: new Set(),
    setTouchAxes() {},
  };
  const stop = new TrafficStop(nav);
  const car = () => stop.car.getObjectByName('Harbour Unit · traffic stop');
  assert.equal(car(), undefined);
  for (let i = 0; i < 50; i++) stop.update(0.1);
  const shell = car().geometry;
  assert(shell.index.count > 10000);
  assert.equal(stop.door.visible, false);
  nav.speed = 0;
  for (let i = 0; i < 10; i++) stop.update(0.1);
  const door = stop.door.children[0].geometry;
  assert(stop.door.visible && stop.door.rotation.y < 0);
  assert.equal(door.attributes.position, shell.attributes.position);
  assert(door.index.count > 0);
  assert.equal(shell.drawRange.count + door.index.count, shell.index.count);
  stop.cancel();
  assert.equal(stop.door.visible, false);
  assert.equal(shell.drawRange.count, Infinity);
  stop.destroy();
  e.neighbourhoodDetails.dispose();
  assert.equal(e.scene.children.length, 0);
});
