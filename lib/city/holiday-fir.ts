import type { HolidayKit, V3 } from './holiday-kit';

const turn = Math.PI * 2;
const brass = 0xeaaa45,
  champagne = 0xffdc8c,
  ivory = 0xfff0cd;
const red = 0xbb1732;
const needles = [0x154738, 0x1b5640, 0x174939, 0x20624a, 0x286348];
const bulbs = [
  0xff3647,
  0xffb63e,
  0x54b9ff,
  champagne,
  0x37ffaa,
  0xff4442,
  ivory,
  0xff8ec1,
];
const baubles = [red, brass, 0xe3333e, 0xd8e6ec, 0xe3a036, 0x971f38];

function radial(a: number, r: number, y: number, side = 0): V3 {
  const s = Math.sin(a),
    c = Math.cos(a);
  return [s * r + c * side, y, c * r - s * side];
}

function skirt(k: HolidayKit) {
  // Fluted burgundy drum with a projecting gold moulding and studded edging.
  for (let i = 0; i < 40; i++) {
    const a = (i * turn) / 40,
      b = ((i + 1) * turn) / 40;
    const band = (
      r: number,
      lo: number,
      hi: number,
      c: number,
      lit = false,
    ) => {
      k.quad(
        radial(a, r, lo),
        radial(b, r, lo),
        radial(b, r, hi),
        radial(a, r, hi),
        c,
        lit,
      );
    };
    band(3.56, -0.22, 0.57, i % 2 ? 0x79152a : 0x91172c);
    band(3.58, 0.05, 0.1, brass);
    band(3.6, 0.47, 0.58, champagne, true);
    k.tri([0, 0.58, 0], radial(b, 3.6, 0.58), radial(a, 3.6, 0.58), 0x383326);
    k.light(radial(a, 3.6, 0.28), champagne, 0.38, 0.12);
  }
  k.rod([0, 0.58, 0], [0, 4, 0], 0.37, 0x563821, false, 10);

  // Nested parcels, each tied with two crossing bands and curled ribbon.
  for (let i = 0; i < 18; i++) {
    const a = ((i + 0.22 * Math.sin(4 * i)) * turn) / 18;
    const h = 0.42 + 0.29 * (0.5 + 0.5 * Math.cos(i * 9));
    const w = i % 3 === 1 ? 0.85 : 0.64,
      d = i % 2 ? 0.67 : 0.56;
    const r = i % 2 ? 3.02 : 2.84,
      y = 0.59 + h / 2;
    const ribbon = i % 3 === 0 ? 0xebbf70 : i % 3 === 1 ? 0xf6e3b1 : 0xd9243a;
    const p = radial(a, r, y);
    k.box(
      p,
      [w, h, d],
      [red, 0x126153, 0xe5b356, 0x953047, 0x164563][i % 5],
      false,
      a,
    );
    k.box(p, [w + 0.012, h + 0.012, 0.09], ribbon, false, a);
    k.box(p, [0.09, h + 0.014, d + 0.012], ribbon, false, a);
    const top = 0.6 + h;
    for (const sign of [-1, 1]) {
      for (let j = 0; j < 6; j++) {
        const arc = (t: number, off: number) =>
          radial(
            a,
            r + off,
            top + 0.067 * (1 - Math.cos(t)) + 0.04 * Math.sin(t),
            sign * 0.095 * (1 - Math.cos(t)),
          );
        const u = (j * turn) / 6,
          v = ((j + 1) * turn) / 6;
        k.quad(
          arc(u, -0.036),
          arc(u, 0.036),
          arc(v, 0.036),
          arc(v, -0.036),
          ribbon,
        );
      }
    }
  }
}

// Thin, branched snowflake frames follow the taper of the tree. The Gallery
// plaza display is recognisable by these large white motifs among coloured lights.
function flake(k: HolidayKit, a: number, r: number, y: number, size: number) {
  const frame = (x: number, h: number) => radial(a, r - 0.205 * h, y + h, x);
  function bar(x: number, h: number, b: number, length: number, w: number) {
    const dx = Math.sin(b),
      dy = Math.cos(b);
    const u = x + dx * length,
      v = h + dy * length;
    k.quad(
      frame(x - dy * w, h + dx * w),
      frame(x + dy * w, h - dx * w),
      frame(u + dy * w, v - dx * w),
      frame(u - dy * w, v + dx * w),
      0xe4f5ff,
      true,
    );
    k.light(frame(u, v), 0xebf8ff, 0.31, 0.24);
  }
  for (let i = 0; i < 6; i++) {
    const b = (turn * i) / 6;
    bar(0, 0, b, size, 0.024);
    const l = size * 0.5;
    for (const side of [-1, 1])
      bar(
        Math.sin(b) * l,
        Math.cos(b) * l,
        b + side * 0.92,
        size * 0.38,
        0.017,
      );
  }
  k.light(frame(0, 0), ivory, 0.56, 0.23);
}

