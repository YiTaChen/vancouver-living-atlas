import * as THREE from 'three';
import { ROCKET_CONFIGS, type RocketKind } from './rocket-state';
import {
  RecoveryParts,
  graphite,
  ice,
  iron,
  recoveryMetal,
  steel,
  yellow,
} from './assets/rocket-recovery-geometry';
import {
  atmosphericEntry,
  attitudeJets,
  deckVapor,
  flightPlumes,
} from './assets/rocket-recovery-effects';
import { recoveryTower } from './assets/rocket-recovery-tower';

export interface RecoveryVisualFrame {
  /** Seconds on the mission clock. Other numeric fields are fractions. */
  time: number;
  booster: boolean;
  inSpace?: boolean;
  arms: number;
  load: number;
  flaps: number;
  burn: number;
  plasma: number;
  jets: number;
  smoke: number;
  snow: number;
  night: number;
}

// The flat lower face on each protruding pin is the mechanical datum.
// No state transitions or world positioning happen in this visual layer.
function catchPins(b: RecoveryParts, y: number, kind?: RocketKind) {
  // Stagger the upper pair symmetrically, leaving the observation port clear.
  const hull = kind === 'small' ? 0.79 : kind === 'large' ? 1.135 : 1;
  const offset = kind ? 0.52 : 0;
  const foot = Math.sqrt(hull * hull - offset * offset);
  for (const side of [-1, 1]) {
    const x = side * offset;
    b.box(iron, [x, y - 0.045, foot * side], [0.405, 0.52, 0.27]);
    b.box(
      steel,
      [x, y + 0.083, (foot + 1.7) * 0.5 * side],
      [0.31, 0.166, 1.7 - foot],
    );
    b.box(yellow, [x, y + 0.079, 1.68 * side], [0.34, 0.158, 0.085]);
    b.beam(
      graphite,
      [x, y - 0.29, (foot - 0.02) * side],
      [x, y + 0.04, 1.166 * side],
      0.16,
    );
    for (const dx of [-0.144, 0.144])
      b.box(
        ice,
        [x + dx, y - 0.148, (foot + 0.145) * side],
        [0.052, 0.072, 0.05],
      );
  }
}

function flaps(
  parent: THREE.Group,
  aspect: number,
  metal: THREE.Material,
  kind: RocketKind,
) {
  const hinges: { mesh: THREE.Mesh; side: number; forward: boolean }[] = [];
  for (const forward of [false, true]) {
    const length = aspect * (forward ? 0.09 : 0.156),
      reach = forward ? 0.59 : 0.83;
    const points = [
      [0, -0.5 * length],
      [reach, -0.42 * length],
      [reach, 0.092 * length],
      [0, 0.5 * length],
    ] as [number, number][];
    const base = new THREE.Shape(
      points.map(([x, y]) => new THREE.Vector2(x, y)),
    );
    const leaf = new THREE.ExtrudeGeometry(base, {
      depth: 0.1,
      bevelEnabled: false,
      steps: 1,
    });
    const b = new RecoveryParts();
    b.add(leaf.translate(0, 0, -0.05), graphite);
    b.tube(steel, [0, 0, 0], 0.083, length);
    for (const t of [-0.38, 0, 0.38])
      b.tube(iron, [0, length * t, 0], 0.103, 0.14);
    for (let i = 0; i < 3; i++) {
      const [x, y] = points[i],
        [u, v] = points[i + 1];
      b.beam(steel, [x, y, 0], [u, v, 0], 0.047, 0.126);
    }
    for (let i = 1; i < 5; i++) {
      const x = (reach * i) / 5;
      b.beam(
        iron,
        [x, (-0.5 + 0.016 * i) * length, -0.051],
        [x, (0.5 - 0.0816 * i) * length, -0.051],
        0.033,
      );
    }
    const right = b.mesh(
      parent,
      forward ? 'Forward control flap' : 'Aft control flap',
      metal,
    );
    for (const side of [-1, 1]) {
      const mesh = side < 0 ? right.clone() : right;
      mesh.scale.x = side;
      const anchor = forward
        ? kind === 'small'
          ? 0.592
          : kind === 'large'
            ? 0.97
            : 0.79
        : 0.98;
      mesh.position.set(
        side * anchor,
        aspect * (forward ? 0.885 : 0.552),
        -0.014,
      );
      parent.add(mesh);
      hinges.push({ mesh, side, forward });
    }
  }
  return (time: number, amount: number) => {
    for (const { mesh, side, forward } of hinges) {
      const control =
        0.07 * Math.sin(2.4 * time + side + (forward ? 0 : 1.5)) * amount;
      mesh.rotation.y =
        side * (0.07 + amount * (forward ? 0.77 : 0.64) + control);
    }
  };
}

