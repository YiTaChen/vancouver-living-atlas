import * as THREE from 'three';
import type { RuntimeStationData, StationPart } from './skytrain-stations';

// One prelit, indexed detail mesh per occupied station. Coordinates are always
// relative to existing equipment, openings and handrails in the adapted packet.
// No mutable city lights, texture downloads, extra floors or physics objects.
const ink = 0x192129;
const steel = 0x88949a;
const silver = 0xd2d8d6;
const trim = 0x465158;
const signalBlue = 0x087cb7;
const lamp = 0xfff9e7;
const sides = [-1, 1] as const;
const up = new THREE.Vector3(0, 1, 0);
const boxIndices = [
  0, 2, 1, 2, 3, 1, 4, 5, 6, 6, 5, 7, 0, 1, 4, 4, 1, 5, 2, 6, 3, 3, 6, 7, 0, 4,
  2, 2, 4, 6, 1, 3, 5, 5, 3, 7,
];

export class Finishes {
  private positions: number[] = [];
  private colours: number[] = [];
  private indices: number[] = [];
  private colour = new THREE.Color();
  private point = new THREE.Vector3();
  private frame = new THREE.Matrix4();
  private rotation = new THREE.Quaternion();
  private bounds = new THREE.Box3();

  part(p: StationPart) {
    const q = p.quaternion
      ? this.rotation.set(...p.quaternion)
      : this.rotation.setFromAxisAngle(up, (p.yaw * Math.PI) / 180);
    this.frame.makeRotationFromQuaternion(q).setPosition(...p.position);
  }

  // Along the run, Y follows the stair pitch but vertical posts remain plumb.
  slope(origin: THREE.Vector3, delta: THREE.Vector3, run: number) {
    this.frame.makeRotationY(Math.atan2(delta.x, delta.z)).setPosition(origin);
    this.frame.elements[9] = delta.y / run;
  }

  private vertex(x: number, y: number, z: number, shade: number) {
    this.point.set(x, y, z).applyMatrix4(this.frame);
    this.bounds.expandByPoint(this.point);
    this.positions.push(this.point.x, this.point.y, this.point.z);
    const cast = this.colour;
    this.colours.push(cast.r * shade, cast.g * shade, cast.b * shade);
  }

