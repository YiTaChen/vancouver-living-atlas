import * as THREE from 'three';
import type { CityEngine } from '../engine';
import { streetCar } from '../street-car-specs';
import { applyStreetFinish } from './street-car';
import {
  updateVehicleGrounding,
  disposeVehicleGrounding,
} from './vehicle-grounding';
import { buildStreetWheel } from './street-wheel';

import {
  Panels,
  type P as Point,
  type Finish as Coat,
  paint as cherry,
  mix,
  steps,
} from './street-panels';

const highlight: Coat = [0xb13d2d, 0.228, 0.34],
  shadow: Coat = [0x76231d, 0.25, 0.32],
  scarlet: Coat = [0xd7192d, 0.22, 0.37],
  ivory: Coat = [0xf2dfc2, 0.28, 0.21],
  glass: Coat = [0x244455, 0.13, 0.39],
  mirror: Coat = [0x7492a3, 0.1, 0.61],
  chrome: Coat = [0xe7e8e1, 0.19, 0.72],
  dark: Coat = [0x10141a, 0.53, 0.05],
  steel: Coat = [0x454b50, 0.27, 0.54],
  tail: Coat = [0xd21524, 0.18, 0.06],
  amber: Coat = [0xff921b, 0.21, 0.08],
  lens: Coat = [0xffecd0, 0.13, 0.08],
  white: Coat = [0xfffeec, 0.15, 0.14],
  enamel: Coat = [0x1d4359, 0.26, 0.23];
const tau = Math.PI * 2;

/** One draw for all trim, panels, glass and lamps. Positions are metres in the
 * original +Z-forward vehicle frame. Hard edges share no smoothing normals. */
class Coachwork {
  readonly skin = new Panels(0x9f3026, false);
  quad(f: Coat, a: Point, b: Point, c: Point, d: Point, reverse = false) {
    if (reverse) this.skin.face(f, d, c, b, a);
    else this.skin.face(f, a, b, c, d);
  }
  /** Smooth ellipsoids are built in four patches to keep winding explicit. */
  oval(f: Coat, center: Point, radii: Point, n = 6) {
    const [x, y, z] = center,
      [rx, ry, rz] = radii;
    for (const side of [-1, 1])
      for (const end of [-1, 1]) {
        this.skin.patch(
          f,
          steps(n, 0, Math.PI / 2),
          steps(n * 2, -1.559, 1.559),
          (u, v) => [
            x + side * rx * Math.sin(u) * Math.cos(v),
            y + ry * Math.sin(v),
            z + end * rz * Math.cos(u) * Math.cos(v),
          ],
          [side, 0, end],
        );
      }
  }
  box(f: Coat, center: Point, size: Point) {
    if (Math.min(...size) > 0.038) {
      this.skin.box(f, ...center, ...size);
      return;
    }
    const [x, y, z] = center,
      ax = size[0] / 2,
      ay = size[1] / 2,
      az = size[2] / 2;
    const ring = (q: number): Point[] => [
      [x - ax, y - ay, q],
      [x + ax, y - ay, q],
      [x + ax, y + ay, q],
      [x - ax, y + ay, q],
    ];
    const rear = ring(z - az),
      front = ring(z + az);
    this.quad(f, front[0], front[1], front[2], front[3]);
    this.quad(f, rear[3], rear[2], rear[1], rear[0]);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      this.quad(f, rear[i], rear[j], front[j], front[i]);
    }
  }
  beam(f: Coat, a: Point, b: Point, r: number) {
    const start = new THREE.Vector3(...a),
      end = new THREE.Vector3(...b);
    const dir = end.clone().sub(start).normalize();
    const across = new THREE.Vector3(
      Math.abs(dir.x) < 0.8 ? 1 : 0,
      Math.abs(dir.x) < 0.8 ? 0 : 1,
      0,
    )
      .cross(dir)
      .normalize()
      .multiplyScalar(r);
    const up = dir.clone().cross(across);
    const at = (origin: THREE.Vector3, t: number): Point =>
      origin
        .clone()
        .addScaledVector(across, Math.cos(t))
        .addScaledVector(up, Math.sin(t))
        .toArray();
    for (let i = 0; i < 6; i++) {
      const u = (tau * i) / 6,
        v = (tau * (i + 1)) / 6;
      this.quad(f, at(start, u), at(start, v), at(end, v), at(end, u));
    }
  }
  headlight(x: number, y: number) {
    const ring = (z: number, r: number, t: number): Point => [
      x + r * Math.cos(t),
      y + r * Math.sin(t),
      z,
    ];
    const layers = [
      [chrome, 2.289, 0.107, 2.346, 0.099],
      [steel, 2.346, 0.099, 2.352, 0.081],
      [lens, 2.352, 0.081, 2.36, 0.058],
      [white, 2.36, 0.058, 2.365, 0.004],
    ] as const;
    for (const [f, z, r, z2, r2] of layers)
      for (let i = 0; i < 20; i++) {
        const u = (tau * i) / 20,
          v = (tau * (i + 1)) / 20;
        this.quad(
          f,
          ring(z, r, u),
          ring(z, r, v),
          ring(z2, r2, v),
          ring(z2, r2, u),
        );
      }
  }
  finish(name: string, material: THREE.MeshStandardMaterial) {
    const g = this.skin.finish();
    const mesh = new THREE.Mesh(g, material);
    mesh.receiveShadow = true;
    mesh.name = name;
    return mesh;
  }
}

const axles = [-1.4, 1.35];
const corner = (z: number) => Math.max(0, (Math.abs(z) - 2.08) / 0.21);
const halfWidth = (z: number) =>
  0.964 -
  0.029 * (Math.abs(z) / 2.29) ** 4 -
  0.095 * (1 - Math.sqrt(Math.max(0, 1 - 0.98 * corner(z) ** 2)));
