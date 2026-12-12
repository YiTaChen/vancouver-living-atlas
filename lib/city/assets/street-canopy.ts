import {
  type P,
  type Finish,
  paint,
  trim,
  glass,
  frontGlass,
  metal,
  satin,
  cream,
  mix,
  steps,
} from './street-panels';
import type { Coachwork } from './street-shell';

const lacquer: Finish = [0x10141a, 0.17, 0.34];
const seal: Finish = [0x091016, 0.51, 0.04];
const up = [0, 1, 0];
const ends = [-1, 1];
const arch = (t: number) => 4 * t * (1 - t);

/** The side windows, roof, pillars and screens share a curved perimeter.
 * Cross-car bow and progressive rake keep a smooth silhouette in profile. */
export function canopy(body: Coachwork) {
  const { p, spec, full, mid, tall, fast, shape } = body;
  const {
    id,
    cabin: [rear, back, front, nose],
    height: h,
    belt,
  } = spec;
  const contrast = id === 'camper' || id === 'hatch';
  const twoDoor = fast || id === 'pickup';
  const pillar = contrast ? cream : paint;
  const roof = contrast
    ? cream
    : id === 'coupe' || id === 'sport' || id === 'rally'
      ? lacquer
      : paint;
  const surround =
    id === 'sedan' || id === 'muscle' || id === 'camper' || id === 'wagon'
      ? metal
      : trim;
  const base = (t: number) => mix(rear, nose, t);
  const line = (t: number) => mix(back, front, t);
  const shoulder = (t: number) => {
    const z = base(t);
    return body.deck(tall ? 0.969 : fast ? 0.899 : 0.932, z);
  };
  const inset = shape[4];
  const endRise = tall ? 0.034 : fast ? 0.046 : 0.062;
  const crown = tall ? 0.05 : fast ? 0.041 : 0.055;
  const topSide = (t: number): P => [
    body.w - inset - 0.046 + (tall ? 0.014 : 0.038) * arch(t),
    h -
      crown -
      endRise *
        (1 - arch(t)) ** (tall ? 1.8 : 1.32) *
        (id === 'coupe' ? 1.37 - 0.68 * t : 1),
    line(t),
  ];
  const sidePoint = (sign: number, t: number, v: number, d = 0): P => {
    const [bx, by, bz] = shoulder(t);
    const [tx, ty, tz] = topSide(t);
    const sweep = (tall ? 0.089 : fast ? 0.175 : 0.266) * v * (1 - v);
    const x = mix(bx, tx, v) + (0.024 + (tall ? 0.001 : 0.006)) * arch(v);
    const kick =
      (1 - t) ** 3 *
      (id === 'sport' ? 0.092 : id === 'coupe' || id === 'hatch' ? 0.052 : 0);
    const y = mix(by - 0.023, ty, v + sweep) + kick * arch(v) * 0.27;
    return [sign * (x + d), y, mix(bz, tz, v - sweep * 0.53)];
  };
  const roofPoint = (x: number, t: number, d = 0): P => {
    const [w, y, z] = topSide(t);
    const edge = 1 - x * x;
    return [
      x * w,
      y + crown * (0.54 * edge + 0.46 * (1 - x ** 10)) + d,
      z + edge * shape[5] * (2 * t - 1) * 0.52,
    ];
  };
  // Arc-length subdivision near the roof rails and the C pillar is tighter.
  const stations = full ? steps(20) : [0, 0.5, 1];
  const across = full ? steps(18, -1, 1) : steps(mid ? 2 : 4, -1, 1);
  const levels = full
    ? [0, 0.07, 0.18, 0.34, 0.56, 0.72, 0.846, 0.93, 1]
    : mid
      ? [0, 1]
      : [0, 0.65, 1];
  p.patch(roof, across, stations, (x, t) => roofPoint(x, t), up);
  if (full && ['sedan', 'coupe', 'hatch', 'wagon', 'taxi'].includes(id)) {
    for (const [f, w, a, b, d] of [
      [seal, 0.818, 0.087, 0.91, 0.002],
      [glass, 0.785, 0.102, 0.9, 0.004],
    ] as const)
      p.patch(
        f,
        steps(12, -w, w),
        steps(9, a, b),
        (x, t) => roofPoint(x, t, d),
        up,
        (_, t) => 0.77 + t * 0.23,
      );
    if (id !== 'coupe')
      p.patch(
        lacquer,
        steps(10, -0.81, 0.81),
        [0.407, 0.448],
        (x, t) => roofPoint(x, t, 0.006),
        up,
      );
  }
  if (full && id === 'muscle')
    for (const side of ends)
      p.patch(
        cream,
        steps(5, 0.055, 0.415),
        stations,
        (x, t) => roofPoint(x * side, t, 0.002),
        up,
      );

  for (const sign of ends) {
    const t = sign === 1 ? 1 : 0;
    const endAxis = [0, 0, sign];
    const screen = (u: number, v: number, d = 0): P => {
      const [w, y, z] = sidePoint(1, t, v);
      const [, , edge] = roofPoint(u, t);
      const lift = crown * (0.54 * (1 - u * u) + 0.46 * (1 - u ** 10));
      return [
        u * w,
        y + lift * v + (1 - u * u) * (v - 1) * 0.017,
        z + mix((1 - u * u) * shape[5] * sign, edge - line(t), v) + sign * d,
      ];
    };
    const cargo = id === 'van' && sign < 0;
    const zone = (f: Finish, lo: number, hi: number, div: number[]) => {
      p.patch(
        f,
        div,
        steps(full ? 6 : 1, lo, hi),
        (x, v) => screen(x, v),
        endAxis,
        (_, v) => (f === glass || f === frontGlass ? 0.53 + 0.47 * v : 1),
      );
    };
    if (!full || cargo) {
      p.patch(
        cargo ? paint : sign > 0 ? frontGlass : glass,
        across,
        levels,
        (u, v) => screen(u, v),
        endAxis,
      );
      if (cargo && full) {
        p.patch(
          trim,
          [-0.006, 0.006],
          levels,
          (u, v) => screen(u, v, 0.007),
          endAxis,
        );
        for (const dir of ends) {
          p.patch(
            satin,
            [dir * 0.82, dir * 0.86],
            [0.14, 0.22],
            (u, v) => screen(u, v, 0.007),
            endAxis,
          );
          p.patch(
            trim,
            [dir * 0.82, dir * 0.86],
            [0.62, 0.7],
            (u, v) => screen(u, v, 0.007),
            endAxis,
          );
        }
      }
    } else {
      const margin = tall ? 0.105 : 0.048;
      const panel = steps(16, -0.927, 0.927);
      zone(pillar, 0, margin, panel);
      zone(seal, margin, margin + 0.024, panel);
      zone(sign > 0 ? frontGlass : glass, margin + 0.024, 0.948, panel);
      zone(seal, 0.948, 0.985, panel);
      zone(roof, 0.985, 1, panel);
      for (const side of ends) {
        zone(trim, 0, 1, [0.927 * side, 0.946 * side]);
        zone(pillar, 0, 1, [0.946 * side, 0.978 * side, side]);
      }
      if (sign < 0 && id !== 'pickup') {
        for (let i = 0; i < 9; i++) {
          const v = 0.18 + 0.079 * i;
          p.patch(
            [0x454845, 0.43, 0.3],
            steps(18, -0.86, 0.86),
            [v, v + 0.004],
            (u, q) => screen(u, q, 0.003),
            endAxis,
          );
        }
      }
      if (sign > 0)
        for (const side of ends) {
          const a = side < 0 ? -0.84 : 0.048;
          p.patch(
            trim,
            steps(9, 0, 1),
            [0, 0.026],
            (q, h) =>
              screen(a + 0.765 * q, margin + 0.016 + q * 0.062 + h, 0.007),
            endAxis,
          );
        }
    }
    // Cover the cowl underneath the curved base of each screen.
    if (full)
      p.patch(
        pillar,
        across,
        [0, 1],
        (u, k) => {
          const [x, y, z] = screen(u, 0);
          return [x, y - 0.085 * k, z];
        },
        endAxis,
      );

    const sideAxis = [sign, 0, 0];
    const lower = tall ? 0.073 : fast ? 0.04 : 0.044;
    const cutout = (t: number, v: number, d = 0) => sidePoint(sign, t, v, d);
    if (!full) {
      const cols = mid ? [0, 0.5, 1] : [0, 0.27, 0.55, 0.82, 1];
      p.patch(glass, cols, levels, (u, v) => cutout(u, v), sideAxis);
      const post = (a: number, b: number, f: Finish) =>
        p.patch(f, [a, b], [0, 1], (u, v) => cutout(u, v, 0.009), sideAxis);
      post(0, id === 'van' ? 0.66 : fast ? 0.2 : 0.077, pillar);
      post(0.952, 1, pillar);
      if (!twoDoor && id !== 'van') {
        const b = (body.doorPost - rear) / (nose - rear);
        post(b - 0.018, b + 0.018, trim);
      }
      if (!mid)
        p.box(
          roof,
          sign * (body.w + 0.051),
          belt + 0.115,
          nose - 0.245,
          0.169,
          0.105,
          0.143,
        );
      continue;
    }
    // Arched rear quarter glass. Use common stations for the black gasket,
    // polished trim and painted surrounds so daylight never leaks at corners.
    const fillet = (v: number) =>
      Math.max(0, 1 - (v - 0.05) * 6) ** 3 +
      0.84 * Math.max(0, 1 - (1 - v) * 5) ** 3;
    const left = (v: number) => {
      const bar =
        id === 'van'
          ? 0.673
          : id === 'pickup'
            ? 0.107
            : id === 'sport'
              ? 0.334
              : id === 'muscle'
                ? 0.229
                : fast
                  ? 0.206
                  : tall
                    ? 0.053
                    : 0.082;
      return (
        bar +
        (id === 'van' ? 0.058 : fast ? -0.11 : -0.002) * v +
        (id === 'van' ? 0.004 : 0.025) * fillet(v)
      );
    };
    const right = (v: number) => (tall ? 0.965 : 0.957) - 0.017 * fillet(v);
    const inside = (t: number, v: number, d = 0) =>
      cutout(mix(left(v), right(v), t), v, d);
    const band = (
      f: Finish,
      get: (t: number, v: number) => number,
      lo: number,
      hi: number,
      rows = 6,
      cols = 16,
    ) => {
      p.patch(
        f,
        steps(cols),
        steps(rows, lo, hi),
        (t, v) => cutout(get(t, v), v),
        sideAxis,
      );
    };
    const central = (t: number, v: number) => mix(left(v), right(v), t);
    const divisions = steps(16);
    const rows = steps(20);
    for (const side of ends) {
      const edge = side === -1 ? left : right;
      const line = (v: number) => edge(v) + side * 0.012;
      const post = (v: number) => edge(v) + side * 0.006;
      p.patch(
        pillar,
        steps(id === 'van' ? 14 : 5),
        rows,
        (u, v) => cutout(mix(line(v), side < 0 ? 0 : 1, u), v),
        sideAxis,
      );
      p.patch(
        surround,
        [0, 1],
        rows,
        (u, v) => cutout(mix(post(v), line(v), u), v),
        sideAxis,
      );
      p.patch(
        seal,
        [0, 1],
        rows,
        (u, v) => cutout(mix(edge(v), post(v), u), v),
        sideAxis,
      );
    }
    band(pillar, central, 0, lower, 2);
    band(surround, central, lower, lower + 0.027, 1);
    band(seal, central, lower + 0.027, lower + 0.049, 1);
    p.patch(
      glass,
      divisions,
      steps(18, lower + 0.049, 0.935),
      (u, v) => inside(u, v),
      sideAxis,
      (t, v) => 0.45 + 0.41 * v + 0.18 * t,
    );
    band(seal, central, 0.935, 0.966, 1);
    band(surround, central, 0.966, 0.988, 1);
    band(roof, central, 0.988, 1, 1);
    const post = (k: number, width: number, rake: number, material: Finish) => {
      p.patch(
        material,
        [-1, 0, 1],
        steps(13, lower + 0.031, 0.962),
        (u, v) =>
          inside(k + v * rake + width * u, v, 0.005 + 0.003 * (1 - u * u)),
        sideAxis,
      );
    };
    if (!twoDoor && id !== 'van') {
      // Place the pillar in metres. A fixed percentage of the opening
      // drifts away from the front door as the roof and sill taper.
      const doorPillar = (
        z: number,
        width: number,
        rake: number,
        material: Finish,
      ) =>
        p.patch(
          material,
          [-1, 0, 1],
          steps(13, lower + 0.031, 0.962),
          (u, v) => {
            const z0 = cutout(0, v)[2],
              z1 = cutout(1, v)[2];
            const target = z + u * width - rake * v;
            return cutout(
              (target - z0) / (z1 - z0),
              v,
              0.005 + 0.003 * (1 - u * u),
            );
          },
          sideAxis,
        );
      const rake = tall ? 0.044 : 0.078;
      doorPillar(body.doorPost, tall ? 0.057 : 0.048, rake, lacquer);
      doorPillar(body.doorPost, 0.0028, rake, satin);
      if (tall || id === 'wagon')
        doorPillar(
          id === 'camper' ? -1.36 : -1.27,
          0.064,
          -0.024,
          id === 'camper' ? cream : pillar,
        );
      else post(0.163, 0.008, -0.028, seal);
    } else if (id === 'coupe' || id === 'muscle')
      post(0.229, 0.014, -0.069, lacquer);
    if (id === 'van') {
      const marks: [Finish, number][] = [
        [[0xd56b29, 0.3, 0.17], 0.53],
        [[0x184265, 0.3, 0.25], 0.42],
        [[0x40657a, 0.32, 0.2], 0.345],
      ];
      for (const [f, v] of marks)
        p.patch(
          f,
          steps(12),
          [0, 0.048],
          (u, h) => cutout(0.115 + u * (v - 0.03) + h * 0.11, v + h, 0.009),
          sideAxis,
        );
      p.patch(
        trim,
        [0.151, 0.154],
        steps(14),
        (t, v) => cutout(t, v, 0.009),
        sideAxis,
      );
    }
    // Turn-signal mirrors on a swept stalk with a convex housing.
    const z = nose - (id === 'sport' ? 0.414 : tall ? 0.315 : 0.276);
    const y = body.height(z) + (tall ? 0.154 : fast ? 0.102 : 0.118);
    const x = body.w + 0.042;
    const w = Math.min(tall ? 0.113 : 0.101, 1.152 - x);
    const stalk = (t: number) =>
      steps(8, 0, Math.PI * 2)
        .slice(0, -1)
        .map((a): P => [
          sign * (x - 0.291 + 0.281 * t),
          y - 0.196 + 0.178 * t + 0.034 * Math.cos(a * sign),
          z + 0.077 * (1 - t) + 0.045 * Math.sin(a * sign),
        ]);
    p.box(
      trim,
      sign * (body.w - 0.064),
      y - 0.113,
      z + 0.051,
      0.154,
      0.056,
      0.113,
    );
    p.loft(trim, stalk(0), stalk(0.74));
    p.loft(trim, stalk(0.74), stalk(1));
    const ring = (a: number, r: number, q: number): P => [
      sign * (x + w * r * Math.cos(a)),
      y + (tall ? 0.084 : 0.061) * r * Math.sin(a),
      z + q - 0.024 * Math.cos(a) * r,
    ];
    const angles = steps(20, 0, Math.PI * 2);
    for (const [f, a, b, r, s] of [
      [seal, -0.077, -0.044, 0.886, 1],
      [fast ? lacquer : paint, -0.044, 0.026, 1, 0.939],
      [metal, 0.026, 0.034, 0.94, 0.91],
      [paint, 0.034, 0.09, 0.91, 0.13],
    ] as const) {
      const rings = steps(4).map((t) =>
        angles
          .slice(0, -1)
          .map((q) =>
            ring(q * sign, mix(r, s, t) + 0.035 * arch(t), mix(a, b, t)),
          ),
      );
      for (let i = 1; i < rings.length; i++) p.loft(f, rings[i - 1], rings[i]);
    }
    p.cap(
      satin,
      angles.slice(0, -1).map((t) => ring(-sign * t, 0.875, -0.078)),
    );
    p.cap(
      paint,
      angles.slice(0, -1).map((t) => ring(sign * t, 0.13, 0.09)),
    );
  }
}