  box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    hue: number,
  ) {
    const base = this.positions.length / 3;
    this.colour.setHex(hue);
    for (let i = 0; i < 8; ++i)
      this.vertex(
        x + (i & 1 ? w : -w) / 2,
        y + (i & 2 ? h : -h) / 2,
        z + (i & 4 ? d : -d) / 2,
        i & 2 ? 1 : 0.57,
      );
    for (let i = 0; i < boxIndices.length; ++i)
      this.indices.push(base + boxIndices[i]);
  }

  // Lower face of a recessed luminaire or trim channel.
  under(x: number, y: number, z: number, w: number, d: number, hue: number) {
    const base = this.positions.length / 3;
    this.colour.setHex(hue);
    for (const dz of sides)
      for (const dx of sides)
        this.vertex(x + (dx * w) / 2, y, z + (dz * d) / 2, 1);
    this.indices.push(base, base + 1, base + 2, base + 2, base + 1, base + 3);
  }

  // Side cheek following the escalator's existing sloping glass. Each strip
  // is a brushed-metal colour stop rather than a separate translucent layer.
  side(
    x: number,
    y0: number,
    y1: number,
    start: number,
    end: number,
    bottom: number,
    top: number = bottom,
  ) {
    const base = this.positions.length / 3;
    this.colour.setHex(bottom);
    this.vertex(x, y0, start, 1);
    this.vertex(x, y0, end, 1);
    this.colour.setHex(top);
    this.vertex(x, y1, start, 1);
    this.vertex(x, y1, end, 1);
    this.indices.push(base, base + 1, base + 2, base + 2, base + 1, base + 3);
  }

  // A rectangular section carried around an elliptic stationhouse rib.
  rib(x: number, y: number, z: number, rx: number, ry: number) {
    const base = this.positions.length / 3;
    for (let i = 0; i <= 8; i++) {
      const a = (Math.PI * i) / 16;
      for (const sign of sides) {
        this.colour.setHex(sign > 0 ? silver : 0x708d9c);
        for (const dz of sides)
          this.vertex(
            x + (rx + Math.sign(rx) * sign * 0.08) * Math.cos(a),
            y + (ry + sign * 0.08) * Math.sin(a),
            z + dz * 0.072,
            1,
          );
      }
      if (i > 0) {
        const start = base + (i - 1) * 4;
        for (const [u, v] of [
          [0, 1],
          [1, 3],
          [3, 2],
          [2, 0],
        ])
          this.indices.push(
            start + u,
            start + v,
            start + 4 + u,
            start + 4 + u,
            start + v,
            start + 4 + v,
          );
      }
    }
  }

  // A solid half-drum behind the rubber return. Cancel the slope of the
  // mounting frame so that the return stays round even at the steep banks.
  returnCap(x: number, end: number, dir: number, run: number, rise: number) {
    const radius = 0.127;
    const height = 0.98 - radius;
    this.colour.setHex(0x8e979f);
    for (const dx of sides) this.vertex(x + dx * 0.046, height, end, 1);
    const base = this.positions.length / 3;
    for (let i = 0; i <= 8; i++) {
      const a = (i * Math.PI) / 8;
      for (const j of sides) {
        const r = radius + j * 0.043;
        const k = dir * r * Math.sin(a);
        this.colour.setHex(j > 0 ? 0x171c20 : 0x303840);
        for (const dx of sides)
          this.vertex(
            x + dx * 0.046,
            height + r * Math.cos(a) - (k * rise) / run,
            end + k,
            0.9 - 0.1 * Math.cos(a),
          );
      }
      if (!i) continue;
      const prev = base + (i - 1) * 4;
      this.indices.push(base - 2, prev, prev + 4, base - 1, prev + 1, prev + 5);
      for (const [a, b] of [
        [1, 3],
        [3, 2],
        [2, 0],
      ])
        this.indices.push(
          prev + a,
          prev + b,
          prev + 4 + a,
          prev + 4 + a,
          prev + b,
          prev + 4 + b,
        );
    }
  }

  mesh(plane: THREE.Plane) {
    if (!this.indices.length) return null;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(this.positions, 3),
    );
    geometry.setAttribute(
      'color',
      new THREE.Float32BufferAttribute(this.colours, 3),
    );
    geometry.setIndex(this.indices);
    // Avoid a second walk of the mesh when a rider first enters the station.
    geometry.boundingBox = this.bounds.expandByScalar(0.0001);
    geometry.boundingSphere = this.bounds.getBoundingSphere(new THREE.Sphere());
    const material = new THREE.MeshBasicMaterial({
      vertexColors: true,
      toneMapped: false,
      side: THREE.DoubleSide,
      clippingPlanes: [plane],
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'station-passage-finishes';
    mesh.userData.cameraCollision = false;
    mesh.userData.travelOcclusion = true;
    mesh.userData.stationCutawayPlane = plane;
    mesh.raycast = () => {};
    return mesh;
  }
}