function upperStage(
  parent: THREE.Group,
  kind: RocketKind,
  aspect: number,
  lug: number,
  metal: THREE.Material,
) {
  const b = new RecoveryParts(),
    nozzle = aspect * 0.418,
    skirt = aspect * 0.46;
  catchPins(b, lug, kind);
  const burns: number[][] = [];
  // Fairings bridge the tapered nose and the vertical flap hinge line.
  for (const side of [-1, 1]) {
    const width = kind === 'large' ? 1.18 : kind === 'small' ? 0.72 : 1;
    const anchor = kind === 'large' ? 0.97 : kind === 'small' ? 0.592 : 0.79;
    for (const t of [0.852, 0.883, 0.914]) {
      const outer =
        kind === 'super-heavy'
          ? t < 0.89
            ? 1 - 2 * (t - 0.82)
            : 0.86 - 5.17 * (t - 0.89)
          : width * (1 - (t - 0.84) / 0.16);
      if (outer < anchor + 0.02)
        b.beam(
          steel,
          [side * (outer - 0.07), t * aspect, -0.014],
          [side * anchor, t * aspect, -0.014],
          0.095,
        );
    }
  }
  for (let j = 0; j < 12; j++) {
    const angle = (j * Math.PI) / 6;
    b.tube(
      iron,
      [Math.cos(angle) * 0.973, skirt - 0.104, Math.sin(angle) * 0.973],
      0.037,
      0.16,
      6,
    );
  }
  b.tube(graphite, [0, skirt - 0.1, 0], 0.982, 0.21, 36);
  b.tube(steel, [0, skirt - 0.217, 0], 0.988, 0.039, 36);
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3,
      small = i % 2 === 0;
    const radius = small ? 0.335 : 0.648,
      bell = small ? 0.204 : 0.285;
    const x = radius * Math.cos(a),
      z = radius * Math.sin(a);
    const y = nozzle + (small ? 0.035 : 0);
    const length = skirt - 0.155 - y;
    const profile = [
      [0.98, 0],
      [1, 0.055],
      [0.63, 0.52],
      [0.44, 0.81],
      [0.46, 1],
      [0.32, 1],
      [0.38, 0.76],
      [0.9, 0],
      [0.98, 0],
    ];
    b.add(
      new THREE.LatheGeometry(
        profile.map(([rad, h]) => new THREE.Vector2(rad * bell, length * h)),
        20,
      ).translate(x, y, z),
      iron,
    );
    b.tube(graphite, [x, y + length * 0.26, z], bell * 0.738, 0.04);
    b.tube(steel, [x, y + length * 0.71, z], bell * 0.63, 0.046);
    b.tube(graphite, [x, y + length * 0.861, z], bell * 0.5, 0.091);
    if (small) burns.push([x, y + 0.024, z]);
  }
  for (const s of [-1, 1]) {
    const y = aspect * (s > 0 ? 0.69 : 0.49);
    b.box(iron, [0, y, s * 1.006], [0.29, 0.195, 0.11]);
    b.box(graphite, [0, y, s * 1.074], [0.17, 0.116, 0.052]);
    // External pneumatic feed rails on the leeward face.
    b.tube(steel, [s * 0.46, aspect * 0.62, -0.914], 0.044, 0.296 * aspect, 8);
    for (let i = 0; i < 5; i++)
      b.tube(
        iron,
        [s * 0.46, aspect * (0.49 + i * 0.062), -0.914],
        0.056,
        0.057,
        8,
      );
  }
  b.mesh(parent, 'Ship catch pins and six-engine skirt', metal);
  const steer = flaps(parent, aspect, metal, kind);
  const burn = flightPlumes(parent, burns, 0.383);
  const entry = atmosphericEntry(parent, aspect);
  return (f: RecoveryVisualFrame) => {
    steer(f.time, f.flaps);
    // Flight 16's final 18 seconds are edited to nine here. The orbital
    // manoeuvre is single-engine, the landing steps down from three to one.
    const active = f.inSpace
      ? 1
      : 3 -
        THREE.MathUtils.smoothstep(f.time, 36.85, 37) -
        THREE.MathUtils.smoothstep(f.time, 40.35, 40.5);
    burn(f.time, f.burn, active);
    entry(f.time, f.plasma, f.jets);
  };
}

