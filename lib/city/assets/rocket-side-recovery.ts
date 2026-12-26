import * as THREE from 'three';
import { deckVapor, flightPlumes } from './rocket-recovery-effects';
import {
  RecoveryParts,
  graphite,
  ice,
  iron,
  recoveryMetal,
  red,
  steel,
  yellow,
} from './rocket-recovery-geometry';

const { smoothstep } = THREE.MathUtils;
const up = new THREE.Vector3(0, 1, 0);
const hinge = 0.74,
  attach = 2.79;
const reach = 1.54,
  drop = 0.98,
  clearance = drop - hinge + 0.06;
const length = Math.hypot(reach, drop);
const deployed = Math.atan2(reach, -drop);

// Coordinates in core radii, in the local frame of the recovery pier. Leave
// the +X flight path and both ends of the tower's moving trusses unobstructed.
const berths = [
  { x: 1.1, z: -10.4, touchdown: 6.94 },
  { x: 1.1, z: 10.4, touchdown: 7.08 },
  { x: -1.8, z: -18.2, touchdown: 7.18 },
  { x: -1.8, z: 18.2, touchdown: 7.32 },
];

export function sideRecoveryDocks(parent: THREE.Group, metal: THREE.Material) {
  const slab = new RecoveryParts(),
    beacons = new RecoveryParts(),
    snow = new RecoveryParts();
  for (const { x, z } of berths) {
    slab.tube(iron, [x, -0.64, z], 3.91, 1.12, 16);
    slab.tube(red, [x, -0.26, z], 3.94, 0.1, 16);
    slab.tube(steel, [x, -0.085, z], 3.96, 0.15, 16);
    slab.tube(graphite, [x, -0.03, z], 3.29, 0.06, 48);
    for (const [inner, outer, color] of [
      [0.92, 0.99, ice],
      [2.52, 2.63, yellow],
      [3.11, 3.18, ice],
    ]) {
      slab.add(
        new THREE.RingGeometry(inner, outer, 64)
          .rotateX(-Math.PI / 2)
          .translate(x, 0.006, z),
        color,
      );
    }
    for (let j = 0; j < 24; j++) {
      const a = (j * Math.PI) / 12,
        u = Math.cos(a),
        v = Math.sin(a);
      if (j % 3 === 0)
        slab.beam(
          ice,
          [x + 1.22 * u, 0.01, z + 1.22 * v],
          [x + 2.22 * u, 0.01, z + 2.22 * v],
          0.063,
          0.018,
        );
      beacons.box(
        j % 6 ? 0xffc759 : ice,
        [x + 2.9 * u, 0.018, z + 2.9 * v],
        [0.1, 0.046, 0.1],
      );
      if (j % 3 !== 0) {
        slab.box(
          iron,
          [x + 3.68 * u, 0.068, z + 3.68 * v],
          [0.33, 0.154, 0.33],
        );
        snow.box(ice, [x + 3.68 * u, 0.157, z + 3.68 * v], [0.34, 0.036, 0.34]);
      }
    }
    const s = Math.sign(z);
    const outer = Math.abs(z) > 12;
    const dx = outer ? -0.9 : 0.31;
    const endZ = outer ? 15.2 : 7.15;
    slab.beam(
      iron,
      [0, -0.12, s * (endZ - 1.8)],
      [dx, -0.12, s * endZ],
      0.94,
      0.2,
    );
    for (const sign of [-1, 1]) {
      slab.beam(
        yellow,
        [sign * 0.45, 0.12, s * (endZ - 1.8)],
        [sign * 0.45 + dx, 0.12, s * endZ],
        0.05,
      );
      for (const t of [0, 0.5, 1])
        slab.tube(
          iron,
          [sign * 0.45 + dx * t, 0.04, s * (endZ - 1.8 + 1.8 * t)],
          0.026,
          0.2,
          6,
        );
    }
  }
  slab.mesh(parent, 'Four offshore landing aprons', metal);
  beacons.mesh(
    parent,
    'Runway perimeter lamps',
    new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
  );
  const caps = snow.mesh(
    parent,
    'Snow on landing zone barriers',
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
    }),
  );
  caps.castShadow = false;
  return (amount: number, night: number) => {
    caps.visible = amount > 0.005;
    const material = caps.material as THREE.MeshStandardMaterial;
    material.opacity = Math.min(1, amount * 1.8);
    material.emissive.setRGB(0.14 * night, 0.19 * night, 0.26 * night);
  };
}