const deck = (z: number) =>
  0.941 - 0.043 * (Math.abs(z) / 2.29) ** 3 - 0.022 * corner(z) ** 4;

/** A two-tone four-door touring saloon. The flared wings follow the existing
 * axles, with actual openings and a recessed, dark wheel tub behind each tyre. */
function classicBody(p: Coachwork) {
  // Keep the rocker low and continuous past each wheel opening. The vertical
  // ends of the arch let it follow the tyre instead of a stretched ellipse.
  const sill = 0.194;
  const samples: [number, number][] = [];
  const endZ = [
    1.922, 2.021, 2.09, 2.135, 2.172, 2.206, 2.237, 2.263, 2.281, 2.29,
  ];
  for (const z of endZ.slice().reverse())
    samples.push([-z, sill + 0.047 * corner(z)]);
  for (const axle of axles) {
    const arch = 0.396;
    samples.push([axle - arch - 0.017, sill]);
    for (let i = 0; i <= 20; i++) {
      const t = (i * Math.PI) / 20;
      samples.push([axle - arch * Math.cos(t), 0.36 + arch * Math.sin(t)]);
    }
    samples.push([axle + arch + 0.017, sill]);
    if (axle < 0) samples.push([-0.8, sill], [0, sill], [0.8, sill]);
  }
  for (const z of endZ) samples.push([z, sill + 0.047 * corner(z)]);
  for (const side of [-1, 1]) {
    const section = ([z, arch]: [number, number]): Point[] => {
      const w = halfWidth(z),
        h = deck(z);
      const tuck = 0.042 * Math.max(0, (0.54 - arch) / (0.54 - sill));
      const at = (x: number, y: number): Point => [side * x, y, z];
      return [
        at(0.745, arch),
        at(w - tuck - 0.013, arch),
        at(w - tuck + 0.005, arch + 0.012),
        at(w - 0.002, mix(arch + 0.012, 0.774, 0.38)),
        at(w + 0.004, 0.774),
        at(w + 0.008, 0.785),
        at(w + 0.006, 0.796),
        at(w - 0.002, 0.807),
        at(w - 0.015, h - 0.047),
        at(w - 0.027, h - 0.025),
        at(w - 0.052, h - 0.007),
        at(w - 0.081, h + 0.001),
        at(w - 0.108, h + 0.004),
        at(0.686, h + 0.005),
        at(0.661, h + 0.001),
        at(0.629, h - 0.009),
        at(0.606, h - 0.012),
        at(0.513, h - 0.007),
        at(0.341, h),
        at(0, h + 0.005),
      ];
    };
    const sections = samples.map(section);
    const columns = sections.map((_, i) => i);
    for (const [f, from, to] of [
      [dark, 0, 1],
      [chrome, 1, 2],
      [cherry, 2, 5],
      [chrome, 5, 6],
      [cherry, 6, 13],
      [highlight, 13, 16],
      [cherry, 16, 19],
    ] as const)
      p.skin.patch(
        f,
        columns,
        steps(to - from, from, to),
        (i, j) => sections[i][j],
        [side, 1, 0],
      );
    p.box(dark, [side * 0.724, 0.485, 0], [0.043, 0.578, 4.5]);
    p.box(chrome, [side * 0.923, sill + 0.016, -0.025], [0.048, 0.032, 1.92]);
    // Rear door wraps around the wheel and meets the quarter light.
    for (const [foot, shoulder] of [
      [-0.936, -1.21],
      [-0.162, -0.162],
      [0.847, 0.905],
    ]) {
      p.skin.patch(
        shadow,
        [-0.004, 0.004],
        steps(12),
        (u, t) => {
          const z = mix(foot, shoulder, t ** 2) + u,
            y = mix(0.226, deck(z) - 0.008, t);
          const tuck = 0.033 * Math.max(0, (0.42 - y) / 0.194);
          const top = Math.max(0, (y - 0.848) / 0.085);
          return [
            side * (halfWidth(z) + 0.011 - tuck - top * top * 0.053),
            y,
            z,
          ];
        },
        [side, 0, 0],
      );
    }
    for (const z of [-0.874, -0.004]) {
      const x = side * (halfWidth(z) + 0.012);
      p.box(shadow, [x, 0.734, z], [0.018, 0.038, 0.156]);
      p.box(chrome, [x + side * 0.014, 0.742, z], [0.026, 0.019, 0.124]);
    }
  }
  for (const s of [-1, 1]) {
    // Wrap the steel bumper back around the wings instead of ending square.
    const span = steps(44, -1, 1);
    const band = (
      f: Coat,
      w: number,
      z: number,
      mid: number,
      h: number,
      bend: number,
    ) => {
      p.skin.patch(
        f,
        span,
        steps(8),
        (u, v) => [
          w * u,
          mid + h * (v - 0.5),
          s * (z - bend * Math.abs(u) ** 12 + 0.009 * Math.sin(v * Math.PI)),
        ],
        [0, 0, s],
      );
    };
    band(cherry, 0.852, 2.29, 0.557, 0.64, 0.006);
    band(chrome, 0.952, 2.358, 0.364, 0.091, 0.191);
    band(steel, 0.956, 2.363, 0.362, 0.019, 0.191);
    for (const side of [-1, 1])
      p.box(chrome, [side * 0.619, 0.38, s * 2.354], [0.048, 0.127, 0.079]);
    plate(p, s, 0.468, 2.357);
  }
  p.box(chrome, [0, 0.663, 2.307], [1.69, 0.297, 0.046]);
  p.box(dark, [0, 0.663, 2.323], [1.65, 0.259, 0.024]);
  for (let i = -8; i <= 8; i++)
    p.box(chrome, [i * 0.047, 0.663, 2.338], [0.013, 0.236, 0.021]);
  p.box(chrome, [0, 0.662, 2.354], [0.805, 0.024, 0.025]);
  p.box(enamel, [0, 0.667, 2.369], [0.105, 0.092, 0.016]);
  p.box(chrome, [0, 0.656, -2.304], [1.746, 0.235, 0.043]);
  p.box(shadow, [0, 0.656, -2.332], [1.69, 0.194, 0.015]);
  p.box(chrome, [0, 0.699, -2.354], [0.736, 0.02, 0.024]);
  for (const side of [-1, 1]) {
    p.headlight(0.499 * side, 0.663);
    p.headlight(0.712 * side, 0.663);
    p.box(amber, [0.756 * side, 0.465, 2.318], [0.226, 0.045, 0.064]);
    p.box(tail, [0.641 * side, 0.673, -2.35], [0.38, 0.131, 0.038]);
    p.box(lens, [0.498 * side, 0.673, -2.372], [0.074, 0.089, 0.014]);
    p.box(amber, [0.788 * side, 0.673, -2.372], [0.057, 0.097, 0.014]);
    p.box(chrome, [0.659 * side, 0.672, -2.376], [0.35, 0.008, 0.011]);
    p.box(steel, [side * 0.54, 0.214, -2.275], [0.159, 0.07, 0.152]);
    p.box(dark, [side * 0.54, 0.214, -2.354], [0.133, 0.051, 0.012]);
    p.beam(
      chrome,
      [side * 0.84, 0.972, 0.736],
      [side * 1.051, 1.05, 0.66],
      0.022,
    );
    p.oval(chrome, [side * 1.042, 1.072, 0.642], [0.091, 0.071, 0.061], 4);
    p.oval(mirror, [side * 1.042, 1.073, 0.594], [0.075, 0.056, 0.019], 4);
  }
  for (let i = 0; i < 10; i++) {
    const z = 1.14 + i * 0.11;
    p.beam(
      chrome,
      [0, deck(z) + 0.012, z],
      [0, deck(z + 0.11) + 0.012, z + 0.11],
      0.009,
    );
  }
  cabin(p);
}

