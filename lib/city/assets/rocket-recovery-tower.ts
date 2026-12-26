import * as THREE from 'three';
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

const sides = [-1, 1];
const hinge = -2.66,
  rail = 1.51;

export function platform(
  b: RecoveryParts,
  lights: RecoveryParts,
  snow: RecoveryParts,
  r: number,
) {
  // A raised breakwater in the inlet. The waterline is 3 m below deck
  // regardless of vehicle scale. Keep the thermal apron clear of snow.
  const outline = new THREE.Shape(
    [
      [-7, -4.4],
      [-5.4, -6],
      [4.4, -6],
      [6, -4.4],
      [6, 4.4],
      [4.4, 6],
      [-5.4, 6],
      [-7, 4.4],
    ].map(([x, z]) => new THREE.Vector2(x, z)),
  );
  const body = (depth: number, y: number, color: number, scale: number) => {
    const g = new THREE.ExtrudeGeometry(outline, {
      depth,
      bevelEnabled: false,
    });
    b.add(
      g
        .rotateX(-Math.PI / 2)
        .scale(scale, 1, scale)
        .translate(0, y - depth, 0),
      color,
    );
  };
  body(4 / r + 0.5, -0.25, 0x48565c, 1);
  body(0.16, -0.15, red, 1.002);
  body(0.15, 0, 0x7a858a, 1.01);
  b.tube(graphite, [0, 0.01, 0], 2.62, 0.07, 64);
  for (const rad of [1.35, 2.46]) {
    b.add(
      new THREE.RingGeometry(rad - 0.05, rad, 80)
        .rotateX(-Math.PI / 2)
        .translate(0, 0.049, 0),
      yellow,
    );
  }
  for (let i = 0; i < 28; i++) {
    const a = (i * Math.PI) / 14,
      x = Math.sin(a),
      z = Math.cos(a);
    lights.box(0xffce72, [2.29 * x, 0.05, 2.29 * z], [0.095, 0.045, 0.095]);
    b.beam(iron, [1.44 * x, 0.05, 1.44 * z], [2.17 * x, 0.05, 2.17 * z], 0.025);
  }
  for (const s of sides) {
    for (let i = 0; i <= 11; i++) {
      const x = -5.18 + 0.84 * i,
        z = 5.84 * s;
      b.box(iron, [x, 0.105, z], [0.825, 0.21, 0.3]);
      snow.box(ice, [x, 0.222, z], [0.825, 0.04, 0.31]);
      if (i % 2 === 0) lights.box(ice, [x, 0.25, z], [0.22, 0.08, 0.2]);
      b.box(graphite, [x, -1.5 / r, 6.04 * s], [0.17, 2 / r, 0.2]);
    }
    for (const x of [-6.86, 5.86]) {
      b.box(iron, [x, 0.1, 0], [0.24, 0.2, 8.85]);
      snow.box(ice, [x, 0.21, 0], [0.25, 0.04, 8.85]);
      for (const z of [-4.1, -2, 0, 2, 4.1])
        lights.box(ice, [x, 0.25, z], [0.16, 0.1, 0.21]);
    }
    b.box(ice, [-0.5, 0.017, 3 * s], [9, 0.018, 0.055]);
    for (const x of [-5.6, -4.44, -3.28]) {
      b.tube(steel, [x, 0.87, 4.06 * s], 0.52, 1.6, 18);
      for (const y of [0.26, 1.52])
        b.tube(iron, [x, y, 4.06 * s], 0.54, 0.11, 18);
      b.tube(ice, [x, 1.69, 4.06 * s], 0.48, 0.08, 18);
      b.tube(iron, [x, 1.81, 4.06 * s], 0.13, 0.16);
      b.beam(steel, [x, 1.88, 4.06 * s], [x, 1.88, 4.8 * s], 0.1);
    }
    b.box(iron, [-4.5, 1.88, 4.8 * s], [3.1, 0.18, 0.18]);
    b.box(iron, [-1.16, 0.47, 4.25 * s], [2.63, 0.94, 1.6]);
    b.box(steel, [-1.16, 0.95, 4.25 * s], [2.75, 0.08, 1.7]);
    snow.box(ice, [-1.16, 1, 4.25 * s], [2.73, 0.05, 1.69]);
    for (let i = 0; i < 15; i++)
      b.box(graphite, [-2.35 + i * 0.17, 0.43, 5.07 * s], [0.073, 0.66, 0.058]);
    lights.box(0xffdda3, [-1.16, 0.85, 5.07 * s], [2.45, 0.057, 0.05]);
    for (let i = 0; i < 13; i++) {
      const x = 1 + 0.31 * i;
      b.beam(
        yellow,
        [x, 0.019, 4.22 * s],
        [x + 0.23, 0.019, 4.62 * s],
        0.07,
        0.025,
      );
    }
  }
}

