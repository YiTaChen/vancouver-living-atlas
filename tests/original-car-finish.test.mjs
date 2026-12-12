import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import * as THREE from 'three';
import { cityModule } from './helpers/city-modules.mjs';

const { buildStreetWheel } = await import(cityModule('assets/street-wheel'));
const { STREET_FLEET } = await import(cityModule('street-car-specs'));
const { makeRoadster } = await import(cityModule('assets/roadster'));
const { updateOriginalCarFinish, disposeOriginalCarFinish } = await import(
  cityModule('assets/original-car-finish')
);
const { VehicleDamageVisuals } = await import(
  cityModule('vehicle-damage-visuals')
);
const uniforms = () => ({
  skyHorizon: { value: new THREE.Color(0x7295a5) },
  night: { value: 0.8 },
});
const visibleWheels = (group) => {
  const wheels = [];
  group.traverseVisible((mesh) => {
    if (mesh.isMesh && mesh.name === 'Touring wheel') wheels.push(mesh);
  });
  return wheels;
};

function finiteMesh(g) {
  assert.ok(g.index);
  assert.deepEqual(
    Object.keys(g.attributes).sort((a, b) => a.localeCompare(b)),
    ['color', 'fleetFinish', 'normal', 'position'],
  );
  const { position, normal } = g.attributes;
  assert.ok(g.index.array.every((i) => i < position.count));
  for (const a of Object.values(g.attributes)) {
    assert.equal(a.count, position.count);
    assert.ok(a.array.every(Number.isFinite));
  }
  const n = new THREE.Vector3();
  for (let i = 0; i < normal.count; i++) {
    assert.ok(Math.abs(n.fromBufferAttribute(normal, i).length() - 1) < 1e-4);
  }
}
test('each player wheel is a distinct double-sided indexed design with an unchanged rolling radius', () => {
  const unique = new Set();
  const n = new THREE.Vector3(),
    p = new THREE.Vector3(),
    q = new THREE.Vector3();
  for (const spec of STREET_FLEET) {
    const wheel = buildStreetWheel(spec);
    try {
      finiteMesh(wheel);
      const { position, fleetFinish, normal } = wheel.attributes;
      const { min, max } = wheel.boundingBox;
      assert.ok(Math.abs(min.y + spec.radius) < 1e-7);
      assert.ok(Math.abs(max.y - spec.radius) < 1e-7);
      assert.ok(min.x === -max.x && max.x >= 0.105 && max.x <= 0.1275);
      assert.ok(wheel.index.count / 3 <= 4000);
      const hash = createHash('sha256').update(position.array).digest('hex');
      unique.add(hash);
      const sides = [0, 0];
      for (let i = 0; i < position.count; i++) {
        const x = position.getX(i);
        assert.equal(fleetFinish.getX(i), 0);
        assert.ok(
          Math.hypot(position.getY(i), position.getZ(i)) <= spec.radius + 1e-7,
        );
        if (fleetFinish.getZ(i) > 0.45 && Math.sign(x) * normal.getX(i) > 0.9)
          sides[Number(x > 0)]++;
      }
      assert.ok(sides[0] > 0, 'each face includes outward-facing metal');
      assert.equal(sides[0], sides[1]);
      // Check each winding against the actual interpolated normals on both sides.
      for (let i = 0; i < wheel.index.count; i += 3) {
        const j = wheel.index.getX(i);
        p.fromBufferAttribute(position, j);
        n.fromBufferAttribute(position, wheel.index.getX(i + 1))
          .sub(p)
          .cross(
            q.fromBufferAttribute(position, wheel.index.getX(i + 2)).sub(p),
          );
        assert.ok(n.lengthSq() > 1e-16);
        n.normalize();
        for (let k = 0; k < 3; k++)
          assert.ok(
            n.dot(q.fromBufferAttribute(normal, wheel.index.getX(i + k))) >
              0.85,
          );
      }
    } finally {
      wheel.dispose();
    }
  }
  assert.equal(unique.size, STREET_FLEET.length);
});

function fixture() {
  const car = new THREE.Group(),
    roadster = makeRoadster(),
    classicCar = new THREE.Group();
  const source = new THREE.Mesh(
    new THREE.BoxGeometry(1.95, 0.55, 4.5),
    new THREE.MeshStandardMaterial(),
  );
  classicCar.add(source);
  car.add(classicCar, roadster.group);
  roadster.group.visible = false;
  const condition = new VehicleDamageVisuals(car);
  const navigation = {
    car,
    classicCar,
    roadster,
    condition,
    carModel: 'classic',
    steering: 0.5,
    wheelDistance: 3.6,
  };
  const settings = { mode: 'drive' };
  const city = { navigation, settings, uniforms: uniforms() };
  return {
    city,
    navigation,
    source,
    dispose: () => {
      condition.dispose();
      disposeOriginalCarFinish(city);
      car.traverse((o) => {
        if (o.isMesh) {
          o.geometry.dispose();
          o.material.dispose();
        }
      });
    },
  };
}

