import type { HolidayKit, V3 } from './holiday-kit';

// Jack Poole Plaza in local metres. The +z end is open to the street.
// Entries describe the counters, not the wider projecting roof canopies.
type Footprint = [number, number, number, number, number];
const huts: Footprint[] = [];
for (const side of [-1, 1]) {
  huts.push(
    [side * 5.55, -5.45, 4.3, 3.1, -side * 0.18],
    [side * 9, -1.45, 4.3, 3.1, -side * 1.27],
    [side * 8.65, 4.15, 4.3, 3.1, -side * 0.86],
  );
}
const towerZ = -3.85,
  tableX = 4.15,
  tableZ = 2.6;
export const marketObstacles: Footprint[] = [
  ...huts,
  [0, towerZ, 5.32, 5.32, 0],
  [-tableX, tableZ, 1.4, 1.4, 0],
  [tableX, tableZ, 1.4, 1.4, 0],
  [-4.6, 7.6, 0.16, 0.16, 0],
  [4.6, 7.6, 0.16, 0.16, 0],
];

const tau = 2 * Math.PI;
const timber = 0x763e25,
  oak = 0xb36a36,
  pine = 0x115640,
  dark = 0x442a22;
const snow = 0xe2eef8,
  cherry = 0xb01730,
  gold = 0xe7ad47,
  amber = 0xffaf4a,
  cream = 0xffedbb;
const transform = (cx: number, cz: number, a: number) => {
  const c = Math.cos(a),
    s = Math.sin(a);
  return (x: number, y: number, z: number): V3 => [
    cx + c * x + s * z,
    y,
    cz - s * x + c * z,
  ];
};
type Local = ReturnType<typeof transform>;

function paperStar(
  k: HolidayKit,
  p: Local,
  x: number,
  y: number,
  z: number,
  r: number,
  col: number,
) {
  const tip = (i: number): V3 => {
    const a = (i * tau) / 16,
      d = (i % 2 ? 0.31 : i % 4 ? 0.72 : 1) * r;
    return p(x + Math.sin(a) * d, y + Math.cos(a) * d, z);
  };
  for (let i = 0; i < 16; i++)
    k.tri(tip(i), tip(i + 1), p(x, y, z + r * 0.26), i % 2 ? col : cream, true);
  k.light(p(x, y, z + r * 0.3), col, 1.9 * r, 0.28);
}