function stairs(b: Finishes, data: RuntimeStationData) {
  for (const c of data.connections) {
    if ((c.type !== 'stairs' && c.type !== 'escalator') || !c.treads.length)
      continue;
    // A few mapped broad stairs place the public path to one side of a
    // central handrail. Use tread centres for the visual equipment.
    const t = c.treads[0].vertices;
    if (t.length !== 4) continue;
    const a = new THREE.Vector3(...c.start);
    const delta = new THREE.Vector3(...c.end).sub(a);
    const run = Math.hypot(delta.x, delta.z);
    if (run < 0.8) continue;
    const across = new THREE.Vector3(delta.z, 0, -delta.x).normalize();
    const centre = new THREE.Vector3();
    for (const v of t) centre.add(new THREE.Vector3(...v));
    a.addScaledVector(across, centre.multiplyScalar(0.25).sub(a).dot(across));
    const escalator = c.type === 'escalator';
    const legacy = !data.authoredInterior;
    const width = legacy
      ? c.id.includes('-flight-')
        ? c.width / 2 - 0.06
        : 0.58
      : c.width / 2 - 0.07;
    if (width < 0.35) continue;
    if (legacy && c.id.includes('-flight-')) {
      // Render the nosing on the actual horizontal tread, independent
      // of the incline used by the glass and rail. The colour strip is
      // set back from the downhill edge and has no collision surface.
      b.slope(a, delta.clone().setY(0), run);
      const n = c.treads.length;
      const step = run / n;
      const toe = delta.y > 0 ? 0.045 : step - 0.045;
      for (let i = 0; i < n; i++) {
        const z = i * step + toe;
        const y = c.treads[i].vertices[0][1] - a.y;
        b.under(0, y + 0.006, z, c.width - 0.24, 0.04, 0xffca4e);
      }
    }
    b.slope(a, delta, run);
    if (
      data.id === 'vancouver-city-centre' &&
      Math.min(c.start[1], c.end[1]) < -0.1
    ) {
      b.box(0, 3.03, run / 2, 0.236, 0.102, run - 0.2, steel);
      b.under(0, 2.973, run / 2, 0.178, run - 0.27, lamp);
    }
    // The neighbouring rails share a stainless divider in the original
    // banks. Derive its width from the parallel flights in this station.
    const bank = c.id.match(
      /(big-three|main-escalator-bank|dunsmuir-main-triple|bay-corridor-pair)-(\d)$/,
    );
    if (bank) {
      const next = data.connections.find(
        (n) => n.id === c.id.slice(0, -1) + (Number(bank[2]) + 1),
      );
      if (next) {
        const pitch = new THREE.Vector3(...next.start).sub(a).dot(across);
        const gap = Math.abs(pitch) - 2 * width;
        if (gap > 0.16 && gap < 0.8) {
          const mid = pitch / 2;
          b.box(mid, 0.414, run / 2, gap - 0.05, 0.82, run, steel);
          b.box(mid, 0.835, run / 2, gap - 0.054, 0.04, run, silver);
          for (const side of sides)
            b.box(
              mid + side * (gap / 2 - 0.065),
              0.86,
              run / 2,
              0.026,
              0.015,
              run,
              trim,
            );
        }
      }
    }
    for (const side of sides) {
      const x = side * width;
      if (escalator) {
        // Granville's original bank has opaque flanks. Preserve the glazed
        // panels of the contemporary shafts above the metal kickplate.
        const deep = /big-three|bay-corridor-pair|main-escalator-bank/.test(
          c.id,
        );
        const h = deep ? 0.89 : 0.39;
        b.box(x, h / 2, run / 2, 0.068, h, run, trim);
        for (const face of sides) {
          const edge = x + face * 0.036;
          b.side(edge, 0.06, 0.22, 0, run, ink, steel);
          b.side(edge, 0.22, h, 0, run, 0x9ba5aa, 0x384149);
        }
        b.box(x, h + 0.016, run / 2, 0.082, 0.032, run, silver);
        b.box(x, 0.916, run / 2, 0.084, 0.032, run, 0xb5bfbf);
        for (const dir of sides) {
          const end = dir === 1 ? run : 0;
          b.returnCap(x, end, dir, run, delta.y);
          b.box(x, 0.388, end - dir * 0.04, 0.086, 0.765, 0.22, steel);
          const lip = (Math.abs(delta.y) * 0.43) / Math.hypot(run, delta.y);
          b.box(x, 0.124, end, 0.096, 0.25, lip * 2 + 0.02, trim);
          b.box(x, 0.49, end + dir * 0.078, 0.078, 0.105, 0.022, ink);
          b.box(x, 0.49, end + dir * 0.092, 0.044, 0.044, 0.01, 0x61ffcf);
        }
      } else {
        const top = legacy ? 0.94 : 0.98;
        const finish = data.id === 'stadium-chinatown' ? 0xa82f24 : 0xbfc6c6;
        const count = Math.ceil(run / 1.65);
        for (let i = 0; i <= count; i++) {
          const z = 0.12 + ((run - 0.24) * i) / count;
          const tread = c.treads[Math.floor((z / run) * c.treads.length)];
          const at = tread.vertices[0][1] - (a.y + (z * delta.y) / run);
          b.box(x, (top + at) / 2, z, 0.042, top - at + 0.008, 0.042, finish);
          b.box(x, at + 0.024, z, 0.067, 0.055, 0.067, trim);
        }
        b.box(x, 0.54, run / 2, 0.037, 0.036, run, finish);
      }
    }
  }
}

