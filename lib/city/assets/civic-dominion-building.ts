import { CivicFacadeWall as Face, civicRoof } from './civic-facade-wall';
import {
  FacadeSurface,
  finishFacade,
  type Point2,
  type Point3,
} from './facade-surface';

// Metres east and south of the site pivot. Survey 226 has a two-storey rear
// wing, an indented party wall on its tower, and a separate roof service house.
const tower: Point2[] = [
  [3.667, 22.932],
  [-15.336, 3.597],
  [-8.045, -4.019],
  [-5.59, -1.568],
  [1.381, -8.739],
  [-1.074, -11.263],
  [3.237, -15.763],
  [4.547, -17.089],
  [15.379, -7.049],
  [7.268, 22.451],
];
const base: Point2[] = [
  ...tower.slice(0, 8),
  [-5.295, -27.028],
  [-0.129, -33.063],
  [17.689, -15.429],
  ...tower.slice(8),
];
const house: Point2[] = [
  [-6.755, 5.331],
  [0.866, -2.383],
  [4.892, 1.656],
  [-2.634, 9.631],
];

const stone = 0xc79c62,
  carved = 0xe0bd81,
  joint = 0xa47d53;
const rose = 0xac6352,
  roofRed = 0xb77966,
  rib = 0x824d40;
const glazing = [0x576563, 0x6a7471, 0x596967, 0x737e79];
const iron = 0x574f43,
  recess = 0x403d35;

function flat(
  f: Face,
  u: number,
  w: number,
  y: number,
  h: number,
  color: number,
  depth = 0,
) {
  f.panel(u - w / 2, u + w / 2, y, y + h, color, depth);
}
function relief(
  f: Face,
  u: number,
  w: number,
  y: number,
  h: number,
  color: number,
  depth: number,
  back = 0,
) {
  f.relief(u - w / 2, u + w / 2, y, y + h, depth, color, back);
}
function scalePoint(p: Point2, k: number): Point2 {
  return [p[0] * k, p[1] * k];
}
function course(
  s: FacadeSurface,
  ring: Point2[],
  bottom: number,
  low: number,
  top: number,
  high: number,
  color: number,
) {
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length],
      f = new Face(s, a, b);
    s.quad(
      [a[0] * low, bottom, a[1] * low],
      [b[0] * low, bottom, b[1] * low],
      [b[0] * high, top, b[1] * high],
      [a[0] * high, top, a[1] * high],
      color,
      [
        f.normal[0] * (top - bottom),
        (low - high) * 12,
        f.normal[2] * (top - bottom),
      ],
    );
  });
}
function band(
  s: FacadeSurface,
  ring: Point2[],
  y: number,
  h: number,
  k: number,
  color: number,
) {
  course(s, ring, y, 1, y + h * 0.27, k, joint);
  course(s, ring, y + h * 0.27, k, y + h, k, color);
  course(s, ring, y + h, k, y + h, 1, color);
}