function cabin(p: Coachwork) {
  // The windscreen, cant rails and quarter lights meet on a common curved
  // perimeter. Roll the corners tighter around the front and rear pillars.
  const rows = [
    0, 0.041, 0.067, 0.104, 0.159, 0.225, 0.35, 0.55, 0.72, 0.82, 0.887, 0.932,
    0.958, 0.977, 1,
  ];
  const arc = (u: number) => 4 * u * (1 - u);
  const edge = (s: number, u: number, v: number, d = 0): Point => {
    const a = mix(-1.528, 1.022, u),
      b = mix(-0.981, 0.434, u);
    return [
      s * (mix(0.855, 0.706, v) + 0.033 * arc(v) + 0.013 * arc(u) + d),
      mix(deck(a) - 0.018, 1.388 + 0.046 * arc(u), v + 0.088 * arc(v)),
      mix(a, b, v - 0.034 * arc(v)),
    ];
  };
  const roof = (u: number, t: number): Point => {
    const [width, y, z] = edge(1, t, 1);
    return [
      width * u,
      y + 0.034 * (1 - u * u) + 0.036 * (1 - u ** 12),
      z + (1 - u * u) * 0.071 * (2 * t - 1),
    ];
  };
  const across = steps(24, -1, 1),
    stations = steps(18);
  p.skin.patch(ivory, across, stations, roof, [0, 1, 0]);
  for (const sign of [-1, 1]) {
    const t = sign > 0 ? 1 : 0,
      axis = [0, 0, sign];
    const screen = (u: number, v: number, d = 0): Point => {
      const [x, y, z] = edge(1, t, v);
      const [, top] = roof(u, t);
      return [
        u * x,
        y + v * (top - edge(1, t, 1)[1]),
        z + sign * ((1 - u * u) * mix(0.115, 0.071, v) + d),
      ];
    };
    const panel = (f: Coat, u0: number, u1: number, v0: number, v1: number) => {
      p.skin.patch(
        f,
        steps(u1 - u0 > 0.2 ? 18 : 2, u0, u1),
        steps(v1 - v0 > 0.2 ? 8 : 1, v0, v1),
        (u, v) => screen(u, v),
        axis,
        (_, v) => (f === glass ? 0.6 + 0.4 * v : 1),
      );
    };
    for (const s of [-1, 1]) {
      panel(cherry, s * 0.959, s, 0, 1);
      panel(chrome, s * 0.941, s * 0.959, 0, 1);
      panel(dark, s * 0.924, s * 0.941, 0, 1);
    }
    for (const [f, start, end] of [
      [cherry, 0, 0.055],
      [chrome, 0.055, 0.079],
      [dark, 0.079, 0.1],
      [glass, 0.1, 0.918],
      [dark, 0.918, 0.941],
      [chrome, 0.941, 0.974],
      [ivory, 0.974, 1],
    ] as const)
      panel(f, -0.924, 0.924, start, end);
    if (sign > 0) {
      for (const side of [-1, 1])
        p.skin.patch(
          dark,
          steps(10),
          [0, 0.017],
          (q, v) =>
            screen(
              (side > 0 ? 0.075 : -0.823) + q * 0.728,
              0.104 + v + 0.057 * q,
              0.008,
            ),
          axis,
        );
    } else
      for (let i = 0; i < 7; i++)
        p.skin.patch(
          [0x495960, 0.33, 0.16],
          steps(12, -0.844, 0.844),
          [0.19 + i * 0.094, 0.194 + i * 0.094],
          (q, v) => screen(q, v, 0.002),
          axis,
        );
    const sideAxis = [sign, 0, 0];
    const opening = (v: number) => {
      const round = Math.max(0, 1 - Math.min(v, 1 - v) * 5.3) ** 2;
      return [
        0.115 - 0.029 * v + 0.062 * round,
        0.949 - 0.004 * v - 0.041 * round,
      ] as const;
    };
    const window = (u: number, v: number, d = 0) => {
      const [lo, hi] = opening(v);
      return edge(sign, mix(lo, hi, u), v, d);
    };
    for (const s of [-1, 1]) {
      const from = (v: number) => opening(v)[s < 0 ? 0 : 1];
      for (const [f, a, b] of [
        [dark, 0, 0.006],
        [chrome, 0.006, 0.014],
        [cherry, 0.014, 1],
      ] as const)
        p.skin.patch(
          f,
          steps(f === cherry ? 5 : 1),
          rows,
          (u, v) =>
            edge(
              sign,
              mix(
                from(v) + s * a,
                b === 1 ? (s < 0 ? 0 : 1) : from(v) + s * b,
                u,
              ),
              v,
            ),
          sideAxis,
        );
    }
    const windowRows = [
      0.067, 0.104, 0.159, 0.225, 0.35, 0.55, 0.72, 0.82, 0.887, 0.932,
    ];
    for (const [f, a, b] of [
      [cherry, 0, 0.041],
      [chrome, 0.041, 0.067],
      [dark, 0.067, 0.104],
      [glass, 0.104, 0.932],
      [dark, 0.932, 0.958],
      [chrome, 0.958, 0.977],
      [ivory, 0.977, 1],
    ] as const) {
      const divisions = f === glass ? windowRows.slice(1) : [a, b];
      p.skin.patch(
        f,
        stations,
        divisions,
        (u, v) => window(u, v),
        sideAxis,
        (_, v) => (f === glass ? 0.52 + 0.43 * v : 1),
      );
    }
    for (const [u, width, f] of [
      [0.129, 0.004, chrome],
      [0.502, 0.016, cherry],
      [0.484, 0.003, chrome],
      [0.928, 0.006, chrome],
    ] as const)
      p.skin.patch(
        f,
        [-1, 0, 1],
        windowRows,
        (k, v) =>
          window(u - 0.024 * v + k * width, v, 0.005 + (1 - k * k) * 0.004),
        sideAxis,
      );
    p.skin.patch(
      chrome,
      stations,
      [0.975, 0.998],
      (u, v) => edge(sign, u, v, 0.005),
      sideAxis,
    );
  }
}

