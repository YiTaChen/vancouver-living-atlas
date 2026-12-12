import type { Burst, Show } from './city-events-state';

/** A cue's time is the start of its visible motion, in foreground seconds.
 * Stage space is in city metres. Positive x goes to the audience's right. */
export type Cue = {
  time: number;
  kind: Burst;
  x: number;
  y: number;
  size: number;
  colour: number;
  accent: number;
  lean: number;
};

export const palettes = [
  [0xff1842, 0xffb134, 0x15e3ce, 0xffeed3, 0xff37c0],
  [0x3978ff, 0xff53b0, 0xffce73, 0x7aeafa, 0xf5f3ff],
  [0xffbc48, 0xffdf8f, 0xff7436, 0xfff9e6, 0xff3945],
  [0xff577c, 0x814aff, 0x33edb8, 0xffb245, 0xc3e8ff],
  [0x26ecc9, 0x3f95ff, 0xff6868, 0xffc875, 0xc36aff],
] as const;

export function randomSource(initial: number) {
  let seed = initial >>> 0;
  return () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}

export const groundEffect = (kind: Burst) =>
  kind === 'fan' || kind === 'mine' || kind === 'comet';

/** Six eight-second phrases plus a tail. Horizontal lines, arches and
 * chases describe staging independently of the emitter used at each mark. */