/** Hinged lower beam with a foot that comes level just before touchdown.
 * A telescoping strut stays pinned between the upper bracket and that foot.
 * All sixteen sets of legs travel in two draws. */
function landingGear(parent: THREE.Group, metal: THREE.Material) {
  const leg = new RecoveryParts(),
    ram = new RecoveryParts();
  for (const sign of [-1, 1]) {
    leg.beam(graphite, [0, 0, sign * 0.16], [0, length, sign * 0.05], 0.083);
    leg.beam(
      steel,
      [0, 0, sign * 0.153],
      [0, length * 0.73, sign * 0.086],
      0.042,
    );
  }
  leg.box(iron, [0, 0, 0], [0.16, 0.13, 0.36]);
  leg.box(iron, [0, length * 0.4, 0], [0.076, length * 0.8, 0.11]);
  leg.box(yellow, [0, length * 0.93, 0], [0.101, 0.089, 0.132]);
  leg.add(
    new THREE.CylinderGeometry(0.14, 0.17, 0.12, 8)
      .rotateZ(deployed)
      .translate(0, length, 0),
    graphite,
  );
  ram.tube(steel, [0, 0.5, 0], 0.039, 1, 8);
  ram.tube(graphite, [0, 0.24, 0], 0.068, 0.48, 8);
  ram.tube(yellow, [0, 0.47, 0], 0.071, 0.02, 8);
  const batch = (parts: RecoveryParts, name: string) => {
    const template = parts.mesh(parent, name, metal);
    const instances = new THREE.InstancedMesh(template.geometry, metal, 16);
    template.removeFromParent();
    instances.name = name;
    instances.frustumCulled = false;
    instances.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    parent.add(instances);
    return instances;
  };
  const legs = batch(leg, 'Sixteen hinged landing legs');
  const struts = batch(ram, 'Sixteen telescoping actuators');
  const pose = new THREE.Matrix4(),
    scale = new THREE.Vector3(),
    q = new THREE.Quaternion(),
    a = new THREE.Vector3(),
    axis = new THREE.Euler(),
    delta = new THREE.Vector3();
  return {
    update(i: number, body: THREE.Group, deployment: number) {
      const angle = deployed * deployment;
      body.updateMatrix();
      for (let j = 0; j < 4; j++) {
        const theta = ((j + 0.5) * Math.PI) / 2;
        const u = Math.cos(theta),
          v = -Math.sin(theta);
        q.setFromEuler(axis.set(0, theta, -angle, 'YXZ'));
        pose
          .compose(a.set(0.46 * u, hinge, 0.46 * v), q, scale.setScalar(1))
          .premultiply(body.matrix);
        legs.setMatrixAt(i * 4 + j, pose);
        const dr = length * Math.sin(angle);
        delta.set(u * dr, hinge + length * Math.cos(angle) - attach, v * dr);
        scale.set(1, delta.length(), 1);
        q.setFromUnitVectors(up, delta.normalize());
        pose
          .compose(a.set(0.46 * u, attach, 0.46 * v), q, scale)
          .premultiply(body.matrix);
        struts.setMatrixAt(i * 4 + j, pose);
      }
      legs.instanceMatrix.needsUpdate = true;
      struts.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      legs.dispose();
      struts.dispose();
    },
  };
}

/** Return-only hardware on the smaller tanks. Build the exposed grid fins,
 * insulated tail, hinge brackets and nozzle cooling bands once per mission. */
function sideHardware(parent: THREE.Group, metal: THREE.Material, h: number) {
  const parts = new RecoveryParts();
  parts.tube(graphite, [0, 1.31, 0], 0.448, 1.19, 28);
  for (const [y, r] of [
    [0.006, 0.396],
    [0.023, 0.335],
    [0.047, 0.284],
  ])
    parts.tube(iron, [0, h * y, 0], r, 0.048, 24);
  for (const y of [0.71, 1.87, attach, 0.47 * h]) {
    parts.tube(y > 3 ? graphite : iron, [0, y, 0], 0.466, 0.072, 28);
  }
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    const u = Math.cos(a),
      v = Math.sin(a);
    const fin = (r: number, z: number): [number, number, number] => [
      u * r - v * z,
      0.477 * h,
      v * r + u * z,
    ];
    for (let j = 0; j <= 4; j++) {
      const r = 0.43 + 0.11 * j,
        z = -0.19 + 0.095 * j;
      parts.beam(
        j === 0 || j === 4 ? graphite : iron,
        fin(r, -0.19),
        fin(r, 0.19),
        0.037,
        0.062,
      );
      parts.beam(graphite, fin(0.43, z), fin(0.87, z), 0.036, 0.059);
    }
    for (const y of [hinge, attach]) {
      parts.box(
        steel,
        [0.32 * (u - v), y, 0.32 * (u + v)],
        [0.127, 0.15, 0.127],
      );
    }
  }
  return parts.mesh(parent, 'Side booster grid fins and thermal skirt', metal);
}

