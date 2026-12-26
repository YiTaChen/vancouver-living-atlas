import * as THREE from 'three';
import type { RocketKind } from '../rocket-state';
import {
  RecoveryParts,
  graphite,
  ice,
  iron,
  recoveryMetal,
  steel,
  yellow,
} from './rocket-recovery-geometry';

type Bell = { x: number; z: number; y: number; radius: number };

/** Single draw call per engine cluster, even looking up into all 19 bells.
 * The short luminous columns blend into the common downstream shock train. */
function throats(
  parent: THREE.Group,
  bells: Bell[],
  name: string,
  radius: number,
) {
  const b = new RecoveryParts();
  for (const { x, y, z, radius: r } of bells) {
    b.add(
      new THREE.CylinderGeometry(r * 0.84, r * 0.685, r * 0.86, 10).translate(
        x,
        y - r * 0.39,
        z,
      ),
      0xffefca,
    );
    b.add(
      new THREE.ConeGeometry(r * 0.685, r * 1.51, 10)
        .rotateZ(Math.PI)
        .translate(x, y - r * 1.575, z),
      0x9acaff,
    );
  }
  const hot = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const m = b.mesh(parent, name, hot);
  m.scale.setScalar(radius);
  m.visible = false;
  return (intensity: number) => {
    m.visible = intensity > 0.01;
    hot.opacity = Math.min(0.78, intensity * 0.96);
  };
}

/** Baked detail belongs to each actual body section, preserving separation,
 * fire and wreckage ownership. All measurements below are in hull radii. */