/** Six small stamped numerals, shared by the two touring saloon plates. */
function plate(p: Coachwork, s: number, y: number, z: number) {
  p.box(dark, [0, y, s * (z - 0.024)], [0.39, 0.145, 0.05]);
  p.box(ivory, [0, y, s * (z + 0.003)], [0.356, 0.121, 0.01]);
  p.box(enamel, [0, y + 0.045, s * (z + 0.009)], [0.334, 0.014, 0.004]);
  const digits =
    s > 0 ? [119, 95, 63, 109, 111, 7] : [7, 111, 109, 63, 95, 119];
  digits.forEach((mask, i) => {
    const x = (i - 2.5) * 0.049;
    const stroke = (u: number, v: number, w: number, h: number) => {
      const at = (a: number, b: number): Point => [
        x + u + a,
        y - 0.009 + v + b,
        s * (z + 0.011),
      ];
      p.quad(enamel, at(-w, -h), at(w, -h), at(w, h), at(-w, h), s < 0);
    };
    for (const [bit, v] of [
      [1, 0.031],
      [64, 0],
      [8, -0.031],
    ])
      if (mask & bit) stroke(0, v, 0.015, 0.004);
    for (const [bit, u, v] of [
      [2, 1, 1],
      [4, 1, -1],
      [16, -1, -1],
      [32, -1, 1],
    ])
      if (mask & bit) stroke(u * 0.013 * s, v * 0.016, 0.004, 0.015);
  });
}

/** The original open car has 25 cm of daylight under the sill, a gap
 * above the tyres and no return from the lower intake to the floor.
 * Close those surfaces in the existing trim batch, preserving all pivots. */
function roadsterLowerBody(p: Coachwork) {
  const span = steps(30, -1, 1);
  const outside = [0, 0.09, 0.28, 0.72, 0.95, 1];
  for (const side of [-1, 1]) {
    const axis = [side, 0, 0];
    for (const axle of [-1.4, 1.38]) {
      const angles = steps(28, 0, Math.PI);
      const lip = (a: number, t: number, inset = 0): Point => {
        const radius = 0.39 + 0.064 * t;
        const dz = -Math.cos(a);
        const slope = dz * Math.sign(axle);
        const crown = axle > 0 ? 0.96 : 0.97;
        const x = crown - (slope > 0 ? 0.023 : 0.061) * slope ** 2;
        return [
          side *
            (x +
              0.006 +
              0.011 * Math.sin(Math.PI * t) -
              0.061 * t ** 3 -
              inset),
          0.36 + radius * Math.sin(a),
          axle + radius * dz,
        ];
      };
      p.skin.patch(scarlet, angles, outside, lip, axis);
      p.skin.patch(
        dark,
        angles,
        [0, 1],
        (a, v) => lip(a, 0, 0.167 * v),
        [0, -1, 0],
      );
    }
    // Concave door sill, with a narrow dark return on the underside.
    const rocker = (u: number, v: number): Point => [
      side * (0.894 + 0.019 * u * u - 0.035 * (1 - v) ** 4 - 0.05 * v ** 4),
      0.159 + 0.183 * v + 0.023 * u ** 4,
      0.946 * u - 0.01,
    ];
    p.skin.patch(scarlet, span, outside, rocker, axis);
    p.skin.patch(
      dark,
      span,
      [0, 1],
      (u, v) => {
        const [x, y, z] = rocker(u, 0);
        return [x + side * (0.028 - 0.032 * v), y - 0.022 * (1 - v), z];
      },
      axis,
    );
    p.skin.patch(
      dark,
      span,
      [0, 1],
      (u, v) => {
        const [x, y, z] = rocker(u, 0);
        return [x + side * (0.028 - 0.171 * v), y - 0.022, z];
      },
      [0, -1, 0],
    );
    for (const end of [-1, 1]) {
      // Tuck each end behind the overhang as it reaches the bodywork.
      p.skin.patch(
        scarlet,
        steps(10),
        outside,
        (u, v) => [
          side *
            (0.916 - 0.162 * u * u - 0.036 * (1 - v) ** 2 - 0.017 * v ** 4),
          0.182 + 0.144 * v + u * (end > 0 ? -0.012 : 0.021),
          end * mix(end > 0 ? 1.842 : 1.862, end > 0 ? 2.25 : 2.215, u),
        ],
        axis,
      );
    }
  }
  for (const end of [-1, 1]) {
    const aft = end < 0;
    const valance = (u: number, v: number): Point => [
      u * (aft ? 0.763 : 0.799),
      (aft ? 0.186 : 0.139) + 0.119 * v + 0.033 * u ** 6,
      end * ((aft ? 2.316 : 2.329) - 0.099 * u ** 8 - 0.041 * (1 - v) ** 2),
    ];
    p.skin.patch(dark, span, outside, valance, [0, 0, end]);
    p.skin.patch(
      steel,
      span,
      [0, 1],
      (u, t) => {
        const [x, y, z] = valance(u, 0);
        return [x, y + 0.011 * t, z + end * (0.014 + 0.004 * t)];
      },
      [0, 0, end],
    );
  }
}