function crown(k: HolidayKit) {
  // An eight-ray compass star with a second ridge behind it for side views.
  const centre = 17.93;
  const rim = (i: number, scale: number): V3 => {
    const a = (i * turn) / 16,
      t = scale * (i % 2 ? 0.28 : i % 4 ? 0.76 : 1);
    return [Math.sin(a) * t, centre + Math.cos(a) * t * 1.07, 0];
  };
  for (let i = 0; i < 16; i++) {
    const p = rim(i, 1),
      q = rim(i + 1, 1);
    for (const side of [-1, 1])
      k.tri(p, q, [0, centre, 0.36 * side], i % 2 ? 0xffc457 : ivory, true);
    k.rod(rim(i, 1.09), rim(i + 1, 1.09), 0.021, champagne, true, 4);
    k.light(p, ivory, i % 2 ? 0.36 : 0.66, 0.16);
  }
  for (const side of [-1, 1])
    k.light([0, centre, 0.38 * side], champagne, 2.1, 0.14);
  k.rod([0, 16.6, 0], [0, centre, 0], 0.045, brass);
}

/** A compact, 19 m interpretation of the Vancouver Art Gallery plaza tree.
 * Every branch ends in a fan of drooping sprays. Their tips anchor the
 * baubles and fairy lights, so the decorations follow the uneven silhouette. */
export function plazaFir(k: HolidayKit) {
  let seed = 0x2549;
  const random = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const radius = (y: number) =>
    0.12 + 3.67 * Math.pow(Math.max(0, (17.12 - y) / 15.66), 0.87);
  skirt(k);
  const layers = 25;
  for (let row = 0; row < layers; row++) {
    const h = 1.56 + row * 0.63;
    const r = radius(h),
      n = Math.round(6 + r * 7.6);
    for (let i = 0; i < n; i++) {
      const a = (turn * (i + 0.19 * random())) / n + row * 2.39996;
      const reach = r * (0.945 + 0.105 * random());
      const y = h + 0.23 * random() - 0.12,
        width = (3.85 * reach) / n;
      const lean = (random() - 0.5) * width * 0.75;
      const point = (along: number, dy: number, side = 0) =>
        radial(a, reach * along, y + dy, lean * along + side * width);
      const apex = point(0.48, 0.98),
        tip = point(1, 0.04);
      const left = point(0.78, 0.08, -1),
        right = point(0.78, 0.08, 1);
      const ridge = point(0.83, 0.49);
      k.tri(apex, left, ridge, 0x143e32);
      k.tri(apex, ridge, right, 0x163e32);
      k.tri(left, tip, ridge, 0x134634);
      k.tri(ridge, tip, right, 0x164637);
      k.tri(left, right, tip, 0x10372d);
      for (const side of [-1, 1]) {
        for (let j = 0; j < 5; j++) {
          const f = j / 5,
            u = 0.59 + 0.37 * f,
            v = 0.8 - 0.67 * f;
          const att = point(u, v);
          const rim = point(u + 0.068, v - 0.14, side * 0.45);
          const drop = (0.28 + 0.26 * random()) * (1 - f * 0.35);
          const end = point(u + 0.09, v - drop, side * (1.14 - 0.56 * f));
          const outer = point(
            u + 0.135,
            v - drop - 0.1,
            side * (0.77 - 0.25 * f),
          );
          const c = needles[Math.floor(random() * needles.length)];
          k.tri(att, rim, end, c);
          k.tri(rim, outer, end, 0x1a503d);
          k.tri(att, point(u + 0.09, v - 0.13), outer, c);
        }
      }
      // Slightly irregular drapes of jewel-coloured bulbs, with scattered
      // warm-white pinpoints catching the edges of individual sprays.
      const stringCount = row < 19 ? 5 : 4;
      for (let j = 0; j < stringCount; j++) {
        const f = (j + 0.45 * random()) / stringCount;
        const dy = 0.36 - 0.27 * Math.sin(f * Math.PI) + random() * 0.08;
        const q = point(0.99 + random() * 0.028, dy, f * 1.65 - 0.82);
        k.light(
          q,
          bulbs[Math.floor(random() * bulbs.length)],
          0.36 + 0.17 * random(),
          0.25 + 0.5 * random(),
        );
      }
      if ((i + row * 3) % 4 === 0 && row < 23) {
        const z = 0.11 + 0.085 * random();
        const p = point(1.012, -0.035);
        k.ball(p, z, baubles[Math.floor(random() * baubles.length)]);
        k.rod(
          [p[0], p[1] + z * 0.94, p[2]],
          [p[0], p[1] + z + 0.054, p[2]],
          0.036,
          brass,
          false,
          5,
        );
        k.light(
          point(
            1.012 + (z * 0.77) / reach,
            0.48 * z - 0.035,
            (-0.33 * z) / width,
          ),
          ivory,
          0.21,
          0.14,
        );
      }
    }
  }
  for (let band = 0; band < 5; band++) {
    const n = 8 - band;
    for (let i = 0; i < n; i++) {
      const a = (i * turn) / n + band * 1.41;
      const y = 3.02 + band * 2.85 + 0.52 * Math.sin(i * 2.6 + 0.8 * band);
      flake(k, a, radius(y) + 0.25, y, 0.66 - 0.046 * band);
    }
  }
  crown(k);
}