export function tower(
  b: RecoveryParts,
  lights: RecoveryParts,
  snow: RecoveryParts,
  beacons: RecoveryParts,
  top: number,
) {
  const center = -4.3,
    back = -5.48,
    front = -3.12,
    half = 1.18;
  const storey = (top - 0.95) / 8;
  b.box(iron, [center, 0.32, 0], [3.25, 0.64, 3.15]);
  b.box(graphite, [center - 0.3, top * 0.5, 0.43], [0.75, top, 0.93]);
  for (const s of sides) {
    const z = s * half;
    for (const x of [front, back]) {
      b.box(iron, [x, top * 0.5, z], [0.28, top, 0.28]);
      b.box(steel, [x + 0.14, top * 0.5, z], [0.038, top, 0.27]);
      b.box(steel, [x, 0.71, z], [0.52, 0.56, 0.52]);
    }
    // Continuous guide rails and wire ropes in front of the truss.
    b.box(graphite, [-2.92, top * 0.51, z], [0.22, top * 0.95, 0.22]);
    b.box(ice, [-2.79, top * 0.51, z], [0.055, top * 0.95, 0.13]);
    b.tube(steel, [-2.88, top * 0.52, s * 0.92], 0.03, top * 0.95, 6);
    for (let i = 0; i < 8; i++) {
      const y = 0.75 + i * storey;
      b.box(iron, [center, y, z], [2.4, 0.17, 0.2]);
      b.beam(
        iron,
        [back, y + storey * (i % 2), z],
        [front, y + storey * (1 - (i % 2)), z],
        0.14,
      );
      for (const x of [front, back]) {
        b.box(iron, [x, y, 0], [0.18, 0.17, 2.42]);
        b.beam(iron, [x, y, z], [x, y + storey, 0], 0.11);
      }
      if (i % 2 === 0) {
        b.box(steel, [center, y + 0.03, z * 1.12], [2.41, 0.075, 0.39]);
        for (const x of [back, center, front])
          b.box(iron, [x, y + 0.19, s * 1.48], [0.035, 0.34, 0.035]);
        b.box(yellow, [center, y + 0.34, s * 1.48], [2.42, 0.034, 0.038]);
        lights.box(0xffdfb3, [center, y - 0.08, s * 1.45], [0.75, 0.07, 0.08]);
      }
    }
    for (let i = 0; i < 3; i++)
      b.tube(
        i === 2 ? red : steel,
        [-5.75, top * 0.47, s * (0.46 + 0.29 * i)],
        0.095,
        top * 0.93,
        8,
      );
    beacons.tube(0xff3721, [back, top + 0.22, z], 0.073, 0.17);
    beacons.tube(0xff3721, [front, top + 0.22, z], 0.073, 0.17);
  }
  // Winch head, service doors and backlit North Shore peaks.
  b.box(graphite, [center, top - 0.78, 0], [2.77, 1.45, 2.73]);
  for (const y of [top - 1.5, top]) {
    b.box(steel, [center, y, 0], [2.98, 0.14, 2.98]);
    b.box(red, [center, y - 0.12, 0], [2.9, 0.11, 2.91]);
  }
  snow.box(ice, [center, top + 0.085, 0], [2.98, 0.055, 2.98]);
  for (const s of sides) {
    for (let i = 0; i < 8; i++)
      b.box(
        iron,
        [center - 1.11 + i * 0.31, top - 0.83, s * 1.366],
        [0.06, 1.07, 0.06],
      );
    lights.box(ice, [center, top - 1.37, s * 1.39], [1.89, 0.06, 0.06]);
    for (const y of [top - 0.5, top - 0.85])
      b.box(steel, [center, y, s * 1.38], [2.8, 0.05, 0.05]);
  }
  const icon = [
    [-0.96, -1.12],
    [-0.32, -0.45],
    [0.06, -0.89],
    [0.4, -0.54],
    [0.94, -1.12],
  ];
  for (let i = 1; i < icon.length; i++)
    lights.beam(
      i === 1 ? 0x64deeb : ice,
      [-2.89, top + icon[i - 1][1], icon[i - 1][0]],
      [-2.89, top + icon[i][1], icon[i][0]],
      0.108,
    );
  b.tube(iron, [back, top + 0.86, 0], 0.042, 1.63);
  b.tube(steel, [back, top + 0.47, 0], 0.099, 0.86);
  beacons.tube(0xff3721, [back, top + 1.68, 0], 0.075, 0.14);
}

