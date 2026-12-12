import { type Cue, groundEffect, randomSource } from './bay-score';
import { BARGE_WIDTH, PAD_X, PAD_Y, deckMark } from './bay-stage';
import type { Burst } from './city-events-state';

// Each path has a bright tip and a tapered, segmented afterimage. The CPU
// only supplies the initial conditions; any time can be sampled directly.
const enum Light {
  Tip,
  Trail,
  Glitter,
  Flash,
  Mist,
  Ripple,
  Pearl,
  Strobe,
}
const amber = 0xffab39,
  warm = 0xffdb87,
  white = 0xfff3dd;
const tau = Math.PI * 2;
type XYZ = [number, number, number];
type Path = (
  p: XYZ,
  v: XYZ,
  at: number,
  life: number,
  colour: number,
  width: number,
  drag: number,
  fall: number,
  segments: number,
  tail: number,
  style?: Light,
  tailColour?: number,
) => void;
type Effect = (cue: Cue, origin: XYZ, path: Path, r: () => number) => void;

function sphere(
  n: number,
  r: () => number,
  emit: (x: number, y: number, z: number, i: number) => void,
) {
  const offset = r() * tau;
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + r())) / n;
    const a = offset + i * 2.39996323 + r() * 0.18;
    const h = Math.sqrt(1 - y * y);
    emit(h * Math.cos(a), y, h * Math.sin(a), i);
  }
}

