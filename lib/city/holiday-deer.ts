import type { HolidayKit, V3 } from './holiday-kit';

const honey = 0xffc66e,
  white = 0xffeed0,
  red = 0xcd142d;
type Section = [
  x: number,
  y: number,
  height: number,
  depth: number,
  tilt?: number,
];

/** Illuminated wire sculpture. Cross-sections turn with the neck, allowing
 * the open ribs to carry a continuous line from the rump to the jaw. */
export function winterDeer(
  k: HolidayKit,
  x: number,
  y: number,
  z: number,
  scale: number,
  face: 1 | -1,
) {
  const p = (u: number, v: number, w = 0): V3 => [
    x + u * scale * face,
    y + v * scale,
    z + w * scale,
  ];
  const wire = (a: V3, b: V3, r = 0.012, c = white) =>
    k.rod(a, b, r * scale, c, true, 3);
  const pin = (a: V3, size = 0.128, col = white) =>
    k.light(a, col, size * scale, 0.23);
  function frame(sections: Section[]) {
    let prev: V3[] = [];
    for (const [u, v, r, d, tilt = 0] of sections) {
      const row: V3[] = [];
      for (let i = 0; i < 8; i++) {
        const alpha = (i * Math.PI) / 4,
          h = r * Math.cos(alpha);
        const a = p(
          u - h * Math.sin(tilt),
          v + h * Math.cos(tilt),
          d * Math.sin(alpha),
        );
        row.push(a);
        pin(a);
        if (i % 2 === 0 && prev.length) wire(prev[i], a, 0.016);
      }
      for (let i = 0; i < 8; i++) wire(row[i], row[(i + 1) % 8], 0.01, honey);
      prev = row;
    }
  }
  frame([
    [-1.08, 1.38, 0.12, 0.09],
    [-0.98, 1.36, 0.265, 0.19],
    [-0.82, 1.34, 0.362, 0.28],
    [-0.65, 1.34, 0.366, 0.289],
    [-0.46, 1.35, 0.32, 0.25],
    [-0.26, 1.35, 0.305, 0.25],
    [-0.06, 1.33, 0.33, 0.26],
    [0.14, 1.31, 0.387, 0.292],
    [0.32, 1.31, 0.416, 0.294],
    [0.46, 1.35, 0.391, 0.256, 0.31],
    [0.59, 1.47, 0.34, 0.245, 0.7],
    [0.68, 1.59, 0.273, 0.2, 1],
    [0.744, 1.735, 0.22, 0.17, 1.1],
    [0.817, 1.88, 0.186, 0.146, 1.07],
    [0.91, 2, 0.149, 0.139, 0.99],
    [1.017, 2.115, 0.167, 0.161, 0.57],
    [1.15, 2.133, 0.178, 0.15],
    [1.254, 2.106, 0.148, 0.12],
    [1.39, 2.05, 0.099, 0.087],
    [1.53, 2.02, 0.078, 0.078],
  ]);
  k.ball(p(1.554, 2.036), 0.066 * scale, red, true);
  pin(p(1.602, 2.05), 0.29, 0xff3624);

  // The hocks bend back, the front pasterns tilt forward. Offset alternate
  // hooves along the ground to keep four distinct legs in a side silhouette.
  for (const side of [-1, 1]) {
    const leg = (depth: number, profile: V3[]) => {
      let prev: V3[] = [];
      for (const [u, v, w] of profile) {
        const ring = [
          p(u + w, v, depth),
          p(u, v, depth + w * 0.67),
          p(u - w, v, depth),
          p(u, v, depth - w * 0.67),
        ];
        for (let i = 0; i < 4; i++) {
          wire(ring[i], ring[(i + 1) % 4], 0.01, honey);
          if (prev.length) wire(prev[i], ring[i], 0.013);
          pin(ring[i]);
        }
        prev = ring;
      }
      const [u] = profile[profile.length - 1];
      const hoof = (i: number, sole: boolean) => {
        const a = (i * Math.PI) / 3;
        return p(
          u + (sole ? 0.027 : 0) + Math.cos(a) * (sole ? 0.089 : 0.052),
          sole ? 0 : 0.084,
          depth + 0.052 * Math.sin(a),
        );
      };
      for (let i = 0; i < 6; i++)
        k.quad(
          hoof(i, true),
          hoof(i + 1, true),
          hoof(i + 1, false),
          hoof(i, false),
          honey,
          true,
        );
    };
    const step = 0.147 * side;
    leg(side * 0.155, [
      [-0.792, 1.39, 0.204],
      [-0.69 + step * 0.27, 1.056, 0.163],
      [-0.795 + step * 0.61, 0.792, 0.096],
      [-0.954 + step, 0.578, 0.058],
      [-0.923 + step, 0.222, 0.035],
      [-0.854 + step, 0.08, 0.058],
    ]);
    leg(side * 0.17, [
      [0.362, 1.384, 0.144],
      [0.355 - step * 0.41, 1, 0.092],
      [0.378 - step, 0.623, 0.057],
      [0.384 - step, 0.234, 0.036],
      [0.433 - step, 0.081, 0.05],
    ]);

    // Folded ears and offset, branching antler beams.
    const ear = p(0.956, 2.206, side * 0.095),
      tip = p(0.614, 2.353, side * 0.292);
    for (const bend of [-1, 1]) {
      const mid = p(0.781, 2.275 + bend * 0.068, side * 0.178);
      wire(ear, mid, 0.017);
      wire(mid, tip, 0.014);
      pin(mid);
    }
    wire(ear, tip, 0.012, honey);
    const eye = p(1.215, 2.179, side * 0.151);
    k.ball(eye, 0.034 * scale, 0x481d10);
    const antler = (u: number, v: number, w: number) =>
      p(
        u + (side < 0 ? 0.22 : 0) * (v - 2.21),
        side < 0 ? v - 0.065 * (v - 2.21) : v,
        side * w,
      );
    const branch = (path: V3[], radius: number) => {
      for (let i = 1; i < path.length; i++) {
        wire(
          path[i - 1],
          path[i],
          radius * (1 - (0.52 * i) / path.length),
          honey,
        );
        pin(path[i], 0.168);
      }
    };
    const root = antler(1.046, 2.25, 0.075),
      brow = antler(1.016, 2.492, 0.17),
      beam = antler(0.826, 2.693, 0.253),
      fork = antler(0.526, 2.784, 0.35),
      crown = antler(0.285, 2.946, 0.423);
    branch([root, brow, beam, fork, crown, antler(0.203, 3.134, 0.43)], 0.036);
    branch(
      [brow, antler(1.169, 2.65, 0.218), antler(1.24, 2.796, 0.256)],
      0.026,
    );
    branch(
      [beam, antler(0.82, 2.865, 0.316), antler(0.924, 3.061, 0.357)],
      0.026,
    );
    branch(
      [fork, antler(0.506, 3.01, 0.427), antler(0.593, 3.208, 0.456)],
      0.028,
    );
    branch(
      [crown, antler(0.063, 3.012, 0.468), antler(-0.034, 3.125, 0.493)],
      0.023,
    );
    const tail = p(-1.404, 1.734, side * 0.025);
    for (const h of [1.464, 1.649]) {
      const mid = p(-1.207, h, side * 0.074);
      wire(p(-0.97, 1.494, side * 0.107), mid);
      wire(mid, tail);
      pin(mid);
    }
    // Cabernet ribbon, two pleated loops and forked streamers.
    const bow = (u: number, v: number, d: number) =>
      p(0.76 + u, 1.745 + v, side * d);
    for (const s of [-1, 1]) {
      const a = bow(0.016 * s, 0.04, 0.236),
        b = bow(0.016 * s, -0.032, 0.236);
      const c = bow(0.181 * s, 0.103, 0.265),
        d = bow(0.194 * s, -0.065, 0.25);
      k.quad(a, b, d, c, red, true);
      k.quad(
        c,
        d,
        bow(0.23 * s, -0.035, 0.189),
        bow(0.225 * s, 0.083, 0.191),
        0xa30721,
        true,
      );
      const e = bow(0.185 * s, -0.275, 0.267),
        f = bow(0.136 * s, -0.219, 0.268);
      k.quad(b, bow(0.08 * s, -0.023, 0.238), e, f, red, true);
      k.tri(b, f, bow(0.081 * s, -0.278, 0.262), 0xf42539, true);
    }
    k.ball(bow(0, 0, 0.243), 0.057 * scale, red, true);
    k.ball(bow(0, -0.169, 0.246), 0.067 * scale, honey, true);
  }
  k.rod(p(0.72, 1.685), p(0.769, 1.772), 0.225 * scale, red, true, 10);
}