test('a fleet vehicle never triggers a legacy rebuild and the Classic still dents, repairs, rolls and steers', () => {
  const { city, navigation: nav, source, dispose } = fixture();
  try {
    nav.streetVehicle = {};
    updateOriginalCarFinish(city);
    assert.ok(source.visible);
    assert.equal(nav.classicCar.children.length, 1);
    nav.streetVehicle = null;
    updateOriginalCarFinish(city);
    const wheels = visibleWheels(nav.classicCar);
    const body = nav.classicCar.getObjectByName('Classic touring saloon');
    const original = body.geometry;
    finiteMesh(original);
    const shader = {
      uniforms: {},
      vertexShader: THREE.ShaderLib.standard.vertexShader,
      fragmentShader: THREE.ShaderLib.standard.fragmentShader,
    };
    body.material.onBeforeCompile(shader);
    assert.equal(shader.uniforms.uTouringNight, city.uniforms.night);
    assert.match(shader.vertexShader, /attribute vec3 fleetFinish/);
    assert.match(shader.fragmentShader, /totalEmissiveRadiance/);
    assert.equal(wheels.length, 4);
    assert.equal(new Set(wheels.map((m) => m.geometry)).size, 1);
    assert.ok(!source.visible);
    for (const wheel of wheels) {
      assert.equal(wheel.rotation.x, 10);
      assert.equal(wheel.rotation.y, wheel.position.z > 0 ? 0.21 : 0);
      assert.equal(wheel.material, body.material);
      assert.equal(wheel.userData.vehicleDamageIgnore, true);
    }
    nav.car.visible = false; // cockpit mode still permits damage on the selected model.
    nav.condition.record({
      localPoint: [0.956, 0.675, -0.3],
      localNormal: [1, 0, 0],
      severity: 0.87,
      scrape: false,
      seed: 14,
    });
    assert.ok(nav.condition.stats().dentedVertices > 0);
    assert.ok(nav.condition.stats().triangles > 0);
    assert.notEqual(body.geometry, original);
    nav.condition.reset();
    assert.equal(body.geometry, original);
    const next = nav.condition.stats();
    updateOriginalCarFinish(city);
    assert.deepEqual(nav.condition.stats(), next);
    nav.classicCar.visible = false;
    nav.streetVehicle = {};
    updateOriginalCarFinish(city);
    assert.equal(nav.classicCar.visible, false);
    assert.equal(nav.classicCar.children.length, 6);
  } finally {
    dispose();
  }
});

test('stock tyres sit inside the wings and the sills sit below the hubs at rest', () => {
  const { city, navigation: nav, dispose } = fixture();
  try {
    nav.wheelDistance = 0;
    nav.steering = 0;
    for (const classic of [true, false]) {
      nav.classicCar.visible = classic;
      nav.roadster.group.visible = !classic;
      nav.carModel = classic ? 'classic' : 'roadster';
      updateOriginalCarFinish(city);
      const group = classic ? nav.classicCar : nav.roadster.group;
      const { geometry } = group.getObjectByName(
        classic ? 'Classic touring saloon' : 'Open roadster trim',
      );
      const { position } = geometry.attributes;
      // Measure at the middle of a door, excluding the undertray and exhaust.
      let sill = Infinity;
      for (let i = 0; i < position.count; i++) {
        if (
          Math.abs(position.getX(i)) > 0.84 &&
          Math.abs(position.getZ(i)) < 0.15
        )
          sill = Math.min(sill, position.getY(i));
      }
      assert.ok(sill > 0.12 && sill < 0.21, 'low sill with ground clearance');
      if (classic) {
        const size = geometry.boundingBox.getSize(new THREE.Vector3());
        assert.ok(size.y < 1.4 && geometry.boundingBox.max.y < 1.53);
        assert.ok(geometry.boundingBox.max.y / size.z > 0.3);
      }
      for (const wheel of visibleWheels(group)) {
        const center = wheel.getWorldPosition(new THREE.Vector3());
        const radius = wheel.geometry.boundingBox.max.y;
        assert.ok(Math.abs(center.y - radius - (classic ? 0 : 0.01)) < 1e-6);
        assert.ok(
          Math.abs(Math.abs(center.x) - (classic ? 0.841 : 0.837)) < 1e-6,
        );
        const outer = Math.abs(center.x) + wheel.geometry.boundingBox.max.x;
        let lip = Infinity,
          wing = 0;
        for (let i = 0; i < position.count; i++) {
          const y = position.getY(i),
            x = position.getX(i) * Math.sign(center.x);
          if (
            Math.abs(position.getZ(i) - center.z) > 0.002 ||
            x < 0.92 ||
            y < center.y + radius
          )
            continue;
          lip = Math.min(lip, y);
          wing = Math.max(wing, x);
        }
        const gap = lip - center.y - radius;
        assert.ok(gap > 0.025 && gap < 0.055, 'tyre crown clearance');
        assert.ok(outer <= wing, 'outer sidewall is under the fender');
      }
    }
  } finally {
    dispose();
  }
});