function heatPool(parent: THREE.Group) {
  const g = new THREE.CircleGeometry(2.64, 48).rotateX(-Math.PI / 2);
  const colors = [];
  for (let i = 0; i < g.getAttribute('position').count; i++)
    colors.push(...(i === 0 ? [3.1, 1.05, 0.21] : [0, 0, 0]));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const m = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const light = new THREE.Mesh(g, m);
  light.name = 'Landing burn reflected on the pad';
  light.position.y = 0.04;
  parent.add(light);
  return (strength: number) => {
    light.visible = strength > 0.005;
    m.opacity = strength;
  };
}

/** The original four separated stages fly as two staggered pairs. Borrow
 * their meshes only for the recovery pass. Everything else is tower-owned. */
export function sideRecovery(
  ship: THREE.Group,
  sides: THREE.Group[],
  radius: number,
  height: number,
) {
  if (!sides.length) return;
  const root = new THREE.Group();
  root.name = 'Titan landing zones';
  root.scale.setScalar(radius);
  ship.add(root);
  const metal = recoveryMetal();
  const aprons = sideRecoveryDocks(root, metal),
    gear = landingGear(root, metal);
  const fins = sideHardware(root, metal, height / radius);
  const stages = sides.map((side, i) => {
    const { x, z, touchdown } = berths[i];
    const parent = side.parent,
      position = side.position.clone(),
      orientation = side.quaternion.clone(),
      scale = side.scale.clone(),
      visible = side.visible;
    const body = new THREE.Group(),
      pad = new THREE.Group();
    root.add(body, pad);
    pad.position.set(x, 0, z);
    body.add(side, i === 0 ? fins : fins.clone());
    side.position.setScalar(0);
    side.quaternion.identity();
    side.scale.setScalar(1 / radius);
    side.visible = true;
    const burn = flightPlumes(body, [[0, (0.005 * height) / radius, 0]], 0.56);
    const vapor = deckVapor(pad, 0.64);
    const pool = heatPool(pad);
    return {
      update(time: number, snow: number, night: number) {
        const left = touchdown - time;
        const t = Math.max(0, left);
        const drift = smoothstep(t, 0.4, 3.9);
        const gap = 0.48 * t + 1.52 * t * t;
        const power =
          (0.52 + 0.48 * smoothstep(t, 0.25, 2.6)) *
          smoothstep(left, -0.1, 0.15);
        body.position.set(
          x + 1.53 * drift,
          gap + clearance,
          z + 1.03 * Math.sign(z) * drift,
        );
        body.rotation.set(-0.056 * Math.sign(z) * drift, 0, 0.079 * drift);
        gear.update(i, body, 1 - smoothstep(t, 0.52, 2.33));
        burn(time + 0.29 * i, power);
        pool((1 - smoothstep(gap, 0, 6)) * power * 1.15);
        vapor(
          time + 0.28 * i,
          smoothstep(left, -1.46, 0.12) * (1 - smoothstep(left, 0.32, 1.6)),
          snow,
          night,
        );
      },
      restore() {
        side.removeFromParent();
        parent?.add(side);
        side.position.copy(position);
        side.quaternion.copy(orientation);
        side.scale.copy(scale);
        side.visible = visible;
      },
    };
  });
  let settled = false;
  return {
    update(time: number, snow: number, night: number) {
      aprons(snow, night);
      metal.emissive.setRGB(0.022 * night, 0.034 * night, 0.047 * night);
      if (settled && time >= 9) return;
      for (const stage of stages) stage.update(time, snow, night);
      settled = time >= 9;
    },
    dispose() {
      gear.dispose();
      for (const stage of stages) stage.restore();
    },
  };
}