// Standard faregates have steel pedestals, blue faces, dark reader glass
// and a small lit status window. Howe already has its own full assembly.
function gate(b: Finishes, p: StationPart) {
  if (p.id.startsWith('waterfront-howe-')) return;
  const across = p.size[0] > p.size[2];
  const zEdge = Math.max(p.size[0], p.size[2]) / 2;
  for (const sign of sides) {
    const plate = (
      y: number,
      z: number,
      w: number,
      h: number,
      d: number,
      colour: number,
    ) => {
      const at = sign * (zEdge + z);
      if (across) b.box(at, y, 0, d, h, w, colour);
      else b.box(0, y, at, w, h, d, colour);
    };
    plate(0, 0.008, 0.215, 0.94, 0.022, steel);
    plate(-0.06, 0.023, 0.183, 0.79, 0.012, signalBlue);
    plate(0.34, 0.026, 0.196, 0.22, 0.04, ink);
    plate(0.351, 0.05, 0.069, 0.047, 0.012, 0x70fbb8);
    plate(0.254, 0.05, 0.164, 0.018, 0.012, silver);
  }
}

function ticketMachine(b: Finishes, p: StationPart) {
  const across = p.size[0] < p.size[2] || p.id.startsWith('yaletown-');
  const width = p.size[across ? 2 : 0],
    edge = p.size[across ? 0 : 2] / 2;
  // The screen on Burrard's authored kiosk already protrudes 42.5 mm.
  const z0 = edge + (p.id.startsWith('burrard-') ? 0.045 : 0.004);
  const panel = (
    x: number,
    y: number,
    w: number,
    h: number,
    depth: number,
    tint: number,
  ) => {
    const z = z0 + depth;
    if (across) b.box(z, y, x * width, 0.012, h, w * width, tint);
    else b.box(x * width, y, z, w * width, h, 0.012, tint);
  };
  panel(0, 0, 0.96, p.size[1] - 0.12, 0, steel);
  panel(0, p.size[1] / 2 - 0.172, 0.91, 0.15, 0.008, 0x0c4167);
  panel(0, 0.09, 0.87, 0.96, 0.01, ink);
  panel(-0.095, 0.22, 0.55, 0.42, 0.021, 0xc6e8ef);
  panel(-0.095, 0.378, 0.55, 0.093, 0.031, signalBlue);
  for (let i = 0; i < 3; i++)
    panel(
      -0.1,
      0.26 - i * 0.095,
      0.414,
      0.056,
      0.03,
      i === 0 ? 0x0e6d99 : 0x73adbf,
    );
  panel(0.297, 0.248, 0.137, 0.152, 0.024, signalBlue);
  panel(0.297, 0.13, 0.137, 0.035, 0.025, 0x80f1cb);
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++)
      panel(0.24 + i * 0.05, 0.035 - j * 0.05, 0.031, 0.029, 0.029, silver);
  panel(-0.084, -0.199, 0.52, 0.05, 0.023, steel);
  panel(0, -0.52, 0.67, 0.155, 0.009, ink);
  panel(0, -0.57, 0.67, 0.027, 0.027, silver);
}

// Only continuous passenger soffits get fittings. Exclusions keep them off
// cut slabs, skylights, track roofs, detailed Howe plaster and heritage coffers.
const halls =
  /(?:passage|crosspassage|atrium-lift-passage|paid-annex|concourse|ticket-hall|upper-hub|lower-hub|seymour-entrance|seymour-bottom-landing|mall-entrance|dunsmuir-street-hall|dunsmuir-entry-lower-hall|dunsmuir-bank-top-hall|keefer-hall|beatty-shaft|beatty-pavilion|unpaid-hall-enclosure|concourse-enclosure|entry-escalator-lobby)(?:-\d+)?-ceiling$/;
const passageWalls =
  /(?:passage|crosspassage|ticket-hall|paid-annex|concourse|upper-hub|lower-hub|mall-entrance|keefer-hall|beatty-pavilion|unpaid-hall-enclosure|concourse-enclosure)(?:-\d+)?-(west|east|north|south|side)-(-?\d+)$/;

function skirt(b: Finishes, p: StationPart, match: RegExpMatchArray) {
  const orientation = match[1];
  const sign =
    orientation === 'west' ||
    orientation === 'north' ||
    (orientation === 'side' && match[2] === '-1')
      ? 1
      : -1;
  const across = orientation === 'north' || orientation === 'south';
  const half = p.size[across ? 2 : 0] / 2;
  const len = p.size[across ? 0 : 2] - 0.04;
  const base = -p.size[1] / 2;
  if (half > 0.16 || len < 0.5 || base > -1.1 || base < -2.3) return;
  const band = (at: number, h: number, d: number, tint: number) => {
    const side = sign * (half + d / 2 - 0.003);
    if (across) b.box(0, base + at, side, len, h, d, tint);
    else b.box(side, base + at, 0, d, h, len, tint);
  };
  band(0.078, 0.155, 0.024, ink);
  band(0.17, 0.034, 0.029, steel);
  band(
    p.size[1] - 0.19,
    0.071,
    0.025,
    p.id.startsWith('yaletown') ? 0x69685c : trim,
  );
}