function chalet(k: HolidayKit, [x, z, , , yaw]: Footprint, id: number) {
  const p = transform(x, z, yaw);
  const accent = [pine, 0x365776, cherry, cherry, 0x1e6e64, 0x90313a][id];
  const beam = (
    u: number,
    y: number,
    v: number,
    w: number,
    h: number,
    d: number,
    col: number,
    lit = false,
  ) => k.box(p(u, y, v), [w, h, d], col, lit, yaw);
  // A counter with a deep, softly lit display case and slatted wood front.
  beam(0, 0.52, 0, 4.3, 1.05, 3.1, timber);
  beam(0, 1.72, -0.84, 4.24, 1.45, 1.42, 0x964c21, true);
  beam(0, 1.79, -0.11, 3.99, 1.27, 0.05, 0xd3762e, true);
  for (let i = -9; i <= 9; i++) {
    beam(i * 0.217, 0.5, 1.56, 0.2, 0.86, 0.046, i % 2 ? accent : timber);
    if (i % 3 === 0) beam(i * 0.217, 1.72, -0.05, 0.055, 1.44, 0.07, dark);
  }
  beam(0, 1.04, 1.27, 4.48, 0.12, 0.91, oak);
  beam(0, 0.14, 1.6, 4.34, 0.1, 0.09, dark);
  beam(0, 2.46, 1.5, 4.43, 0.23, 0.24, accent);
  beam(0, 2.32, 1.48, 3.98, 0.045, 0.06, cream, true);
  for (const s of [-1, 1]) {
    beam(s * 2.06, 1.72, 0.05, 0.15, 1.48, 3.04, timber);
    beam(s * 2.02, 1.3, 1.53, 0.17, 2.56, 0.18, dark);
    beam(s * 2.02, 1.68, 1.63, 0.11, 1.29, 0.025, oak);
    for (const v of [-1.5, 1.5]) {
      k.tri(p(0, 2.53, v), p(2.2 * s, 2.53, v), p(0, 3.91, v), accent);
      k.rod(
        p(0, 3.84, v + 0.07),
        p(2.05 * s, 2.53, v + 0.07),
        0.067,
        timber,
        false,
        5,
      );
    }
    // Snow cap above a projecting red roof and the exposed rafter ends.
    for (const v of [-1.86, 1.95]) {
      k.quad(
        p(0, 4.05, v),
        p(2.42 * s, 2.53, v),
        p(2.42 * s, 2.29, v),
        p(0, 3.81, v),
        cherry,
      );
      k.rod(p(0, 4.05, v), p(2.42 * s, 2.53, v), 0.07, snow, false, 5);
    }
    k.quad(
      p(0, 4.04, -1.86),
      p(2.42 * s, 2.52, -1.86),
      p(2.42 * s, 2.52, 1.95),
      p(0, 4.04, 1.95),
      snow,
    );
    beam(s * 2.39, 2.4, 0.045, 0.12, 0.21, 3.82, cherry);
    beam(s * 2.4, 2.53, 0.045, 0.13, 0.07, 3.82, snow);
    beam(s * 1.21, 2.18, 1.185, 0.08, 0.24, 0.08, dark);
    beam(s * 1.21, 1.95, 1.185, 0.19, 0.24, 0.19, cream, true);
    k.light(p(s * 1.21, 1.94, 1.33), amber, 1.07, 0.15);
    for (let i = 0; i < 23; i++) {
      const t = i / 23;
      k.light(
        p(s * t * 2.4, 3.97 - 1.52 * t, 2),
        i % 4 ? cream : amber,
        0.48,
        0.3,
      );
      if (i % 3 === 0)
        k.light(p(s * 2.44, 2.43, 1.87 - t * 3.65), cream, 0.39, 0.24);
    }
  }

  // Framed amber panes keep the side and rear approaches warm too.
  for (const side of [-1, 1]) {
    beam(side * 2.15, 1.69, 0.06, 0.05, 0.93, 1.12, dark);
    beam(side * 2.18, 1.69, 0.06, 0.021, 0.79, 0.99, 0xffb650, true);
    beam(side * 2.2, 1.69, 0.06, 0.031, 0.8, 0.053, timber);
    beam(side * 2.2, 1.78, 0.06, 0.031, 0.052, 1, timber);
    beam(side * 2.21, 1.21, 0.06, 0.21, 0.119, 1.28, pine);
    beam(side * 2.21, 1.29, 0.06, 0.22, 0.048, 1.28, snow);
    for (const h of [0.18, 1.04, 2.37])
      beam(side * 2.158, h, 0, 0.091, 0.083, 3.08, oak);
    for (const end of [-1, 1]) {
      beam(side * 2.137, 1.23, end * 1.48, 0.16, 2.43, 0.16, dark);
      k.rod(
        p(side * 2.166, 0.22, end * 1.38),
        p(side * 2.166, 0.99, -end * 1.38),
        0.051,
        oak,
        false,
        4,
      );
    }
    beam(side * 1.02, 1.72, -1.56, 1.81, 1.13, 0.08, accent);
    beam(side * 1.02, 1.72, -1.62, 1.39, 0.91, 0.07, 0xffb448, true);
    beam(side * 1.02, 1.72, -1.68, 0.062, 0.94, 0.042, timber);
    beam(side * 1.02, 1.87, -1.68, 1.43, 0.06, 0.042, timber);
    for (let i = 0; i < 12; i++)
      k.light(
        p(side * 2.25, 1.23, 0.6 - 0.11 * i),
        i % 3 ? cream : 0xff4137,
        0.31,
        0.15,
      );
  }
  beam(0, 0.94, 1.598, 4.12, 0.044, 0.056, gold, true);
  beam(0, 0.216, 1.598, 4.12, 0.044, 0.056, oak);
  // Shop windows vary between baked goods, blown glass, gifts and candles.
  for (let j = 0; j < 3; j++) {
    const y = 1.11 + j * 0.392,
      front = j === 0 ? 1.39 : 0.31;
    if (j) beam(0, y - 0.039, front, 4.01, 0.06, 0.61, dark);
    for (let i = 0; i < 10; i++) {
      const u = (i - 4.5) * 0.38,
        h = 0.17 + ((3 * i + id + 2 * j) % 5) * 0.031;
      const col = [cherry, pine, cream, 0x4581a8, gold][(i + id + 2 * j) % 5];
      switch (id) {
        case 0:
        case 3:
          beam(u, y + h * 0.5, front, 0.24, h, 0.2, col);
          beam(u, y + h * 0.5, front + 0.106, 0.042, h, 0.012, gold);
          beam(u, y + h, front, 0.25, 0.04, 0.21, cream);
          break;
        case 1:
        case 4:
          k.rod(p(u, y, front), p(u, y + h, front), 0.082, col, false, 7);
          if (id === 1)
            k.rod(
              p(u, y + h, front),
              p(u, y + h + 0.09, front),
              0.036,
              gold,
              false,
              5,
            );
          else k.light(p(u, y + h + 0.025, front), cream, 0.38, 0.62);
          break;
        default:
          if (j === 0)
            k.ball(p(u, y + 0.1, front), 0.112, id === 2 ? 0xe79237 : col);
          else beam(u, y + h * 0.45, front, 0.175, h * 0.9, 0.2, col);
      }
    }
  }
  // Paired scalloped evergreen swags and rosettes.
  for (const s of [-1, 1]) {
    const bough = (i: number) =>
      p(s * i * 0.21, 2.52 - 0.172 * Math.sin((i * Math.PI) / 10), 1.74);
    for (let i = 0; i < 10; i++) {
      k.rod(bough(i), bough(i + 1), 0.103, i % 2 ? pine : 0x216736, false, 5);
      k.light(
        p(s * i * 0.21, 2.51 - 0.17 * Math.sin((i * Math.PI) / 10), 1.86),
        i % 3 ? amber : 0xff3a23,
        0.43,
        0.24,
      );
    }
    k.ball(bough(9), 0.132, cherry);
  }
  const ring = (a: number) =>
    p(0.355 * Math.cos(a), 3.08 + 0.355 * Math.sin(a), 1.72);
  for (let i = 0; i < 16; i++) {
    k.rod(
      ring((i * tau) / 16),
      ring(((i + 1) * tau) / 16),
      0.117,
      i % 2 ? 0x206b3c : pine,
      false,
      5,
    );
    k.light(
      p(
        0.36 * Math.cos((i * tau) / 16),
        3.08 + 0.36 * Math.sin((i * tau) / 16),
        1.86,
      ),
      i % 3 ? cream : amber,
      0.32,
      0.38,
    );
  }
  paperStar(k, p, 0, 3.09, 1.86, 0.235, id % 2 ? amber : 0xff633c);
}

