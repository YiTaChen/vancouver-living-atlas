import type { StreetCarId, StreetCarSpec } from '../street-car-specs';
import {
  type P,
  type Detail,
  type Panels,
  paint,
  rubber,
  trim,
  dark,
  mix,
  steps,
  ease,
  clamp,
} from './street-panels';

// Shoulder rise, front/rear plan-view corner sweep, waist, roof tumblehome,
// windscreen crown and rocker height. All distances are in metres.
const shaping: Record<
  StreetCarId,
  readonly [number, number, number, number, number, number, number]
> = {
  hatch: [0.036, 0.154, 0.146, 0.024, 0.147, 0.133, 0.156],
  coupe: [0.061, 0.193, 0.169, 0.043, 0.192, 0.158, 0.129],
  wagon: [0.042, 0.169, 0.092, 0.029, 0.132, 0.126, 0.174],
  pickup: [0.037, 0.124, 0.068, 0.015, 0.095, 0.093, 0.254],
  van: [0.017, 0.161, 0.063, 0.008, 0.06, 0.106, 0.202],
  sport: [0.102, 0.258, 0.177, 0.068, 0.233, 0.168, 0.109],
  rally: [0.058, 0.151, 0.122, 0.041, 0.133, 0.133, 0.177],
  suv: [0.025, 0.087, 0.062, 0.011, 0.075, 0.083, 0.269],
  taxi: [0.034, 0.167, 0.134, 0.026, 0.145, 0.126, 0.169],
  muscle: [0.06, 0.141, 0.11, 0.034, 0.163, 0.091, 0.149],
  camper: [0.023, 0.164, 0.118, 0.019, 0.081, 0.105, 0.193],
  sedan: [0.043, 0.181, 0.146, 0.024, 0.168, 0.152, 0.151],
  patrol: [0.041, 0.153, 0.132, 0.029, 0.141, 0.127, 0.179],
};
const gaussian = (x: number) => Math.exp(-x * x);
const up = [0, 1, 0];

/** Both LODs, exterior fixtures, shut lines and swept window surrounds sample
 * this same set of curves. The car points along +Z. Signed u spans the body. */