function ceiling(b: Finishes, p: StationPart) {
  const [w, h, d] = p.size;
  if (w < 1.8 || d < 1.8 || h > 0.4) return;
  b.part(p);
  const cordova = p.id.includes('under-cordova-passage');
  const timber = p.id.includes('stadium-beatty');
  const original = p.id === 'granville-original-ticket-hall-ceiling';
  const offset = original ? 0.083 : timber ? 0.15 : 0;
  const y = -h / 2 - offset;
  const led = cordova || timber || p.id.startsWith('yaletown');
  const step = cordova ? 3.8 : led ? 3.2 : 3.5;
  const nx = Math.max(1, Math.round((w - 0.36) / step));
  const nz = Math.max(1, Math.round((d - 0.36) / step));
  // An offset fixture in each bay leaves the centre strip in the Cordova
  // pedestrian link visible along the entire sloped run.
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < nz; j++) {
      const x = ((i + 0.5) / nx - 0.5) * (w - 0.36);
      const z = ((j + 0.5) / nz - 0.5) * (d - 0.36);
      const width = original ? 0.25 : led ? 0.23 : 0.64;
      const depth = original ? 0.25 : led ? Math.min(2.5, d / nz - 0.8) : 0.64;
      b.box(x, y - 0.022 + offset / 2, z, width, 0.05 + offset, depth, trim);
      b.under(x, y - 0.05, z, width - 0.034, depth - 0.034, steel);
      b.under(x, y - 0.054, z, width - 0.066, depth - 0.066, lamp);
    }
  if (timber || original) return;
  // Recessed diffusers and suspended panel reveals. The entrance hall uses
  // larger modules than the tight link halls to keep a quiet overhead rhythm.
  for (let i = 1; i < nx; i++) {
    const x = (i / nx - 0.5) * (w - 0.36);
    b.under(x, y - 0.004, 0, 0.024, d - 0.44, steel);
  }
  for (let j = 1; j < nz; j++) {
    const z = (j / nz - 0.5) * (d - 0.36);
    b.under(0, y - 0.004, z, w - 0.44, 0.029, steel);
    if (w < 3 || j % 3 !== 1) continue;
    const x = w / 2 - 0.82;
    b.under(x, y - 0.01, z, 0.69, 0.47, trim);
    for (let k = 0; k < 6; k++)
      b.under(x, y - 0.016, z + 0.067 * (k - 2.5), 0.63, 0.028, steel);
  }
}

function bankVault(b: Finishes, p: StationPart) {
  // The panel's positive Y face looks into the elliptical vault. Surface
  // strips follow that exact face even on the pitched section of the bank.
  b.part(p);
  const [w, h, d] = p.size;
  const count = Math.max(1, Math.round(d / 2.18));
  for (let i = 1; i < count; i++)
    b.box(
      0,
      h / 2 + 0.016,
      d * (i / count - 0.5),
      w - 0.008,
      0.041,
      0.047,
      0xa8a499,
    );
  const panel = Number(p.id.split('-').at(-1));
  if (panel === 1 || panel === 10) {
    b.box(0, h / 2 + 0.031, 0, 0.096, 0.07, d - 0.08, trim);
    b.box(0, h / 2 + 0.069, 0, 0.048, 0.018, d - 0.14, 0xfff9dd);
  } else if (panel === 4 || panel === 7)
    b.box(0, h / 2 + 0.015, 0, 0.042, 0.042, d - 0.08, 0xa8a499);
}

function stripLamp(b: Finishes, p: StationPart) {
  b.part(p);
  const [w, h, d] = p.size;
  for (const side of sides)
    b.box(side * (w / 2 + 0.011), 0.003, 0, 0.024, h + 0.028, d, trim);
  for (let z = -d / 2 + 0.1; z < d / 2; z += 3.1)
    b.box(0, 0, z, w + 0.054, h + 0.034, 0.054, steel);
  if (
    /(big-three|main-escalator-bank|bay-corridor-pair)-striplight$/.test(p.id)
  ) {
    const q = new THREE.Quaternion(...p.quaternion!);
    const delta = new THREE.Vector3(0, 0, d).applyQuaternion(q);
    const run = Math.hypot(delta.x, delta.z);
    if (run < 1) return;
    b.slope(new THREE.Vector3(...p.position), delta, run);
    const count = Math.ceil(run / 3.25);
    for (let n = 0; n < count; n++)
      b.box(0, 0.59, ((n + 0.5) / count - 0.5) * run, 0.03, 1.18, 0.03, steel);
  }
}

