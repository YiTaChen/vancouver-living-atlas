import type { Coachwork } from './street-shell';
import {
  type P,
  type Finish,
  type Panels,
  paint,
  metal,
  satin,
  rubber,
  trim,
  dark,
  orange,
  gold,
  blue,
  cream,
  rear,
  mix,
  steps,
  clamp,
} from './street-panels';

const both = [-1, 1];
const shut: Finish = [0x141a1f, 0.52, 0.13];
const carbon: Finish = [0x14181c, 0.28, 0.42];
const stripe: Finish = [0xe5e1ce, 0.27, 0.25];
const chrome: Finish = [0xc2cbd0, 0.22, 0.73];
const up = [0, 1, 0];

/** Wrap liveries and thin panel gaps along the stamped outer skin. */
function doors(body: Coachwork, side: number) {
  const { spec, p, tall, fast, floor, cut, full, mid } = body;
  const {
    id,
    axle,
    belt: h,
    cabin: [rearBase, , , front],
  } = spec;
  const limit = axle - cut - 0.027;
  const behind = spec.axleOffset - limit,
    ahead = spec.axleOffset + limit;
  const axis = [side, 0, 0];
  const rail = (
    f: Finish,
    a: number,
    b: number,
    y: number,
    dy: number,
    slope = 0,
    d = 0.006,
    div = full ? 22 : 1,
  ) => {
    p.patch(
      f,
      steps(div),
      [0, 1],
      (u, v) => {
        const z = mix(a, b, u);
        return body.side(side, z, y + dy * v + u * slope, d);
      },
      axis,
    );
  };
  // The rear door sits partly above the wheel, whereas a two-door's
  // trailing edge meets the rear quarter window or the side air intake.
  const from =
    id === 'sport'
      ? -0.76
      : id === 'coupe'
        ? -0.72
        : id === 'muscle'
          ? -0.785
          : id === 'pickup'
            ? rearBase + 0.155
            : id === 'van' || id === 'camper'
              ? -1.457
              : id === 'wagon' || id === 'suv'
                ? -1.327
                : id === 'hatch' || id === 'rally'
                  ? -1.126
                  : -1.291;
  const to = Math.min(front - 0.071, ahead);
  const split = body.doorPost;
  const sills =
    id === 'pickup' || id === 'suv'
      ? satin
      : fast || id === 'patrol'
        ? carbon
        : id === 'sedan' || id === 'wagon'
          ? chrome
          : trim;
  const y = floor + (tall ? 0.096 : 0.046);
  rail(sills, behind, ahead, y, tall ? 0.032 : 0.018);
  if (full) {
    if (tall) rail(trim, behind, ahead, y - 0.058, 0.056, 0, 0.012);
    const seam = (at: number, rake: number, handle: boolean) => {
      const a = Math.max(behind + 0.024, at + rake);
      const low = y + 0.048;
      const high = body.edge(at) - 0.004;
      const gap = 0.009;
      p.patch(
        shut,
        [-1, 1],
        steps(33),
        (u, q) => {
          const z =
            mix(a, at, at < behind ? q ** 3.2 : q) +
            0.021 * Math.sin(q * Math.PI) +
            0.038 * clamp((0.072 - q) / 0.072) ** 2;
          return body.side(side, z + u * gap * 0.5, mix(low, high, q), 0.004);
        },
        axis,
      );
      if (!handle) return;
      const z = at + (at < behind ? 0.231 : 0.149),
        hy = body.edge(z) - 0.116;
      const [x] = body.side(side, z, hy, 0.006);
      const color =
        id === 'sport' || id === 'coupe' || id === 'hatch'
          ? carbon
          : tall
            ? trim
            : metal;
      p.box(shut, x, hy, z, 0.019, 0.046, 0.188);
      p.box(color, x + side * 0.012, hy + 0.004, z, 0.025, 0.031, 0.159);
      if (!fast)
        p.box(
          satin,
          x + side * 0.027,
          hy + 0.004,
          z + 0.042,
          0.005,
          0.016,
          0.009,
        );
    };
    seam(from, id === 'sport' ? 0.23 : fast ? 0.075 : 0.088, true);
    seam(to, -0.054, false);
    if (!fast && id !== 'pickup') seam(split, 0.067, true);
    rail(
      shut,
      Math.max(behind + 0.04, from + (id === 'sport' ? 0.244 : 0.105)),
      to - 0.019,
      y + 0.044,
      0.008,
      0.001,
      0.008,
    );
    if (id === 'pickup') rail(trim, behind, rearBase - 0.035, h - 0.18, 0.036);
    if (id === 'sedan' || id === 'wagon' || id === 'coupe' || id === 'muscle') {
      rail(chrome, behind, ahead, h - 0.212, 0.012, -0.041, 0.006);
      if (id === 'coupe' || id === 'muscle') {
        for (let j = 0; j < 3; j++)
          rail(dark, to - 0.17, to - 0.016, h - 0.281 - j * 0.04, 0.018, 0.039);
      }
    }
    if (id === 'sport') {
      // Raked side intake and carbon strake in front of the rear haunch.
      const scoop = (
        f: Finish,
        q: number,
        a: number,
        b: number,
        dist: number,
      ) => {
        p.patch(
          f,
          steps(15, a, b),
          steps(7),
          (t, k) => {
            const z =
              mix(behind + 0.046, -0.352, t) +
              0.063 * k -
              0.025 * Math.sin(k * Math.PI);
            const span = 0.266 * (1 - t ** 1.75) * q + 0.017;
            const v = 0.443 - 0.16 * t + span * (k - 0.4);
            return body.side(side, z, v, dist + 0.014 * (1 - t) * (1 - t));
          },
          axis,
        );
      };
      scoop(carbon, 1.19, 0, 1, 0.009);
      scoop([0x060d13, 0.76, 0.03], 0.91, 0.034, 0.874, 0.013);
      for (let n = 0; n < 3; n++)
        rail(
          satin,
          behind + 0.107,
          behind + 0.284,
          0.4 + 0.049 * n,
          0.012,
          -0.032,
          0.034,
        );
      rail(trim, behind, ahead, 0.172, 0.041, 0.032, 0.024);
    }
    if (['rally', 'pickup', 'suv'].includes(id)) {
      for (const end of both) {
        for (let i = 0; i < 6; i++) {
          const theta = 0.27 + i * 0.516;
          const dist = cut + 0.034;
          const a = spec.axleOffset + end * axle + dist * Math.cos(theta),
            b = spec.radius + dist * Math.sin(theta);
          const [x, , z] = body.side(side, a, b, 0.025);
          p.box(satin, x, b, z, 0.009, 0.014, 0.014);
        }
      }
    }
  }
  switch (id) {
    case 'patrol': {
      p.patch(
        cream,
        steps(full ? 18 : 1, behind, ahead),
        steps(full ? 16 : 1, y + 0.065, h - 0.12),
        (z, v) => body.side(side, z, v, 0.009),
        axis,
      );
      rail(blue, behind, ahead, h - 0.474, 0.088, 0.072, 0.017);
      rail(gold, behind, ahead, h - 0.382, 0.016, 0.072, 0.017);
      if (full)
        for (let i = 0; i < 6; i++) {
          const a = 0.062 + i * 0.076;
          rail(trim, a, a + 0.048, h - 0.304, 0.116, 0, 0.018, 1);
        }
      break;
    }
    case 'taxi': {
      if (mid) rail(trim, behind, ahead, h - 0.214, 0.087);
      else
        for (let i = 0; i < 28; i++) {
          const dz = (2 * limit) / 28;
          rail(
            dark,
            behind + i * dz,
            behind + (i + 1) * dz,
            h - (i % 2 ? 0.176 : 0.236),
            0.06,
            0,
            0.013,
            1,
          );
        }
      break;
    }
    case 'camper':
      rail(cream, behind, ahead, h - 0.238, 0.118);
      rail(orange, behind, ahead, h - 0.282, 0.03);
      break;
    case 'van':
      rail([0x225679, 0.21, 0.28], behind, ahead, h - 0.24, 0.064);
      break;
    case 'hatch':
      rail(satin, behind, ahead, y + 0.032, 0.029, 0.021);
      break;
    case 'rally': {
      for (const [f, low, span] of [
        [gold, 0.31, 0.124],
        [cream, 0.269, 0.025],
      ] as const) {
        p.patch(
          f,
          steps(full ? 20 : 3),
          steps(full ? 5 : 1),
          (u, v) =>
            body.side(
              side,
              mix(behind, ahead, u),
              low + 0.42 * (1 - u) ** 2 + span * v,
              0.017,
            ),
          axis,
        );
      }
      if (full) {
        const center = 0.156;
        p.patch(
          cream,
          steps(8, center - 0.19, center + 0.19),
          steps(10, 0.451, 0.81),
          (z, v) => body.side(side, z, v, 0.024),
          axis,
        );
        // Competition number 17.
        const number = (z: number) => center + (z - center) * side;
        rail(dark, number(0.229), number(0.264), 0.516, 0.228, 0, 0.032, 1);
        rail(dark, number(0.047), number(0.175), 0.711, 0.033, 0, 0.032, 1);
        p.patch(
          dark,
          [0, 1],
          steps(7),
          (v, u) =>
            body.side(
              side,
              number(0.046 + 0.092 * u + 0.038 * v),
              0.723 - 0.207 * u,
              0.033,
            ),
          axis,
        );
      }
      break;
    }
  }
}

