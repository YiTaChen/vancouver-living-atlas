import * as THREE from 'three';
import { CivicMeshBuilder } from './civic-mesh-builder';
import { FacadeSurface, type Point3 } from './facade-surface';

// Local +X points toward the tracks, +Z toward Terminal Avenue. Only the seven
// City-survey headhouse parts are authored here; passenger sheds remain surveyed.
const limestone = 0xd6cbb7,
  light = 0xe6d9c0,
  baseStone = 0xaca99c;
const cornice = 0xbaa88f,
  glass = 0x455251,
  metal = 0x3c4441;
type Plan = [number, number];
function masonry(
  b: CivicMeshBuilder,
  ring: Plan[],
  y: number,
  top: number,
  color: number,
) {
  const shape = new THREE.Shape(ring.map(([x, z]) => new THREE.Vector2(x, -z)));
  b.add(
    new THREE.ExtrudeGeometry(shape, {
      depth: top - y,
      bevelEnabled: false,
    }).rotateX(-Math.PI / 2),
    color,
    0,
    y,
    0,
  );
}

function panel(
  s: FacadeSurface,
  x: number,
  z: number,
  y: number,
  w: number,
  h: number,
  color: number,
) {
  const a = z - w / 2,
    b = z + w / 2;
  s.quad([x, y, a], [x, y, b], [x, y + h, b], [x, y + h, a], color, [-1, 0, 0]);
}

function streetWing(
  b: CivicMeshBuilder,
  s: FacadeSurface,
  south: boolean,
  detail: boolean,
) {
  const f = south ? -2.75 : -1.7,
    dir = south ? 1 : -1;
  const centre = dir * 22.9,
    end = dir * 43.0,
    span = 30.5,
    endWidth = 10.0;
  b.box(11.4, 17.0, span, limestone, f + 5.7, 6.5, centre);
  b.box(11.4, 20.35, endWidth, limestone, f + 5.7, 8.18, end);
  for (const [z, w, top] of [
    [centre, span, 15],
    [end, endWidth, 18.35],
  ]) {
    b.box(0.44, 3.25, w, baseStone, f - 0.17, 1.58, z);
    b.box(0.72, 0.36, w, light, f - 0.19, 3.33, z);
    b.box(12.25, 0.36, w + 0.28, cornice, f + 5.6, top - 1.67, z);
    b.box(12.75, 0.36, w + 0.55, light, f + 5.5, top - 1.28, z);
    b.box(11.9, 0.17, w + 0.22, light, f + 5.6, top + 0.02, z);
    if (detail)
      for (let y = 0.63; y < 3.2; y += 0.64)
        panel(s, f - 0.4, z, y, w, 0.036, 0x8f9188);
  }
  const bays = 7,
    pitch = span / bays;
  for (let i = 0; i < bays; i++) {
    const z = centre + (i + 0.5 - bays / 2) * pitch;
    panel(s, f - 0.41, z, 0.45, 2.16, 2.33, glass);
    // A two-storey order frames the office windows above the rusticated base.
    for (const [y, h] of [
      [4.41, 3.68],
      [9.55, 2.43],
    ]) {
      panel(s, f - 0.04, z, y - 0.14, 2.7, h + 0.3, 0x9c9283);
      panel(s, f - 0.07, z, y, 2.32, h, glass);
      panel(s, f - 0.09, z, y, 0.13, h, metal);
      if (detail) panel(s, f - 0.1, z, y + h * 0.66, 2.32, 0.12, metal);
    }
    if (i + 1 < bays) {
      const at = z + pitch * 0.5;
      b.add(
        new THREE.CylinderGeometry(0.38, 0.48, 8.36, detail ? 10 : 7),
        light,
        f - 0.08,
        8.09,
        at,
      );
      b.box(0.94, 0.48, 1.12, light, f - 0.13, 3.72, at);
      b.box(0.99, 0.44, 1.12, light, f - 0.13, 12.48, at);
    }
  }
  // The taller corner blocks have a triple sash under a heavily keyed hood.
  for (const [y, h] of [
    [0.55, 2.18],
    [4.52, 3.72],
    [10.2, 3.03],
  ]) {
    for (const shift of [-1.76, 0, 1.76])
      panel(s, f - 0.46, end + shift, y, 1.5, h, glass);
    b.box(0.82, 0.35, 6.25, light, f - 0.18, y + h + 0.21, end);
    if (detail) b.box(0.8, 0.75, 0.72, cornice, f - 0.22, y + h + 0.5, end);
  }
  // Windows on the two return elevations continue toward the trackside wings.
  const zOuter = dir * (Math.abs(end) + 5.01);
  for (let i = 0; i < 5; i++)
    for (const [y, h] of [
      [1.2, 1.7],
      [5.0, 3.35],
      [10.1, 2.75],
    ]) {
      const x = f + 2.3 + i * 5.7,
        w = 1.15;
      s.quad(
        [x - w, y, zOuter],
        [x + w, y, zOuter],
        [x + w, y + h, zOuter],
        [x - w, y + h, zOuter],
        glass,
        [0, 0, dir],
      );
    }
}