// Glass mullions, short pendant stems and collars around the existing lamps.
function atrium(b: Finishes, p: StationPart) {
  b.part(p);
  const [w, h, d] = p.size;
  if (p.id.includes('glass-side')) {
    for (let n = -3; n <= 3; n++)
      b.box(0, 0, (n * d) / 8, w + 0.08, h, 0.076, silver);
    for (const side of sides)
      b.box(0, (side * h) / 6, 0, w + 0.08, 0.076, d, silver);
  } else if (p.id.includes('glass-roof')) {
    for (let i = 1; i < 6; i++)
      b.box(0, -0.045, d * (i / 6 - 0.5), w, 0.102, 0.07, silver);
  } else if (p.id.includes('pendant')) {
    b.box(0, 1.03, 0, 0.04, 2.2, 0.04, trim);
    b.box(0, 0.19, 0, 0.18, 0.16, 0.18, steel);
    b.box(0, 0.061, 0, 0.45, 0.176, 0.45, steel);
    b.box(0, -0.033, 0, 0.472, 0.036, 0.472, silver);
  }
}

function bench(b: Finishes, p: StationPart, floorY: number) {
  const [w, h, d] = p.size;
  const foot = floorY - p.position[1];
  const ht = -foot - h / 2;
  if (ht < 0.1 || ht > 0.55) return;
  b.part(p);
  for (const sign of sides) {
    const z = sign * d * 0.33;
    b.box(0, foot + 0.026, z, w * 0.65, 0.046, 0.21, trim);
    b.box(0, foot + ht / 2, z, w * 0.51, ht, 0.108, steel);
    b.box(0, -h / 2 - 0.022, z, w * 0.83, 0.054, 0.16, silver);
    b.box(0, 0, sign * (d / 2 - 0.032), w + 0.006, h + 0.006, 0.036, steel);
  }
  b.box(0, -h / 2 - 0.041, 0, 0.118, 0.098, d * 0.84, trim);
  for (let k = -2; k <= 2; k++)
    b.box((k * w) / 6, h / 2, 0, 0.006, 0.004, d - 0.084, 0x513829);
}

// A close-range steel and glazing frame around the actual island deck.
// The curved sides sit outside the two guideways. The open bays preserve
// long views of the city and the daylight entering above the track.
function mainCanopy(b: Finishes, deck: StationPart) {
  b.part(deck);
  const [width, height, length] = deck.size;
  const y = height / 2;
  const half = width / 2;
  const bayCount = Math.round(length / 3);
  const span = (length - 0.18) / bayCount;
  const foot = half + 3.66;
  // Keep the full 3.2 m wide by 3 m high rail portal clear on both lines.
  const crown = half + 2.29;
  const rx = foot - crown;
  const ry = 1.6;
  const spring = y + 1.89;
  // Main spine meets the existing columns and the lights between them.
  b.box(0, y + 3.383, 0, 0.56, 0.224, length, 0x99a8ae);
  for (const side of sides) {
    b.box(side * 1.79, y + 2.999, 0, 0.04, 0.706, 0.04, steel);
    b.box(side * (half - 0.96), y + 3.367, 0, 0.224, 0.21, length, 0x587581);
    b.box(side * (half - 0.96), y + 3.24, 0, 0.29, 0.085, length, trim);
    b.under(side * (half - 0.96), y + 3.19, 0, 0.19, length - 0.08, lamp);
    b.box(side * (crown - 0.4), y + 3.49, 0, 0.82, 0.102, length, 0x7399aa);
    // A low fascia meets the outer edge of each track support.
    b.box(side * (foot - 0.394), y - 1.04, 0, 0.95, 0.42, length, 0x728a96);
    b.box(side * foot, y - 0.585, 0, 0.15, 0.67, length, 0x7da2b3);
    b.box(side * foot, y - 0.236, 0, 0.191, 0.055, length, silver);
    b.box(side * foot, y + 0.76, 0, 0.065, 0.063, length, 0x7b96a7);
    for (const a of [
      0,
      Math.PI / 8,
      Math.PI / 4,
      (3 * Math.PI) / 8,
      Math.PI / 2,
    ]) {
      b.box(
        side * (crown + rx * Math.cos(a)),
        spring + ry * Math.sin(a),
        0,
        0.065,
        0.063,
        length,
        0x7b96a7,
      );
    }
    for (let i = 0; i <= bayCount; i++) {
      const z = span * (i - bayCount / 2);
      b.box(side * foot, y + 0.558, z, 0.16, 2.666, 0.144, 0x9db4be);
      b.rib(side * crown, spring, z, side * rx, ry);
    }
  }
  for (let i = 0; i <= bayCount; i++) {
    const z = span * (i - bayCount / 2);
    b.box(0, y + 3.398, z, crown * 2, 0.16, 0.138, 0x96a6ae);
    b.under(0, y + 3.314, z, crown * 2, 0.144, silver);
  }
}