function arch(
  s: FacadeSurface,
  f: Face,
  u: number,
  w: number,
  bottom: number,
  spring: number,
  rise: number,
  color: number,
  depth: number,
) {
  flat(f, u, w, bottom, spring - bottom, color, depth);
  for (let i = 0; i < 8; i++) {
    const p = (step: number) =>
      f.point(
        u + (w / 2) * Math.cos((step * Math.PI) / 8),
        spring + rise * Math.sin((step * Math.PI) / 8),
        depth,
      );
    s.triangle(f.point(u, spring, depth), p(i), p(i + 1), color, f.normal);
  }
}
function sash(
  f: Face,
  u: number,
  w: number,
  y: number,
  h: number,
  color: number,
  depth: number,
  detail: boolean,
) {
  flat(f, u, w, y, h, iron, depth);
  flat(f, u, w - 0.13, y + 0.09, h - 0.18, color, depth + 0.015);
  flat(f, u, 0.092, y + 0.07, h - 0.14, stone, depth + 0.032);
  flat(f, u, w - 0.1, y + h * 0.65, 0.086, iron, depth + 0.04);
  if (detail)
    relief(f, u, w + 0.19, y - 0.09, 0.12, carved, depth + 0.17, depth);
}
function medallion(
  s: FacadeSurface,
  f: Face,
  u: number,
  y: number,
  radius: number,
  detail: boolean,
) {
  // The buff terra-cotta spandrels carry a repeated circular floral device.
  const count = detail ? 12 : 6;
  for (let i = 0; i < count; i++) {
    const at = (j: number, r: number, depth: number) =>
      f.point(
        u + Math.cos((j / count) * Math.PI * 2) * r,
        y + Math.sin((j / count) * Math.PI * 2) * r,
        depth,
      );
    s.quad(
      at(i, radius, 0.115),
      at(i + 1, radius, 0.115),
      at(i + 1, radius * 0.64, 0.135),
      at(i, radius * 0.64, 0.135),
      joint,
      f.normal,
    );
    if (detail && i % 2 === 0)
      s.triangle(
        f.point(u, y, 0.14),
        at(i, radius * 0.71, 0.14),
        at(i + 1, radius * 0.71, 0.14),
        carved,
        f.normal,
      );
  }
}
function column(
  s: FacadeSurface,
  f: Face,
  u: number,
  y: number,
  top: number,
  detailed: boolean,
) {
  const sides = detailed ? 12 : 8;
  const profile = [
    [y, 0.48],
    [y + 0.18, 0.48],
    [y + 0.29, 0.37],
    [y + 0.42, 0.32],
    [top - 0.64, 0.27],
    [top - 0.55, 0.34],
    [top - 0.33, 0.41],
    [top - 0.22, 0.48],
    [top, 0.48],
  ];
  for (let j = 1; j < profile.length; j++) {
    const p = (k: number, i: number) =>
      f.point(
        u + profile[k][1] * Math.cos((2 * Math.PI * i) / sides),
        profile[k][0],
        0.22 + profile[k][1] * Math.sin((2 * Math.PI * i) / sides),
      );
    const axis = f.point(u, 0, 0.22);
    for (let i = 0; i < sides; i++) {
      const outer = p(j, i + 0.5);
      s.quad(
        p(j - 1, i),
        p(j - 1, i + 1),
        p(j, i + 1),
        p(j, i),
        j >= 6 ? carved : stone,
        [outer[0] - axis[0], 0, outer[2] - axis[2]],
      );
    }
  }
  if (detailed) {
    for (const x of [-0.23, 0, 0.23]) {
      f.stroke(
        [u + x - 0.08, top - 0.41],
        [u + x, top - 0.25],
        0.058,
        joint,
        0.596,
      );
      f.stroke(
        [u + x, top - 0.25],
        [u + x + 0.08, top - 0.41],
        0.058,
        joint,
        0.596,
      );
    }
  }
}