function boosterStage(
  parent: THREE.Group,
  kind: RocketKind,
  aspect: number,
  lug: number,
  metal: THREE.Material,
) {
  const b = new RecoveryParts();
  catchPins(b, lug);
  // Titan already carries permanent lattice fins on its detached core.
  if (kind !== 'super-heavy') {
    for (let i = 0; i < 4; i++) {
      const a = ((i + 0.5) * Math.PI) / 2;
      const point = (x: number, z: number): [number, number, number] => [
        Math.cos(a) * x - Math.sin(a) * z,
        aspect * 0.419,
        Math.cos(a) * z + Math.sin(a) * x,
      ];
      for (let j = 0; j <= 5; j++) {
        const x = 0.99 + 0.144 * j,
          z = -0.32 + 0.128 * j;
        b.beam(steel, point(x, -0.32), point(x, 0.32), 0.055, 0.072);
        b.beam(iron, point(0.99, z), point(1.71, z), 0.06, 0.074);
      }
    }
  }
  for (const s of [-1, 1]) {
    const y = aspect * (s > 0 ? 0.327 : 0.072);
    b.box(iron, [0, y, 1.01 * s], [0.266, 0.186, 0.121]);
    b.box(graphite, [0, y, 1.08 * s], [0.181, 0.13, 0.048]);
    const theta = 0.77 * s;
    const x = Math.sin(theta),
      z = Math.cos(theta);
    b.tube(steel, [x, aspect * 0.227, z], 0.047, 0.326 * aspect, 8);
    for (let i = 0; i < 6; i++)
      b.tube(iron, [x, aspect * (0.076 + 0.058 * i), z], 0.058, 0.071, 8);
  }
  b.mesh(parent, 'Booster capture hardware', metal);
  const jets = attitudeJets(parent, aspect, 0.327, 0.072);
  const offset = kind === 'super-heavy' ? 0.36 : 0.59;
  const mounts =
    kind === 'small'
      ? [[0, aspect * 0.006, 0]]
      : [0, 2, 4].map((i) => [
          offset * Math.cos((i * Math.PI) / 3),
          aspect * 0.006,
          offset * Math.sin((i * Math.PI) / 3),
        ]);
  const burn = flightPlumes(
    parent,
    mounts,
    kind === 'super-heavy' ? 0.325 : 0.61,
  );
  return (f: RecoveryVisualFrame) => {
    jets(f.time, f.jets);
    burn(f.time, f.burn);
  };
}

/**
 * Flight-16-inspired rig for the game's three fictional stacks. Attach vehicle
 * and booster to their original stage groups and ship to the city scene.
 * Ship-local (0,0,0) is deck centre. Rotate the complete approach together.
 */