// Octagonal mulled-wine pavilion with upper galleries, carved angels and a
// pitched fan. The separate profiles keep the gallery railings open to the sky.
function pyramid(k: HolidayKit) {
  const step = tau / 8;
  const at = (theta: number, r: number, y: number): V3 => [
    Math.sin(theta) * r,
    y,
    towerZ + Math.cos(theta) * r,
  ];
  const band = (
    y: number,
    r: number,
    ty: number,
    tr: number,
    col: number,
    lit = false,
  ) => {
    for (let i = 0; i < 8; i++) {
      const a = step * (i - 0.5),
        b = a + step;
      k.quad(at(a, r, y), at(b, r, y), at(b, tr, ty), at(a, tr, ty), col, lit);
    }
  };
  band(0, 2.77, 1.06, 2.77, cherry);
  band(0.08, 2.8, 0.18, 2.8, oak);
  band(1.05, 2.86, 1.15, 2.86, timber);
  band(1.15, 2.86, 1.15, 1.22, oak);
  band(1.15, 1.23, 2.63, 1.23, 0xde6a21, true);
  band(2.47, 1.23, 2.47, 3.12, timber);
  for (const y of [1.45, 1.97]) {
    band(y - 0.07, 1.57, y, 1.57, timber);
    band(y, 1.57, y, 1.2, oak);
  }
  // Lower serving bays.
  for (let i = 0; i < 8; i++) {
    const a = step * (i - 0.5);
    const p = transform(0, towerZ, i * step);
    k.rod(at(a, 2.65, 0.06), at(a, 2.65, 2.65), 0.125, oak, false, 6);
    for (const s of [-1, 1]) {
      k.rod(
        p(0.94 * s, 1.95, 2.45),
        p(s * 0.55, 2.49, 2.45),
        0.068,
        oak,
        false,
        5,
      );
      k.box(
        p(0.94 * s, 0.59, 2.57),
        [0.048, 0.8, 0.033],
        gold,
        false,
        i * step,
      );
    }
    for (const y of [1.45, 1.97]) {
      for (let j = -2; j <= 2; j++) {
        const u = j * 0.224;
        const top = p(u, y + 0.22, 1.33);
        k.rod(p(u, y, 1.33), top, 0.059, (j + i) % 3 ? pine : cherry, false, 6);
        k.rod(top, p(u, y + 0.32, 1.33), 0.027, gold, false, 5);
        k.box(
          p(u, y + 0.11, 1.389),
          [0.079, 0.08, 0.017],
          cream,
          false,
          i * step,
        );
      }
    }
    k.rod(at(a, 1.47, 1.14), at(a, 1.47, 2.49), 0.044, oak, false, 5);
    paperStar(k, p, 0, 0.61, 2.585, 0.29, amber);
    k.box(p(0, 2.19, 2.31), [0.27, 0.37, 0.27], amber, true, i * step);
    k.light(p(0, 2.22, 2.52), cream, 1.65, 0.19);
    for (let j = -3; j <= 3; j++) {
      const p0 = p(j * 0.246, 1.15, 2.39),
        p1 = p(j * 0.246, 1.34, 2.39);
      k.rod(p0, p1, 0.085, j % 2 ? pine : cherry, false, 6);
      k.rod(p1, p(j * 0.246, 1.365, 2.39), 0.089, cream, false, 6);
    }
  }
  // Each roof projects well beyond the gallery it shelters.
  for (const [y, r, top, inner] of [
    [2.49, 3.13, 3.67, 1.96],
    [5.18, 2.21, 5.99, 1.17],
    [7.23, 1.43, 8.18, 0.23],
  ]) {
    band(y, r, y + 0.24, r, oak);
    band(y + 0.24, r, top, inner, cherry);
    band(y + 0.18, r + 0.02, y + 0.24, r + 0.02, gold, true);
    band(y, r + 0.035, y + 0.125, r + 0.035, pine);
    // Snow sits on the ridges rather than covering the entire red roof.
    for (let i = 0; i < 8; i++) {
      const a = step * (i - 0.5),
        n = Math.ceil(r * 4.5);
      k.rod(
        at(a, r + 0.035, y + 0.235),
        at(a, inner, top),
        0.055,
        snow,
        false,
        5,
      );
      const start = at(a, r + 0.08, y + 0.085),
        end = at(a + step, r + 0.08, y + 0.085);
      for (let j = 0; j < n; j++)
        k.light(
          [
            start[0] + ((end[0] - start[0]) * j) / n,
            start[1],
            start[2] + ((end[2] - start[2]) * j) / n,
          ],
          j % 4 ? cream : amber,
          0.47,
          0.19,
        );
      for (let j = 0; j < 5; j++)
        k.light(
          at(
            a,
            r + 0.06 + ((inner - r) * j) / 5,
            y + 0.32 + ((top - y - 0.24) * j) / 5,
          ),
          cream,
          0.36,
          0.36,
        );
    }
  }
  for (const [y, r, h] of [
    [3.67, 1.96, 1.51],
    [5.99, 1.17, 1.24],
  ]) {
    band(y, r, y, 0.01, oak);
    band(y, 0.42, y + h, 0.42, 0xff9526, true);
    band(y, r, y + 0.17, r, timber);
    band(y + 0.43, r, y + 0.5, r, oak);
    for (let i = 0; i < 8; i++) {
      const a = step * (i - 0.5);
      k.rod(at(a, r, y), at(a, r, y + h), 0.075, oak, false, 6);
      for (let j = 0; j < 6; j++)
        k.light(at(a, r + 0.09, y + 0.22 + j * 0.19), cream, 0.42, 0.12);
      for (let j = 1; j < 5; j++) {
        const t = a + (step * j) / 5,
          d = (r * Math.cos(step * 0.5)) / Math.cos(t - a - step * 0.5);
        k.rod(at(t, d, y + 0.13), at(t, d, y + 0.44), 0.029, cream, false, 4);
      }
      if (i % 2) continue;
      // Four wooden angels face outward around each gallery.
      const p = transform(0, towerZ, i * step),
        v = r * 0.69;
      const d = h * 0.43;
      for (let j = 0; j < 8; j++) {
        const edge = (n: number) =>
          p(
            Math.cos(n * step) * 0.245,
            y + 0.28,
            v + Math.sin(n * step) * 0.245,
          );
        k.tri(
          edge(j),
          edge(j + 1),
          p(0, y + 0.28 + d, v),
          j % 2 ? cream : snow,
        );
      }
      k.ball(p(0, y + 0.3 + d, v), 0.151, 0xffd9a0);
      k.rod(
        p(0, y + 0.402 + d, v),
        p(0, y + 0.455 + d, v),
        0.163,
        gold,
        true,
        8,
      );
      for (const s of [-1, 1]) {
        k.tri(
          p(0, y + 0.32, v - 0.1),
          p(0.53 * s, y + 0.42 + d, v - 0.1),
          p(0.32 * s, y + 0.16 + d, v - 0.1),
          cream,
          true,
        );
        k.tri(
          p(0, y + 0.32, v - 0.11),
          p(0.53 * s, y + 0.42 + d, v - 0.11),
          p(0.25 * s, y + 0.43 + d, v - 0.11),
          gold,
          true,
        );
      }
    }
  }

  // The front gallery carries a hand-drawn glowing GLÜHWEIN sign.
  const signZ = towerZ + 3.04;
  k.box([0, 2.62, signZ], [3.76, 0.665, 0.098], gold);
  k.box([0, 2.62, signZ + 0.056], [3.66, 0.585, 0.039], 0x56251b);
  // Each pair of digits is a pen position on a 4 by 4 grid.
  const strokes = [
    ['400004444222'],
    ['000444'],
    ['00044440'],
    ['0004', '0242', '4044'],
    ['0014223440'],
    ['40000444', '0232'],
    ['0040', '0444', '2024'],
    ['04004440'],
  ];
  const glyph = (i: number, u: number, v: number): V3 => [
    (i - 3.5) * 0.417 + (u - 2) * 0.069,
    2.61 + (0.5 - v / 4) * 0.36,
    signZ + 0.095,
  ];
  for (const [i, parts] of strokes.entries()) {
    for (const part of parts) {
      for (let j = 2; j < part.length; j += 2)
        k.rod(
          glyph(i, +part[j - 2], +part[j - 1]),
          glyph(i, +part[j], +part[j + 1]),
          0.021,
          cream,
          true,
          5,
        );
    }
  }
  for (const dot of [1, 3])
    k.box(glyph(2, dot, -0.65), [0.041, 0.047, 0.027], cream, true);
  // Pitch the sails along their long edge so the fan reads from street level.
  k.rod([0, 8.1, towerZ], [0, 9.55, towerZ], 0.127, oak, false, 8);
  k.turntable(towerZ, () => {
    for (let i = 0; i < 12; i++) {
      const a = (tau * i) / 12;
      const p = transform(0, towerZ, a);
      k.rod(p(0, 9.25, 0.1), p(0, 8.77, 2.98), 0.04, oak, false, 5);
      k.quad(
        p(-0.12, 9.23, 0.78),
        p(-0.61, 9.05, 2.88),
        p(0.15, 8.7, 2.88),
        p(0.07, 9.04, 0.78),
        i % 2 ? 0xf0c377 : 0xfcdfa8,
      );
      k.rod(p(-0.61, 9.06, 2.88), p(0.15, 8.7, 2.88), 0.037, gold, true, 4);
      k.light(p(0, 8.76, 2.98), amber, 0.74, 0.28);
    }
  });
  k.ball([0, 9.37, towerZ], 0.27, gold);
  for (const a of [0, Math.PI / 2])
    paperStar(k, transform(0, towerZ, a), 0, 9.91, 0, 0.512, amber);
}

