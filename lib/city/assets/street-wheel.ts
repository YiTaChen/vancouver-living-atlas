import * as THREE from 'three';
import type { StreetCarId, StreetCarSpec } from '../street-car-specs';

type Point = [x: number, y: number, z: number];
type Finish = readonly [color: number, roughness: number, metalness: number];
type Profile = readonly [width: number, radius: number];
type WheelStyle = {
  width: number;
  rim: number;
  spokes: number;
  face: Finish;
  accent: Finish;
};

const tread: Finish = [0x191b1e, 0.89, 0.005];
const rubber: Finish = [0x242629, 0.83, 0.005];
const groove: Finish = [0x0b0f13, 0.94, 0];
const iron: Finish = [0x41494c, 0.43, 0.46];
const brake: Finish = [0x858987, 0.35, 0.57];
const alloy: Finish = [0xc4cdd2, 0.24, 0.62];
const chrome: Finish = [0xeaf0f2, 0.17, 0.73];
const graphite: Finish = [0x414854, 0.28, 0.49];
const black: Finish = [0x191d23, 0.32, 0.34];
const bronze: Finish = [0xde9d48, 0.31, 0.54];
const ivory: Finish = [0xf9efd6, 0.6, 0.05];
const red: Finish = [0xed402c, 0.24, 0.25];
const styles: Record<StreetCarId, WheelStyle> = {
  hatch: {
    width: 0.214,
    rim: 0.687,
    spokes: 5,
    face: alloy,
    accent: [0x30d7cb, 0.26, 0.25],
  },
  coupe: { width: 0.242, rim: 0.766, spokes: 7, face: alloy, accent: graphite },
  wagon: { width: 0.228, rim: 0.689, spokes: 5, face: alloy, accent: iron },
  pickup: { width: 0.248, rim: 0.549, spokes: 6, face: black, accent: alloy },
  van: { width: 0.224, rim: 0.596, spokes: 12, face: alloy, accent: iron },
  sport: {
    width: 0.254,
    rim: 0.792,
    spokes: 5,
    face: graphite,
    accent: chrome,
  },
  rally: { width: 0.236, rim: 0.661, spokes: 12, face: bronze, accent: ivory },
  suv: { width: 0.248, rim: 0.565, spokes: 8, face: graphite, accent: bronze },
  taxi: { width: 0.222, rim: 0.673, spokes: 7, face: alloy, accent: iron },
  muscle: { width: 0.242, rim: 0.642, spokes: 5, face: chrome, accent: red },
  camper: { width: 0.218, rim: 0.595, spokes: 10, face: ivory, accent: chrome },
  sedan: {
    width: 0.232,
    rim: 0.741,
    spokes: 10,
    face: chrome,
    accent: graphite,
  },
  patrol: { width: 0.243, rim: 0.681, spokes: 9, face: black, accent: chrome },
};

const tau = 2 * Math.PI;
const polar = (x: number, r: number, a: number): Point => [
  x,
  r * Math.cos(a),
  r * Math.sin(a),
];

/** One indexed mesh per design. The axis is X and the origin is the axle.
 * Bands are wound from the centre tread towards the hub, sharing the vertices
 * around a whole turn for continuous normals, but breaking at machined edges. */