/** A thin outer lens follows the original swept lamps. The projector cells,
 * directional strip and rear diffuser remain part of one trim draw. */
function roadsterTrim(p: Coachwork) {
  roadsterLowerBody(p);
  const projector: Coat = [0xccf1ff, 0.16, 0.14],
    smoked: Coat = [0x1a2631, 0.17, 0.43];
  const up = [0, 1, 0],
    forward = [0, 0, 1],
    aft = [0, 0, -1];
  const stations = steps(24, -1, 1);
  const arch = (u: number) => 1 - u * u;
  for (const s of [-1, 1]) {
    // The paint batch already owns the mirror housing and door handle.
    p.oval(mirror, [s * 1.025, 0.89, 0.444], [0.091, 0.036, 0.011], 4);
    for (let j = 0; j < 3; j++)
      p.skin.patch(
        steel,
        steps(8),
        [0, 1],
        (u, v) => [
          s * (0.863 + 0.028 * (1 - u) ** 1.4),
          0.461 + j * (0.061 - 0.017 * u) + v * 0.01,
          -0.93 + 0.297 * u,
        ],
        [s, 0, 0],
      );

    const light = (u: number, v: number, d = 0): Point => {
      const q = arch(u);
      return [
        s * (0.631 + 0.192 * u),
        0.612 + 0.013 * u + v * (0.015 + 0.033 * q),
        2.078 - 0.073 * u - 0.056 * v + 0.023 * arch(v) + d,
      ];
    };
    for (const [f, a, b] of [
      [steel, -1, -0.89],
      [smoked, -0.89, 0.84],
      [chrome, 0.84, 1],
    ] as const)
      p.skin.patch(f, stations, steps(6, a, b), light, forward);
    // Return the lens shoulder into the bonnet on all four sides.
    const lower = (u: number, v: number): Point => [
      s * (0.619 + 0.177 * u),
      0.48 + 0.028 * u + 0.077 * (v + 1),
      2.055 - 0.056 * u - 0.13 * v,
    ];
    for (const v of [-1, 1])
      p.skin.patch(
        scarlet,
        stations,
        steps(5),
        (u, t) => {
          const a = light(u, v),
            b = lower(u, v);
          return [
            mix(a[0], b[0], t),
            mix(a[1], b[1], t) + 0.017 * arch(2 * t - 1),
            mix(a[2], b[2], t),
          ];
        },
        [0, v, 1],
      );
    for (const u of [-1, 1])
      p.skin.patch(
        scarlet,
        steps(8, -1, 1),
        [0, 1],
        (v, t) => {
          const a = light(u, v),
            b = lower(u, v);
          return [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
        },
        [s * u, 0, 0],
      );
    for (const [f, a, b] of [
      [projector, -0.88, 0.621],
      [amber, 0.677, 0.918],
    ] as const)
      p.skin.patch(
        f,
        steps(16, a, b),
        [0.421, 0.696],
        (u, v) => light(u, v, 0.003),
        forward,
      );
    for (const center of [-0.368, 0.007, 0.379]) {
      const lens = (angle: number, r: number) =>
        light(
          center + 0.143 * r * Math.cos(angle),
          -0.209 + 0.531 * r * Math.sin(angle),
          0.004 + 0.009 * (1 - r * r),
        );
      for (const [f, a, b] of [
        [steel, 1, 0.752],
        [mirror, 0.752, 0.561],
        [projector, 0.561, 0.019],
      ] as const)
        p.skin.patch(f, steps(16, 0, tau), [a, b], lens, [0, 1, 1]);
    }
    for (let i = 0; i < 3; i++)
      p.box(
        steel,
        [s * 0.677, 0.334 + i * 0.033, 2.263],
        [0.187, 0.008, 0.014],
      );
    p.skin.patch(
      scarlet,
      steps(13),
      steps(6),
      (u, v) => [
        s * (0.539 + 0.231 * u),
        0.441 + 0.083 * v + 0.073 * u,
        2.273 - 0.124 * u ** 3 - 0.053 * v + 0.013 * arch(2 * v - 1),
      ],
      [0, 1, 1],
    );

    // Recessed exhausts stay outside the diffuser fins.
    const outlet = (angle: number, r: number, z: number): Point => [
      s * 0.37 + 0.069 * r * Math.cos(angle),
      0.329 + 0.064 * r * Math.sin(angle),
      z,
    ];
    for (const [f, r0, r1, z0, z1] of [
      [steel, 1, 1, -2.241, -2.31],
      [chrome, 1, 0.82, -2.31, -2.317],
      [dark, 0.82, 0.724, -2.317, -2.287],
    ] as const) {
      const ring = (r: number, z: number) =>
        steps(16, 0, tau)
          .slice(0, -1)
          .map((a) => outlet(-a, r, z));
      p.skin.loft(f, ring(r0, z0), ring(r1, z1));
    }
    for (const x of [0.209, 0.517, 0.649]) {
      p.skin.patch(
        steel,
        [-1, 1],
        [0, 1],
        (u, v) => [s * x + u * 0.012, 0.244 + 0.144 * v, -2.319 + 0.027 * v],
        aft,
      );
      for (const sign of [-1, 1])
        p.skin.patch(
          dark,
          [0, 1],
          [0, 1],
          (u, v) => [
            s * x + sign * 0.012,
            0.244 + 0.144 * v,
            -2.319 + 0.027 * v + 0.147 * u,
          ],
          [sign, 0, 0],
        );
    }
    p.beam(chrome, [s * 0.725, 1.28, 0.501], [s * 0.79, 0.853, 0.86], 0.012);
  }
  // Convex upper lip, large cooling aperture, honeycomb-style vanes and splitter.
  const nose = (u: number, v: number, d = 0): Point => [
    u * (0.596 - 0.068 * v),
    0.289 + 0.149 * v + 0.024 * u ** 4,
    2.318 - 0.028 * u * u - 0.016 * v + d,
  ];
  p.skin.patch(dark, stations, [0, 1], nose, forward);
  for (let i = -12; i <= 12; i++) {
    const t = i / 22;
    p.skin.patch(
      steel,
      [t * 1.69 - 0.006, t * 1.69 + 0.006],
      [0.08, 0.94],
      (u, v) => nose(u, v, 0.002),
      forward,
    );
  }
  for (const v of [0.294, 0.6, 0.889])
    p.skin.patch(
      steel,
      stations,
      [v, v + 0.032],
      (u, t) => nose(u, t, 0.004),
      forward,
    );
  p.skin.patch(
    scarlet,
    stations,
    steps(6),
    (u, v) => {
      const [x, y, z] = nose(u, 1);
      return [
        x,
        mix(y, 0.492, v),
        mix(z, 2.234, v) + 0.015 * Math.sin(v * Math.PI),
      ];
    },
    [0, 1, 1],
  );
  p.skin.patch(
    steel,
    stations,
    [0, 1],
    (u, v) => [
      u * 0.824,
      0.252 + 0.025 * v + 0.037 * u ** 6,
      2.334 - 0.197 * u ** 8,
    ],
    forward,
  );
  p.skin.patch(
    dark,
    stations,
    [0, 1],
    (u, v) => [
      u * 0.824,
      0.277 + 0.037 * u ** 6,
      2.334 - 0.197 * u ** 8 - 0.24 * v,
    ],
    up,
  );

  const rear = (u: number, v: number, d = 0): Point => [
    u * 0.751,
    0.577 + 0.034 * v + 0.019 * u * u,
    -2.277 + 0.031 * u ** 6 - d,
  ];
  p.skin.patch(smoked, stations, steps(4, -1, 1), rear, aft);
  for (const side of [-1, 1]) {
    for (const [f, a, b, low, high] of [
      [tail, 0.025, 0.935, 0.13, 0.53],
      [tail, 0.376, 0.857, -0.57, -0.182],
      [amber, 0.878, 0.948, -0.57, -0.182],
      [steel, 0.159, 0.341, -0.57, -0.182],
    ] as const)
      p.skin.patch(
        f,
        steps(12, side * a, side * b),
        [low, high],
        (u, v) => rear(u, v, 0.007),
        aft,
      );
  }
  p.skin.patch(
    scarlet,
    stations,
    steps(5),
    (u, v) => [
      u * 0.743,
      0.392 + 0.152 * v + 0.019 * u * u,
      -2.252 + 0.06 * u ** 8 - 0.021 * v - 0.018 * Math.sin(Math.PI * v),
    ],
    aft,
  );
  p.skin.patch(
    dark,
    stations,
    [0, 1],
    (u, v) => [
      u * 0.744,
      0.245 + 0.159 * v + 0.038 * u ** 4,
      -2.298 + 0.034 * v + 0.064 * u ** 8,
    ],
    aft,
  );
  p.skin.patch(
    scarlet,
    stations,
    steps(6),
    (u, v) => [
      u * 0.758,
      0.609 + 0.062 * v + 0.021 * u * u + 0.029 * arch(u) * v,
      -2.278 + 0.029 * u ** 6 + 0.128 * v,
    ],
    up,
  );
  plate(p, -1, 0.469, 2.309);
  driver(p);
}

/** A swept hairline, ears and glasses wrap the original seated driver's head.
 * The visible shoulder line follows the existing arms down to the wheel. */
function driver(p: Coachwork) {
  const skin: Coat = [0xb77950, 0.815, 0.01],
    hair: Coat = [0x271d1a, 0.79, 0.014],
    jacket: Coat = [0x29415a, 0.79, 0.04],
    leather: Coat = [0x3c332a, 0.74, 0.03];
  const x = 0.44,
    y = 1.27,
    z = -0.34;
  p.oval(jacket, [x, 1.029, -0.366], [0.23, 0.146, 0.134]);
  p.oval(skin, [x, 1.147, -0.35], [0.072, 0.093, 0.071], 4);
  p.oval(skin, [x, 1.227, -0.311], [0.095, 0.086, 0.096]);
  p.oval(skin, [x, 1.253, -0.217], [0.019, 0.03, 0.021], 4);
  p.beam(
    leather,
    [x - 0.024, 1.202, -0.218],
    [x + 0.024, 1.202, -0.218],
    0.0036,
  );
  for (const s of [-1, 1]) {
    p.oval(jacket, [x + s * 0.183, 1.037, -0.275], [0.062, 0.081, 0.106], 4);
    p.beam(
      jacket,
      [x + s * 0.19, 1.033, -0.235],
      [x + s * 0.187, 0.912, 0.155],
      0.057,
    );
    p.oval(skin, [x + s * 0.111, 1.25, -0.337], [0.018, 0.029, 0.023], 4);
    p.oval(dark, [x + s * 0.052, 1.282, -0.229], [0.048, 0.031, 0.014], 4);
    p.beam(
      steel,
      [x + s * 0.09, 1.285, -0.232],
      [x + s * 0.118, 1.279, -0.341],
      0.0051,
    );
    p.beam(
      mirror,
      [x + s * 0.026, 1.295, -0.217],
      [x + s * 0.064, 1.295, -0.218],
      0.0027,
    );
    p.beam(steel, [x, 1.291, -0.214], [x + s * 0.085, 1.29, -0.223], 0.0044);
    p.beam(
      steel,
      [x + s * 0.126, 1.124, -0.279],
      [x + s * 0.041, 1.065, -0.236],
      0.008,
    );
  }
  for (let k = 0; k < 4; k++) {
    const mid = ((k + 0.5) * tau) / 4;
    p.skin.patch(
      hair,
      steps(8, (k * tau) / 4, ((k + 1) * tau) / 4),
      steps(7),
      (a, v) => {
        const line =
          0.374 * Math.cos(a) - 0.133 + 0.123 * Math.sin(2 * a + 0.3);
        const t = mix(line, 1.553, v);
        return [
          x + 0.124 * Math.cos(t) * Math.sin(a),
          y + 0.129 * Math.sin(t),
          z + 0.124 * Math.cos(t) * Math.cos(a),
        ];
      },
      [Math.sin(mid), 0.55, Math.cos(mid)],
    );
  }
  p.oval(hair, [x - 0.018, 1.351, -0.301], [0.112, 0.061, 0.091]);
}

type Finish = 'lacquer' | 'pearl' | 'glass' | 'carbon' | 'titanium';

/** The touring mesh uses the same clearcoat as the fleet. Only the low-metal
 * lens colours emit at night, leaving chrome, glass and bodywork reflective. */
function fitLamps(city: CityEngine, material: THREE.MeshStandardMaterial) {
  const night = city.uniforms.night;
  // oxlint-disable-next-line typescript/unbound-method
  const compile = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    compile.call(material, shader, renderer);
    shader.uniforms.uTouringNight = night;
    shader.fragmentShader =
      'uniform float uTouringNight;\n' +
      shader.fragmentShader.replace(
        '#include <lights_physical_fragment>',
        `if (roughnessFactor < 0.23 && metalnessFactor < 0.15)
         totalEmissiveRadiance += diffuseColor.rgb * (.16+1.45*uTouringNight);
       #include <lights_physical_fragment>`,
      );
  };
  material.customProgramCacheKey = () => key + '/atlas-touring-lights';
}

