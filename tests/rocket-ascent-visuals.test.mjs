import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { cityModule } from './helpers/city-modules.mjs';

const {
  createRocket,
  launchRocket,
  stepRocket,
  sampleRocketEffects,
  ROCKET_CONFIGS,
  rocketDirection,
} = await import(cityModule('rocket-state'));
const { createRocketModel, disposeRocketObject } = await import(
  cityModule('assets/rocket')
);

function mount(t, kind) {
  const m = createRocketModel(kind);
  t.after(() => disposeRocketObject(m.group));
  const s = createRocket(kind, 0, 3, 0, { kind: 'platform', seed: 13 });
  s.phase = 'ready';
  s.buildProgress = 1;
  m.build(1);
  return { m, s };
}

function anchorAt(plume, y) {
  plume.geometry.computeBoundingBox();
  const expected = plume.parent.localToWorld(
    new THREE.Vector3(plume.position.x, y, plume.position.z),
  );
  for (const shell of [plume, plume.children[0]]) {
    shell.geometry.computeBoundingBox();
    const throat = shell.localToWorld(
      new THREE.Vector3(0, shell.geometry.boundingBox.min.y, 0),
    );
    assert(
      throat.distanceTo(expected) < 1e-5,
      'the shock train touches its bell',
    );
  }
}

for (const kind of Object.keys(ROCKET_CONFIGS)) {
  test(`${kind} keeps nozzle and shock train aligned across throttles and stages`, (t) => {
    const { m, s } = mount(t, kind);
    const upper = m.upper.getObjectByName('Six-bell orbital engine bay');
    assert(upper);
    assert(m.booster.getObjectByName('Hot-staging vent cage'));
    const expansion = m.flame.children[0].material.uniforms.uExpansion;
    m.group.quaternion.setFromEuler(new THREE.Euler(0.16, -0.11, 0.3));
    s.phase = 'flight';
    for (const orbital of [false, true]) {
      s.boosterAttached = !orbital;
      s.strapAttached = kind === 'super-heavy' && !orbital;
      s.stage = orbital ? 'upper' : s.strapAttached ? 'strap-on' : 'boost';
      s.altitude = orbital ? 60000 : 200;
      for (const p of [0.08, 0.39, 0.87, 1]) {
        s.throttle = p;
        m.stage(s);
        m.fire(sampleRocketEffects(s).engine, 34.4);
        assert.equal(m.flame.visible, true);
        assert.equal(expansion.value, orbital ? 1 : 0);
        const boost = kind === 'super-heavy' ? 0.005 : 0.004;
        const orbit =
          ROCKET_CONFIGS[kind].upperNozzleFraction +
          (kind === 'super-heavy' ? 0.005 : 0);
        anchorAt(m.flame, m.height * (orbital ? orbit : boost));
        if (kind === 'large') {
          const sides = m.group.children.filter(
            (child) => child.name === 'Atlas side booster exhaust',
          );
          assert.equal(sides.length, 2);
          for (const side of sides) {
            assert.equal(side.visible, !orbital);
            if (!orbital) anchorAt(side, m.height * 0.0025);
          }
        }
      }
      if (orbital) {
        m.flame.geometry.computeBoundingBox();
        const length =
          m.flame.scale.y *
          (m.flame.geometry.boundingBox.max.y -
            m.flame.geometry.boundingBox.min.y);
        assert(
          length > 0.3 * m.height,
          'normalize upper throttle against its own thrust',
        );
      }
    }
  });

  test(`${kind} shows a short transonic cone and a vented hot stage on a real ascent`, (t) => {
    const { m, s } = mount(t, kind);
    let state = launchRocket(s);
    const cone = m.group.getObjectByName('Transonic condensation');
    const vents = m.group.getObjectByName('Interstage vent plumes');
    const cloud = m.group.getObjectByName('Expanding separation wake');
    const cores = m.group.getObjectByName('Main nozzle ignition');
    const orbital = m.group.getObjectByName('Orbital nozzle ignition');
    const visible = [
      m.flame,
      ...m.strapPlumes,
      cone,
      vents,
      cloud,
      cores,
      orbital,
    ];
    let nearMach = 0,
      before = 0,
      after = 0,
      wake = 0,
      thinAir = 0;
    for (let frame = 0; frame < 1000 && state.phase !== 'space'; frame++) {
      state = stepRocket(state, {}, 0.1);
      const dir = rocketDirection(state.attitude);
      m.group.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        new THREE.Vector3(dir.x, dir.y, dir.z),
      );
      m.stage(state);
      const power = sampleRocketEffects(state).engine;
      m.fire(power, state.elapsed);
      if (cone.visible) {
        nearMach++;
        assert(
          state.speed > 250 && state.speed < 455 && state.altitude < 16000,
        );
      }
      if (state.separation) {
        const age = state.elapsed - state.separation.time;
        if (age > 1.16) assert(!cloud.visible && !vents.visible);
        if (age < 1.9) {
          assert(
            m.booster.position.y <= -7 * age + 1e-8,
            'the inertial booster remains behind the ship',
          );
          if (m.flame.visible) {
            m.flame.geometry.computeBoundingBox();
            const end =
              m.flame.position.y -
              m.flame.scale.y * m.flame.geometry.boundingBox.max.y;
            assert(
              end >= m.booster.position.y + m.height * 0.415 - 1e-5,
              'plume stays above the booster floor',
            );
          }
        }
      }
      if (state.altitude > 38000 && state.phase === 'flight') {
        thinAir++;
        assert.equal(m.flame.children[0].material.uniforms.uExpansion.value, 1);
      }
      if (cloud.visible) wake++;
      if (vents.visible || cone.visible) {
        if (vents.visible) {
          if (state.boosterAttached) {
            before++;
            assert(orbital.visible && cores.visible);
          } else after++;
        }
        m.fire(0, 0);
        assert(
          visible.every((o) => !o.visible),
          'no launch effects leak into a borrowed recovery model',
        );
        assert.equal(m.light.intensity, 0);
        m.fire(power, state.elapsed);
      }
    }
    assert.equal(state.phase, 'space');
    assert(nearMach > 2 && before > 1 && after > 1 && wake > 2 && thinAir > 0);
    assert(
      visible.every((o) => !o.visible),
      'all launch flows end at orbital insertion',
    );
  });
}

test('tower fill follows night and altitude and leaves fire emission intact', (t) => {
  const { m, s } = mount(t, 'super-heavy');
  const steel = m.group.getObjectByName('Titan ogive nose').material;
  const paint = m.strapOns[0].getObjectByName(
    'Titan external booster tank',
  ).material;
  s.fireIntensity = 0.5;
  m.stage(s, 1);
  m.damage(s, () => 0);
  assert(steel.emissive.b > 0.1 && paint.emissive.r > 0.08);
  for (const [altitude, night] of [
    [0, 0],
    [3 * m.height, 1],
  ]) {
    s.altitude = altitude;
    m.stage(s, night);
    m.damage(s, () => 0);
    assert.equal(steel.emissive.getHex(), 0);
    assert.equal(paint.emissive.r, 0.08);
  }
});