class Wheel {
  private readonly positions: number[] = [];
  private readonly colors: number[] = [];
  private readonly finish: number[] = [];
  private readonly indices: number[] = [];
  private readonly tint = new THREE.Color();
  side = 1;
  private vertex(p: Point, f: Finish) {
    this.tint.setHex(f[0]);
    this.colors.push(this.tint.r, this.tint.g, this.tint.b);
    this.finish.push(0, f[1], f[2]);
    this.positions.push(this.side * p[0], p[1], p[2]);
    return this.positions.length / 3 - 1;
  }
  private tri(a: number, b: number, c: number) {
    if (this.side === 1) this.indices.push(a, b, c);
    else this.indices.push(a, c, b);
  }
  triangle(f: Finish, a: Point, b: Point, c: Point) {
    this.tri(this.vertex(a, f), this.vertex(b, f), this.vertex(c, f));
  }
  quad(f: Finish, a: Point, b: Point, c: Point, d: Point) {
    const i = this.vertex(a, f);
    this.vertex(b, f);
    this.vertex(c, f);
    this.vertex(d, f);
    this.tri(i, i + 1, i + 2);
    this.tri(i, i + 2, i + 3);
  }
  band(f: Finish, a: Profile, b: Profile, n = 40) {
    const first = this.positions.length / 3;
    for (let i = 0; i < n; i++) {
      const t = (tau * i) / n;
      this.vertex(polar(...a, t), f);
      this.vertex(polar(...b, t), f);
      const j = first + i * 2,
        k = first + ((i + 1) % n) * 2;
      this.tri(j, k, k + 1);
      this.tri(j, k + 1, j + 1);
    }
  }
  disc(f: Finish, x: number, r: number, n: number, y = 0, z = 0) {
    const offset = this.positions.length / 3;
    for (let j = 0; j < n; j++) {
      const p = polar(x, r, (tau * j) / n);
      p[1] += y;
      p[2] += z;
      this.vertex(p, f);
      if (j > 1) this.tri(offset, offset + j - 1, offset + j);
    }
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(this.positions, 3),
    );
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    g.setAttribute(
      'fleetFinish',
      new THREE.Float32BufferAttribute(this.finish, 3),
    );
    g.setIndex(this.indices);
    g.computeVertexNormals();
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }
}

/** Two drainage grooves, a soft shoulder and a raised sidewall. Shoulder blocks
 * occupy the groove-free outer tread. Their tips never exceed the roll radius. */
function tyre(w: Wheel, id: StreetCarId, r: number, x: number, lip: number) {
  const trail = id === 'pickup' || id === 'suv';
  const face = lip + (r - lip) * 0.44;
  const inset =
    face - (id === 'camper' ? 0.121 : id === 'muscle' ? 0.018 : 0.031) * r;
  w.band(groove, [0.32 * x, r], [0.395 * x, r * 0.982]);
  w.band(tread, [0.395 * x, r * 0.982], [0.44 * x, r]);
  w.band(rubber, [0.44 * x, r], [0.73 * x, r]);
  w.band(tread, [0.73 * x, r], [0.931 * x, 0.953 * r]);
  w.band(rubber, [0.931 * x, 0.953 * r], [x, 0.904 * r]);
  w.band(tread, [x, 0.904 * r], [0.995 * x, face]);
  w.band(
    id === 'camper' ? ivory : id === 'muscle' ? red : rubber,
    [0.995 * x, face],
    [0.991 * x, inset],
  );
  w.band(tread, [0.991 * x, inset], [0.955 * x, lip]);
  const count = trail ? 32 : 40;
  for (let i = 0; i < count; i++) {
    const step = tau / count,
      angle = i * step,
      offset = 0.34;
    if (trail) {
      // Alternate angular and squared lugs for two different all-terrain tyres.
      const stagger = (i % 2 ? 1 : -1) * (id === 'suv' ? 0.043 : 0.074);
      const a = polar(0.695 * x, r, angle);
      const b = polar(0.695 * x, r, angle + step * 0.66);
      const c = polar(0.936 * x, 0.977 * r, angle + step * (0.66 + offset));
      const d = polar(0.936 * x, 0.977 * r, angle + step * offset);
      const e = polar(
        1.021 * x,
        (0.849 + stagger) * r,
        angle + step * (0.66 + offset),
      );
      const f = polar(1.021 * x, (0.849 + stagger) * r, angle + step * offset);
      w.quad(rubber, a, b, c, d);
      w.quad(rubber, d, c, e, f);
      for (const [p, q, dir] of [
        [a, d, -1],
        [b, c, 1],
      ] as const) {
        const base = polar(
          0.927 * x,
          0.946 * r,
          angle + step * (dir < 0 ? offset : 0.66 + offset),
        );
        const end = dir < 0 ? f : e;
        if (dir < 0) {
          w.triangle(groove, p, q, base);
          w.triangle(groove, base, q, end);
        } else {
          w.triangle(groove, base, q, p);
          w.triangle(groove, end, q, base);
        }
      }
    } else {
      // Short diagonal sipes on the bevel, clear of the exact contact circle.
      w.quad(
        groove,
        polar(0.736 * x, 0.9998 * r, angle),
        polar(0.736 * x, 0.9998 * r, angle + 0.013),
        polar(0.925 * x, 0.956 * r, angle + 0.048),
        polar(0.925 * x, 0.956 * r, angle + 0.035),
      );
    }
  }
}

