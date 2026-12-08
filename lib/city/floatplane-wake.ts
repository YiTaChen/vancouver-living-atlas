import * as THREE from 'three';
import type { FlightState } from './flight-state';

const lifetime = 2.65;
const interval = 0.085;
const rows = Math.ceil(lifetime / interval) + 2;
// Each float has five points across the surface foam and three across the
// short, raised spray sheet. Both use the same texture, material and draw.
const bankSize = 8;
const rowSize = bankSize * 2;
const sides = [-1, 1] as const;
const banks = [0, bankSize] as const;

interface Contact {
  x: number;
  y: number;
  z: number;
  yaw: number;
  rightX: number;
  rightZ: number;
  time: number;
  distance: number;
  strength: number;
  speed: number;
  turn: number;
  startsRun: boolean;
}

// Two seamless channels: broad turbulent water and thin bubble walls. Reuse
// the original CPU bytes across flights; each aircraft owns its GPU texture.
let foamBytes: Uint8Array<ArrayBuffer> | undefined;
function foamTexture() {
  const size = 64;
  if (!foamBytes) {
    const hash = (x: number, y: number) => {
      let n = Math.imul(x + 71, 374761393) + Math.imul(y + 19, 668265263);
      n = Math.imul(n ^ (n >>> 13), 1274126177);
      return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
    };
    const noise = (u: number, v: number, cells: number) => {
      const x = Math.floor(u * cells),
        y = Math.floor(v * cells);
      const dx = u * cells - x,
        dy = v * cells - y;
      const a = dx * dx * (3 - 2 * dx),
        b = dy * dy * (3 - 2 * dy);
      const at = (i: number, j: number) => hash(i % cells, j % cells);
      return THREE.MathUtils.lerp(
        THREE.MathUtils.lerp(at(x, y), at(x + 1, y), a),
        THREE.MathUtils.lerp(at(x, y + 1), at(x + 1, y + 1), a),
        b,
      );
    };
    foamBytes = new Uint8Array(size * size * 2);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const u = x / size,
          v = y / size;
        const base =
          0.5 * noise(u, v, 5) +
          0.33 * noise(u, v, 13) +
          0.17 * noise(u, v, 29);
        // Contours around a separately warped noise field form broken bubble rims.
        const contour = noise(u + 0.07 * base, v + 0.05 * base, 10);
        const rim =
          1 - THREE.MathUtils.smoothstep(Math.abs(contour - 0.51), 0.025, 0.16);
        const index = (y * size + x) * 2;
        foamBytes[index] = Math.round(
          255 * THREE.MathUtils.clamp((base - 0.5) * 1.85 + 0.5, 0, 1),
        );
        foamBytes[index + 1] = Math.round(255 * rim);
      }
    }
  }
  const texture = new THREE.DataTexture(foamBytes, size, size, THREE.RGFormat);
  texture.name = 'Floatplane broken foam and bubbles';
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

function attribute(size: number) {
  return new THREE.Float32BufferAttribute(
    new Float32Array(rows * rowSize * size),
    size,
  ).setUsage(THREE.DynamicDrawUsage);
}

export class FloatplaneWake {
  private contacts: Contact[] = [];
  private touching = false;
  private descent = 0;
  private landingTime = -Infinity;
  private landingStrength = 0;
  private positions = attribute(3);
  private uv = attribute(2);
  private foam = attribute(2);
  private indices = new THREE.Uint16BufferAttribute(
    new Uint16Array((rows - 1) * 72),
    1,
  ).setUsage(THREE.DynamicDrawUsage);
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;

