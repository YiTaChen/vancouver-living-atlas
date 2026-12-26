import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { cityModule } from './helpers/city-modules.mjs';

const { RocketRecoveryModel } = await import(
  cityModule('rocket-recovery-model')
);
const { recoveryFrame } = await import(cityModule('rocket-recovery'));
const { createRocketModel, disposeRocketObject } = await import(
  cityModule('assets/rocket')
);

function setup(kind) {
  const model = createRocketModel(kind),
    rig = new RocketRecoveryModel(kind);
  model.build(1);
  model.fire(0, 0);
  for (const side of model.strapOns) side.visible = false;
  const engine = model.upper.getObjectByName('Upper-stage vacuum engine');
  engine.visible = true;
  model.booster.add(rig.booster);
  rig.bind(model.upper);
  const frame = (time, snow = 0, night = 0) => {
    const f = { ...recoveryFrame(time, 125000, model.radius), snow, night };
    model.upper.visible = !f.booster;
    model.booster.visible = f.booster;
    rig.update(f);
    return f;
  };
  return { model, rig, engine, frame };
}

test('the same ship passes from attitude control to one orbital burn, plasma, then a three-engine landing', () => {
  const { model, rig, engine, frame } = setup('super-heavy');
  const metal = model.upper.getObjectByName('Titan ogive nose').material;
  const baseline = metal.emissive.clone();
  const flap = model.upper.getObjectByName('Titan aft control flap');
  const active = rig.vehicle.getObjectByName('Aft control flap');
  const jet = rig.vehicle.getObjectByName('Attitude control jets');
  const plume = rig.vehicle.getObjectByName('Landing burn');
  const plasma = rig.vehicle.getObjectByName(
    'Compression layer and ionized wake',
  );
  assert.equal(flap.visible, false);
  assert.equal(engine.visible, false);
  frame(0.1);
  assert.equal(
    rig.booster.getObjectByName('Attitude control jets').visible,
    true,
  );
  frame(13);
  assert.equal(rig.vehicle.visible, true);
  assert.equal(jet.visible, true);
  frame(16);
  assert.equal(plume.visible, true);
  assert.equal(plume.children.filter((m) => m.visible).length, 1);
  assert.equal(jet.visible, false);
  const initial = active.rotation.y;
  frame(24);
  assert.equal(plasma.visible, true);
  assert.equal(plume.visible, false);
  assert.ok(Math.abs(initial - active.rotation.y) > 0.5);
  frame(34);
  assert.equal(plasma.visible, false);
  assert.equal(plume.visible, true);
  assert.equal(plume.children.filter((m) => m.visible).length, 3);
  frame(37);
  assert.equal(plume.children.filter((m) => m.visible).length, 2);
  frame(40.5);
  assert.equal(plume.children.filter((m) => m.visible).length, 1);
  frame(34);
  const snow = rig.ship.getObjectByName('Snow on perimeter and roofs');
  const steam = rig.ship.getObjectByName('Quench steam and windblown snow');
  assert.equal(snow.visible, false);
  assert.equal(steam.visible, false);
  frame(40, 1, 1);
  assert.equal(snow.visible, true);
  assert.equal(steam.visible, true);
  assert.equal(steam.material.uniforms.night.value, 1);
  assert.ok(metal.emissive.r > baseline.r);
  frame(44);
  assert.equal(plume.visible, false);
  assert.equal(steam.visible, false);
  const disposals = new Map();
  for (const root of [rig.ship, rig.booster, rig.vehicle])
    root.traverse((o) => {
      if (!o.isMesh) return;
      for (const resource of [o.geometry, o.material]) {
        if (disposals.has(resource)) continue;
        disposals.set(resource, 0);
        resource.addEventListener('dispose', () =>
          disposals.set(resource, disposals.get(resource) + 1),
        );
      }
    });
  rig.dispose();
  rig.dispose();
  assert.ok(
    disposals.size > 0 && [...disposals.values()].every((count) => count === 1),
  );
  assert.equal(engine.visible, true);
  assert.ok(metal.emissive.equals(baseline));
  assert.equal(flap.visible, true);
  assert.equal(rig.vehicle.parent, null);
  assert.equal(rig.booster.parent, null);
  disposeRocketObject(model.group);
});

for (const kind of ['small', 'large', 'super-heavy']) {
  test(
    kind + ': both stages clear the moving trusses and settle on the carriage',
    () => {
      const { model, rig, frame } = setup(kind);
      const arms = ['Port', 'Starboard'].map((name) =>
        rig.ship.getObjectByName(name + ' catch arm'),
      );
      const p = new THREE.Vector3(),
        m = new THREE.Matrix4();
      const r = model.radius,
        h = model.height;
      for (const contact of [10.25, 41]) {
        // Sample the actual body and fin vertices in moving jaw coordinates
        // through approach, both hinges closing, and the suspension stroke.
        for (let step = -40; step <= 9; step++) {
          const f = frame(contact + step * 0.1);
          const centerY = h * (f.booster ? 0.23 : 0.704);
          const lug = f.booster ? rig.boosterLugY : rig.lugY;
          const rail = rig.catchY - f.load * rig.stroke;
          model.group.rotation.set(f.pitch, 0, f.bank, 'YZX');
          model.group.position
            .set(f.lateral, rail + f.gap + centerY - lug, 0.24 * f.lateral)
            .sub(p.set(0, centerY, 0).applyQuaternion(model.group.quaternion));
          model.group.updateMatrixWorld(true);
          rig.ship.updateMatrixWorld(true);
          for (const arm of arms) {
            const inverse = arm.matrixWorld.clone().invert();
            if (step >= 0) {
              assert.equal(Math.abs(arm.rotation.y), 0);
              const world = arm.getWorldPosition(p);
              assert.ok(Math.abs(world.y - rail) < 1e-5);
              const z = Math.sign(world.z);
              p.set(f.booster ? 0 : r * 0.52 * z, lug, r * 1.51 * z)
                .applyMatrix4(model.group.matrixWorld)
                .applyMatrix4(inverse);
              assert.ok(
                Math.abs(p.y) < 0.002 &&
                  Math.abs(p.z) < 0.015 &&
                  Math.abs(p.x - 2.74) < 1,
              );
            }
            model.group.traverseVisible((o) => {
              if (!o.isMesh || o.material.transparent) return;
              const vertices = o.geometry.getAttribute('position');
              m.multiplyMatrices(inverse, o.matrixWorld);
              for (let i = 0; i < vertices.count; i++) {
                p.fromBufferAttribute(vertices, i).applyMatrix4(m);
                if (
                  p.x < 0 ||
                  p.x > 4.86 ||
                  Math.abs(p.z) > 0.245 ||
                  p.y < -1.48 + 0.228 * p.x ||
                  p.y >= -0.002
                )
                  continue;
                assert.fail(
                  kind +
                    ' ' +
                    o.name +
                    ' intersects ' +
                    arm.name +
                    ' at t=' +
                    f.time +
                    ' local ' +
                    p.toArray(),
                );
              }
            });
          }
        }
      }
      rig.dispose();
      disposeRocketObject(model.group);
    },
  );
}