function entrance(b: CivicMeshBuilder, s: FacadeSurface, detail: boolean) {
  const face = -7.52,
    r = 4.25,
    spring = 12.5;
  b.box(13.72, 24.4, 15.45, limestone, 1.96, 10.2, 0);
  // The frontage is modelled forward of its recessed multi-storey arched glazing.
  for (const side of [-1, 1]) {
    b.box(2.65, 23.12, 3.5, limestone, face + 1.32, 9.56, side * 5.98);
    b.box(3.03, 0.62, 1.2, light, face + 1.24, 19.3, side * 6.97);
    b.box(3.04, 0.34, 1.16, light, face + 1.24, 3.62, side * 6.97);
  }
  // Two deep piers and the dentilled lintel frame the raised entrance pavilion.
  for (const side of [-1, 1]) {
    b.box(0.52, 14.9, 1.32, light, face - 0.17, 11.55, side * 6.86);
    b.box(0.83, 0.58, 1.68, cornice, face - 0.27, 18.95, side * 6.86);
    b.box(0.9, 0.25, 1.83, light, face - 0.32, 19.32, side * 6.86);
  }
  b.box(2.1, 0.45, 16.3, cornice, face - 0.06, 20.46, 0);
  for (let i = -6; i <= 6; i++)
    b.box(0.89, 0.3, 0.35, light, face - 0.73, 20.12, i * 1.12);
  const windowX = face + 0.38;
  panel(s, windowX, 0, 0.2, r * 2, spring - 0.2, glass);
  const n = detail ? 26 : 17;
  for (let i = 0; i < n; i++) {
    const a = (i * Math.PI) / n,
      c = ((i + 1) * Math.PI) / n;
    const archPoint = (angle: number, rad: number, x: number): Point3 => [
      x,
      spring + rad * Math.sin(angle),
      rad * Math.cos(angle),
    ];
    s.triangle(
      [windowX, spring, 0],
      archPoint(a, r, windowX),
      archPoint(c, r, windowX),
      glass,
      [-1, 0, 0],
    );
    // Two raised half-round stone mouldings frame the fanlight, as on the west front.
    for (const offset of [0.1, 0.91]) {
      const ir = r + offset,
        or = ir + 0.19;
      s.quad(
        archPoint(a, ir, face - 0.3),
        archPoint(c, ir, face - 0.3),
        archPoint(c, or, face - 0.3),
        archPoint(a, or, face - 0.3),
        light,
        [-1, 0, 0],
      );
      s.quad(
        archPoint(a, ir, face - 0.3),
        archPoint(c, ir, face - 0.3),
        archPoint(c, ir, face),
        archPoint(a, ir, face),
        cornice,
        [0, -Math.sin((a + c) / 2), -Math.cos((a + c) / 2)],
      );
    }
    const inner = archPoint(a, r + 0.04, face),
      next = archPoint(c, r + 0.04, face);
    s.quad(
      inner,
      next,
      archPoint(c, r + 1.25, face),
      archPoint(a, r + 1.25, face),
      i % 2 ? light : limestone,
      [-1, 0, 0],
    );
    s.quad(
      inner,
      next,
      archPoint(c, r + 0.04, windowX),
      archPoint(a, r + 0.04, windowX),
      cornice,
      [0, -Math.sin((a + c) / 2), -Math.cos((a + c) / 2)],
    );
    s.quad(
      archPoint(a, r + 1.24, face + 0.06),
      archPoint(c, r + 1.24, face + 0.06),
      [face + 0.06, 21.24, (r + 1.24) * Math.cos(c)],
      [face + 0.06, 21.24, (r + 1.24) * Math.cos(a)],
      limestone,
      [-1, 0, 0],
    );
  }
  for (const side of [-1, 1]) {
    b.box(
      0.86,
      spring - 4.1,
      0.63,
      light,
      face - 0.03,
      (spring + 4.1) / 2,
      side * 4.59,
    );
    b.box(1.18, 0.32, 1.1, light, face - 0.04, spring, side * 4.59);
  }
  for (const z of [-3.37, -1.68, 0, 1.68, 3.37])
    panel(
      s,
      windowX - 0.03,
      z,
      3.94,
      0.19,
      spring + Math.sqrt(r * r - z * z) - 3.95,
      metal,
    );
  for (const y of [3.4, 5.72, 8.75, 11.28, 13.1])
    panel(s, windowX - 0.07, 0, y, 8.36, 0.26, 0x4c4d41);
  // The circular medallion occupies the fanlight, above the dark bronze transoms.
  const disk = (radius: number, x: number, color: number) => {
    const faceGeometry = new THREE.CircleGeometry(
      radius,
      detail ? 28 : 16,
    ).rotateY(-Math.PI / 2);
    b.add(faceGeometry, color, x, 14.55, 0);
  };
  disk(1.33, windowX - 0.13, 0x87785e);
  disk(1.13, windowX - 0.15, 0xa0b9bb);
  // Separate bronze mullions, coloured transoms and door leaves visibly read at both LODs.
  for (const [floor, height] of [
    [4.12, 1.32],
    [6.04, 2.38],
    [9.04, 1.98],
    [11.57, 1.23],
  ]) {
    for (let i = 0; i < 5; i++) {
      const z = (i - 2) * 1.67,
        c = [0x899c9d, 0x748b8a, 0x8e9b8b, 0x7f9698][
          (i + Math.floor(floor)) % 4
        ];
      panel(s, windowX - 0.016, z, floor, 1.4, height, c);
      if (detail)
        panel(
          s,
          windowX - 0.028,
          z,
          floor + 0.68 * height,
          1.4,
          0.07,
          0x465a5b,
        );
    }
  }
  // The shallow pediment casts a real shadow across the main arch.
  const shape = new THREE.Shape([
    new THREE.Vector2(-8.75, 0),
    new THREE.Vector2(0, 2.28),
    new THREE.Vector2(8.75, 0),
  ]);
  const pediment = new THREE.ExtrudeGeometry(shape, {
    depth: 2.85,
    bevelEnabled: false,
  }).rotateY(-Math.PI / 2);
  b.add(pediment, cornice, face + 1.65, 21.16, 0);
  for (const side of [-1, 1]) {
    const rake = new THREE.BoxGeometry(2.95, 0.32, 9.1).rotateX(side * 0.255);
    b.add(rake, light, face + 0.22, 22.39, side * 4.43);
  }
  b.box(6.2, 0.32, 14.2, metal, face - 2.2, 3.83, 0);
  for (const side of [-1, 1]) {
    const strut = new THREE.BoxGeometry(0.12, 0.12, Math.hypot(4.7, 2.7));
    strut.rotateY(Math.PI / 2);
    strut.rotateZ(0.52);
    b.add(strut, metal, face - 1.91, 5.12, side * 5.5);
  }
  for (const z of [-2.72, -0.9, 0.9, 2.72]) {
    panel(s, windowX - 0.1, z, 0.16, 1.68, 2.92, 0x766956);
    panel(s, windowX - 0.12, z, 1.0, 1.38, 1.87, 0x82978e);
    panel(s, windowX - 0.14, z, 0.18, 0.085, 2.69, 0x403f35);
    if (detail) panel(s, windowX - 0.16, z + 0.22, 0.95, 0.065, 0.5, 0xd4c7a6);
  }
}