test('the open Roadster keeps the source pivots, glass and pilot, and added resources dispose once', () => {
  const { city, navigation: nav, dispose } = fixture();
  try {
    updateOriginalCarFinish(city);
    nav.classicCar.visible = false;
    nav.carModel = 'roadster';
    const root = nav.roadster.group;
    root.visible = true;
    const glass = root.getObjectByName('roadster/glass');
    const before = glass.geometry;
    const hooks = glass.material.customProgramCacheKey();
    const attributes = before.attributes;
    updateOriginalCarFinish(city);
    updateOriginalCarFinish(city);
    assert.equal(glass.geometry, before);
    assert.equal(glass.geometry.attributes, attributes);
    assert.equal(glass.material.transparent, true);
    const shader = {
      uniforms: {},
      vertexShader: THREE.ShaderLib.standard.vertexShader,
      fragmentShader: THREE.ShaderLib.standard.fragmentShader,
    };
    glass.material.onBeforeCompile(shader);
    assert.match(shader.fragmentShader, /atlasSurfaceWeight/);
    assert.equal(shader.uniforms.uCoachSky, city.uniforms.skyHorizon);
    const wheels = visibleWheels(root);
    assert.equal(wheels.length, 4);
    nav.roadster.update(3.5, 0.5);
    for (const wheel of wheels) {
      assert.equal(wheel.parent.rotation.x, 10);
      const pivot = wheel.parent.parent;
      assert.equal(pivot.rotation.y, pivot.userData.front ? 0.21 : 0);
    }
    const trim = root.getObjectByName('Open roadster trim');
    finiteMesh(trim.geometry);
    assert.equal(trim.userData.vehicleDamageIgnore, true);
    const extra = new Set();
    const classic = nav.classicCar.getObjectByName('Classic touring saloon');
    for (const group of [nav.classicCar, root])
      group.traverse((o) => {
        if (
          o.isMesh &&
          (o.material === trim.material || o.material === classic.material)
        ) {
          extra.add(o.material);
          extra.add(o.geometry);
        }
      });
    assert.equal(extra.size, 6);
    let released = 0;
    for (const resource of extra)
      resource.addEventListener('dispose', () => released++);
    nav.condition.dispose();
    disposeOriginalCarFinish(city);
    disposeOriginalCarFinish(city);
    assert.equal(released, 6);
    assert.equal(glass.material.customProgramCacheKey(), hooks);
    assert.equal(root.getObjectByName('Open roadster trim'), undefined);
  } finally {
    dispose();
  }
});

test('Tesla materials share the sky across lazy quality changes without changing geometry or duplicating hooks', async () => {
  const { createTeslaRoadster } = await import(
    cityModule('assets/tesla-roadster')
  );
  const model = createTeslaRoadster({ quality: 'low' });
  const city = {
    settings: { mode: 'tesla' },
    tesla: { model },
    uniforms: uniforms(),
  };
  const known = new Map();
  try {
    for (const quality of ['low', 'high', 'medium', 'low']) {
      model.setQuality(quality);
      const stats = model.stats();
      updateOriginalCarFinish(city);
      updateOriginalCarFinish(city);
      assert.deepEqual(model.stats(), stats);
      model.group.traverseVisible((o) => {
        if (!o.isMesh) return;
        const m = o.material,
          role = m.userData.semantic_role;
        if (!['paint', 'hood', 'carbon', 'titanium', 'glass'].includes(role))
          return;
        if (known.has(role)) assert.equal(m, known.get(role));
        known.set(role, m);
        const shader = {
          uniforms: {},
          vertexShader: THREE.ShaderLib.standard.vertexShader,
          fragmentShader: THREE.ShaderLib.standard.fragmentShader,
        };
        m.onBeforeCompile(shader);
        assert.equal(shader.uniforms.uCoachSky, city.uniforms.skyHorizon);
        assert.equal(
          shader.fragmentShader.match(/uniform vec3 uCoachSky;/g)?.length,
          1,
        );
        if (role === 'carbon') assert.match(shader.fragmentShader, /nearWeave/);
      });
    }
    for (const key of ['paint', 'carbon', 'titanium', 'glass'])
      assert.ok(known.has(key));
  } finally {
    model.dispose();
  }
});