export function scoreFor(
  show: Show,
  selection: Burst | readonly Burst[] | undefined = show.effects,
): Cue[] {
  const cues: Cue[] = [];
  const palette = palettes[show.palette];
  const random = randomSource(show.seed ^ 0xa39f1e1);
  const duration = show.duration;
  const put = (
    time: number,
    kind: Burst,
    x: number,
    y: number,
    size: number,
    colour: number,
    accent: number,
    lean = 0,
  ) => {
    cues.push({
      time,
      kind,
      x,
      y,
      size: size * (groundEffect(kind) ? 1.1 : 1.14),
      colour: palette[colour % 5],
      accent: palette[accent % 5],
      lean,
    });
  };
  // Keep the low and high voices independent. Sweeps start at either
  // edge (signed delays), while a positive stagger opens out from centre.
  const row = (
    t: number,
    kind: Burst,
    n: number,
    span: number,
    y: number,
    size: number,
    col: number,
    accent: number,
    step = 0,
    arch = 0,
    drift = 0,
    fromEdge = false,
  ) => {
    for (let i = 0; i < n; i++) {
      const u = n === 1 ? 0 : (2 * i) / (n - 1) - 1;
      const delay = fromEdge
        ? (step < 0 ? n - 1 - i : i) * Math.abs(step)
        : (Math.abs(step) *
            (step < 0 ? 1 - Math.abs(u) : Math.abs(u)) *
            (n - 1)) /
          2;
      put(
        t + delay,
        kind,
        span * u,
        y + arch * (1 - u * u),
        size * (1 - 0.12 * Math.abs(u)),
        col,
        accent,
        u * drift,
      );
    }
  };
  const custom = typeof selection === 'string' ? [selection] : selection;
  if (custom?.length) {
    const count = Math.max(
      custom.length,
      Math.floor((duration - 5.9) / 3.1) + 1,
    );
    for (let i = 0; i < count; i++) {
      const kind = custom[i % custom.length],
        t = ((duration - 6) * i) / (count - 1);
      const low = groundEffect(kind);
      const n = [1, 2, 3, 1, 5][i % 5];
      row(
        t,
        kind,
        n,
        n === 2 ? 105 : 200,
        low ? 0 : n === 1 ? 186 : 138,
        low ? 1.25 : n === 1 ? 1.25 : n === 2 ? 1 : 0.79,
        i % 5,
        (i + 2) % 5,
        0.16,
        low || n === 1 ? 0 : 34,
        0.27,
      );
    }
    return cues.sort((a, b) => a.time - b.time);
  }

  const themes: Record<
    Exclude<Show['programme'], 'random'>,
    readonly Burst[]
  > = {
    bay: ['peony', 'palm', 'ring', 'heart', 'diadem', 'chrysanthemum'],
    phoenix: [
      'chrysanthemum',
      'peony',
      'crossette',
      'strobe',
      'diadem',
      'brocade',
    ],
    gold: ['brocade', 'horsetail', 'willow', 'palm', 'chrysanthemum', 'willow'],
  };
  const mode = show.programme,
    mix = mode === 'random';
  const high = mix ? show.order.filter((k) => !groundEffect(k)) : themes[mode];
  const low = mix
    ? show.order.filter(groundEffect)
    : (['fan', 'comet', 'mine'] as const);
  const length = (duration - 6) / 6;
  if (mix && groundEffect(show.order[0]))
    put(0, show.order[0], 0, 0, 1.32, 0, 1);
  for (let i = 0; i < 6; i++) {
    const t = i * length;
    const first = high[i % high.length],
      response = high[(i + (mix ? 6 : mode === 'bay' ? 4 : 2)) % high.length];
    const base =
      mode === 'gold'
        ? [0, 2, 1, 0, 4, 0][i]
        : mix
          ? Math.floor(random() * 5)
          : i % 5;
    const alt = mode === 'gold' ? 3 : (base + (i % 2 === 0 ? 1 : 2)) % 5;
    const floor = low[i % low.length];
    const finale = i === 5;
    if (finale) {
      // A wave of colour passes under a sustained canopy, followed by
      // a single coordinated last chord with time for the embers to fall.
      row(t, 'comet', 9, 218, 0, 1, base, alt, 0.09, 0, 0.4, true);
      row(t + 0.05, first, 5, 207, 135, 0.84, base, alt, 0.16, 48);
      row(t + length * 0.24, 'mine', 7, 224, 0, 1, alt, base, -0.12, 0, 0.25);
      row(
        t + length * 0.32,
        'chrysanthemum',
        3,
        174,
        161,
        1.04,
        alt,
        base,
        -0.14,
        42,
      );
      row(t + length * 0.56, 'fan', 5, 204, 0, 1.2, base, alt, 0.09, 0, 0.18);
      const end = duration - 6.05;
      const coda = mix
        ? (['bay', 'phoenix', 'gold'] as const)[Math.floor(random() * 3)]
        : mode;
      row(
        end - 3.38,
        coda === 'gold' ? 'willow' : 'brocade',
        3,
        171,
        161,
        1.03,
        1,
        alt,
        0.2,
        38,
      );
      row(end - 2.5, 'fan', 5, 198, 0, 1, alt, base, 0.14, 0, 0.19);
      if (coda === 'gold') {
        row(end - 1.71, 'strobe', 6, 238, 98, 0.66, 3, 0, -0.085, 18);
        row(end - 1.06, 'brocade', 3, 165, 176, 1.07, 0, 3, 0.19, 26);
        row(end, 'willow', 5, 219, 151, 1.1, 0, 1, -0.13, 61);
        row(end + 0.97, 'mine', 9, 224, 0, 1.15, alt, base, 0, 0, 0.23);
        row(end + 1.28, 'comet', 7, 220, 0, 1.3, 2, 3, 0.04, 0, 0.16);
      } else if (coda === 'phoenix') {
        for (let k = 0; k < 7; k++)
          put(
            end - 1.37 + k * 0.078,
            'chrysanthemum',
            (k - 3) * 77,
            115 + 16 * (k % 2),
            0.76,
            k % 2,
            4,
          );
        row(end - 0.42, 'diadem', 3, 153, 165, 1.02, 0, 1, 0.08, 43);
        row(end + 0.12, 'brocade', 2, 208, 146, 1.04, 2, 4);
        put(end + 0.16, 'willow', 0, 210, 1.14, 2, 1);
        row(end + 0.79, 'comet', 9, 231, 0, 1.35, 1, 4, -0.1, 0, 0.26);
        row(end + 1.35, 'fan', 7, 208, 0, 1.3, 0, 1, 0.12, 0, 0.22);
      } else {
        row(end - 1.67, 'crossette', 5, 216, 119, 0.87, 2, 4, 0.1, 38);
        row(end - 0.95, 'brocade', 3, 172, 166, 1.18, 1, 3, -0.13, 39);
        for (let k = 0; k < 5; k++)
          put(
            end - 0.3 + Math.abs(k - 2) * 0.16,
            'chrysanthemum',
            (k - 2) * 107,
            123,
            0.83,
            [4, 2, 0, 2, 4][k],
            1,
          );
        put(end + 0.2, 'diadem', 0, 211, 1.34, 0, 3);
        row(end + 0.78, 'mine', 7, 211, 0, 1.14, 0, 3, -0.09, 0, 0.3);
        row(end + 1.3, 'fan', 5, 210, 0, 1.47, 1, 4, 0, 0, -0.17);
      }
      continue;
    }
    // Each score has its own composition, not a recolouring of one loop.
    const movement = mix
      ? Math.floor(random() * 3)
      : mode === 'bay'
        ? 0
        : mode === 'phoenix'
          ? 1
          : 2;
    const flip = i % 2 ? -1 : 1;
    const at = (f: number) => t + length * f;
    if (movement === 0) {
      put(t, first, 0, 188, 1.23, base, alt);
      row(at(0.09), floor, 3, 135, 0, 1.08, alt, base, 0.23, 0, 0.36);
      if (i === 0)
        row(at(0.117), 'chrysanthemum', 2, 173, 111, 0.98, alt, base);
      put(at(0.325), 'brocade', 0, 202, 1.1, 1, alt);
      row(at(0.71), 'fan', 3, 172, 0, 1.15, alt, base, 0.1, 0, 0.17);
      row(at(0.24), response, 2, 154, 140, 0.89, alt, base);
      row(
        at(0.44),
        'comet',
        7,
        212,
        0,
        0.92,
        base,
        alt,
        flip * 0.135,
        0,
        0.37,
        true,
      );
      const emblem = first === 'heart' || first === 'ring';
      if (emblem) {
        row(at(0.58), 'palm', 2, 192, 108, 0.8, alt, base);
        put(at(0.62), first, 0, 169, 1.25, base, alt);
      } else {
        row(
          at(0.56),
          i % 2 ? 'crossette' : 'chrysanthemum',
          3,
          177,
          120,
          0.91,
          base,
          alt,
          0.18,
          38,
        );
        put(at(0.8), 'strobe', 0, 214, 1.04, alt, 3);
      }
      row(at(0.87), 'mine', 5, 205, 0, 0.81, alt, base, -0.115);
    } else if (movement === 1) {
      row(t, first, 5, 217, 141, 0.82, base, alt, flip * 0.11, 30, 0.18);
      put(at(0.16), 'brocade', 0, 213, 1.12, 2, alt);
      row(at(0.6), 'peony', 2, 218, 108, 0.76, base, alt);
      row(at(0.13), 'fan', 5, 211, 0, 0.82, alt, base, flip * 0.11, 0, 0.24);
      for (let k = 0; k < 8; k++) {
        const x = (k - 3.5) * 62;
        put(
          at(0.33) + k * 0.105,
          response,
          x * flip,
          99 + 29 * (k % 2),
          0.64,
          k % 2 ? base : alt,
          4,
        );
      }
      row(
        at(0.45),
        floor,
        7,
        228,
        0,
        0.88,
        base,
        alt,
        flip * 0.105,
        0,
        -0.25,
        true,
      );
      row(
        at(0.62),
        i % 2 ? 'brocade' : 'chrysanthemum',
        3,
        165,
        159,
        1,
        alt,
        base,
        -0.23,
        48,
      );
      row(at(0.82), 'comet', 7, 207, 0, 1, alt, 4, 0.085, 0, 0.31);
      put(at(0.84), 'diadem', 0, 210, 1.12, base, 4);
    } else {
      row(t, first, i % 2 ? 2 : 1, 122, 187, 1.2, base, alt);
      row(at(0.09), 'mine', 5, 215, 0, 0.76, alt, base, -0.16, 0, 0.27);
      row(at(0.26), response, 3, 172, 139, 0.84, alt, base, 0.245, 23);
      put(at(0.43), 'brocade', 0, 201, 1.11, base, alt);
      row(at(0.43), floor, 5, 201, 0, 0.9, base, alt, 0.135, 0, 0.3);
      row(at(0.61), 'horsetail', 4, 191, 140, 0.91, base, 3, -0.23, 36);
      put(at(0.8), i % 2 ? 'willow' : 'brocade', 0, 204, 1.31, base, alt);
      row(at(0.91), 'fan', 3, 167, 0, 0.94, 1, alt);
    }
    if (i % 2 === 0) row(t, 'fan', 3, 168, 0, 0.88, alt, base, 0.09, 0, 0.24);
  }
  // Random nights also vary the individual positions without breaking
  // the left/right rhythm. A seed completely identifies this arrangement.
  if (mix)
    for (const cue of cues) {
      cue.x += (random() - 0.5) * 18;
      cue.size *= 0.93 + random() * 0.13;
    }
  return cues.sort((a, b) => a.time - b.time);
}