  constructor(
    private halfTrack = 1.48,
    private stepForward = 0.55,
  ) {
    const geometry = new THREE.BufferGeometry();
    geometry.setIndex(this.indices);
    geometry.setAttribute('position', this.positions);
    geometry.setAttribute('uv', this.uv);
    geometry.setAttribute('foamData', this.foam);
    geometry.setDrawRange(0, 0);
    geometry.boundingSphere = new THREE.Sphere();
    const material = new THREE.MeshBasicMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      forceSinglePass: true,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    material.onBeforeCompile = (s) => {
      s.vertexShader =
        'attribute vec2 foamData; varying vec2 vFoam;\n' +
        s.vertexShader.replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\n vFoam=foamData;',
        );
      s.fragmentShader =
        'varying vec2 vFoam;\n' +
        s.fragmentShader.replace(
          '#include <map_fragment>',
          `
        #ifdef USE_MAP
        vec2 field = texture2D(map, vMapUv).rg;
        vec2 fine = texture2D(map, vMapUv * 2.13 + vec2(.19,.43)).rg;
        float plume = field.r * .67 + fine.r * .33;
        float broken = smoothstep(.34,.60,plume);
        float surface = broken * (.50 + .50 * fine.g) + .39 * field.g * smoothstep(.23,.54,plume);
        float mist = .21 * smoothstep(.22,.64,field.r);
        float spray = mist + smoothstep(.51,.73,plume) * (.30 + .70 * fine.g);
        diffuseColor.a *= clamp(mix(surface, spray, vFoam.y) * vFoam.x, 0., 1.);
        #endif`,
        );
    };
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.name = 'Floatplane water tracks';
    this.mesh.visible = false;
  }

  private vertex(
    index: number,
    p: Contact,
    side: number,
    across: number,
    lift: number,
    opacity: number,
    spray: number,
    carry = 0,
  ) {
    const offset = side * (this.halfTrack + across);
    this.positions.setXYZ(
      index,
      p.x + p.rightX * offset + p.rightZ * carry,
      p.y + lift,
      p.z + p.rightZ * offset - p.rightX * carry,
    );
    // Physical metres keep the foam grain from stretching as the fan opens.
    this.uv.setXY(
      index,
      across * (0.29 + spray * 0.33) + side * 0.79 + lift * 0.84,
      (p.distance + carry) * (0.22 + spray * 0.15) + side * 0.37 - lift * 0.58,
    );
    this.foam.setXY(index, opacity, spray);
  }

  private section(row: number, p: Contact, seconds: number) {
    const age = seconds / lifetime;
    let radius = 0;
    for (const side of sides) {
      const i = row * rowSize + (side < 0 ? 0 : bankSize);
      const scallop = 0.88 + 0.12 * Math.sin(p.distance * 1.13 + side * 2.7);
      // In a turn the outer float throws a wider, higher fan. Keep the gentle
      // taxi ripple close to the chine and broaden the sheet onto the step.
      const force = p.strength * (1 - side * p.turn * 0.32) * scallop;
      const width = 0.16 + force * (0.34 + seconds * 2.95) + seconds * 0.38;
      const fade = p.strength * (1 - age) ** 1.45;
      const drift = seconds * (0.14 + 0.32 * force);
      this.vertex(i, p, side, drift - 0.45 - age * 0.5, 0, 0, 0);
      this.vertex(i + 1, p, side, drift - 0.14, 0.015, fade * 0.75, 0);
      this.vertex(i + 2, p, side, drift + width * 0.29, 0.025, fade * 1.25, 0);
      this.vertex(i + 3, p, side, drift + width * 0.76, 0.018, fade * 0.85, 0);
      this.vertex(i + 4, p, side, drift + width, 0, 0, 0);
      const sprayLife = 0.24 + 0.47 * force;
      const t = Math.min(1, seconds / sprayLife);
      const arc = 4 * t * (1 - t) * force;
      const sprayRoot = 0.24 + force * seconds * 2.5;
      const reach = sprayRoot + (force * 1.9 + 0.2) * t;
      // Droplets initially travel forward with the hull. The water foam is
      // deposited in world space while the raised fan stays beside the chine.
      const carry = p.speed * Math.min(seconds, sprayLife) * (0.7 - 0.22 * t);
      this.vertex(i + 5, p, side, sprayRoot, 0.025, 0, 1, carry * 0.53);
      this.vertex(
        i + 6,
        p,
        side,
        (sprayRoot + reach) / 2,
        0.045 + arc * 0.69,
        arc * 1.13,
        1,
        carry * 0.81,
      );
      this.vertex(
        i + 7,
        p,
        side,
        reach,
        0.075 + arc * (1.0 + 0.22 * scallop),
        0,
        1,
        carry,
      );
      radius = Math.max(
        radius,
        this.halfTrack + drift + width,
        this.halfTrack + reach + arc + carry,
      );
    }
    return radius;
  }

  private strip(offset: number, row: number, first: number, segments: number) {
    for (let col = first; col < first + segments; col++) {
      const a = (row - 1) * rowSize + col,
        b = a + rowSize;
      this.indices.array[offset++] = a;
      this.indices.array[offset++] = a + 1;
      this.indices.array[offset++] = b;
      this.indices.array[offset++] = b;
      this.indices.array[offset++] = a + 1;
      this.indices.array[offset++] = b + 1;
    }
    return offset;
  }

  get hasContacts() {
    return this.contacts.length > 0;
  }

  reset() {
    this.contacts.length = 0;
    this.touching = false;
    this.descent = this.landingStrength = 0;
    this.landingTime = -Infinity;
    this.mesh.visible = false;
    this.mesh.geometry.setDrawRange(0, 0);
  }

  update(
    state: Pick<FlightState, 'x' | 'z' | 'yaw' | 'speed' | 'vy'>,
    surfaceHeight: number | null,
    time: number,
    night: number,
  ) {
    while (this.contacts.length && time - this.contacts[0].time > lifetime)
      this.contacts.shift();
    if (surfaceHeight === null) this.descent = Math.max(0, -state.vy || 0);
    else if (!this.touching && this.descent > 0) {
      this.landingTime = time;
      this.landingStrength = THREE.MathUtils.smoothstep(this.descent, 0.45, 5);
      this.descent = 0;
    }
    const drawing = surfaceHeight !== null && state.speed > 1;
    let tip: Contact | undefined;
    if (drawing) {
      const last = this.contacts.at(-1);
      const startsRun = !this.touching || !last;
      const prev = startsRun ? undefined : last;
      const sin = Math.sin(state.yaw),
        cos = Math.cos(state.yaw);
      // Forward is -Z. Spray begins at the step under each float, rather than
      // following an artificial emitter hanging behind both sterns.
      const x = state.x + sin * this.stepForward,
        z = state.z - cos * this.stepForward;
      const distance = prev ? Math.hypot(x - prev.x, z - prev.z) : 0;
      const delta = prev ? state.yaw - prev.yaw : 0;
      const rate =
        prev && time > prev.time
          ? Math.atan2(Math.sin(delta), Math.cos(delta)) / (time - prev.time)
          : 0;
      const touchdown =
        this.landingStrength * Math.max(0, 1 - (time - this.landingTime) / 0.6);
      const point = {
        x,
        y: surfaceHeight + 0.055,
        z,
        yaw: state.yaw,
        rightX: cos,
        rightZ: sin,
        time,
        distance: (prev?.distance ?? 0) + distance,
        speed: state.speed,
        strength: Math.min(
          1.25,
          THREE.MathUtils.smoothstep(state.speed, 1, 14) + touchdown * 0.45,
        ),
        turn: THREE.MathUtils.clamp(rate * 1.7, -1, 1),
        startsRun,
      };
      if (!prev || (time - prev.time >= interval && distance > 0.05)) {
        // Rapidly bouncing across the contact threshold can start more runs
        // than the normal emission interval. Keep the spare row for the tip.
        if (this.contacts.length >= rows - 1) this.contacts.shift();
        this.contacts.push(point);
      } else if (distance > 0.025) tip = point;
    }
    this.touching = drawing;
    const count = this.contacts.length + (tip ? 1 : 0);
    const bounds = this.mesh.geometry.boundingSphere!;
    const head = tip ?? this.contacts.at(-1);
    let indexCount = 0,
      radius = 0;
    if (head) bounds.center.set(head.x, head.y, head.z);
    for (let row = 0; row < count; row++) {
      const p = this.contacts[row] ?? tip!;
      const seconds = time - p.time;
      const width = this.section(row, p, seconds);
      radius = Math.max(
        radius,
        Math.hypot(p.x - head!.x, p.y - head!.y, p.z - head!.z) + width,
      );
      if (row === 0 || p.startsRun) continue;
      for (const first of banks) {
        indexCount = this.strip(indexCount, row, first, 4);
        // Only the fresh crest carries airborne spray. Older rows draw just
        // their surface foam, so no transparent sheet is drawn along the wake.
        if (seconds < 0.95)
          indexCount = this.strip(indexCount, row, first + 5, 2);
      }
    }
    bounds.radius = radius;
    this.mesh.visible = indexCount > 0;
    this.mesh.geometry.setDrawRange(0, indexCount);
    if (!this.mesh.visible) return;
    if (!this.mesh.material.map) {
      this.mesh.material.map = foamTexture();
      this.mesh.material.needsUpdate = true;
    }
    this.positions.needsUpdate =
      this.uv.needsUpdate =
      this.foam.needsUpdate =
      this.indices.needsUpdate =
        true;
    this.mesh.material.color.setScalar(0.98 - night * 0.68);
  }
}