// The main two-column portico is on Hastings, distinctly wider than the
// separate splayed corner door. The back wall is recessed into the storefront.
function portico(
  s: FacadeSurface,
  f: Face,
  u: number,
  w: number,
  grade: number,
  detail: boolean,
) {
  const l = u - w / 2,
    r = u + w / 2,
    back = -1.65,
    top = 7.4;
  flat(f, u, w, -3.4, top + 3.4, stone, back);
  s.quad(
    f.point(l, grade, 0),
    f.point(r, grade, 0),
    f.point(r, grade, back),
    f.point(l, grade, back),
    0xab9d83,
    [0, 1, 0],
  );
  s.quad(
    f.point(l, grade, 0),
    f.point(l, top, 0),
    f.point(l, top, back),
    f.point(l, grade, back),
    joint,
  );
  s.quad(
    f.point(r, grade, back),
    f.point(r, top, back),
    f.point(r, top, 0),
    f.point(r, grade, 0),
    joint,
  );
  s.quad(
    f.point(l, top, back),
    f.point(r, top, back),
    f.point(r, top, 0),
    f.point(l, top, 0),
    stone,
    [0, -1, 0],
  );
  arch(s, f, u, 2.92, grade + 0.04, grade + 2.5, 1.12, carved, back + 0.08);
  arch(s, f, u, 2.59, grade + 0.07, grade + 2.43, 0.99, recess, back + 0.12);
  for (const sign of [-1, 1]) {
    const mid = u + 0.63 * sign;
    flat(f, mid, 1.17, grade + 0.1, 2.32, 0x61706b, back + 0.16);
    flat(f, mid, 1.17, grade + 1.13, 0.07, 0xb1b3a6, back + 0.18);
    flat(f, mid + 0.48 * sign, 0.08, grade + 0.1, 2.32, 0xb1b3a6, back + 0.18);
    column(s, f, u + sign * w * 0.35, grade, top, detail);
  }
  // Original stroke outlines for the gold 207 on the fanlight, with the
  // lettering facing a visitor outside on Hastings.
  const digits: Point2[][] = [
    [
      [0, 0.24],
      [0.035, 0.32],
      [0.15, 0.32],
      [0.19, 0.27],
      [0.16, 0.19],
      [0.008, 0.026],
      [0.008, 0],
      [0.19, 0],
    ],
    [
      [0, 0.065],
      [0, 0.25],
      [0.034, 0.32],
      [0.146, 0.32],
      [0.18, 0.25],
      [0.18, 0.065],
      [0.146, 0],
      [0.034, 0],
      [0, 0.065],
    ],
    [
      [0, 0.32],
      [0.19, 0.32],
      [0.073, 0],
    ],
  ];
  digits.forEach((digit, i) => {
    const a = u + 0.365 - 0.263 * i;
    for (let j = 1; j < digit.length; j++) {
      const [x0, y0] = digit[j - 1],
        [x1, y1] = digit[j];
      f.stroke(
        [a - x0, grade + 2.7 + y0],
        [a - x1, grade + 2.7 + y1],
        0.033,
        0xe5c672,
        back + 0.16,
      );
    }
  });
  flat(f, u, w - 0.42, grade + 4.4, 1.15, iron, back + 0.05);
  for (const sign of [-1, 1])
    flat(
      f,
      u + sign * w * 0.22,
      w * 0.42,
      grade + 4.49,
      0.94,
      glazing[2],
      back + 0.075,
    );
  relief(f, u, w - 0.09, grade + 3.93, 0.22, carved, back + 0.24, back);
  for (const sign of [-1, 1]) {
    relief(
      f,
      u + sign * 1.43,
      0.14,
      grade + 0.16,
      2.4,
      carved,
      back + 0.23,
      back,
    );
    relief(
      f,
      u + sign * 1.43,
      0.28,
      grade + 2.51,
      0.12,
      carved,
      back + 0.28,
      back,
    );
  }
  relief(f, u, w + 0.34, top, 0.48, carved, 0.62, back);
  flat(f, u, w, top + 0.48, 1.6, stone);
}

function streetBase(
  s: FacadeSurface,
  f: Face,
  bays: number,
  hastings: boolean,
  corner: boolean,
  detail: boolean,
) {
  const step = f.length / bays;
  for (let i = 0; i < bays; i++) {
    const u = step * (i + 0.5);
    const grade = corner
      ? -0.46
      : hastings
        ? 0.05 + (0.77 * u) / f.length
        : -1.44 + (1.1 * u) / f.length;
    if (hastings && i === 2) {
      portico(s, f, u, step, grade, detail);
    } else {
      flat(f, u, step, -3.4, 12.94, stone);
      if (corner) {
        relief(f, u, step * 0.88, grade + 0.08, 4.11, carved, 0.12);
        flat(f, u, step * 0.71, grade + 0.1, 3.04, recess, 0.145);
        for (const sign of [-1, 1])
          flat(
            f,
            u + 0.17 * step * sign,
            step * 0.29,
            grade + 0.38,
            2.5,
            0x475552,
            0.165,
          );
        s.triangle(
          f.point(0.12, grade + 4.18, 0.17),
          f.point(f.length - 0.12, grade + 4.18, 0.17),
          f.point(u, grade + 4.98, 0.17),
          carved,
          f.normal,
        );
        s.triangle(
          f.point(0.38, grade + 4.27, 0.19),
          f.point(f.length - 0.38, grade + 4.27, 0.19),
          f.point(u, grade + 4.76, 0.19),
          stone,
          f.normal,
        );
        relief(f, u, step * 0.96, grade + 4.02, 0.145, carved, 0.29);
        relief(f, u, step * 0.8, grade + 3.07, 0.13, joint, 0.18);
        for (const sign of [-1, 1]) {
          relief(
            f,
            u + sign * step * 0.389,
            0.16,
            grade + 0.14,
            2.89,
            stone,
            0.21,
          );
          relief(
            f,
            u + sign * step * 0.389,
            0.24,
            grade + 2.91,
            0.16,
            carved,
            0.265,
          );
        }
      } else {
        const w = step * 0.64;
        relief(f, u, w + 0.38, grade + 4.43, 0.21, carved, 0.17);
        flat(f, u, w + 0.16, grade + 0.69, 3.83, joint, 0.045);
        relief(f, u, w * 0.9, 5.39, 0.11, carved, 0.15);
        sash(f, u, w, grade + 0.82, 3.64, glazing[i % 4], 0.075, detail);
        flat(f, u, w, grade + 3.65, 0.1, iron, 0.15);
        sash(f, u, w * 0.88, 5.52, 1.77, glazing[(i + 2) % 4], 0.08, detail);
      }
    }
    if (corner) sash(f, u, 1.38, 5.43, 1.79, glazing[1], 0.08, detail);
    if (detail && !(hastings && i === 2))
      for (let j = 0; j < 9; j++) {
        const y = 0.45 + j * 0.88;
        for (const side of [-1, 1])
          flat(
            f,
            u + side * step * 0.417,
            step * 0.164,
            y,
            0.039,
            joint,
            0.026,
          );
      }
  }
}