export function jaw(
  metal: THREE.Material,
  lamps: THREE.Material,
  carriage: THREE.Group,
) {
  // Tapered box truss, with a replaceable rail directly below each pin.
  const arm = new THREE.Group();
  carriage.add(arm);
  const b = new RecoveryParts(),
    lights = new RecoveryParts(),
    length = 4.82;
  b.tube(graphite, [0, -0.82, 0], 0.31, 1.73, 16);
  for (const y of [-1.55, -0.45, 0.04])
    b.tube(steel, [0, y, 0], 0.34, 0.14, 16);
  b.box(graphite, [length * 0.5, -0.13, 0], [length, 0.18, 0.48]);
  b.box(steel, [2.74, -0.048, 0], [2.76, 0.096, 0.35]);
  for (const s of sides) {
    const z = 0.189 * s;
    b.beam(iron, [0, -1.49, z], [length, -0.39, z], 0.13);
    for (let i = 0; i < 9; i++) {
      const x = (i * length) / 9,
        bottom = -1.49 + (i * 1.1) / 9;
      b.beam(iron, [x, bottom, z], [x, -0.17, z], 0.085);
      b.beam(steel, [x, bottom, z], [x + length / 9, -0.17, z], 0.077);
      b.box(steel, [x, bottom, z], [0.14, 0.13, 0.158]);
      b.box(graphite, [x, bottom, 0.27 * s], [0.056, 0.056, 0.038]);
      if (s > 0 && i % 2 === 0)
        b.beam(steel, [x, -0.39, z], [x, -0.39, -z], 0.052);
      b.box(
        i % 2 === 0 ? yellow : graphite,
        [x + 0.27, -0.165, 0.246 * s],
        [0.51, 0.104, 0.036],
      );
      if (i % 3 === 0)
        lights.box(0xffca6b, [x + 0.27, -0.29, 0.241 * s], [0.19, 0.06, 0.048]);
    }

    b.box(steel, [length - 0.13, -0.29, 0.25 * s], [0.29, 0.22, 0.05]);
  }
  b.box(red, [length - 0.12, -0.24, 0], [0.36, 0.43, 0.49]);
  lights.box(ice, [length + 0.067, -0.24, 0], [0.055, 0.2, 0.37]);
  b.mesh(arm, 'Tapered catch truss and bearing surface', metal);
  lights.mesh(arm, 'Arm worklights', lamps);
  return arm;
}

export const towerRoof = (heightInRadii: number) => heightInRadii * 1.081;

export function recoveryTower(
  parent: THREE.Group,
  r: number,
  catchY: number,
  height: number,
) {
  const metal = recoveryMetal(),
    lamps = new THREE.MeshBasicMaterial({
      vertexColors: true,
      toneMapped: false,
    });
  const beacon = lamps.clone(),
    powder = metal.clone();
  powder.transparent = true;
  powder.depthWrite = false;
  const base = new THREE.Group(),
    carriage = new THREE.Group();
  base.scale.setScalar(r);
  parent.add(base);
  base.add(carriage);
  carriage.name = 'Vertical catch carriage';
  const b = new RecoveryParts(),
    lights = new RecoveryParts(),
    snow = new RecoveryParts(),
    beacons = new RecoveryParts();
  platform(b, lights, snow, r);
  tower(b, lights, snow, beacons, towerRoof(height / r));
  b.mesh(base, 'Atlas inlet recovery tower and concrete seawall', metal);
  lights.mesh(base, 'Tower and apron lights', lamps);
  beacons.mesh(base, 'Aviation beacons', beacon);
  const caps = snow.mesh(base, 'Snow on perimeter and roofs', powder);
  caps.castShadow = false;
  const c = new RecoveryParts();
  for (const s of sides) {
    c.box(graphite, [-2.85, -0.86, s * 1.18], [0.41, 2.21, 0.53]);
    for (const y of [-1.75, -0.95, 0.08]) {
      c.box(steel, [-2.82, y, s * 1.18], [0.49, 0.24, 0.63]);
      c.box(iron, [-2.8, y, s * 1.39], [0.42, 0.32, 0.55]);
    }
  }
  for (const y of [-1.72, -0.13]) c.box(iron, [-2.86, y, 0], [0.31, 0.32, 2.7]);
  c.mesh(carriage, 'Travelling crosshead and guide shoes', metal);
  const port = jaw(metal, lamps, carriage),
    starboard = port.clone();
  port.name = 'Port catch arm';
  starboard.name = 'Starboard catch arm';
  port.position.set(hinge, 0, rail);
  starboard.position.set(hinge, 0, -rail);
  carriage.add(starboard);
  return (
    time: number,
    y: number,
    arms: number,
    night: number,
    accumulation: number,
  ) => {
    carriage.position.y = y / r;
    port.rotation.y = -0.79 * (1 - arms);
    starboard.rotation.y = -port.rotation.y;
    beacon.color.setScalar(Math.cos(time * 5.2) > 0.5 ? 2 : 0.29);
    lamps.color.setScalar(0.92 + night * 0.63);
    metal.emissive.setRGB(0.016 * night, 0.023 * night, 0.036 * night);
    powder.emissive.setRGB(0.14 * night, 0.19 * night, 0.26 * night);
    powder.opacity = Math.min(1, accumulation * 1.8);
    caps.visible = powder.opacity > 0.01;
  };
}
