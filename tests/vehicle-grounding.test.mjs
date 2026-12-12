import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { cityModule } from './helpers/city-modules.mjs';

const { installPilotContactShadow } = await import(
  cityModule('assets/vehicle-surface')
);
const { updateVehicleGrounding: update, disposeVehicleGrounding: dispose } =
  await import(cityModule('assets/vehicle-grounding'));
const { STREET_FLEET } = await import(cityModule('street-car-specs'));

const close = (actual, expected) =>
  assert.ok(Math.abs(actual - expected) < 1e-7, `${actual} ≠ ${expected}`);
const road = (x, z) => 8 + 0.081 * x - 0.12 * z;
function fixture() {
  const car = new THREE.Group(),
    classicCar = new THREE.Group(),
    roadster = { group: new THREE.Group() };
  const material = installPilotContactShadow(
    new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0.23,
      depthWrite: false,
    }),
  );
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 4.9), material);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.05;
  car.add(shadow, classicCar, roadster.group);
  car.position.set(5, road(5, -8) + 0.2, -8);
  car.rotation.y = 0.71;
  let samples = 0;
  const n = {
    mode: 'drive',
    surface: 'ground',
    car,
    classicCar,
    roadster,
    carModel: 'classic',
  };
  const city = {
    navigation: n,
    settings: { mode: 'drive' },
    data: {
      roadSurface: {
        sample(x, z) {
          samples++;
          return road(x, z);
        },
      },
    },
  };
  return { city, n, shadow, material, count: () => samples };
}

test('one pilot draw covers every wheelbase and follows both grade and bank without moving the navigation root', () => {
  const { city, n, shadow, material, count } = fixture();
  const key = material.customProgramCacheKey(),
    compile = material.onBeforeCompile;
  const start = n.car.position.clone(),
    rotation = n.car.quaternion.clone();
  const shader = { ...THREE.ShaderLib.basic, uniforms: {} };
  let prev;
  for (const [index, profile] of STREET_FLEET.entries()) {
    const group = new THREE.Group();
    n.car.add(group);
    n.streetVehicle = { profile, model: { group } };
    update(city);
    if (index === 0) {
      material.onBeforeCompile(shader);
      assert.match(shader.fragmentShader, /atlasContactWeight/);
      assert.match(shader.fragmentShader, /wheelCore/);
      assert.match(material.customProgramCacheKey(), /wheel-contact-v1/);
    }
    if (prev) close(prev.position.y, 0);
    assert.equal(shadow.geometry.type, 'PlaneGeometry');
    assert.equal(shadow.material, material);
    assert.equal(material.map, null);
    assert.equal(n.car.children.length, 4);
    assert.ok(start.equals(n.car.position));
    assert.ok(rotation.equals(n.car.quaternion));
    assert.deepEqual(shader.uniforms.atlasBody.value.toArray(), [
      profile.width / 2,
      profile.length / 2,
      profile.axle + profile.axleOffset,
      profile.axle - profile.axleOffset,
    ]);
    const { track, axle, axleOffset } = profile;
    close(shader.uniforms.atlasTrack.value, track);
    for (const x of [-track, track])
      for (const z of [axleOffset - axle, axleOffset + axle]) {
        const tyre = group.localToWorld(new THREE.Vector3(x, 0, z));
        close(tyre.y, road(tyre.x, tyre.z));
        const uv = shadow.localToWorld(
          new THREE.Vector3(x / shadow.scale.x, -z / shadow.scale.y, 0),
        );
        close(uv.distanceTo(tyre), 0.032);
      }
    const calls = count();
    update(city);
    assert.equal(count(), calls);
    prev = group;
    group.removeFromParent();
  }
  dispose(city);
  dispose(city);
  close(prev.position.y, 0);
  assert.equal(n.car.matrixAutoUpdate, true);
  assert.equal(material.customProgramCacheKey(), key);
  assert.equal(material.onBeforeCompile, compile);
  close(shadow.position.y, 0.05);
  assert.deepEqual(shadow.scale.toArray(), [1, 1, 1]);
  assert.ok(shadow.visible);
});

test('cabin, water, on foot and teleport clear the old pose, and both original chassis use their own tyre offset', () => {
  const { city, n, shadow, material } = fixture();
  update(city);
  const shader = { ...THREE.ShaderLib.basic, uniforms: {} };
  material.onBeforeCompile(shader);
  close(shader.uniforms.atlasTrack.value, 0.841);
  close(n.car.matrix.elements[13], n.car.position.y - 0.2);
  n.car.visible = false;
  update(city);
  close(n.classicCar.position.y, 0);
  assert.ok(!shadow.visible);
  n.car.visible = true;
  n.carModel = 'roadster';
  update(city);
  close(shader.uniforms.atlasTrack.value, 0.837);
  assert.ok(shadow.visible);
  close(n.car.matrix.elements[13], n.car.position.y - 0.21);
  n.car.position.set(-34, road(-34, 12) + 0.2, 12);
  n.car.rotation.y = 1.13;
  update(city);
  const wheel = n.roadster.group.localToWorld(
    new THREE.Vector3(-0.837, 0.01, 1.38),
  );
  assert.ok(Math.abs(wheel.y - road(wheel.x, wheel.z)) < 0.0002);
  n.surface = 'water';
  update(city);
  assert.ok(!shadow.visible);
  n.surface = 'ground';
  update(city);
  assert.ok(shadow.visible);
  city.settings.mode = 'walk';
  update(city);
  assert.ok(!shadow.visible);
  close(n.roadster.group.position.y, 0);
  dispose(city);
});

test('a crossing deck must match the selected layer, id and mode and never uses the asphalt below', () => {
  const { city, n, shadow, count } = fixture();
  n.surface = 'bridge';
  n.surfaceId = 'causeway';
  n.surfaceLayer = 3;
  n.car.position.set(0, 20, 0);
  const deck = {
    surfaceId: n.surfaceId,
    layer: 3,
    allowedModes: ['drive'],
    y: 20,
  };
  city.data.travelSurfaces = {
    lookup: () => [
      { ...deck, layer: 4, y: 21 },
      { ...deck, surfaceId: 'rail', y: 20.3 },
      { ...deck, allowedModes: ['walk'], y: 20.5 },
      deck,
    ],
  };
  update(city);
  assert.ok(shadow.visible);
  close(shadow.position.y, 0.032);
  close(n.classicCar.position.y, 0);
  n.surfaceLayer = 2;
  update(city);
  assert.ok(!shadow.visible);
  n.surfaceId = undefined;
  n.reachableDeck = () => 20;
  update(city);
  assert.ok(shadow.visible);
  assert.equal(count(), 0);
  dispose(city);
});

test('a sibling scratch remains glued to the body as the road changes grade', () => {
  const { city, n } = fixture(),
    scratch = new THREE.Group(),
    part = new THREE.Group();
  n.car.add(scratch);
  n.classicCar.add(part);
  scratch.position.set(0.89, 0.63, -1.21);
  part.position.copy(scratch.position);
  for (const slope of [0.18, 0, -0.09]) {
    city.data.roadSurface.sample = (x) => 8 + slope * x;
    n.car.position.set(0, 8.2, slope * 10);
    update(city);
    const a = scratch.getWorldPosition(new THREE.Vector3()),
      b = part.getWorldPosition(new THREE.Vector3());
    close(a.distanceTo(b), 0);
    close((a.y - 8 - slope * a.x) / Math.hypot(1, slope), 0.63);
  }
  dispose(city);
});