function streetTower(
  s: FacadeSurface,
  f: Face,
  bays: number,
  corner: boolean,
  detail: boolean,
) {
  const step = f.length / bays;
  for (let i = 0; i < bays; i++) {
    const u = step * (i + 0.5),
      w = corner ? step * 0.44 : step * 0.59;
    flat(f, u, step, 9.48, 2.76, stone);
    sash(f, u, w, 10.0, 1.72, glazing[(i + 1) % 4], 0.065, detail);
    flat(f, u, step, 12.24, 15.5, rose);
    for (let j = 0; j < 5; j++) {
      const bottom = 12.24 + j * 3.1;
      flat(f, u, w + 0.24, bottom, 3.1, stone, 0.05);
      sash(
        f,
        u,
        w,
        bottom + 0.73,
        2.08,
        glazing[(3 * j + i) % 4],
        0.075,
        detail,
      );
      flat(f, u, w - 0.12, bottom + 0.1, 0.5, joint, 0.095);
      flat(f, u, w - 0.25, bottom + 0.16, 0.38, stone, 0.105);
      medallion(s, f, u, bottom + 0.37, 0.255, detail);
    }
    flat(f, u, step, 27.74, 6.32, stone);
    sash(f, u, w, 28.07, 2.12, glazing[(i + 2) % 4], 0.085, detail);
    arch(s, f, u, w + 0.4, 31.22, 32.49, 0.93, carved, 0.1);
    arch(s, f, u, w, 31.32, 32.49, 0.74, iron, 0.13);
    arch(s, f, u, w - 0.17, 31.39, 32.49, 0.63, glazing[(i + 3) % 4], 0.15);
    flat(f, u, 0.1, 31.38, 1.74, stone, 0.175);
    flat(f, u, w, 32.44, 0.082, iron, 0.18);
    if (!corner) {
      relief(f, u - step * 0.43, 0.35, 27.93, 5.38, carved, 0.27);
      relief(f, u - step * 0.43, 0.6, 32.97, 0.38, carved, 0.45);
    }
    // A closely spaced attic register under the double-height mansard.
    flat(f, u, step, 34.06, 3.37, rose);
    for (const k of corner ? [0] : [-0.24, 0.24])
      sash(
        f,
        u + step * k,
        corner ? w : step * 0.25,
        34.75,
        1.86,
        glazing[i % 4],
        0.075,
        false,
      );
  }
}
function roofScale(y: number) {
  const curve = [
    [37.43, 1],
    [39.65, 0.994],
    [41.1, 0.979],
    [42.5, 0.95],
    [43.7, 0.912],
    [44.7, 0.858],
    [45, 0.838],
  ];
  for (let i = 1; i < curve.length; i++)
    if (y <= curve[i][0]) {
      const [a, b] = curve[i - 1],
        [c, d] = curve[i];
      return b + ((d - b) * (y - a)) / (c - a);
    }
  return 0.838;
}
function mansard(s: FacadeSurface, detail: boolean) {
  for (const [i, a] of tower.entries()) {
    const b = tower[(i + 1) % tower.length],
      side = new Face(s, a, b);
    const skin = (u: number, y: number, depth = 0): Point3 => {
      const p = side.point(u, y, 0),
        k = roofScale(y);
      return [
        p[0] * k + side.normal[0] * depth,
        y,
        p[2] * k + side.normal[2] * depth,
      ];
    };
    if (i !== 0 && i !== 8 && i !== 9) {
      const ys = [37.43, 39.65, 41.1, 42.5, 43.7, 44.7, 45];
      for (let n = 1; n < ys.length; n++)
        s.quad(
          skin(0, ys[n - 1]),
          skin(side.length, ys[n - 1]),
          skin(side.length, ys[n]),
          skin(0, ys[n]),
          roofRed,
          side.normal,
        );
      continue;
    }
    const count = i === 9 ? 1 : i === 8 ? 7 : 6,
      step = side.length / count;
    for (let n = 0; n < count; n++) {
      const l = n * step,
        r = l + step,
        u = (l + r) / 2,
        half = i === 9 ? 0.63 : 0.75;
      const fill = (
        l0: number,
        r0: number,
        y0: number,
        l1: number,
        r1: number,
        y1: number,
        color: number,
        d = 0,
      ) => {
        s.quad(
          skin(l0, y0, d),
          skin(r0, y0, d),
          skin(r1, y1, d),
          skin(l1, y1, d),
          color,
          side.normal,
        );
      };
      // Cut true arched niches into the curved sheet instead of applying black
      // ovals over a solid roof. The jamb depth is visible from Victory Square.
      const recessRow = (
        bottom: number,
        top: number,
        w0: number,
        w1: number,
      ) => {
        fill(l, u - w0, bottom, l, u - w1, top, roofRed);
        fill(u + w0, r, bottom, u + w1, r, top, roofRed);
        const pts = [
          [u - w0, bottom, u - w1, top],
          [u + w1, top, u + w0, bottom],
        ];
        for (const [x0, y0, x1, y1] of pts)
          s.quad(
            skin(x0, y0),
            skin(x1, y1),
            skin(x1, y1, -0.31),
            skin(x0, y0, -0.31),
            rib,
          );
        fill(u - w0, u + w0, bottom, u - w1, u + w1, top, recess, -0.31);
      };
      fill(l, r, 37.43, l, r, 39.65, roofRed);
      const window = new Face(
        s,
        scalePoint(a, roofScale(37.9)),
        scalePoint(b, roofScale(37.9)),
      );
      sash(
        window,
        u * roofScale(37.9),
        1.58,
        37.75,
        1.65,
        glazing[n % 4],
        0.1,
        detail,
      );
      fill(l, r, 39.65, l, r, 40.03, roofRed);
      if (i === 9) {
        // The narrow clipped corner is an uninterrupted curved metal rib;
        // the high arched niches run down the two adjoining street elevations.
        for (const [lo, hi] of [
          [40.03, 41.1],
          [41.1, 42.5],
          [42.5, 42.87],
        ])
          fill(l, r, lo, l, r, hi, roofRed);
      } else {
        recessRow(40.03, 41.7, half, half);
        for (let j = 0; j < 6; j++) {
          const t = (j * Math.PI) / 12,
            v = ((j + 1) * Math.PI) / 12;
          recessRow(
            41.7 + 1.17 * Math.sin(t),
            41.7 + 1.17 * Math.sin(v),
            half * Math.cos(t),
            half * Math.cos(v),
          );
        }
        s.quad(
          skin(u - half, 40.03, -0.31),
          skin(u + half, 40.03, -0.31),
          skin(u + half, 40.03),
          skin(u - half, 40.03),
          rib,
          [0, 1, 0],
        );
      }
      for (const [lo, hi] of [
        [42.87, 43.7],
        [43.7, 44.7],
        [44.7, 45],
      ])
        fill(l, r, lo, l, r, hi, roofRed);
      if (detail)
        for (const [lo, hi] of [
          [37.48, 39.65],
          [39.65, 41.1],
          [41.1, 42.5],
          [42.5, 43.7],
          [43.7, 44.7],
          [44.7, 45],
        ])
          fill(l + 0.15, l + 0.19, lo, l + 0.15, l + 0.19, hi, rib, 0.025);
    }
    const crest = new Face(s, scalePoint(a, 0.838), scalePoint(b, 0.838));
    flat(crest, crest.length / 2, crest.length, 45, 0.11, rib);
    flat(crest, crest.length / 2, crest.length, 45.68, 0.06, rib);
    const posts = Math.max(1, Math.round(crest.length / (detail ? 1.0 : 1.9)));
    for (let j = 0; j <= posts; j++)
      flat(crest, (crest.length * j) / posts, 0.08, 45, 0.72, rib);
    if (detail)
      for (let j = 0; j < posts; j++) {
        const mid = (crest.length * (j + 0.5)) / posts,
          h = (crest.length / posts) * 0.36;
        for (const [x, y, xx, yy] of [
          [-h, 0.36, 0, 0.12],
          [0, 0.12, h, 0.36],
          [h, 0.36, 0, 0.62],
          [0, 0.62, -h, 0.36],
        ]) {
          s.quad(
            crest.point(mid + x, 45 + y - 0.022),
            crest.point(mid + xx, 45 + yy - 0.022),
            crest.point(mid + xx, 45 + yy + 0.022),
            crest.point(mid + x, 45 + y + 0.022),
            rib,
            crest.normal,
          );
        }
      }
  }
  civicRoof(
    s,
    tower.map((point) => scalePoint(point, 0.838)),
    45,
    0x736963,
  );
}