/** Retain the vehicle pilot and night-lighting hooks. Highlights use the
 * current sky, not a static white environment in the middle of the night. */
function polish(city: CityEngine, m: THREE.MeshStandardMaterial, kind: Finish) {
  // oxlint-disable-next-line typescript/unbound-method
  const previous = m.onBeforeCompile;
  // oxlint-disable-next-line typescript/unbound-method
  const key = m.customProgramCacheKey;
  const woven = kind === 'carbon';
  const sky = city.uniforms.skyHorizon;
  const inject: typeof m.onBeforeCompile = (shader, renderer) => {
    previous.call(m, shader, renderer);
    shader.uniforms.uCoachSky = sky;
    if (woven) {
      shader.vertexShader =
        'varying vec3 vCoachCarbon;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nvCoachCarbon = position;',
        );
    }
    shader.fragmentShader =
      'uniform vec3 uCoachSky;\n' +
      (woven ? 'varying vec3 vCoachCarbon;\n' : '') +
      shader.fragmentShader.replace(
        '#include <lights_physical_fragment>',
        `
      {
        vec3 coachV=normalize(vViewPosition);
        float grazing=pow(1.0-clamp(dot(normal,coachV),0.,1.),3.);
        vec3 bounce=inverseTransformDirection(reflect(-coachV,normal),viewMatrix);
        float ridge=1.0-smoothstep(.016,.2,abs(bounce.y-.18));
        float openSky=smoothstep(-.08,.23,bounce.y);
        ${
          woven
            ? `
          vec2 p=vec2(vCoachCarbon.x+vCoachCarbon.z,vCoachCarbon.y+vCoachCarbon.z*.6)*145.;
          vec2 phase=vec2(p.x+p.y,p.x-p.y);
          float nearWeave=1.-smoothstep(.18,1.,max(fwidth(phase.x),fwidth(phase.y)));
          float weave=sin(phase.x)*sin(phase.y);
          roughnessFactor=mix(.37,.3+.09*weave,nearWeave);
          diffuseColor.rgb*=1.+nearWeave*.25*weave;
        `
            : ''
        }
        ${
          kind === 'pearl'
            ? `
          diffuseColor.rgb*=mix(vec3(1.012,.997,.98),vec3(.77,.889,1.06),grazing);
          roughnessFactor=min(.202,roughnessFactor);
        `
            : ''
        }
        ${kind === 'lacquer' ? 'roughnessFactor=min(.205,roughnessFactor);' : ''}
        ${kind === 'glass' ? 'diffuseColor.rgb*=vec3(.87,.985,1.115);' : ''}
        float gloss = ${kind === 'carbon' ? '.48' : '1.'};
        totalEmissiveRadiance+=uCoachSky*gloss*
         ((.029+grazing*.235)*openSky+ridge*(.054+grazing*.089))*
         ${kind === 'glass' ? '2.1' : kind === 'titanium' ? '1.56' : '1.'};
      }
      #include <lights_physical_fragment>`,
      );
  };
  const cache = () => key.call(m) + '/atlas-coachwork-' + kind;
  m.onBeforeCompile = inject;
  m.customProgramCacheKey = cache;
  m.needsUpdate = true;
  return () => {
    if (m.onBeforeCompile === inject) m.onBeforeCompile = previous;
    if (m.customProgramCacheKey === cache) m.customProgramCacheKey = key;
    m.needsUpdate = true;
  };
}