/** Cross-drilled rotor. Each sector is an annular patch with a real opening.
 * The darker carrier directly behind it remains visible through the cutouts. */
function rotor(w: Wheel, x: number, r: number, drilled: boolean) {
  const n = 32;
  w.disc(groove, x * 0.33, r * 0.974, 40);
  w.band(iron, [0.45 * x, 0.812 * r], [0.52 * x, 0.779 * r], n);
  w.band(
    brake,
    [0.52 * x, 0.779 * r],
    [0.52 * x, drilled ? 0.747 * r : 0.45 * r],
    n,
  );
  if (drilled) {
    const step = tau / (n / 2);
    for (let k = 0; k < n / 2; k++) {
      const a = k * step,
        b = a + step * 0.5,
        c = a + step;
      const mid = (k % 2 === 0 ? 0.687 : 0.596) * r;
      const at = (radius: number, angle: number) =>
        polar(0.52 * x, radius, angle);
      const outer = [
        at(0.747 * r, b),
        at(0.747 * r, c),
        at(mid, c),
        at(0.45 * r, c),
        at(0.45 * r, b),
        at(0.45 * r, a),
        at(mid, a),
        at(0.747 * r, a),
      ];
      const hole = outer.map((_, i) =>
        at(
          mid + 0.022 * r * Math.cos((i * tau) / 8),
          b + 0.034 * Math.sin((i * tau) / 8),
        ),
      );
      for (let i = 0; i < 8; i++) {
        const j = (i + 1) % 8;
        w.quad(brake, outer[i], outer[j], hole[j], hole[i]);
      }
    }
  }
  w.band(iron, [0.52 * x, 0.45 * r], [0.61 * x, 0.402 * r], n);
  w.disc(graphite, 0.61 * x, 0.402 * r, n);
}

/** A cast spoke with a recessed back, bevels and a machined central facet.
 * Centre angles and widths can differ independently at either end. */
function spoke(
  w: Wheel,
  f: Finish,
  edge: Finish,
  base: Profile,
  tip: Profile,
  angle: number,
  sweep: number,
  halfRoot: number,
  halfTip: number,
) {
  const section = ([x, r]: Profile, a: number, h: number) => [
    polar(x - 0.022, r, a - h),
    polar(x - 0.005, r, a - h),
    polar(x, r, a - h * 0.65),
    polar(x, r, a + h * 0.65),
    polar(x - 0.005, r, a + h),
    polar(x - 0.022, r, a + h),
  ];
  const inner = section(base, angle, halfRoot),
    outer = section(tip, angle + sweep, halfTip);
  for (let i = 0; i < 5; i++)
    w.quad(
      i === 2 ? f : i === 0 || i === 4 ? iron : edge,
      inner[i],
      outer[i],
      outer[i + 1],
      inner[i + 1],
    );
}

function centre(
  w: Wheel,
  style: WheelStyle,
  id: StreetCarId,
  x: number,
  r: number,
) {
  const commercial = id === 'van' || id === 'patrol' || id === 'camper';
  const hub = commercial ? 0.43 : 0.309;
  const surface = commercial ? chrome : style.face;
  w.band(iron, [0.63 * x, r * hub], [0.83 * x, r * hub], 24);
  w.band(surface, [0.83 * x, r * hub], [0.904 * x, r * (hub - 0.023)], 24);
  w.disc(surface, 0.904 * x, r * (hub - 0.023), 24);
  const count = id === 'pickup' || id === 'suv' || id === 'van' ? 6 : 5;
  for (let k = 0; k < count; k++) {
    const a = (tau * k) / count;
    const [, y, z] = polar(0, r * (hub - 0.079), a);
    w.disc(groove, 0.911 * x, r * 0.055, 8, y, z);
    w.disc(commercial ? iron : alloy, 0.93 * x, r * 0.033, 6, y, z);
  }
  const cap = id === 'camper' ? 0.226 : 0.142;
  w.band(chrome, [0.911 * x, r * cap], [0.954 * x, r * (cap - 0.019)], 16);
  w.disc(commercial ? graphite : black, 0.954 * x, r * (cap - 0.019), 16);
  const brand =
    id === 'sport' || id === 'patrol' || id === 'rally' ? red : style.accent;
  for (const d of [-0.042, 0.017]) {
    const p = (dy: number, dz: number): Point => [
      0.968 * x,
      dy * r,
      (d + dz) * r,
    ];
    w.quad(
      brand,
      p(-0.054, -0.012),
      p(0.054, 0.023),
      p(0.054, 0.055),
      p(-0.054, 0.02),
    );
  }
}

