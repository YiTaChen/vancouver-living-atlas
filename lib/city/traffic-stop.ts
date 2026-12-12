import * as THREE from 'three';
import type { makeStreetCar } from './street-fleet';
import type { StreetNavigation } from './navigation';
import { makeWalker } from './assets/walker';
import {
  TrafficStopState,
  inSpeedEnforcementArea,
  STOP_DURATIONS,
} from './traffic-stop-state';

/** Original patrol and officer. Scripted stops load their chassis only on demand. */
export class TrafficStop {
  state = new TrafficStopState();
  group = new THREE.Group();
  car = new THREE.Group();
  door = new THREE.Group();
  officer = makeWalker();
  lights: THREE.Mesh[] = [];
  private speaking = false;
  private parkedPatrol?: THREE.Mesh;
  anchor = new THREE.Vector3();
  yaw = 0;
  age = 0;
  constructor(
    private nav: StreetNavigation,
    readonly patrol?: ReturnType<typeof makeStreetCar>,
  ) {
    const box = (
      parent: THREE.Group,
      size: number[],
      at: number[],
      color: number,
      glow = false,
    ) => {
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(...(size as [number, number, number])),
        glow
          ? new THREE.MeshBasicMaterial({ color })
          : new THREE.MeshStandardMaterial({ color, roughness: 0.55 }),
      );
      mesh.position.set(...(at as [number, number, number]));
      parent.add(mesh);
      return mesh;
    };
    this.group.name = 'Traffic stop — original patrol car and officer';
    if (patrol) this.car.add(patrol.group);
    else {
      this.door.position.set(0.936, 0, 0.965);
      this.car.add(this.door);
    }
    // Match the two lenses on the Harbour Unit's roof bar.
    this.lights = [
      box(
        this.car,
        [0.487, 0.095, 0.224],
        [0.398, 1.629, -0.345],
        0x399bff,
        true,
      ),
      box(
        this.car,
        [0.487, 0.095, 0.224],
        [-0.398, 1.629, -0.345],
        0xff474d,
        true,
      ),
    ];
    this.officer.group.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        const m = o.material as THREE.MeshStandardMaterial;
        if (
          m.color &&
          [0x2c6c70, 0x205156, 0x9e6748].includes(m.color.getHex())
        )
          m.color.setHex(0x172e4a);
      }
    });
    box(this.officer.group, [0.27, 0.08, 0.29], [0, 1.76, 0], 0x152840);
    box(this.officer.group, [0.25, 0.025, 0.17], [0, 1.73, 0.17], 0x152840);
    box(this.officer.group, [0.065, 0.09, 0.035], [0.12, 1.32, 0.2], 0xdcc779);
    this.group.add(this.car, this.officer.group);
    this.group.visible = false;
    nav.e.scene.add(this.group);
  }
  private preparePatrol() {
    if (this.patrol || this.parkedPatrol) return;
    const unit = this.nav.e.neighbourhoodDetails?.createStopPatrol();
    if (!unit) return;
    this.parkedPatrol = unit;
    this.car.add(unit);

    // Split out the actual driver-side livery, window and handle. Both parts
    // reference the same vertex buffers. Only the animated panel needs another
    // transform, and the closed chassis is drawn as a single indexed mesh.
    const g = unit.geometry,
      position = g.attributes.position,
      index = g.index!.array;
    const panel: number[] = [],
      shell: number[] = [];
    for (let i = 0; i < index.length; i += 3) {
      const a = index[i],
        b = index[i + 1],
        c = index[i + 2];
      const x = (position.getX(a) + position.getX(b) + position.getX(c)) / 3;
      if (x > 0.7) {
        const y = (position.getY(a) + position.getY(b) + position.getY(c)) / 3,
          z = (position.getZ(a) + position.getZ(b) + position.getZ(c)) / 3;
        if (
          y > 0.265 &&
          y < 1.458 &&
          z > -0.145 &&
          z < 0.973 - Math.max(0, y - 1) * 1.07
        ) {
          panel.push(a, b, c);
          continue;
        }
      }
      shell.push(a, b, c);
    }
    g.setIndex(shell.concat(panel));
    const leaf = new THREE.BufferGeometry();
    for (const [name, attribute] of Object.entries(g.attributes))
      leaf.setAttribute(name, attribute);
    leaf.setIndex(panel);
    const door = new THREE.Mesh(leaf, unit.material);
    door.position.copy(this.door.position).negate();
    door.receiveShadow = true;
    this.door.add(door);
    this.door.visible = false;
    this.closedCount = shell.length;
  }
  private closedCount = 0;
  private poseDoor(angle: number) {
    this.door.rotation.y = angle;
    this.door.visible = angle !== 0;
    this.parkedPatrol?.geometry.setDrawRange(
      0,
      angle !== 0 ? this.closedCount : Infinity,
    );
  }
  get active() {
    return this.state.active;
  }
  get caption() {
    return this.state.phase === 'talk'
      ? 'please safe driving'
      : this.active
        ? 'Police stop · Please wait'
        : '';
  }
  cancel() {
    if (this.active) {
      this.nav.speed = 0;
      this.nav.keys.clear();
      this.nav.setTouchAxes(0, 0);
    }
    if (this.speaking && typeof speechSynthesis !== 'undefined')
      speechSynthesis.cancel();
    this.speaking = false;
    this.state.cancel();
    this.group.visible = false;
    this.poseDoor(0);
  }
  world(x: number, z: number) {
    return new THREE.Vector3(
      this.anchor.x + Math.cos(this.yaw) * x + Math.sin(this.yaw) * z,
      this.anchor.y,
      this.anchor.z - Math.sin(this.yaw) * x + Math.cos(this.yaw) * z,
    );
  }
  supported(x: number, z: number) {
    const p = this.world(x, z);
    return (
      this.nav.clearGround(p.x, p.z, 'walk') &&
      Math.abs(this.nav.groundHeight(p.x, p.z) - this.anchor.y) < 1.5
    );
  }
  update(dt: number) {
    const n = this.nav,
      previous = this.state.phase;
    // Tesla has independent motion and never participates in roadster stops.
    if (n.e.settings.mode === 'tesla' || n.e.tesla?.active) {
      this.cancel();
      return;
    }
    this.state.update(
      dt,
      n.speed,
      n.mode === 'drive' &&
        n.surface === 'ground' &&
        inSpeedEnforcementArea(n.position.x, n.position.z),
    );
    if (this.active || this.state.speeding >= 4) this.preparePatrol();
    if (!this.active) {
      if (previous !== 'idle') {
        n.speed = 0;
        n.keys.clear();
        n.setTouchAxes(0, 0);
      }
      this.group.visible = false;
      return;
    }
    this.age += dt;
    this.group.visible = true;
    if (previous === 'idle') this.age = 0;
    if (previous === 'idle' || this.state.phase === 'braking') {
      this.anchor.copy(n.position);
      this.yaw = n.yaw;
    }
    if (previous === 'braking' && this.state.phase === 'exit') {
      // Avoid a scripted pedestrian crossing a wall, water or an unsupported deck.
      for (let z = -9; z <= 0; z += 0.3)
        if (!this.supported(1.7, z)) {
          this.cancel();
          return;
        }
    }
    if (
      this.state.phase === 'talk' &&
      previous !== 'talk' &&
      typeof speechSynthesis !== 'undefined'
    ) {
      const line = new SpeechSynthesisUtterance('please safe driving');
      line.lang = 'en-CA';
      line.rate = 0.9;
      line.onend = () => {
        this.speaking = false;
      };
      line.onerror = () => {
        this.speaking = false;
      };
      this.speaking = true;
      speechSynthesis.speak(line);
    }
    const phase = this.state.phase,
      t = Math.min(1, this.state.elapsed / (STOP_DURATIONS[phase] || 1));
    let cx = 0,
      cz = phase === 'braking' ? -9 - 15 * Math.exp(-this.age) : -9;
    if (phase === 'depart') {
      cx = Math.sin((Math.min(1, t * 3) * Math.PI) / 2) * 3.5;
      cz += t * 48;
      if (!this.supported(cx, cz)) {
        this.cancel();
        return;
      }
    }
    const cp = this.world(cx, cz);
    cp.y = n.groundHeight(cp.x, cp.z) + 0.04;
    this.car.position.copy(cp);
    this.car.rotation.y = this.yaw;
    this.lights.forEach(
      (l, i) => (l.visible = Math.floor(this.age * 5) % 2 === i),
    );
    this.poseDoor(
      phase === 'exit'
        ? -t * 1.15
        : phase === 'enter'
          ? -(1 - t) * 1.15
          : ['approach', 'talk', 'return'].includes(phase)
            ? -1.15
            : 0,
    );
    this.officer.group.visible = [
      'exit',
      'approach',
      'talk',
      'return',
      'enter',
    ].includes(phase);
    const walk =
      phase === 'approach'
        ? t
        : phase === 'return'
          ? 1 - t
          : phase === 'talk'
            ? 1
            : 0;
    const ox =
      phase === 'exit'
        ? 0.6 + 1.1 * t
        : phase === 'enter'
          ? 1.7 - 1.1 * t
          : 1.7;
    const op = this.world(ox, -9 + 9 * walk);
    op.y = n.groundHeight(op.x, op.z) + 0.02;
    this.officer.group.position.copy(op);
    this.officer.group.rotation.y =
      this.yaw +
      (phase === 'return' ? Math.PI : phase === 'talk' ? -Math.PI / 2 : 0);
    this.officer.update(walk * 9, phase === 'approach' || phase === 'return');
  }
  destroy() {
    this.cancel();
    this.group.removeFromParent();
    this.patrol?.dispose();
    const mats = new Set<THREE.Material>();
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        for (const m of Array.isArray(o.material) ? o.material : [o.material])
          mats.add(m);
      }
    });
    mats.forEach((m) => m.dispose());
  }
}