const peony: Effect = ({ size: s, colour: c, accent: b }, p, path, r) => {
  sphere(185, r, (x, y, z, i) => {
    const k = s * (82 + r() * 13);
    path(
      p,
      [k * x, k * y, k * z],
      0.036 * r(),
      1.45 + r() * 0.52,
      i % 11 ? c : b,
      4.6 + r() * 2,
      0.93,
      5,
      4,
      0.2,
      Light.Pearl,
      warm,
    );
  });
};
const chrysanthemum: Effect = (
  { size: s, colour: c, accent: b },
  p,
  path,
  r,
) => {
  sphere(138, r, (x, y, z, i) => {
    const k = s * (84 + r() * 9);
    path(
      p,
      [k * x, k * y, k * z],
      0.025 * r(),
      1.84 + r() * 0.48,
      i % 7 ? c : b,
      5.6,
      0.88,
      5.6,
      10,
      0.64,
      Light.Tip,
      i % 4 ? c : warm,
    );
  });
};
const diadem: Effect = ({ size: s, colour: c, accent: b }, p, path, r) => {
  for (let layer = 0; layer < 2; layer++)
    sphere(layer ? 88 : 151, r, (x, y, z) => {
      const k = s * (layer ? 41 : 98) * (0.95 + r() * 0.09);
      path(
        p,
        [k * x, k * y, k * z],
        layer * 0.155,
        1.96 + r() * 0.48,
        layer ? b : c,
        5.6,
        0.94,
        5.2,
        layer ? 4 : 9,
        layer ? 0.28 : 0.57,
        Light.Pearl,
        layer ? b : warm,
      );
    });
};
const willow: Effect = ({ size: s }, p, path, r) => {
  sphere(99, r, (x, y, z, i) => {
    const k = (67 + r() * 20) * s;
    path(
      p,
      [k * x, k * (0.19 + 0.57 * y), k * z],
      0.05 * r(),
      3.29 + r() * 1.05,
      i % 4 ? warm : white,
      5.85,
      0.96,
      8.65,
      16,
      1.48,
      Light.Glitter,
      amber,
    );
  });
};
const brocade: Effect = ({ size: s, accent: b }, p, path, r) => {
  sphere(125, r, (x, y, z, i) => {
    const k = (78 + r() * 19) * s;
    path(
      p,
      [k * x, k * y, k * z],
      0.04 * r(),
      2.64 + r() * 0.95,
      i % 6 ? warm : b,
      5.7,
      0.87,
      7.2,
      14,
      1.25,
      Light.Glitter,
      i % 4 ? amber : warm,
    );
  });
  sphere(41, r, (x, y, z) =>
    path(
      p,
      [40 * x, 40 * y, 40 * z],
      0.22,
      1.95 + r() * 0.64,
      b,
      6,
      0.95,
      4.4,
      1,
      0.12,
      Light.Strobe,
    ),
  );
};
const palm: Effect = ({ size: s, colour: c }, p, path, r) => {
  for (let i = 0; i < 13; i++) {
    const a = (i * tau) / 13,
      k = (65 + 24 * r()) * s,
      rise = (29 + 50 * r()) * s;
    for (let j = 0; j < 4; j++)
      path(
        p,
        [k * Math.cos(a) + r() * 4, rise + r() * 5, k * Math.sin(a) + r() * 4],
        r() * 0.06,
        2.11 + 0.35 * r(),
        j ? warm : c,
        j ? 3 : 7,
        0.74,
        10,
        14,
        1.02,
        Light.Glitter,
        j ? amber : c,
      );
  }
};
const ring: Effect = ({ size: s, colour: c, accent: b }, p, path, r) => {
  const tilt = (r() - 0.5) * 0.98;
  for (let j = 0; j < 2; j++)
    for (let i = 0; i < 104; i++) {
      const a = (tau * i) / 104,
        k = (j ? 58 : 88) * s + r() * 2,
        t = tilt + (j ? 0.63 : 0);
      path(
        p,
        [
          Math.cos(a) * k,
          Math.sin(a) * k * Math.cos(t),
          Math.sin(a) * k * Math.sin(t),
        ],
        0.12 * j,
        1.92 + r() * 0.29,
        j ? b : c,
        5,
        0.89,
        4.8,
        4,
        0.16,
      );
    }
};
const heart: Effect = ({ size: s, accent: b }, p, path, r) => {
  for (let i = 0; i < 140; i++) {
    const a = (tau * i) / 140,
      k = 81 * s;
    path(
      p,
      [
        k * Math.sin(a) ** 3,
        (k *
          (13 * Math.cos(a) -
            5 * Math.cos(2 * a) -
            2 * Math.cos(3 * a) -
            Math.cos(4 * a))) /
          16,
        (r() - 0.5) * 6,
      ],
      0.036 * r(),
      2.02 + r() * 0.34,
      i % 10 ? 0xff315d : b,
      6,
      0.84,
      4.55,
      4,
      0.21,
    );
  }
};
const strobe: Effect = ({ size: s, colour: c }, p, path, r) => {
  sphere(218, r, (x, y, z, i) => {
    const k = s * (54 + r() * 53);
    path(
      p,
      [x * k, y * k, z * k],
      r() * 0.11,
      1.67 + r() * 0.78,
      i % 3 ? c : white,
      5 + r() * 4,
      0.99,
      6.2,
      2,
      0.136,
      Light.Strobe,
    );
  });
};
const horsetail: Effect = ({ size: s, lean, colour: c }, p, path, r) => {
  for (let j = 0; j < 69; j++) {
    const a = tau * r(),
      k = 14 + 21 * r();
    path(
      p,
      [
        s * (k * Math.cos(a) + lean * 125 + 21),
        s * (21 + r() * 37),
        s * k * Math.sin(a),
      ],
      r() * 0.26,
      2.8 + r() * 1.24,
      c,
      5,
      0.67,
      9.7,
      14,
      1.32,
      Light.Glitter,
      j % 3 ? warm : c,
    );
  }
};
const crossette: Effect = ({ size: s, colour: c, accent: b }, p, path, r) => {
  sphere(19, r, (x, y, z, i) => {
    const k = s * (79 + r() * 24),
      delay = 0.75 + r() * 0.21,
      dist = (1 - Math.exp(-delay * 0.74)) / 0.74;
    const v: XYZ = [k * x, k * y, k * z];
    path(p, v, 0, delay, c, 6, 0.74, 5.4, 9, 0.49);
    const next: XYZ = [
      p[0] + dist * v[0],
      p[1] + dist * v[1] - 5.4 * delay ** 2,
      p[2] + dist * v[2],
    ];
    for (let j = 0; j < 4; j++) {
      const a = Math.PI * 0.5 * j + i * 0.44;
      path(
        next,
        [
          Math.cos(a) * 31 + v[0] * 0.15,
          Math.sin(a) * 31 + v[1] * 0.15,
          r() * 10 - 5,
        ],
        delay,
        1.05 + r() * 0.34,
        b,
        5,
        0.88,
        5,
        6,
        0.39,
        Light.Pearl,
        c,
      );
    }
  });
};
const fan: Effect = ({ size: s, lean, colour: c, accent: b }, p, path, r) => {
  for (let i = -4; i <= 4; i++)
    for (let j = 0; j < 3; j++) {
      const a = i * 0.206 + lean;
      const k = s * (79 + r() * 5 - j * 3);
      path(
        p,
        [Math.sin(a) * k, Math.cos(a) * k, r() * 6 - 3],
        Math.abs(i) * 0.048 + r() * 0.03,
        1.25 + r() * 0.33,
        i % 2 ? c : b,
        j === 0 ? 7 : 3.8,
        0.54,
        12,
        15,
        0.81,
        Light.Glitter,
        j ? warm : c,
      );
    }
};
const comet: Effect = ({ size: s, lean, colour: c }, p, path, r) => {
  for (let i = -1; i <= 1; i++)
    for (let j = 0; j < 3; j++) {
      const a = i * 0.264 + lean;
      const k = s * (100 + r() * 10);
      path(
        p,
        [Math.sin(a) * k + r() * 2, Math.cos(a) * k, r() * 5 - 2],
        (i + 1) * 0.106,
        0.97 + r() * 0.48,
        j ? warm : c,
        j ? 4 : 8,
        0.34,
        9,
        17,
        0.85,
        Light.Pearl,
        j ? amber : c,
      );
    }
};
const mine: Effect = ({ size: s, lean, colour: c, accent: b }, p, path, r) => {
  sphere(83, r, (x, y, z, i) => {
    const k = s * (32 + r() * 63);
    path(
      p,
      [k * (x * 0.39 + lean), k * (0.73 + y * 0.25), k * z * 0.29],
      r() * 0.12,
      1.12 + r() * 0.85,
      i % 4 ? c : b,
      3 + r() * 3,
      0.92,
      10,
      5,
      0.36,
      Light.Glitter,
    );
  });
};