// Swept, lenticular roof accessories rather than stacked slabs.
function pod(
  p: Panels,
  f: Finish,
  z: number,
  length: number,
  width: number,
  base: number,
  height: number,
  full: boolean,
) {
  if (full) {
    const circle = steps(28, 0, Math.PI * 2);
    const contour = (a: number, t: number): P => {
      const r = 0.012 + 0.988 * Math.max(0, Math.sin(Math.PI * t)) ** 0.44;
      return [
        Math.cos(a) * r * width * (1.09 - 0.198 * t),
        base + height * (0.48 + 0.5 * r * Math.sin(a) + 0.13 * t ** 6),
        z + length * (t - 0.5),
      ];
    };
    const along = steps(28);
    for (let i = 0; i < 4; i++) {
      const a = (i + 0.5) * Math.PI * 0.5;
      p.patch(f, circle.slice(i * 7, i * 7 + 8), along, contour, [
        Math.cos(a),
        Math.sin(a),
        0,
      ]);
    }
    for (const i of [0, 1]) {
      const q = circle.slice(0, -1).map((a) => contour(a, i));
      p.cap(f, i ? q : q.reverse());
    }
    return;
  }
  const ring = (t: number) => {
    const r = 0.046 + 0.954 * Math.max(0, Math.sin(Math.PI * t)) ** 0.46;
    return steps(full ? 20 : 6, 0, Math.PI * 2)
      .slice(0, -1)
      .map((a): P => [
        Math.cos(a) * r * width * (1.07 - 0.143 * t),
        base + height * (0.48 + 0.5 * r * Math.sin(a)),
        z + length * (t - 0.5),
      ]);
  };
  let last = ring(0);
  p.cap(f, last.slice().reverse());
  for (const t of steps(full ? 15 : 4).slice(1)) {
    const next = ring(t);
    p.loft(f, last, next);
    last = next;
  }
  p.cap(f, last);
}