export function flightHardware(
  kind: RocketKind,
  height: number,
  radius: number,
  segments: THREE.Group[],
  engines: THREE.Mesh[],
  upperEngine: THREE.Group,
  glassZ: number,
) {
  const metal = recoveryMetal();
  const h = height / radius;
  const titan = kind === 'super-heavy';
  const main: Bell[] = [];
  const upper: Bell[] = [];
  const bell = titan ? 0.16 : 0.31;
  const mount = new RecoveryParts();
  for (const engine of engines) {
    const x = engine.position.x / radius,
      z = engine.position.z / radius;
    main.push({ x, y: h * 0.004, z, radius: bell });
    // Two reinforcing hoops, a dark throat and contrasting lip on each nozzle.
    for (const t of [0, 0.31, 0.76]) {
      const width = bell * (1.04 - 0.395 * t);
      mount.add(
        new THREE.CylinderGeometry(width, width, 0.024, 14, 1, true).translate(
          x,
          h * (0.005 + 0.042 * t),
          z,
        ),
        t === 0 ? iron : steel,
      );
    }
    mount.add(
      new THREE.CircleGeometry(bell * 0.976, 14)
        .rotateX(Math.PI / 2)
        .translate(x, 0.004 * h, z),
      graphite,
    );
  }
  mount.tube(iron, [0, 0.039 * h, 0], 0.995, 0.12, 32);
  for (let i = 0; i < 32; i++) {
    const a = (i * Math.PI) / 16;
    mount.tube(
      i % 4 === 0 ? yellow : steel,
      [Math.cos(a) * 0.957, 0.038 * h, Math.sin(a) * 0.957],
      0.032,
      0.153,
      5,
    );
  }
  mount
    .mesh(segments[0], 'Engine deck and bell reinforcement', metal)
    .scale.setScalar(radius);

  // Six vacuum/sea-level bells match the recovery rig at the same stations.
  const engineBay = new RecoveryParts();
  engineBay.tube(graphite, [0, 0.46 * h - 0.055, 0], 0.975, 0.14, 32);
  for (let i = 0; i < 6; i++) {
    const small = !(i % 2),
      a = (i * Math.PI) / 3;
    const d = small ? 0.335 : 0.648,
      r = small ? 0.204 : 0.285;
    const x = Math.cos(a) * d,
      z = Math.sin(a) * d;
    const y = 0.418 * h + (small ? 0.035 : 0);
    const length = h * 0.46 - 0.087 - y;
    upper.push({ x, y, z, radius: r });
    const profile = [
      [0.97, 0],
      [1, 0.05],
      [0.63, 0.54],
      [0.46, 0.78],
      [0.465, 1],
    ];
    engineBay.add(
      new THREE.LatheGeometry(
        profile.map(([w, t]) => new THREE.Vector2(r * w, t * length)),
        16,
      ).translate(x, y, z),
      iron,
    );
    engineBay.tube(graphite, [x, y + 0.022, z], r * 0.962, 0.035, 16);
    engineBay.tube(steel, [x, y + 0.057 * length, z], r * 1.012, 0.018, 16);
    engineBay.tube(steel, [x, y + 0.54 * length, z], r * 0.677, 0.033, 16);
  }
  engineBay
    .mesh(upperEngine, 'Six-bell orbital engine bay', metal)
    .scale.setScalar(radius);

  // Open exhaust vents instead of a solid interstage cylinder.
  const cage = new RecoveryParts();
  const floor = 0.415 * h,
    roof = 0.46 * h;
  for (const y of [floor, roof - 0.044]) {
    cage.add(
      new THREE.CylinderGeometry(1.018, 1.018, 0.092, 36, 1, true).translate(
        0,
        y,
        0,
      ),
      iron,
    );
    cage.add(
      new THREE.CylinderGeometry(1.022, 1.022, 0.026, 36, 1, true).translate(
        0,
        y,
        0,
      ),
      ice,
    );
  }
  for (let i = 0; i < 24; i++) {
    const a = (i * Math.PI) / 12,
      x = Math.cos(a) * 0.985,
      z = Math.sin(a) * 0.985;
    cage.tube(
      i % 4 === 0 ? steel : iron,
      [x, (floor + roof) * 0.5, z],
      i % 4 === 0 ? 0.053 : 0.034,
      roof - floor,
      6,
    );
  }
  cage
    .mesh(segments[2], 'Hot-staging vent cage', metal)
    .scale.setScalar(radius);

  // Cable runs and inspection ports stay clear of the control flaps and
  // external tanks. The upper hull has a smaller collision envelope on Scout.
  for (let i = 0; i < 5; i++) {
    const b = new RecoveryParts();
    const y0 = (0.04 + 0.14 * i) * h,
      y1 = i === 2 ? floor : (0.18 + 0.14 * i) * h;
    for (const a of [Math.PI * 0.36, Math.PI * 1.36]) {
      const x = Math.cos(a) * 1.009,
        z = Math.sin(a) * 1.009;
      b.tube(iron, [x, (y0 + y1) / 2, z], 0.022, y1 - y0, 6);
      for (const t of [0.18, 0.52, 0.87])
        b.tube(steel, [x, y0 + (y1 - y0) * t, z], 0.032, 0.043, 6);
    }
    const mid = (y0 + y1) * 0.5;
    b.add(
      new THREE.CylinderGeometry(1.013, 1.013, 0.014, 32, 1, true).translate(
        0,
        mid,
        0,
      ),
      steel,
    );
    for (const side of [-1, 1]) {
      b.box(iron, [0, mid + 0.23, side * 1.002], [0.154, 0.175, 0.029]);
      b.box(
        i % 2 ? ice : yellow,
        [0, mid + 0.206, side * 1.019],
        [0.101, 0.046, 0.006],
      );
    }
    b.mesh(
      segments[i],
      'Hull feed lines and inspection doors',
      metal,
    ).scale.setScalar(radius);
  }
  // The rounded observation port meets a tapered fairing. Sink a short
  // barrel into the shell so the outer rim is supported even at oblique angles.
  const port = new RecoveryParts(),
    z = glassZ / radius,
    y = 0.83 * h;
  port.add(
    new THREE.CylinderGeometry(0.274, 0.327, 0.228, 24)
      .rotateX(Math.PI / 2)
      .translate(0, y, z - 0.116),
    graphite,
  );
  port.add(
    new THREE.TorusGeometry(0.282, 0.029, 5, 24).translate(0, y, z + 0.012),
    iron,
  );
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5;
    port.box(
      ice,
      [0.282 * Math.cos(a), y + 0.282 * Math.sin(a), z + 0.041],
      [0.021, 0.021, 0.015],
    );
  }
  port
    .mesh(segments[5], 'Bolted observation port', metal)
    .scale.setScalar(radius);
  const mainGlow = throats(segments[0], main, 'Main nozzle ignition', radius);
  const upperGlow = throats(
    upperEngine,
    upper,
    'Orbital nozzle ignition',
    radius,
  );
  return (core: number, ship: number, towerFill: number) => {
    metal.emissive.setRGB(0.32 * towerFill, 0.42 * towerFill, 0.52 * towerFill);
    mainGlow(core);
    upperGlow(ship);
  };
}