function parasol(k: HolidayKit, x: number) {
  const around = (i: number, r: number, y: number): V3 => [
    x + r * Math.sin((tau * i) / 12),
    y,
    tableZ + r * Math.cos((tau * i) / 12),
  ];
  const axis = (h: number): V3 => [x, h, tableZ];
  k.rod(axis(0), axis(0.11), 0.39, dark, false, 10);
  k.rod(axis(0.11), axis(1.01), 0.22, oak, false, 10);
  k.rod(axis(1.01), axis(1.105), 0.71, timber, false, 12);
  k.rod(axis(1.105), axis(3.16), 0.053, oak, false, 6);
  k.ball(axis(3.215), 0.083, gold);
  for (let i = 0; i < 12; i++) {
    const a = around(i, 1.43, 2.57),
      b = around(i + 1, 1.43, 2.57);
    k.tri(axis(3.15), a, b, i % 2 ? cherry : 0x8f1929);
    k.quad(a, b, around(i + 1, 1.43, 2.42), around(i, 1.43, 2.42), cherry);
    k.rod(a, b, 0.028, cream, false, 4);
    k.light(around(i, 1.45, 2.47), amber, 0.45, 0.18);
    if (i % 4 === 0)
      k.rod(
        around(i, 0.42, 1.11),
        around(i, 0.42, 1.26),
        0.069,
        cream,
        false,
        7,
      );
  }
}

