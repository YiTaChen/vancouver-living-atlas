import type { HolidayKit, V3 } from './holiday-kit';

const gold = 0xffcf6b,
  ice = 0xc1edff,
  red = 0xff2447,
  green = 0x24ffa3;
const tau = 2 * Math.PI;
const festive = [gold, red, ice, green, 0xfb81ce, 0x538bff];

// Five-point outlines and hanging strands framed by the existing Burrard St
// façades. The lower rows deliberately leave the entrance and windows open.
export function hopeStars(
  k: HolidayKit,
  bays: number,
  height: number,
  principal = false,
) {
  const half = bays * 2.85;
  const strand = (a: V3, b: V3, hex: number, wire = false) => {
    const n = Math.ceil(
      Math.hypot(b[0] - a[0], b[1] - a[1]) / (wire ? 0.43 : 0.235),
    );
    k.rod(a, b, wire ? 0.02 : 0.049, wire ? 0x343535 : hex, !wire, 4);
    for (let i = 0; i < n; i++) {
      const u = i / n;
      k.light(
        [a[0] + u * (b[0] - a[0]), a[1] + u * (b[1] - a[1]), a[2] + 0.037],
        hex,
        wire ? 0.57 : 0.66,
        0.25,
      );
    }
  };
  const star = (x: number, y: number, r: number, hex: number, depth = 0.33) => {
    const tip = (n: number): V3 => [
      x + Math.sin((n * tau) / 10) * r * (n % 2 ? 0.445 : 1),
      y + Math.cos((n * tau) / 10) * r * (n % 2 ? 0.445 : 1),
      depth,
    ];
    for (let i = 0; i < 10; i++) strand(tip(i), tip(i + 1), hex);
    k.light([x, y, depth], hex, 1.2);
  };
  for (let i = 0; i <= bays * 5; i++) {
    const x = half * ((2 * i) / (bays * 5) - 1);
    const bottom =
      i % 5 === 0 ? 2.2 : height - 3.7 - 1.78 * Math.sin(i * tau * 0.1) ** 2;
    strand([x, bottom, 0.03], [x, height, 0.03], i % 2 ? gold : ice, true);
  }
  strand([-half, height, 0.08], [half, height, 0.08], gold);
  strand([-half, 3, 0.08], [half, 3, 0.08], red);
  for (let i = 0; i < bays; i++) {
    const x = (i + 0.5) * 5.7 - half;
    const hero = principal && i === Math.floor(bays / 2);
    if (hero) {
      star(x, height - 3.1, 3.86, gold, 0.5);
      star(x, height - 3.1, 2.78, red, 0.55);
      star(x, height - 3.1, 1.62, ice, 0.6);
    } else {
      star(x, height - 3, 2.34, festive[(i + 3) % 6]);
      star(x, height - 3, 1.56, ice);
    }
    star(x, 5.33, 1.84, festive[(i + 1) % 6]);
    for (let j = 0; j < (principal ? 0 : 2); j++) {
      const y = height - 8.8 - j * 4.42;
      if (y < 7.8) break;
      star(x - 0.93, y, 1.51, festive[(i + j * 2) % 6]);
      star(x + 1.25, y - 1.25, 0.95, festive[(i + j * 2 + 3) % 6]);
    }
  }
  // An original wire-frame HOPE sign, legible from across the street.
  if (principal) {
    const letters = [
      [
        [0, 0, 0, 1],
        [0, 0.5, 1, 0.5],
        [1, 0, 1, 1],
      ],
      [
        [0, 0, 0, 1],
        [0, 1, 1, 1],
        [1, 0, 1, 1],
        [0, 0, 1, 0],
      ],
      [
        [0, 0, 0, 1],
        [0, 1, 1, 1],
        [1, 0.5, 1, 1],
        [0, 0.5, 1, 0.5],
      ],
      [
        [0, 0, 0, 1],
        [0, 0, 1, 0],
        [0, 1, 1, 1],
        [0, 0.5, 0.86, 0.5],
      ],
    ];
    k.box([0, 9.99, 0.4], [13.2, 4.6, 0.18], 0x0b2634);
    letters.forEach((strokes, i) => {
      const p = (x: number, y: number): V3 => [
        (i - 1.5) * 3.12 + (x - 0.5) * 2.07,
        8.4 + 3.12 * y,
        0.57,
      ];
      for (const [x, y, a, b] of strokes) {
        k.rod(p(x, y), p(a, b), 0.117, ice, true, 6);
        strand(p(x, y), p(a, b), ice);
      }
    });
  }
}

// The model's upper west gallery has its own 17.50 m slab. These trees
// sit between the columns, on the outer side of the promenade.
export function promenade(k: HolidayKit) {
  for (let n = 0; n < 15; n++) {
    const z = (n - 7) * 12 + 2,
      accent = festive[n % 6];
    k.box([0, 0.32, z], [1.42, 0.64, 1.42], n % 2 ? 0x992036 : 0x063d39);
    k.box([0, 0.53, z], [1.45, 0.075, 1.45], gold, true);
    const h = 4.82 + 0.38 * Math.cos(4 * n);
    for (let layer = 0; layer < 10; layer++) {
      const f = layer / 10,
        r = 1.24 * (1 - 0.83 * f),
        base = 0.78 + f * (h - 0.88);
      const rim = (i: number): V3 => {
        const a = (i * tau) / 28 + layer * 0.32;
        const d = r * (i % 2 ? 0.77 : 1);
        return [
          Math.sin(a) * d,
          base + (i % 2 ? 0.11 : 0),
          z + Math.cos(a) * d,
        ];
      };
      for (let i = 0; i < 28; i++) {
        k.tri(
          [0, Math.min(h + 0.12, base + 1.57 - 0.82 * f), z],
          rim(i),
          rim(i + 1),
          [0x115342, 0x236f54, 0x0b433b][(i + layer) % 3],
        );
        if (i % 2 === 0 && i % 4 < 4 - f * 2)
          k.light(rim(i), (i + layer) % 3 === 0 ? gold : accent, 0.63, 0.45);
      }
    }
    for (let j = 0; j < 8; j++) {
      const a = (tau * j) / 8;
      k.rod(
        [0, h + 0.29, z],
        [Math.sin(a) * 0.46, h + 0.29 + Math.cos(a) * 0.46, z],
        0.045,
        gold,
        true,
        4,
      );
    }
    k.light([0, h + 0.29, z], gold, 1.7, 0.3);
  }
  for (let i = 0; i < 14; i++) {
    const at = (j: number): V3 => [
      -1.48,
      1.26 - 0.47 * Math.sin((j * Math.PI) / 26),
      (i - 7) * 12 + 2 + (j * 12) / 26,
    ];
    for (let j = 0; j < 26; j++) {
      k.rod(at(j), at(j + 1), 0.048, 0x205b3f, false, 4);
      k.light(at(j), j % 3 ? gold : ice, 0.54, 0.14);
    }
  }
}
