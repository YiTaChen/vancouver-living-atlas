import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { cityModule } from './helpers/city-modules.mjs';

const { createLaunchPad } = await import(
  cityModule('assets/rocket-launch-pad')
);
const { RocketRecoveryModel } = await import(
  cityModule('rocket-recovery-model')
);
const { ROCKET_CONFIGS, createRocket, launchRocket, stepRocket } = await import(
  cityModule('rocket-state')
);

for (const [kind, config] of Object.entries(ROCKET_CONFIGS)) {
  test(
    kind + ': the deluge, valves and arms clear the real stack before liftoff',
    (t) => {
      const pad = createLaunchPad(kind);
      t.after(() => pad.dispose());
      let state = createRocket(kind, 0, 0, 0, { kind: 'platform' });
      const sample = () => {
        pad.update(state, state.elapsed, 0, 0);
        pad.group.updateMatrixWorld(true);
      };
      const advance = (until) => {
        for (let i = 0; i < 400 && !until(); i++)
          state = stepRocket(state, {}, 0.1);
        assert.ok(until(), 'mission progresses to the next launch event');
        sample();
      };
      const find = (name) => pad.group.getObjectByName(name);
      const port = find('Port launch arm'),
        starboard = find('Starboard launch arm');
      const umbilical = find('Ship quick disconnect'),
        shoe = find('Retracting feed coupler');
      const vapor = find('Cryogenic bleed and water deluge');
      const steam = find('Quench steam and windblown snow');
      sample();
      assert.equal(vapor.visible, false);
      assert.equal(steam.visible, false);
      assert.ok(find('Sea deck and fenders'));
      assert.equal(
        !!find('Four offshore landing aprons'),
        kind === 'super-heavy',
      );
      const complete = new THREE.Box3().setFromObject(pad.group);
      assert.ok(complete.min.y < -3 && complete.max.y > config.height);
      const recovery = new RocketRecoveryModel(kind);
      t.after(() => recovery.dispose());
      const returnMast = new THREE.Box3().setFromObject(recovery.ship).max.y;
      assert.ok(
        Math.abs(returnMast - complete.max.y) < 1e-4,
        'the return view has the same tower skyline',
      );

      advance(() => state.phase === 'ready');
      assert.equal(vapor.visible, true);
      assert.equal(vapor.material.uniforms.flood.value, 0);
      assert.equal(Math.abs(port.rotation.y), 0);
      const connected = shoe.position.x;
      const face = new THREE.Box3().setFromObject(shoe).max.x / config.radius;
      assert.ok(
        face < -1 && face > -1.04,
        'supply shoe touches the outer skin',
      );
      state = launchRocket(state);
      advance(() => state.countdown < 0.3);
      assert.ok(port.rotation.y < -0.9);
      assert.equal(starboard.rotation.y, -port.rotation.y);
      assert.equal(shoe.position.x, connected);
      assert.equal(vapor.material.uniforms.flood.value, 1);
      assert.equal(steam.visible, false);
      advance(
        () =>
          state.phase === 'ignition' &&
          state.phaseElapsed >= config.ignitionDuration * 0.4,
      );
      assert.ok(shoe.position.x < connected - 0.21);
      assert.ok(umbilical.rotation.y < 0);
      assert.ok(steam.visible && vapor.material.uniforms.hot.value > 0);
      advance(() => state.phase === 'flight');
      assert.ok(umbilical.rotation.y < -1.4);
      assert.equal(pad.group.visible, true);
      assert.equal(vapor.material.uniforms.cutoff.value, 1);
      // Both jaws must completely clear even the outermost side boosters.
      const v = new THREE.Vector3();
      for (const arm of [port, starboard, umbilical]) {
        arm.traverse((m) => {
          if (!m.isMesh) return;
          const positions = m.geometry.attributes.position;
          for (let i = 0; i < positions.count; i++) {
            v.fromBufferAttribute(positions, i).applyMatrix4(m.matrixWorld);
            assert.ok(
              Math.hypot(v.x, v.z) > config.footprintRadius,
              'no fin can strike an open arm',
            );
          }
        });
      }
      advance(() => state.flightElapsed > 4.2);
      assert.equal(steam.visible, false);
      assert.equal(vapor.visible, false);
      advance(() => state.altitude > config.height * 31);
      assert.equal(
        pad.group.visible,
        true,
        'the pad remains in the onboard view',
      );
      advance(() => state.separation);
      assert.equal(pad.group.visible, false);
    },
  );
}

test('Land launches avoid building a marine platform and pad disposal releases all shared geometry once', () => {
  const pad = createLaunchPad('super-heavy');
  const scene = new THREE.Scene();
  scene.add(pad.group);
  const state = createRocket('super-heavy', 0, 0, 0, { kind: 'ground' });
  pad.update(state, 0, 0, 0);
  assert.equal(pad.group.getObjectByName('Sea deck and fenders'), undefined);
  const caps = pad.group.getObjectByName('Snow on launch tower');
  assert.equal(caps.material.visible, false);
  pad.update(state, 1, 1, 1);
  assert.equal(caps.material.visible, true);
  assert.equal(caps.material.opacity, 1);
  assert.equal(
    pad.group.getObjectByName('Cryogenic bleed and water deluge').material
      .uniforms.night.value,
    1,
  );
  const counts = new Map();
  let meshes = 0;
  pad.group.traverse((o) => {
    if (!o.isMesh) return;
    meshes++;
    for (const resource of [o.geometry, o.material]) {
      if (counts.has(resource)) continue;
      counts.set(resource, 0);
      resource.addEventListener('dispose', () =>
        counts.set(resource, counts.get(resource) + 1),
      );
    }
  });
  assert.ok(
    meshes <= 16,
    'bounded draw count, independent of the number of beams or puffs',
  );
  pad.dispose();
  pad.dispose();
  assert.ok(counts.size > 0 && [...counts.values()].every((n) => n === 1));
  assert.equal(scene.children.length, 0);
});