function rim(
  w: Wheel,
  id: StreetCarId,
  style: WheelStyle,
  x: number,
  r: number,
) {
  const { face, accent, spokes } = style;
  const deep = id === 'muscle' || id === 'camper';
  const trail = id === 'suv' || id === 'pickup';
  const polished = trail ? face : id === 'rally' ? bronze : chrome;
  const innerX = (deep ? 0.765 : 0.875) * x;
  const root: Profile = [0.849 * x, 0.274 * r],
    end: Profile = [innerX, 0.915 * r];
  w.band(polished, [0.955 * x, r], [0.99 * x, 0.966 * r]);
  w.band(trail ? accent : face, [0.99 * x, 0.966 * r], [0.99 * x, 0.926 * r]);
  w.band(polished, [0.99 * x, 0.926 * r], [innerX, 0.889 * r]);
  w.band(iron, [innerX, 0.889 * r], [0.33 * x, 0.903 * r]);
  rotor(w, x, r, id === 'sport' || id === 'coupe' || id === 'rally');
  for (let k = 0; k < spokes; k++) {
    const a = (tau * k) / spokes;
    switch (id) {
      case 'sport':
      case 'wagon': {
        const fork = id === 'sport' ? 0.198 : 0.137;
        const join: Profile = [
          0.92 * x,
          id === 'sport' ? 0.536 * r : 0.423 * r,
        ];
        spoke(w, face, accent, root, join, a, 0, 0.19, 0.105);
        for (const side of [-1, 1])
          spoke(
            w,
            face,
            accent,
            join,
            end,
            a + side * 0.043,
            side * fork,
            0.064,
            0.051,
          );
        break;
      }
      case 'hatch':
        spoke(w, face, black, root, end, a, 0.329, 0.499, 0.264);
        spoke(
          w,
          accent,
          graphite,
          [0.854 * x, 0.291 * r],
          [innerX + 0.002, 0.9 * r],
          a - 0.437,
          0.458,
          0.05,
          0.049,
        );
        break;
      case 'rally':
        spoke(w, face, face, root, end, a, 0.017, 0.165, 0.051);
        break;
      case 'muscle':
        spoke(w, graphite, chrome, root, end, a, 0, 0.341, 0.117);
        break;
      case 'coupe':
      case 'sedan':
        for (const side of [-1, 1])
          spoke(
            w,
            face,
            accent,
            root,
            end,
            a + side * 0.123,
            (id === 'coupe' ? 0.079 : 0) + side * 0.012,
            0.067,
            id === 'coupe' ? 0.042 : 0.034,
          );
        break;
      case 'suv':
      case 'pickup': {
        const thick = id === 'suv' ? 0.169 : 0.194;
        spoke(w, face, graphite, root, end, a, 0, 0.289, thick);
        for (const delta of [-1, 1]) {
          const [, y, z] = polar(0, 0.944 * r, a + delta * 0.165);
          w.disc(iron, 0.997 * x, 0.023 * r, 6, y, z);
        }
        break;
      }
      case 'van':
      case 'camper':
      case 'patrol':
        spoke(
          w,
          face,
          face,
          root,
          end,
          a,
          id === 'van' ? 0 : 0.052,
          2.96 / spokes,
          1.72 / spokes,
        );
        break;
      case 'taxi':
        spoke(w, face, chrome, root, end, a, -0.078, 0.302, 0.132);
        break;
    }
  }
  centre(w, style, id, x, r);
}

/** One player-owned geometry is shared by all four transforms. Each face is
 * finished independently so steering and wheel spin need no negative scale. */
export function buildStreetWheel({
  id,
  radius,
}: StreetCarSpec): THREE.BufferGeometry {
  const w = new Wheel(),
    style = styles[id],
    x = style.width / 2,
    lip = style.rim * radius;
  w.band(tread, [-0.32 * x, radius], [0.32 * x, radius]);
  for (const side of [1, -1]) {
    w.side = side;
    tyre(w, id, radius, x, lip);
    rim(w, id, style, x, lip);
  }
  return w.build();
}
