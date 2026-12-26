import * as THREE from 'three';
import { ROCKET_CONFIGS, type RocketKind } from '../rocket-state';
import {
  RecoveryParts,
  steel,
  graphite,
  iron,
} from './rocket-recovery-geometry';

/** Short deployable Earth observation payload. All dimensions use body radii.
 * The two solar wings remain folded until the bus has cleared the door. */
export function createPayload(kind: RocketKind) {
  const { radius: r, height: h } = ROCKET_CONFIGS[kind];
  const rig = new THREE.Group();
  rig.name = 'Salish Sea imaging satellite';
  rig.scale.setScalar(r);
  rig.rotation.y = Math.PI;
  rig.position.set(0, h * 0.687, 0);
  const surface = new THREE.MeshStandardMaterial({
    vertexColors: true,
    metalness: 0.4,
    roughness: 0.43,
  });
  const amber = 0xd99c3a;
  const port = new RecoveryParts();
  port.box(iron, [0.993, 0, 0], [0.086, 1.1, 0.98]);
  port.box(graphite, [1.038, 0, 0], [0.016, 0.917, 0.861]);
  for (const side of [-1, 1]) {
    port.box(steel, [1.046, 0.491 * side, 0], [0.04, 0.047, 0.91]);
    port.box(amber, [1.045, 0, 0.464 * side], [0.05, 0.69, 0.04]);
  }
  port.mesh(rig, 'Deployment port', surface);
  const door = new RecoveryParts();
  door.box(steel, [0, -0.48, 0], [0.052, 0.95, 0.917]);
  for (let i = 0; i < 5; i++)
    door.box(iron, [0.03, -0.1 - 0.184 * i, 0], [0.031, 0.021, 0.816]);
  const hatch = door.mesh(rig, 'Payload door', surface);
  hatch.position.set(1.08, 0.475, 0);
  const bus = new THREE.Group();
  rig.add(bus);
  const chassis = new RecoveryParts();
  chassis.box(amber, [0, 0, 0], [0.56, 0.67, 0.47]);
  for (const s of [-1, 1]) {
    chassis.box(steel, [s * 0.276, 0, 0], [0.04, 0.7, 0.5]);
    chassis.box(iron, [0, s * 0.333, 0], [0.524, 0.052, 0.494]);
    chassis.box(steel, [0, s * 0.384, 0], [0.089, 0.088, 0.08]);
    chassis.box(steel, [s * 0.178, 0, 0.24], [0.057, 0.69, 0.029]);
  }
  chassis.box(iron, [0, 0, 0.275], [0.25, 0.34, 0.065]);
  chassis.box(0x57c4ff, [0, 0, 0.314], [0.174, 0.167, 0.024]);
  chassis.mesh(bus, 'Gold insulated optical bus', surface);
  const wings = [-1, 1].map((sign) => {
    const sheet = new RecoveryParts();
    sheet.box(steel, [0, sign * 0.68, 0], [0.04, 1.36, 0.645]);
    for (let j = 0; j < 8; j++)
      for (let k = -1; k < 2; k++) {
        sheet.box(
          j % 2 ? 0x204c9a : 0x3764b5,
          [0.021, sign * (0.09 + 0.168 * j), 0.208 * k],
          [0.012, 0.148, 0.193],
        );
      }
    const wing = sheet.mesh(bus, 'Tracking solar array', surface);
    wing.position.set(0, sign * 0.413, 0);
    return wing;
  });
  const ease = THREE.MathUtils.smoothstep;
  return {
    rig,
    update(time: number) {
      const opening = ease(time, 1.55, 2.58) * (1 - ease(time, 4.09, 5.2));
      hatch.rotation.z = opening * 1.81;
      bus.visible = time > 2.41;
      const t = Math.max(0, time - 2.41);
      bus.position.set(0.708 + 0.778 * t, 0.062 * t, 0.089 * t);
      bus.rotation.set(
        t * 0.062,
        -0.35 * ease(time, 4, 7),
        0.33 * ease(time, 4, 9),
      );
      const spread = ease(time, 4.45, 6.4);
      wings.forEach((w, i) => {
        w.scale.y = 0.01 + 0.99 * spread;
        w.rotation.y = (i ? -1 : 1) * (1 - spread) * 1.5;
      });
    },
  };
}