export function marketVillage(k: HolidayKit): void {
  huts.forEach((h, i) => chalet(k, h, i));
  pyramid(k);
  // Drape the bulb wires in spans between fixed supports. Keeping them lower
  // than the upper galleries leaves a clear sight line to the windmill.
  const strand = (a: V3, b: V3, sag: number) => {
    const n = Math.ceil(Math.hypot(a[0] - b[0], a[2] - b[2]) / 0.233);
    const point = (f: number): V3 => [
      a[0] + f * (b[0] - a[0]),
      a[1] + f * (b[1] - a[1]) - 4 * sag * f * (1 - f),
      a[2] + f * (b[2] - a[2]),
    ];
    for (let i = 0; i < 10; i++)
      k.rod(point(i / 10), point((i + 1) / 10), 0.014, dark, false, 4);
    for (let i = 0; i < n; i++) {
      const [x, y, z] = point((i + 0.5) / n);
      k.light([x, y - 0.047, z], i % 4 ? 0xffc465 : 0xff8a2a, 0.51, 0.26);
      if (i % 3 === 0)
        k.box([x, y - 0.05, z], [0.055, 0.086, 0.055], amber, true);
    }
  };
  const post = (s: number, y: number): V3 => [s * 4.6, y, 7.6];
  for (const s of [-1, 1]) {
    parasol(k, s * tableX);
    k.rod(post(s, 0), post(s, 5.27), 0.081, timber, false, 7);
    for (let j = 0; j < 6; j++)
      k.rod(
        post(s, 0.24 + j * 0.83),
        post(s, 0.33 + j * 0.83),
        0.098,
        gold,
        false,
        7,
      );
    paperStar(k, transform(s * 4.6, 7.6, 0), 0, 4.78, 0.124, 0.46, amber);
    k.ball(post(s, 5.29), 0.137, amber, true);
    k.light(post(s, 5.29), amber, 1.28, 0.38);
    const hub: V3 = [s * 1.56, 5.42, towerZ + 1.56];
    strand(post(s, 5.09), hub, 1.13);
    strand([s * 8.65, 4.1, 4.15], hub, 1.09);
    strand([s * 9, 4.1, -1.45], hub, 0.75);
    strand([s * 5.55, 4.1, -5.45], [s * 1.56, 5.42, towerZ - 1.56], 0.38);
    strand(post(s, 4.78), [s * 8.65, 4.1, 4.15], 0.48);
    strand([s * 8.65, 4.1, 4.15], [s * 9, 4.1, -1.45], 0.51);
  }
  strand(post(-1, 5.12), post(1, 5.12), 0.39);
}