export const effects: Record<Burst, Effect> = {
  peony,
  chrysanthemum,
  diadem,
  willow,
  brocade,
  palm,
  ring,
  heart,
  strobe,
  horsetail,
  crossette,
  fan,
  comet,
  mine,
};

// One interleaved stream: position, velocity, timing, tint, and shape.
export const STRIDE = 17;
export function makeSparks(cues: readonly Cue[], seed: number) {
  const r = randomSource(seed);
  const accent = randomSource(seed ^ 0x83ac57f1);
  const pages: {
    time: number;
    first: number;
    last: number;
    end: number;
    mark: number;
    colour: number;
  }[] = [];
  const chunks: Float32Array[] = [];
  let cursor = 0,
    buffer = new Float32Array(0),
    launch = 0,
    until = 0;
  const emit = (
    p: XYZ,
    v: XYZ,
    at: number,
    life: number,
    drag: number,
    fall: number,
    colour: number,
    style: Light,
    size: number,
    lag = 0,
    span = 0,
  ) => {
    // Chunk the build to avoid transient arrays of boxed JS numbers.
    if (cursor === buffer.length) {
      buffer = new Float32Array(4096 * STRIDE);
      chunks.push(buffer);
      cursor = 0;
    }
    until = Math.max(until, launch + at + life + lag + span);
    for (let i = 0; i < 3; i++) buffer[cursor++] = p[i];
    for (let i = 0; i < 3; i++) buffer[cursor++] = v[i];
    buffer[cursor++] = launch + at;
    buffer[cursor++] = life;
    buffer[cursor++] = drag;
    buffer[cursor++] = fall;
    for (let i = 16; i >= 0; i -= 8) {
      const f = ((colour >> i) & 255) / 255;
      buffer[cursor++] = f * f;
    }
    buffer[cursor++] = style;
    buffer[cursor++] = size;
    buffer[cursor++] = lag;
    buffer[cursor++] = span;
  };
  let start = 0;
  const path: Path = (
    p,
    v,
    at,
    life,
    colour,
    width,
    drag,
    fall,
    segments,
    tail,
    style = Light.Tip,
    tailColour = colour,
  ) => {
    emit(p, v, start + at, life, drag, fall, colour, style, width);
    for (let i = 0; i < segments; i++) {
      const f = i / segments;
      emit(
        p,
        v,
        start + at,
        life,
        drag,
        fall,
        tailColour,
        Light.Trail,
        width * (1 - f * 0.79),
        f * tail,
        tail / segments,
      );
    }
  };
  const count = () =>
    chunks.length ? (chunks.length - 1) * 4096 + cursor / STRIDE : 0;
  for (const cue of cues) {
    const { x, y, kind, size, colour } = cue;
    const low = groundEffect(kind);
    launch = cue.time;
    until = launch;
    const first = count(),
      depth = (r() - 0.5) * 33;
    const mark = deckMark(x);
    const base: XYZ = [PAD_X[mark], PAD_Y, 0];
    const p: XYZ = low ? base : [x, y, depth];
    start = 0;
    // A separate accent stream keeps deck highlights from reseeding any
    // existing aerial bloom. All positions are local to the same hull.
    emit(base, [0, 2, 0], 0, 0.23, 0.75, 0, warm, Light.Flash, 21);
    emit(base, [0, 5, 0], 0, 0.41, 0.55, 0, colour, Light.Flash, 37);
    for (let j = 0; j < 3; j++) {
      emit(
        base,
        [3 + accent() * 5, 6 + accent() * 8, -1 - accent() * 4],
        0.055 * j,
        1.45 + accent() * 0.8,
        0.56,
        0,
        j ? 0xe0d5c7 : colour,
        Light.Mist,
        14 + accent() * 17,
      );
    }
    for (let j = 0; j < 9; j++) {
      const side = accent() - 0.5;
      path(
        base,
        [side * 16 + x * 0.022, 8 + accent() * 18, (accent() - 0.5) * 6],
        accent() * 0.075,
        0.32 + accent() * 0.42,
        j % 3 ? amber : white,
        2.1 + accent() * 1.65,
        1.28,
        6.4,
        3,
        0.14,
        Light.Glitter,
        warm,
      );
    }
    if (!low) {
      const flight = 1.03 + (y - 115) * 0.0025;
      const f = (1 - Math.exp(-flight * 0.48)) / 0.48;
      // Solve the same damped curve on all three axes. The rising point
      // ends exactly at the authored air position, even off the centre line.
      const v: XYZ = [
        (x - base[0]) / f,
        (y - base[1] + 7 * flight * flight) / f,
        (depth - base[2]) / f,
      ];
      path(base, v, 0, flight, warm, 5, 0.48, 7, 18, 0.62, Light.Pearl, amber);
      start = flight;
    }
    // Keep the score's width above the barge. Low rows lean outwards
    // rather than producing separate points of light out on the water.
    const lean = Math.max(
      -0.9,
      Math.min(
        0.9,
        cue.lean * 0.65 +
          x * (kind === 'fan' ? 0.00175 : kind === 'comet' ? 0.003 : 0.005),
      ),
    );
    effects[kind](low ? { ...cue, lean } : cue, p, path, r);
    const still: XYZ = [0, 0, 0];
    emit(
      p,
      still,
      start,
      0.34,
      0,
      0,
      warm,
      Light.Flash,
      (low ? 46 : 94) * size,
    );
    emit(
      p,
      still,
      start,
      0.57,
      0,
      0,
      colour,
      Light.Flash,
      (low ? 82 : 158) * size,
    );
    for (let i = 0; i < (low ? 3 : 7); i++) {
      const q: XYZ = [
        p[0] + (r() - 0.5) * (low ? 19 : 52),
        p[1] + r() * 33,
        p[2] - 8 - r() * 16,
      ];
      emit(
        q,
        [5 + r() * 7, 4 + r() * 4, 0],
        start + r() * 0.34,
        3 + r() * 1.3,
        0.25,
        0,
        colour,
        Light.Mist,
        44 + 61 * r(),
      );
    }
    for (let j = 0; j < (low ? 76 : 154); j++) {
      const along = r() ** 0.73 * (low ? 105 : 196);
      const spread = (r() + r() - 1) * (14 + along * 0.159);
      const q: XYZ = [
        p[0] * (1 - along / 558) + spread * (low ? 0.62 : 1),
        0.62 + r() * 0.1,
        along + BARGE_WIDTH / 2 + 1.8,
      ];
      emit(
        q,
        still,
        start + r() * 0.32,
        1.13 + r() * (low ? 0.81 : 1.87),
        0,
        0,
        j % 6 ? colour : warm,
        Light.Ripple,
        5 + 15 * r(),
      );
    }
    pages.push({
      time: launch,
      first,
      last: count(),
      end: until,
      mark,
      colour,
    });
  }
  const data = new Float32Array(count() * STRIDE);
  chunks.forEach((a, i) =>
    data.set(
      i === chunks.length - 1 ? a.subarray(0, cursor) : a,
      i * 4096 * STRIDE,
    ),
  );
  return { pages, data };
}