export class RocketRecoveryModel {
  readonly vehicle = new THREE.Group();
  readonly booster = new THREE.Group();
  readonly ship = new THREE.Group();
  readonly catchY: number;
  readonly lugY: number;
  readonly boosterLugY: number;
  readonly stroke: number;
  readonly nozzleY: number;
  private readonly metal = recoveryMetal();
  private readonly moveTower: ReturnType<typeof recoveryTower>;
  private readonly fly: ReturnType<typeof upperStage>;
  private readonly boost: ReturnType<typeof boosterStage>;
  private readonly mist: ReturnType<typeof deckVapor>;
  private readonly hull = new Map<THREE.MeshStandardMaterial, THREE.Color>();
  private readonly hidden = new Map<THREE.Object3D, boolean>();

  constructor(kind: RocketKind) {
    const { height: h, radius: r } = ROCKET_CONFIGS[kind];
    this.catchY = 10.25 * r + 4;
    this.stroke = 0.45 * r;
    this.lugY = 0.815 * h;
    this.boosterLugY = 0.372 * h;
    this.nozzleY = 0.418 * h;
    this.vehicle.name = 'Orbital recovery kit';
    this.booster.name = 'Core recovery kit';
    this.ship.name = 'Vancouver coastal catch tower';
    this.vehicle.scale.setScalar(r);
    this.booster.scale.setScalar(r);
    this.fly = upperStage(this.vehicle, kind, h / r, this.lugY / r, this.metal);
    this.boost = boosterStage(
      this.booster,
      kind,
      h / r,
      this.boosterLugY / r,
      this.metal,
    );
    this.moveTower = recoveryTower(this.ship, r, this.catchY, h);
    this.mist = deckVapor(this.ship, r);
  }

  /** Replace fixed launch hardware for the return, leaving ascent reusable. */
  bind(upper: THREE.Group) {
    if (this.vehicle.parent !== upper) upper.add(this.vehicle);
    // Reuse existing hull materials for indirect light from the tower.
    // Retain the individual paint colours and leave the glass untouched.
    const remember = (o: THREE.Object3D) => {
      if (!(o instanceof THREE.Mesh) || o.geometry.type !== 'CylinderGeometry')
        return;
      const m = o.material;
      if (m instanceof THREE.MeshStandardMaterial && !this.hull.has(m))
        this.hull.set(m, m.emissive.clone());
    };
    upper.traverse(remember);
    this.booster.parent?.traverse(remember);
    upper.traverse((o) => {
      if (
        [
          'Titan forward control flap',
          'Titan aft control flap',
          'Titan control flap silver rim',
          'Upper-stage vacuum engine',
        ].includes(o.name)
      ) {
        if (!this.hidden.has(o)) this.hidden.set(o, o.visible);
        o.visible = false;
      }
    });
  }

  update(f: RecoveryVisualFrame) {
    this.vehicle.visible = !f.booster;
    this.booster.visible = f.booster;
    for (const o of this.hidden.keys()) o.visible = false;
    this.metal.emissive.setRGB(
      0.027 * f.night + 0.25 * f.plasma,
      0.043 * f.night + 0.038 * f.plasma,
      0.065 * f.night,
    );
    const fill = f.inSpace
      ? 0
      : f.night * (0.025 + 0.09 * Math.max(f.arms, f.smoke));
    for (const [material, original] of this.hull)
      material.emissive.copy(material.color).multiplyScalar(fill).add(original);
    if (f.booster) this.boost(f);
    else this.fly(f);
    this.moveTower(
      f.time,
      this.catchY - f.load * this.stroke,
      f.arms,
      f.night,
      f.snow,
    );
    this.mist(f.time, f.smoke, f.snow, f.night);
  }

  dispose() {
    this.hidden.forEach((visible, o) => {
      o.visible = visible;
    });
    this.hidden.clear();
    this.hull.forEach((original, m) => m.emissive.copy(original));
    this.hull.clear();
    const resources = new Set<THREE.BufferGeometry | THREE.Material>();
    for (const root of [this.ship, this.vehicle, this.booster]) {
      root.removeFromParent();
      root.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          resources.add(o.geometry);
          resources.add(o.material);
        }
      });
      root.clear();
    }
    resources.forEach((r) => r.dispose());
  }
}