type Assembly = {
  wheels: THREE.Mesh[];
  restore: Array<() => void>;
  body: THREE.Mesh;
  material: THREE.MeshStandardMaterial;
  wheelGeometry: THREE.BufferGeometry;
};
const installed = new WeakMap<THREE.Group, Assembly>();
const polished = new WeakSet<THREE.Material>();
const teslaLevels = new WeakMap<THREE.Group, number>();
function finishTesla(city: CityEngine, group: THREE.Group) {
  // Tesla uses one shared material palette across three lazy model tiers.
  if (teslaLevels.get(group) === group.children.length) return;
  teslaLevels.set(group, group.children.length);
  group.traverse((o) => {
    if (
      !(o instanceof THREE.Mesh) ||
      !(o.material instanceof THREE.MeshStandardMaterial)
    )
      return;
    const m = o.material;
    if (polished.has(m)) return;
    const role = m.userData.semantic_role;
    if (role === 'glass' || role === 'carbon' || role === 'titanium')
      polish(city, m, role);
    else if (role === 'paint' || role === 'hood') polish(city, m, 'pearl');
    else return;
    polished.add(m);
  });
}

function install(
  city: CityEngine,
  root: THREE.Group,
  classic: boolean,
): Assembly {
  const p = new Coachwork();
  const material = applyStreetFinish(
    new THREE.MeshStandardMaterial({ vertexColors: true }),
  );
  fitLamps(city, material);
  const restore: Array<() => void> = [];
  const hide = (part: THREE.Object3D) => {
    if (!part.visible) return;
    part.visible = false;
    restore.push(() => {
      part.visible = true;
    });
  };
  const wheelGeometry = buildStreetWheel({
    ...streetCar(classic ? 'muscle' : 'sport'),
    radius: classic ? 0.36 : 0.35,
  });
  const wheels: THREE.Mesh[] = [];
  const mount = (parent: THREE.Group, x = 0, y = 0, z = 0) => {
    const wheel = new THREE.Mesh(wheelGeometry, material);
    wheel.name = 'Touring wheel';
    wheel.userData.vehicleDamageIgnore = true;
    wheel.position.set(x, y, z);
    wheel.rotation.order = 'YXZ';
    wheel.receiveShadow = true;
    wheels.push(wheel);
    parent.add(wheel);
    city.prepareNightReceivers?.(wheel);
  };
  if (classic) {
    classicBody(p);
    for (const child of root.children) hide(child);
    for (const x of [-0.841, 0.841])
      for (const z of axles) mount(root, x, 0.36, z);
  } else {
    roadsterTrim(p);
    for (const child of root.children) {
      if (
        child instanceof THREE.Group &&
        typeof child.userData.front === 'boolean'
      ) {
        const spin = child.children[0];
        if (!(spin instanceof THREE.Group)) continue;
        for (const part of spin.children) hide(part);
        // Seat the tyre inside the arch while preserving the authored
        // steering pivot, tyre radius, contact height and suspension.
        mount(
          spin,
          Math.sign(child.position.x) * (0.837 - Math.abs(child.position.x)),
        );
      } else if (
        child instanceof THREE.Mesh &&
        child.material instanceof THREE.MeshStandardMaterial
      ) {
        if (child.name === 'roadster/paint')
          restore.push(polish(city, child.material, 'lacquer'));
        if (child.name === 'roadster/glass')
          restore.push(polish(city, child.material, 'glass'));
        if (child.name === 'roadster/metal')
          restore.push(polish(city, child.material, 'titanium'));
      }
    }
  }
  const body = p.finish(
    classic ? 'Classic touring saloon' : 'Open roadster trim',
    material,
  );
  body.userData.vehicleDamageIgnore = !classic;
  root.add(body);
  city.prepareNightReceivers?.(body);
  const assembly = { wheels, body, material, wheelGeometry, restore };
  installed.set(root, assembly);
  city.navigation?.condition.refresh();
  return assembly;
}