type Stroke = readonly [number, number][];
// Individual standing uppercase letters mimic the restored two-part neon sign.
// The open counters show the sky; there is no billboard under the lettering.
const letters: Record<string, Stroke[]> = {
  P: [
    [
      [0, 0],
      [0, 1],
      [0.66, 1],
      [0.82, 0.85],
      [0.82, 0.56],
      [0.68, 0.47],
      [0, 0.47],
    ],
  ],
  A: [
    [
      [0, 0],
      [0.42, 1],
      [0.55, 1],
      [0.95, 0],
    ],
    [
      [0.2, 0.39],
      [0.74, 0.39],
    ],
  ],
  C: [
    [
      [0.86, 0.85],
      [0.74, 1],
      [0.17, 1],
      [0, 0.82],
      [0, 0.17],
      [0.17, 0],
      [0.75, 0],
      [0.86, 0.14],
    ],
  ],
  I: [
    [
      [0.1, 0],
      [0.1, 1],
    ],
  ],
  F: [
    [
      [0, 0],
      [0, 1],
      [0.84, 1],
    ],
    [
      [0, 0.49],
      [0.7, 0.49],
    ],
  ],
  E: [
    [
      [0.85, 1],
      [0, 1],
      [0, 0],
      [0.85, 0],
    ],
    [
      [0, 0.49],
      [0.7, 0.49],
    ],
  ],
  N: [
    [
      [0, 0],
      [0, 1],
      [0.86, 0],
      [0.86, 1],
    ],
  ],
  T: [
    [
      [0, 1],
      [0.9, 1],
    ],
    [
      [0.45, 1],
      [0.45, 0],
    ],
  ],
  R: [
    [
      [0, 0],
      [0, 1],
      [0.69, 1],
      [0.84, 0.84],
      [0.84, 0.6],
      [0.67, 0.48],
      [0, 0.48],
    ],
    [
      [0.42, 0.48],
      [0.92, 0],
    ],
  ],
  L: [
    [
      [0, 1],
      [0, 0],
      [0.85, 0],
    ],
  ],
};
function roofSign(
  b: CivicMeshBuilder,
  s: FacadeSurface,
  word: string,
  start: number,
) {
  const x = -1.45,
    y = 15.3;
  b.box(0.35, 0.2, 19.3, metal, x + 0.3, y - 0.08, start + 9.1);
  let cursor = start;
  for (let i = 0; i < word.length; i++) {
    const ch = word[i],
      h = i === 0 ? 3.0 : 2.35,
      wide = ch === 'I' ? 0.5 : 2.48;
    for (const stroke of letters[ch])
      for (let j = 1; j < stroke.length; j++) {
        const [u, v] = stroke[j - 1],
          [u1, v1] = stroke[j];
        const z = cursor + u * 2.45,
          end = cursor + u1 * 2.45,
          low = y + v * h,
          high = y + v1 * h;
        const len = Math.hypot(end - z, high - low),
          dz = (high - low) / len,
          dy = (z - end) / len;
        for (const [xx, thick, color] of [
          [x, 0.2, 0x763e2b],
          [x - 0.025, 0.112, 0xffaa36],
        ]) {
          s.quad(
            [xx, low + dy * thick, z + dz * thick],
            [xx, high + dy * thick, end + dz * thick],
            [xx, high - dy * thick, end - dz * thick],
            [xx, low - dy * thick, z - dz * thick],
            color,
            [-1, 0, 0],
          );
        }
      }
    cursor += wide + 0.57;
  }
}