export function equipment(body: Coachwork) {
  const { p, spec, l, full, mid, fast } = body;
  const {
    id,
    height: t,
    belt: h,
    cabin: [rearBase, back, front, nose],
  } = spec;
  const roof = (back + front) / 2;
  for (const side of both) doors(body, side);
  const rack = () => {
    for (const side of both) {
      p.box(
        trim,
        side * 0.528,
        t - 0.035,
        roof,
        0.053,
        0.155,
        (front - back) * 0.904,
      );
      p.box(satin, 0, t + 0.056, roof + side * 0.547, 1.286, 0.053, 0.078);
    }
  };
  if (full) {
    const length = l - nose - 0.047;
    for (const side of both) {
      // Pressed hood edges, inset extractor fins and a continuous pinstripe.
      const strip = (
        f: Finish,
        from: number,
        to: number,
        a: number,
        b: number,
        d: number,
      ) => {
        p.patch(
          f,
          steps(4, from, to),
          steps(18, a, b),
          (u, q) => body.deck(side * (u - 0.088 * q), nose + q * length, d),
          up,
        );
      };
      strip(shut, 0.717, 0.728, 0.022, 0.991, 0.003);
      if (id === 'muscle') strip(stripe, 0.116, 0.39, 0.06, 0.992, 0.006);
      if (fast || id === 'rally') {
        strip(trim, 0.311, 0.52, 0.28, 0.65, 0.008);
        for (let j = 0; j < 4; j++)
          strip(
            satin,
            0.325,
            0.506,
            0.309 + j * 0.085,
            0.327 + j * 0.085,
            0.014,
          );
      }
    }
  }
  switch (id) {
    case 'hatch':
    case 'wagon':
    case 'suv': {
      if (id === 'hatch') {
        p.box(cream, 0, t - 0.056, back - 0.061, 1.315, 0.036, 0.216);
        break;
      }
      rack();
      if (id === 'wagon') {
        pod(p, carbon, roof, 2.063, 0.44, t + 0.057, 0.292, full);
        if (full)
          for (const end of both)
            p.box(trim, 0, t + 0.084, roof + end * 0.547, 0.641, 0.069, 0.119);
        if (full) p.box(satin, 0, t + 0.155, roof - 0.03, 0.794, 0.028, 1.75);
      } else {
        p.box(dark, 0, t + 0.095, roof, 1.227, 0.061, 1.578);
        if (full)
          for (let i = -3; i <= 3; i++)
            p.box(satin, i * 0.174, t + 0.139, roof, 0.037, 0.031, 1.52);
        const ring = (z: number, r: number) =>
          steps(full ? 40 : mid ? 8 : 12, 0, Math.PI * 2)
            .slice(0, -1)
            .map((a): P => [r * Math.cos(a), 1.041 + r * Math.sin(a), z]);
        const outer = ring(-l - 0.184, 0.369);
        p.loft(rubber, outer, ring(-l + 0.066, 0.369));
        p.cap(rubber, outer.reverse());
        p.cap(satin, ring(-l - 0.189, 0.229).reverse());
        p.cap(trim, ring(-l - 0.193, 0.204).reverse());
        if (full)
          for (let i = 0; i < 6; i++) {
            const a = (i * Math.PI) / 3;
            const vertex = (r: number, q: number): P => [
              r * Math.cos(q),
              1.041 + r * Math.sin(q),
              -l - 0.2,
            ];
            p.quad(
              satin,
              vertex(0.042, a - 0.29),
              vertex(0.218, a - 0.145),
              vertex(0.218, a + 0.145),
              vertex(0.042, a + 0.29),
              [0, 0, -1],
            );
          }
      }
      break;
    }
    case 'coupe':
      p.box(carbon, 0, h + 0.016, -l + 0.19, 1.468, 0.044, 0.141);
      break;
    case 'sport':
    case 'rally': {
      const z = id === 'sport' ? -l + 0.247 : back - 0.243;
      const top = id === 'sport' ? h + 0.153 : t + 0.008;
      for (const side of both) {
        if (id === 'rally') {
          // Tie the spoiler to the roof rail at the hatch, clear of the glass.
          p.box(
            carbon,
            side * 0.596,
            t - 0.056,
            back - 0.129,
            0.052,
            0.124,
            0.297,
          );
        } else {
          p.box(
            carbon,
            side * 0.54,
            (h + top) / 2,
            z,
            0.044,
            top - h + 0.033,
            0.098,
          );
        }
        p.box(carbon, side * 0.821, top, z, 0.022, 0.084, 0.198);
      }
      p.box(carbon, 0, top, z, 1.651, 0.031, 0.178);
      if (id === 'rally') {
        p.box(paint, 0, t + 0.032, -0.135, 0.457, 0.089, 0.301);
        p.box(dark, 0, t + 0.036, 0.018, 0.358, 0.064, 0.019);
      } else if (full) {
        for (let i = 0; i < 5; i++)
          p.box(
            carbon,
            0,
            h + 0.047,
            -l + 0.184 + 0.123 * i,
            1.038,
            0.028,
            0.071,
          );
      }
      break;
    }
    case 'pickup': {
      for (const side of both) {
        const z = -l + 0.16;
        p.box(
          trim,
          0.821 * side,
          h + 0.068,
          (z + rearBase) / 2,
          0.104,
          0.064,
          rearBase - z,
        );
        if (full)
          p.box(
            paint,
            0.821 * side,
            h,
            (z + rearBase) / 2,
            0.106,
            0.111,
            rearBase - z,
          );
      }
      p.box(trim, 0, h + 0.038, -l + 0.163, 1.712, 0.039, 0.081);
      if (!full)
        p.box(
          dark,
          0,
          h + 0.039,
          (rearBase - l + 0.16) * 0.5,
          1.586,
          0.027,
          l + rearBase - 0.16,
        );
      break;
    }
    case 'van':
      break;
    case 'taxi': {
      p.box(dark, 0, t + 0.01, roof, 0.626, 0.063, 0.254);
      p.box(cream, 0, t + 0.114, roof, 0.554, 0.172, 0.206);
      if (full)
        for (const end of both) {
          const glyphs = [
            '111010010010010',
            '010101111101101',
            '101101010101101',
            '111010010010111',
          ];
          for (const [n, g] of glyphs.entries())
            for (let i = 0; i < 15; i++) {
              if (g[i] !== '1') continue;
              const x = (n - 1.5) * 0.103 + ((i % 3) - 1) * 0.023,
                y = t + 0.169 - Math.floor(i / 3) * 0.024;
              const point = (u: number, v: number): P => [
                end * (x + u),
                y + v,
                roof + end * 0.106,
              ];
              p.face(
                dark,
                point(-0.012, -0.012),
                point(0.012, -0.012),
                point(0.012, 0.012),
                point(-0.012, 0.012),
              );
            }
        }
      break;
    }
    case 'muscle':
      p.box(paint, 0, h + 0.047, 1.325, 0.454, 0.102, 0.576);
      p.box(trim, 0, h + 0.063, 1.62, 0.402, 0.044, 0.013);
      break;
    case 'camper': {
      rack();
      p.box(cream, 0, t + 0.143, roof, 1.314, 0.181, 2.386);
      pod(p, orange, roof, 3.042, 0.282, t + 0.256, 0.084, full);
      for (const side of both)
        p.box(trim, 0, t + 0.328, roof + 0.687 * side, 0.598, 0.036, 0.051);
      break;
    }
    case 'patrol': {
      p.box(carbon, 0, t + 0.021, roof, 1.31, 0.048, 0.26);
      p.box(cream, 0, t + 0.089, roof, 0.301, 0.094, 0.223);
      for (const s of both)
        p.box(
          s === 1 ? blue : rear,
          s * 0.398,
          t + 0.089,
          roof,
          0.486,
          0.094,
          0.223,
        );
      break;
    }
  }
}