/** Paid only on first use. The stock roots keep their visibility switches,
 * damage ownership, collision envelope, driver pose and tyre-plane origin. */
export function updateOriginalCarFinish(city: CityEngine) {
  updateVehicleGrounding(city);
  if (city.settings.mode === 'tesla') {
    const group = city.tesla?.model?.group;
    if (group) finishTesla(city, group);
    return;
  }
  const nav = city.navigation;
  if (city.settings.mode !== 'drive' || !nav || nav.streetVehicle) return;
  const classic = nav.carModel === 'classic';
  const root = classic ? nav.classicCar : nav.roadster.group;
  if (!root.visible) return;
  const model = installed.get(root) ?? install(city, root, classic);
  if (!classic) return; // Roadster's own suspension pivots already steer and spin.
  for (const wheel of model.wheels) {
    wheel.rotation.x = nav.wheelDistance / 0.36;
    wheel.rotation.y = wheel.position.z > 0 ? nav.steering * 0.42 : 0;
  }
}

/** Called after navigation releases any dented, privately owned geometry and
 * before scene traversal. The original hidden parts remain scene-owned. */
export function disposeOriginalCarFinish(city: CityEngine) {
  disposeVehicleGrounding(city);
  const nav = city.navigation;
  if (!nav) return;
  for (const root of [nav.classicCar, nav.roadster.group]) {
    const model = installed.get(root);
    if (!model) continue;
    for (const wheel of model.wheels) wheel.removeFromParent();
    model.body.removeFromParent();
    for (const restore of model.restore) restore();
    model.wheelGeometry.dispose();
    model.body.geometry.dispose();
    model.material.dispose();
    installed.delete(root);
  }
}