function eastLobby(b: Finishes, p: StationPart) {
  b.part(p);
  const [w, h, d] = p.size;
  if (p.id.endsWith('-canopy')) {
    const y = -h / 2;
    for (const s of sides) {
      b.box(0, y - 0.08, s * (d / 2 - 0.06), w, 0.18, 0.14, 0x708492);
      b.box(0, y - 0.04, (s * d) / 4, w, 0.152, 0.21, steel);
      b.under(0, y - 0.12, (s * d) / 4, w - 0.16, 0.143, lamp);
    }
    const count = Math.max(1, Math.floor(w / 2.1));
    for (let i = 1; i < count; i++)
      b.box(w * (i / count - 0.5), y - 0.034, 0, 0.083, 0.09, d - 0.16, silver);
  } else if (p.id.includes('-glazed-')) {
    const rear = w > d;
    const len = rear ? w : d;
    for (const y of [0.12, 2.635, 3.8]) {
      b.box(
        0,
        y - h / 2,
        0,
        rear ? w : 0.124,
        y < 1 ? 0.214 : 0.087,
        rear ? 0.124 : d,
        steel,
      );
    }
    // Three rear display bays with mullions centred between the frames.
    for (let t = rear ? -0.3 + 0.725 : 0; t < len / 2 - 0.34; t += 1.45)
      b.box(
        rear ? t : 0,
        0,
        rear ? 0 : t,
        rear ? 0.067 : 0.105,
        h,
        rear ? 0.105 : 0.067,
        silver,
      );
    for (let t = rear ? -0.3 - 0.725 : -1.45; t > -len / 2 + 0.34; t -= 1.45)
      b.box(
        rear ? t : 0,
        0,
        rear ? 0 : t,
        rear ? 0.067 : 0.105,
        h,
        rear ? 0.105 : 0.067,
        silver,
      );
  }
}

export function buildPassageFinishes(
  data: RuntimeStationData,
  plane: THREE.Plane,
) {
  const b = new Finishes();
  stairs(b, data);
  const deck = data.parts.find(
    (p) => p.id === 'floor-main-expo' || p.id === 'floor-vcc-canada',
  );
  if (deck?.id === 'floor-main-expo') mainCanopy(b, deck);
  for (const p of data.parts) {
    if (deck && /^(?:main-expo|vcc-canada)-bench-\d+$/.test(p.id))
      bench(b, p, deck.position[1] + deck.size[1] / 2);
    else if (p.id.startsWith('main-east-lobby-')) eastLobby(b, p);
    else if (p.role === 'ticket-machine') {
      b.part(p);
      ticketMachine(b, p);
    } else if (p.role === 'faregate' || p.role === 'fare-gate') {
      b.part(p);
      gate(b, p);
    } else if (p.id.startsWith('burrard-ticket-atrium-')) atrium(b, p);
    else if (p.role === 'ceiling') {
      if (
        /(big-three|main-escalator-bank|bay-corridor-pair)-vault-panel-\d+$/.test(
          p.id,
        )
      )
        bankVault(b, p);
      else if (p.material === 'light' && p.id.endsWith('-striplight'))
        stripLamp(b, p);
      else if (halls.test(p.id) && p.material !== 'glass') ceiling(b, p);
    } else if (p.role === 'wall' && p.material !== 'glass') {
      const match = p.id.match(passageWalls);
      if (match) {
        b.part(p);
        skirt(b, p, match);
      }
    }
  }
  return b.mesh(plane);
}