export function createDominionBuilding(detail: boolean) {
  const s = new FacadeSurface();
  for (const [i, a] of base.entries()) {
    const f = new Face(s, a, base[(i + 1) % base.length]);
    if (i === 0 || i === base.length - 2 || i === base.length - 1)
      streetBase(
        s,
        f,
        i === 0 ? 6 : i === base.length - 2 ? 7 : 1,
        i === 0,
        i === base.length - 1,
        detail,
      );
    else {
      flat(f, f.length / 2, f.length, -3.4, 12.91, 0xa48667);
      // A low wing continues the Cambie street wall beyond the tower.
      if (i === 10)
        for (const frac of [0.25, 0.75]) {
          const u = f.length * frac;
          sash(f, u, 2.86, -1.18, 3.65, glazing[0], 0.08, detail);
          sash(f, u, 2.36, 4.41, 2.28, glazing[1], 0.08, detail);
        }
    }
  }
  civicRoof(s, base, 9.51, 0x777267);
  for (const [i, a] of tower.entries()) {
    const f = new Face(s, a, tower[(i + 1) % tower.length]);
    if (i === 0 || i === 8 || i === 9)
      streetTower(s, f, i === 0 ? 6 : i === 8 ? 7 : 1, i === 9, detail);
    else {
      flat(f, f.length / 2, f.length, 9.5, 27.93, 0xa3816c);
      const count = Math.floor(f.length / 3.3);
      for (let j = 0; j < count; j++)
        for (let k = 0; k < 9; k++) {
          const u = ((j + 0.5) * f.length) / count,
            y = 10.33 + k * 2.97;
          flat(f, u, 1.25, y, 1.66, glazing[(j + k) % 4], 0.06);
          if (detail) flat(f, u, 1.25, y + 1.03, 0.075, iron, 0.085);
        }
    }
  }
  band(s, base, 8.84, 0.62, 1.023, stone);
  band(s, tower, 11.88, 0.36, 1.016, carved);
  band(s, tower, 27.45, 0.33, 1.02, carved);
  band(s, tower, 33.67, 0.67, 1.048, carved);
  band(s, tower, 37.12, 0.31, 1.016, rib);
  if (detail)
    for (const i of [0, 8, 9]) {
      const f = new Face(s, tower[i], tower[(i + 1) % tower.length]);
      for (let u = 0.25; u < f.length - 0.15; u += 0.54)
        relief(f, u, 0.23, 33.62, 0.25, carved, 0.45);
    }
  mansard(s, detail);
  course(s, house, 45, 1, 48, 1, 0x9c715c);
  civicRoof(s, house, 48, 0x777069);
  return finishFacade('Dominion Building', detail, [
    {
      surface: s,
      role: 'stone-portico-terracotta-and-mansard',
      roughness: 0.82,
      metalness: 0.07,
    },
  ]);
}