export class Coachwork {
  readonly shape;
  readonly tall: boolean;
  readonly wide: boolean;
  readonly fast: boolean;
  readonly w: number;
  readonly l: number;
  readonly cut: number;
  readonly floor: number;
  readonly full: boolean;
  readonly mid: boolean;
  constructor(
    readonly p: Panels,
    readonly spec: StreetCarSpec,
    readonly detail: Detail,
  ) {
    this.shape = shaping[spec.id];
    this.w = spec.width / 2;
    this.l = spec.length / 2;
    this.tall = ['van', 'camper', 'suv', 'pickup'].includes(spec.id);
    this.wide = ['suv', 'pickup', 'rally'].includes(spec.id);
    this.fast = ['sport', 'coupe', 'muscle'].includes(spec.id);
    this.cut = spec.radius + (this.wide ? 0.067 : this.fast ? 0.033 : 0.046);
    this.floor = this.shape[6];
    this.full = detail === 'player';
    this.mid = detail === 'mid';
  }
  /** Give each door and its window one shared longitudinal datum. */
  get doorPost() {
    const { id, cabin } = this.spec;
    const span =
      id === 'patrol'
        ? 1.219
        : id === 'hatch'
          ? 1.115
          : id === 'rally'
            ? 1.175
            : this.tall
              ? 1.23
              : 1.245;
    return cabin[3] - span;
  }
  private axleDistance(z: number) {
    return this.spec.axle + (z > 0 ? 1 : -1) * this.spec.axleOffset;
  }
  private corner(z: number) {
    // Start turning the bumper only beyond the wheel opening, including on
    // short overhangs. The arch itself stays centred over the contact patch.
    const radius = this.l - this.axleDistance(z) - this.cut;
    const t = clamp(1 - (this.l - Math.abs(z)) / radius);
    return t * t;
  }
  private bend(u: number, z: number, t = 1) {
    const k = u * u;
    const tip = this.shape[z > 0 ? 1 : 2];
    const radius = this.tall ? 0.037 : this.fast ? 0.084 : 0.065;
    const arc = tip * (0.335 * k + 0.665 * k ** 4);
    const roll = radius * (t ** 11 + 0.67 * (1 - t) ** 6);
    // Tuck the lower valance in towards the wheels. A shorter return in
    // front leaves a projecting chin, especially below the sport nose.
    const tuck =
      (z < 0 ? (this.tall ? 0.114 : 0.148) : this.fast ? 0.042 : 0.083) *
      (1 - t) ** 3;
    const rake = (this.fast ? 0.115 : this.tall ? 0.039 : 0.078) * t ** 4;
    // A deep sweep over a very short overhang can fold the panel back
    // through itself. Bound the longitudinal derivative and keep the
    // transition tangent to the flank at the end of the wheel arch.
    const room = this.l - this.axleDistance(z) - this.cut;
    const sweep =
      arc + tuck + rake + roll * (1 - 0.84 * k) - (1 - k) * radius * 0.38;
    const curve = Math.max(0, 1 - (this.l - Math.abs(z)) / room);
    const relief = room * 0.62;
    const depth =
      sweep < relief * 0.57
        ? sweep
        : relief * (1 - 0.43 * Math.exp((0.57 - sweep / relief) / 0.43));
    return z - Math.sign(z) * curve ** 1.36 * depth;
  }
  private sillLift(z: number, t: number) {
    const rise =
      z < 0 ? (this.fast ? 0.057 : 0.093) : this.fast ? 0.018 : 0.055;
    return rise * this.corner(z) * (1 - t) ** 3;
  }
  private swell(z: number) {
    const q = (Math.abs(z) - this.axleDistance(z)) / (this.fast ? 0.54 : 0.46);
    return gaussian(q);
  }
  height(z: number) {
    const { belt: h, id } = this.spec;
    const axle = this.axleDistance(z);
    const t = clamp((Math.abs(z) - axle + 0.27) / (this.l - axle + 0.27));
    const rise = this.shape[0] * this.swell(z) * (z < 0 ? 1 : 0.66);
    const tilt =
      (this.tall ? 0.016 : id === 'sport' ? 0.045 : 0.029) *
      Math.sin((Math.PI * z) / this.spec.length);
    return (
      h -
      tilt +
      rise * (1 - t * t) -
      t *
        t *
        (z < 0 ? 0.049 : id === 'sport' ? 0.113 : this.tall ? 0.065 : 0.078)
    );
  }
  edge(z: number) {
    return this.height(z) - (1 - this.corner(z)) * (this.tall ? 0.02 : 0.028);
  }
  private width(t: number, z: number) {
    const corner = this.corner(z);
    const flare = this.swell(z);
    const taper = this.shape[3] * (1 - flare);
    const hip =
      0.015 * gaussian((t - 0.802) / 0.119) -
      0.018 * gaussian((t - 0.58) / 0.208);
    const edge = 0.041 * t ** 12 + 0.056 * (1 - t) ** 4;
    const grade = this.tall ? 0.46 : this.fast ? 1 : 0.8;
    const outer = this.w + 0.006 + 0.008 * flare - taper;
    const skin = outer + (hip * grade - edge) * (1 - 0.36 * flare);
    const end =
      this.w * (this.fast ? 0.852 : this.tall ? 0.91 : 0.865) -
      0.048 * (1 - t) ** 5 -
      0.028 * t ** 9;
    return mix(skin, end, corner ** 1.64);
  }
  side(sign: number, z: number, y: number, d = 0): P {
    const t = clamp((y - this.floor) / (this.edge(z) - this.floor));
    return [
      sign * (this.width(t, z) + d),
      y + this.sillLift(z, t),
      this.bend(1, z, t),
    ];
  }
  deck(u: number, z: number, d = 0): P {
    const { id } = this.spec;
    const t = Math.abs(u),
      envelope = 1 - this.corner(z);
    const fender = this.shape[0] * this.swell(z);
    const nose = ease((z - 0.48) / (this.l - 0.64));
    const flank = gaussian((t - 0.8) / 0.17);
    const shoulder = this.edge(z);
    const cut = this.tall ? 0.015 : 0.031;
    const centre =
      0.023 * (1 - t * t) +
      cut * (1 - t ** 9) +
      fender * (-0.61 + 0.68 * flank) +
      nose *
        ((id === 'sport' ? -0.067 : id === 'coupe' ? -0.039 : 0) * (1 - t * t) +
          0.021 * gaussian((t - 0.53) / 0.107)) +
      (id === 'muscle' ? 0.031 : 0.012) * nose * gaussian(t / 0.58);
    return [
      u * this.width(1, z),
      shoulder + d + centre * envelope * (1 - t ** 18),
      this.bend(u, z),
    ];
  }
  face(end: number, u: number, y: number, d = 0): P {
    const t = clamp((y - this.floor) / (this.edge(this.l * end) - this.floor));
    // A shallow roll in the valance, tangent to the sides at the perimeter.
    const bevel =
      (0.018 * (1 - t) ** 6 + 0.012 * t ** 9) *
      (1 - u * u) *
      Math.sin(Math.PI * t);
    return [
      end * u * this.width(t, this.l * end),
      y + this.sillLift(this.l * end, t),
      this.bend(u, this.l * end, t) + end * (d - bevel),
    ];
  }
  private lip(z: number) {
    const r = this.spec.radius;
    const off = Math.abs(Math.abs(z - this.spec.axleOffset) - this.spec.axle);
    if (off > this.cut + 0.000001) return this.floor;
    return r + Math.sqrt(Math.max(0, this.cut * this.cut - off * off));
  }
  private stations() {
    const { axle } = this.spec;
    const { cut, l, full, mid } = this;
    const station = [-l];
    for (const end of [-1, 1]) {
      const c = this.spec.axleOffset + end * axle;
      if (full) {
        const a = station[station.length - 1];
        station.push(...steps(end < 0 ? 10 : 21, a, c - cut - 0.019).slice(1));
      } else if (!mid) station.push(c - cut - 0.022);
      if (mid) station.push(c - cut - 0.01, c, c + cut + 0.01);
      else
        for (const t of steps(full ? 18 : 4, 0, Math.PI))
          station.push(c - cut * Math.cos(t));
      if (!mid) station.push(c + cut + 0.019);
    }
    station.push(
      ...steps(full ? 10 : 1, station[station.length - 1], l).slice(1),
    );
    return station;
  }
  build() {
    const { p, spec, full, mid, floor, l } = this;
    const zs = this.stations();
    p.continuousSkin = full;
    const widths = full ? steps(28, -1, 1) : steps(mid ? 2 : 4, -1, 1);
    const heights = full
      ? [
          0, 0.043, 0.12, 0.22, 0.32, 0.46, 0.53, 0.595, 0.64, 0.714, 0.77,
          0.816, 0.887, 0.921, 0.946, 0.97, 0.982, 1,
        ]
      : mid
        ? [0, 0.77, 1]
        : [0, 0.67, 0.8, 1];
    for (const side of [-1, 1]) {
      const axis = [side, 0, 0];
      p.patch(
        paint,
        zs,
        heights,
        (z, t) => {
          const lower = this.lip(z),
            top = this.edge(z);
          const y = full
            ? Math.max(mix(floor, top, t), mix(lower, top, t * 0.31))
            : mix(lower, top, t);
          return this.side(side, z, y);
        },
        axis,
        (_, t) => 0.65 + 0.35 * ease(t * 2),
      );
      if (!full) continue;
      for (const end of [-1, 1]) {
        const c = spec.axleOffset + spec.axle * end;
        const ts = steps(32, 0, Math.PI);
        const section = (t: number, dist: number, d: number) => {
          const z = c - dist * Math.cos(t);
          return this.side(side, z, spec.radius + dist * Math.sin(t), d);
        };
        // Recessed, lined wheel wells, with a rolled return beside the tyre.
        p.patch(
          rubber,
          ts,
          [0, 1],
          (t, v) => section(t, this.cut, -0.31 * v),
          [0, -1, 0],
        );
        // The inner wall closes the well above and behind the tyre even
        // at full steering lock. The tyre and its rim stay independent.
        const inset = (t: number): P => [
          side * (this.w - 0.239),
          spec.radius + (this.cut + 0.011) * Math.sin(t),
          c - (this.cut + 0.011) * Math.cos(t),
        ];
        for (let k = 1; k < ts.length; k++) {
          const a = inset(ts[k - 1]),
            b = inset(ts[k]);
          p.quad(dark, a, b, [b[0], floor, b[2]], [a[0], floor, a[2]], axis);
        }
        // Continue the lining below hub height. At a low camera angle
        // the gap between the rolled fender and tyre exposes this return.
        for (const edge of [-1, 1]) {
          const z = c + edge * this.cut;
          p.patch(
            rubber,
            [0, 1],
            [0, 1],
            (t, v) =>
              this.side(
                side,
                z + edge * 0.019 * (1 - t),
                mix(floor, spec.radius, t),
                -0.31 * v,
              ),
            [0, 0, -edge],
          );
        }
        const lipWidth = this.wide ? 0.056 : this.tall ? 0.033 : 0.019;
        p.patch(
          this.wide ? trim : paint,
          ts,
          [0, 0.26, 0.76, 1],
          (t, a) =>
            section(
              t,
              this.cut - 0.002 + lipWidth * a,
              0.004 + 0.017 * Math.sin(a * Math.PI),
            ),
          axis,
        );
        p.patch(
          dark,
          ts,
          [0, 1],
          (t, a) => section(t, this.cut - 0.004 + a * 0.008, 0.006),
          axis,
        );
      }
      const limit = spec.axle - this.cut - 0.014;
      p.patch(
        this.fast ? trim : this.wide ? dark : paint,
        steps(10, spec.axleOffset - limit, spec.axleOffset + limit),
        [0, 0.12, 0.65, 0.9, 1],
        (z, t) =>
          this.side(
            side,
            z,
            floor + t * (this.wide ? 0.128 : 0.087),
            0.006 + 0.018 * Math.sin(t * Math.PI),
          ),
        axis,
        (_, t) => 0.45 + 0.45 * t,
      );
    }
    if (full && spec.id === 'pickup') {
      // A real cut-out for the cargo box, including a dropped corrugated bed.
      const back = -l + 0.162,
        front = spec.cabin[0] - 0.096,
        inner = 0.832;
      const q = steps(7, back, front);
      for (const [a, b] of [
        [-l, back],
        [front, l],
      ]) {
        p.patch(
          paint,
          widths,
          [a, ...zs.filter((z) => z > a && z < b), b],
          (u, z) => this.deck(u, z),
          up,
        );
      }
      for (const side of [-1, 1]) {
        p.patch(
          paint,
          steps(5, inner, 1),
          q,
          (u, z) => this.deck(side * u, z),
          up,
        );
        p.patch(
          trim,
          q,
          [0, 1],
          (z, v) => {
            const [x, y, k] = this.deck(side * inner, z);
            return [x, mix(0.694, y, v), k];
          },
          [-side, 0, 0],
        );
      }
      for (const end of [back, front]) {
        p.patch(
          trim,
          steps(10, -inner, inner),
          [0, 1],
          (u, t) => {
            const [x, y, z] = this.deck(u, end);
            return [x, mix(0.68, y, t), z];
          },
          [0, 0, end === back ? 1 : -1],
        );
      }
      p.box(dark, 0, 0.678, (back + front) / 2, 1.755, 0.05, front - back);
      for (let i = -7; i <= 7; i++)
        p.box(
          trim,
          i * 0.098,
          0.711,
          (back + front) / 2,
          0.045,
          0.023,
          front - back - 0.035,
        );
    } else {
      p.patch(paint, widths, zs, (u, z) => this.deck(u, z), up);
    }
    for (const end of [-1, 1]) {
      const high = this.edge(l * end);
      p.patch(
        paint,
        steps(full ? 28 : mid ? 4 : 6, -1, 1),
        full ? heights.map((t) => mix(floor, high, t)) : steps(2, floor, high),
        (u, y) => this.face(end, u, y),
        [0, 0, end],
        (_, y) => 0.64 + 0.36 * ease((y - floor) * 3.8),
      );
      // Lower valance return.
      if (full) {
        p.patch(
          trim,
          steps(22, -1, 1),
          [0, 1],
          (u, t) => this.face(end, u, floor - 0.009 * t, 0.008 - 0.184 * t),
          [0, -1, 0],
        );
      }
    }
    p.continuousSkin = false;
    if (full)
      p.box(
        dark,
        0,
        floor + 0.031,
        0,
        spec.width - 0.49,
        0.085,
        spec.length - 0.688,
      );
  }
}