export function createPacificCentral(detail: boolean): THREE.Group {
  const b = new CivicMeshBuilder(),
    s = new FacadeSurface();
  // The irregular east-side service/concourse outline meets existing train sheds.
  masonry(
    b,
    [
      [42.2, 22.5],
      [41.9, 48.2],
      [27.8, 48],
      [27.8, 30.8],
      [8.9, 30.8],
      [8.9, 23.8],
      [22.9, 23.8],
      [22.8, -22],
      [8.8, -22],
      [8.8, -25],
      [13.6, -25.1],
      [13.6, -28.6],
      [30.7, -28.6],
      [30.7, -44.6],
      [43, -44.7],
    ],
    -2,
    5.85,
    0xb8b5a8,
  );
  masonry(
    b,
    [
      [8.8, -22],
      [22.8, -22],
      [22.9, 23.8],
      [8.9, 23.8],
    ],
    -2,
    9.5,
    0xc6bfb0,
  );
  masonry(
    b,
    [
      [9.7, -48.3],
      [30.7, -48.3],
      [30.7, -28.6],
      [13.6, -28.6],
      [13.6, -25.1],
      [8.8, -25],
    ],
    -2,
    14.92,
    limestone,
  );
  masonry(
    b,
    [
      [8.9, 30.8],
      [27.8, 30.8],
      [27.8, 48],
      [6.1, 47.8],
      [6.2, 38.9],
      [8.9, 38.9],
    ],
    -2,
    14.74,
    limestone,
  );
  streetWing(b, s, false, detail);
  streetWing(b, s, true, detail);
  entrance(b, s, detail);
  roofSign(b, s, 'PACIFIC', -29.9);
  roofSign(b, s, 'CENTRAL', 10.9);
  b.add(s.geometry(), 0xffffff);
  return b.finish('Pacific Central Station');
}
