import * as THREE from 'three';
import { MUSEUM_FORECOURT as site } from '../museum-forecourt';
import { CivicMeshBuilder } from './civic-mesh-builder';
import { FacadeSurface, type Point3 } from './facade-surface';

type Plan = readonly [number, number];
const chalk = 0xe1e0d3,
  lit = 0xf0eee4,
  shade = 0xc5c4b9;
const glass = 0x415052,
  frame = 0x485253,
  concrete = 0xb5b3a5;
const lobbyFloor = site.lobbyFloor;
const mainWing: Plan[] = [
  [21.4, -48.7],
  [26.2, -50.9],
  [33.6, -34.9],
  [31.1, -33.7],
  [32.8, -29.9],
  [28.5, -28.0],
  [30.5, -23.6],
  [15.6, -16.7],
  [13.6, -18.9],
  [6.4, -22],
  [-0.9, -22.1],
  [-7.6, -20.3],
  [-13.8, -16.2],
  [-17.8, -11],
  [-19.6, -4.9],
  [-20, 1.5],
  [-33.2, 7.7],
  [-35.2, 3.4],
  [-39.7, 5.4],
  [-41.9, 0.5],
  [-45.6, 2.2],
  [-53.6, -15],
  [-49, -17.1],
  [-50.2, -19.7],
  [-45.4, -22],
  [-47.6, -26.9],
  [-31.9, -34.2],
  [-30.6, -31.4],
  [-27.6, -32.8],
  [-25.6, -28.5],
  [-21.1, -30.6],
  [-24.7, -38.3],
  [-10.8, -44.7],
  [-6.7, -35.7],
  [-2.1, -37.8],
  [-3.8, -41.5],
  [-0.5, -43],
  [-3.3, -48.9],
  [13.7, -56.8],
  [15.7, -52.5],
  [19, -54],
];
const eastWing: Plan[] = [
  [16.7, -14.1],
  [15.2, -15.2],
  [24.3, -19.5],
  [30.7, -5.8],
  [35.6, -8],
  [37.8, -3.3],
  [41.2, -4.9],
  [42.8, -1.5],
  [47.7, -3.7],
  [55.7, 13.3],
  [51.6, 15.2],
  [53.3, 18.8],
  [49.3, 20.7],
  [51.2, 24.6],
  [45.6, 27.7],
  [34.3, 33],
  [32.2, 28.6],
  [28.9, 30.1],
  [27.3, 26.7],
  [24, 28.3],
  [17, 13.4],
  [20.3, 9.3],
  [22.2, 1.2],
  [21, -7],
];
const raisedWest: Plan[] = [
  [-38.9, 0.2],
  [-46.7, -16.3],
  [-29.9, -24.2],
  [-22.1, -7.6],
];
const raisedEast: Plan[] = [
  [30, 24.9],
  [22.3, 8.4],
  [38.9, 0.6],
  [46.6, 17.1],
];

function extrude(
  b: CivicMeshBuilder,
  plan: Plan[],
  low: number,
  top: number,
  c: number,
) {
  const shape = new THREE.Shape(plan.map(([x, z]) => new THREE.Vector2(x, -z)));
  b.add(
    new THREE.ExtrudeGeometry(shape, {
      depth: top - low,
      bevelEnabled: false,
    }).rotateX(-Math.PI / 2),
    c,
    0,
    low,
    0,
  );
}
function radial(r: number, y: number, a: number): Point3 {
  return [r * Math.cos(a), y, r * Math.sin(a)];
}

// Alternating precast facets repeat across the otherwise windowless gallery walls.
// Their points project from a common panel plane and catch the sun as the visitor turns.
function foldedPanels(
  s: FacadeSurface,
  plan: Plan[],
  top: number,
  detail: boolean,
) {
  plan.forEach(([x, z], i) => {
    const [x1, z1] = plan[(i + 1) % plan.length],
      dx = x1 - x,
      dz = z1 - z,
      len = Math.hypot(dx, dz);
    const nx = dz / len,
      nz = -dx / len;
    const count = Math.max(1, Math.round(len / (detail ? 1.22 : 2.6)));
    const point = (u: number, y: number, d: number): Point3 => [
      x + dx * u + nx * d,
      y,
      z + dz * u + nz * d,
    ];
    for (let j = 0; j < count; j++) {
      const u = j / count,
        v = (j + 1) / count;
      for (let k = 0; k < (detail ? 3 : 2); k++) {
        const bands = detail ? 3 : 2,
          y = 1.7 + ((top - 1.88) * k) / bands,
          h = (top - 1.88) / bands;
        const p = point((u + v) * 0.5, y + h * 0.52, 0.06);
        s.triangle(point(u, y, 0.018), point(v, y, 0.018), p, 0xdedfd5, [
          nx,
          0,
          nz,
        ]);
        s.triangle(point(v, y, 0.018), point(v, y + h, 0.018), p, 0xe1e1d9, [
          nx,
          0,
          nz,
        ]);
        s.triangle(
          point(v, y + h, 0.018),
          point(u, y + h, 0.018),
          p,
          0xe5e3d7,
          [nx, 0, nz],
        );
        s.triangle(point(u, y + h, 0.018), point(u, y, 0.018), p, 0xdaddd2, [
          nx,
          0,
          nz,
        ]);
      }
    }
  });
}

function roof(s: FacadeSurface, b: CivicMeshBuilder, detail: boolean) {
  // A concave meridian leading to a flared central oculus, not a hemisphere.
  const profile: Plan[] = [
    [21.28, 14.81],
    [20.55, 15.35],
    [17.2, 16.48],
    [13.7, 17.94],
    [10.4, 19.4],
    [7.6, 20.82],
    [5.65, 22.07],
    [4.75, 23.02],
    [4.43, 23.82],
    [4.55, 24.54],
    [4.96, 25.16],
  ];
  const ribs = 28,
    segments = ribs * (detail ? 3 : 2);
  for (let j = 1; j < profile.length; j++) {
    const [r0, y0] = profile[j - 1],
      [r1, y1] = profile[j];
    for (let i = 0; i < segments; i++) {
      const a = (i * 2 * Math.PI) / segments,
        e = ((i + 1) * 2 * Math.PI) / segments,
        m = (a + e) / 2;
      s.quad(
        radial(r0, y0, a),
        radial(r0, y0, e),
        radial(r1, y1, e),
        radial(r1, y1, a),
        j < 6 ? 0xe6e5db : lit,
        [Math.cos(m), 1, Math.sin(m)],
      );
    }
  }
  // Slim raised radial seams converge high on the crown, even in the city overview.
  for (let i = 0; i < ribs; i++) {
    const a = (i * 2 * Math.PI) / ribs;
    for (let j = 1; j < profile.length - 1; j++) {
      const [r0, y0] = profile[j - 1],
        [r1, y1] = profile[j],
        eps0 = 0.085 / r0,
        eps1 = 0.085 / r1;
      s.quad(
        radial(r0, y0 + 0.014, a - eps0),
        radial(r0, y0 + 0.075, a),
        radial(r1, y1 + 0.075, a),
        radial(r1, y1 + 0.014, a - eps1),
        lit,
        [Math.cos(a), 1, Math.sin(a)],
      );
      s.quad(
        radial(r0, y0 + 0.075, a),
        radial(r0, y0 + 0.014, a + eps0),
        radial(r1, y1 + 0.014, a + eps1),
        radial(r1, y1 + 0.075, a),
        0xc4c3b7,
        [Math.cos(a), 1, Math.sin(a)],
      );
    }
  }
  b.add(
    new THREE.CylinderGeometry(4.92, 4.6, 0.16, detail ? 56 : 32),
    lit,
    0,
    25.12,
    0,
  );
}

function rotunda(b: CivicMeshBuilder, s: FacadeSurface, detail: boolean) {
  const bays = 32;
  for (let i = 0; i < bays; i++) {
    const a = (i * 2 * Math.PI) / bays,
      e = ((i + 1) * 2 * Math.PI) / bays,
      m = (a + e) * 0.5;
    const n: Point3 = [Math.cos(m), 0, Math.sin(m)];
    // Deep-set glass between the mushroom-shaped concrete columns.
    s.quad(
      radial(site.glassRadius, lobbyFloor, a),
      radial(site.glassRadius, lobbyFloor, e),
      radial(site.glassRadius, 8.92, e),
      radial(site.glassRadius, 8.92, a),
      [glass, 0x556464, 0x485959][i % 3],
      n,
    );
    s.quad(
      radial(12.1, lobbyFloor, a),
      radial(12.1, lobbyFloor, a + 0.012),
      radial(12.1, 8.92, a + 0.012),
      radial(12.1, 8.92, a),
      frame,
      n,
    );
    s.quad(
      radial(12.14, 4.91, a),
      radial(12.14, 4.91, e),
      radial(12.14, 5.17, e),
      radial(12.14, 5.17, a),
      shade,
      n,
    );
    s.quad(
      radial(20.23, 12.62, a),
      radial(20.23, 12.62, e),
      radial(20.23, 14.67, e),
      radial(20.23, 14.67, a),
      glass,
      n,
    );
    s.quad(
      radial(20.32, 12.65, a),
      radial(20.32, 12.65, a + 0.007),
      radial(20.32, 14.67, a + 0.007),
      radial(20.32, 14.67, a),
      frame,
      n,
    );
  }
  b.add(
    new THREE.CylinderGeometry(
      site.landingRadius,
      site.landingRadius,
      0.34,
      48,
    ),
    chalk,
    0,
    lobbyFloor - 0.18,
    0,
  );
  for (let i = 0; i < 10; i++) {
    const a = ((i + 0.5) * 2 * Math.PI) / 10,
      r = 13.48;
    const prof = [
      [1.17, 0.2],
      [1.17, 7.55],
      [1.32, 8.52],
      [1.72, 9.1],
      [2.36, 9.63],
    ];
    b.add(
      new THREE.LatheGeometry(
        prof.map(([x, y]) => new THREE.Vector2(x, y)),
        detail ? 14 : 8,
      ),
      chalk,
      r * Math.cos(a),
      0,
      r * Math.sin(a),
    );
  }
  const soffit = new THREE.LatheGeometry(
    [
      [0, 8.82],
      [13.2, 8.82],
      [16.8, 9.25],
      [19.2, 10.55],
      [20.17, 12.4],
      [20.24, 12.65],
    ].map(([r, y]) => new THREE.Vector2(r, y)),
    detail ? 96 : 64,
  );
  b.add(soffit, chalk);
  // Recessed openings in the perforated lower rim and the overhanging lip above the windows.
  for (let i = 0; i < (detail ? 96 : 64); i++) {
    const count = detail ? 96 : 64,
      a = (i * 2 * Math.PI) / count,
      e = ((i + 1) * 2 * Math.PI) / count,
      m = (a + e) * 0.5;
    s.quad(
      radial(19.31, 10.58, a + 0.009),
      radial(19.31, 10.58, e - 0.009),
      radial(20.12, 12.19, e - 0.014),
      radial(20.12, 12.19, a + 0.014),
      0x9c9c8f,
      [Math.cos(m), 0, Math.sin(m)],
    );
    s.triangle(
      radial(19.33, 10.6, a + 0.009),
      radial(20.14, 12.18, a + 0.014),
      radial(20.14, 12.18, (a + e) * 0.5),
      0xcac9bc,
      [Math.cos(m), 0, Math.sin(m)],
    );
  }
  b.add(
    new THREE.LatheGeometry(
      [
        [20.2, 14.52],
        [21.15, 14.51],
        [21.3, 14.75],
        [21.28, 14.9],
      ].map(([r, y]) => new THREE.Vector2(r, y)),
      detail ? 96 : 64,
    ),
    lit,
  );
  roof(s, b, detail);
}

function beam(
  b: CivicMeshBuilder,
  p: Point3,
  q: Point3,
  w: number,
  d: number,
  color: number,
) {
  const a = new THREE.Vector3(...p),
    z = new THREE.Vector3(...q),
    dir = z.sub(a);
  const g = new THREE.BoxGeometry(w, d, dir.length());
  g.applyQuaternion(
    new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 0, 1),
      dir.clone().normalize(),
    ),
  );
  const c = a.addScaledVector(dir, 0.5);
  b.add(g, color, c.x, c.y, c.z);
}

/** The large white MOV letters on the southwest face of the east exhibition block. */
function museumLetters(s: FacadeSurface) {
  const u: Plan = [-0.425, -0.905],
    norm: Point3 = [-0.905, 0, 0.425];
  const along = (z: number, y: number, off: number): Point3 => [
    20.5 + u[0] * z + norm[0] * off,
    y,
    20.85 + u[1] * z + norm[2] * off,
  ];
  s.quad(
    along(-5.2, 2.9, 0.14),
    along(5.2, 2.9, 0.14),
    along(5.2, 7.46, 0.14),
    along(-5.2, 7.46, 0.14),
    0x4b5653,
    norm,
  );
  const line = (a: Plan, b: Plan, weight: number) => {
    const dz = b[0] - a[0],
      dy = b[1] - a[1],
      length = Math.hypot(dz, dy);
    const nz = (dy * weight) / (2 * length),
      ny = (-dz * weight) / (2 * length);
    s.quad(
      along(a[0] - nz, a[1] - ny, 0.17),
      along(a[0] + nz, a[1] + ny, 0.17),
      along(b[0] + nz, b[1] + ny, 0.17),
      along(b[0] - nz, b[1] - ny, 0.17),
      lit,
      norm,
    );
  };
  // Facing the panel from the plaza, positive local along is to the viewer's left.
  for (const points of [
    [
      [4.45, 3.64],
      [4.05, 6.43],
      [2.96, 4.87],
      [1.84, 6.43],
      [1.41, 3.64],
    ],
    [
      [-1.68, 6.43],
      [-3.04, 3.62],
      [-4.39, 6.43],
    ],
  ] as Plan[][])
    for (let i = 1; i < points.length; i++)
      line(points[i - 1], points[i], 0.45);
  for (let i = 0; i < 22; i++) {
    const point = (k: number): Plan => [
      1.27 * Math.cos((k * 2 * Math.PI) / 22) - 0.12,
      5.07 + 1.27 * Math.sin((k * 2 * Math.PI) / 22),
    ];
    line(point(i), point(i + 1), 0.45);
  }
}

// Field-ground samples along the inner and outer edge of the entrance court.
// The short paving band follows the slope down toward the eastern park path.
const innerGrade = [0.61, 0.83, 1.1, 1.35, 1.42, 1.47, 1.51, 1.54];
const outerGrade = [0.09, 0.49, 1.01, 1.15, 1.26, 1.43, 1.64, 1.78];
function plazaPoint(fraction: number, outside: boolean): Point3 {
  const angle = site.poolStart + fraction * (site.poolEnd - site.poolStart);
  const outerRadius = 34 + 5 * Math.sin(fraction * Math.PI);
  const r = outside ? outerRadius : site.poolOuter - 0.02;
  const k = fraction * (innerGrade.length - 1),
    i = Math.min(innerGrade.length - 2, Math.floor(k));
  const at = (row: number[]) => row[i] + (row[i + 1] - row[i]) * (k - i);
  const inner = at(innerGrade);
  const height = inner + ((at(outerGrade) - inner) * (r - 24)) / (42 - 24);
  return radial(r, height + 0.062, angle);
}

function bridgeDeck(
  b: CivicMeshBuilder,
  s: FacadeSurface,
  angle: number,
  end: number,
  ground: number,
) {
  const dx = Math.cos(angle),
    dz = Math.sin(angle);
  const point = (r: number, y: number, side: number): Point3 => [
    dx * r - dz * side,
    y,
    dz * r + dx * side,
  ];
  const stations: Plan[] = [
    [site.deckInner, site.lobbyFloor],
    [site.landingRadius, site.deckY],
    [site.deckOuter, site.deckY],
    [end, ground],
  ];
  for (let i = 0; i + 1 < stations.length; i++) {
    const [r, y] = stations[i],
      [r1, y1] = stations[i + 1],
      w = site.deckHalfWidth;
    const at = (side: number): Point3 => point(r, y, side),
      next = (side: number): Point3 => point(r1, y1, side);
    s.quad(at(-w), at(w), next(w), next(-w), 0xcdbfaa, [0, 1, 0]);
    for (const side of [-1, 1]) {
      s.quad(
        at(side * w),
        next(side * w),
        point(r1, y1 - 0.3, side * w),
        point(r, y - 0.3, side * w),
        chalk,
        [-dz * side, 0, dx * side],
      );
      // The approach slabs are flush with the gravel plaza at the far end.
      const offset = side * site.railOffset;
      if (i < 2) {
        s.quad(
          point(r, y + 0.06, offset),
          point(r1, y1 + 0.06, offset),
          point(r1, y1 + 0.65, offset),
          point(r, y + 0.65, offset),
          chalk,
          [-dz * side, 0, dx * side],
        );
        s.quad(
          point(r, y + 0.06, offset),
          point(r1, y1 + 0.06, offset),
          point(r1, y1 + 0.65, offset),
          point(r, y + 0.65, offset),
          shade,
          [dz * side, 0, -dx * side],
        );
        beam(
          b,
          point(r, y + 0.8, offset),
          point(r1, y1 + 0.8, offset),
          0.095,
          0.095,
          frame,
        );
      }
    }
  }
}

function forecourt(b: CivicMeshBuilder, s: FacadeSurface, detail: boolean) {
  const y = lobbyFloor;
  // A crescent-shaped pool wraps the public entrance. Both radial footbridges sit on its banks.
  const n = detail ? 38 : 24;
  for (let i = 0; i < n; i++) {
    const a = site.poolStart + (i * (site.poolEnd - site.poolStart)) / n,
      e = site.poolStart + ((i + 1) * (site.poolEnd - site.poolStart)) / n,
      m = (a + e) / 2;
    s.quad(
      radial(site.poolInner, y - 0.03, a),
      radial(site.poolOuter - 0.4, y - 0.03, a),
      radial(site.poolOuter - 0.4, y - 0.03, e),
      radial(site.poolInner, y - 0.03, e),
      0x709b92,
      [0, 1, 0],
    );
    s.quad(
      radial(site.poolOuter - 0.44, y + 0.08, a),
      radial(site.poolOuter, y + 0.08, a),
      radial(site.poolOuter, y + 0.08, e),
      radial(site.poolOuter - 0.44, y + 0.08, e),
      concrete,
      [0, 1, 0],
    );
    s.quad(
      radial(site.poolOuter, y + 0.09, a),
      radial(site.poolOuter, y + 0.09, e),
      radial(site.poolOuter, 0.12, e),
      radial(site.poolOuter, 0.12, a),
      shade,
      [Math.cos(m), 0, Math.sin(m)],
    );
    s.quad(
      plazaPoint(i / n, false),
      plazaPoint(i / n, true),
      plazaPoint((i + 1) / n, true),
      plazaPoint((i + 1) / n, false),
      i % 3 === 0 ? 0xb9ad98 : 0xbcb09c,
      [0, 1, 0],
    );
  }
  for (const { angle, approachEnd, approachY } of site.bridges)
    bridgeDeck(b, s, angle, approachEnd, approachY);
  // George Norris' stainless-steel Crab at the City's registered artwork point.
  // Angular folded pieces and tapering articulated limbs replace a reflective texture.
  const cx = -3.7,
    cz = 19.93,
    metal = 0xa4adb0,
    bright = 0xd5d8d3,
    dark = 0x737f80;
  const crabPoint = (x: number, h: number, z: number): Point3 => [
    cx + x,
    y + h,
    cz + z,
  ];
  function limb(a: Point3, c: Point3, w: number, tip: number, color: number) {
    const start = new THREE.Vector3(...a),
      end = new THREE.Vector3(...c),
      v = end.clone().sub(start);
    const g = new THREE.CylinderGeometry(tip, w, v.length(), detail ? 6 : 4);
    g.applyQuaternion(
      new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        v.normalize(),
      ),
    );
    start.lerp(end, 0.5);
    b.add(g, color, start.x, start.y, start.z);
  }
  const shell = new THREE.IcosahedronGeometry(1, 0).scale(1.16, 0.65, 1.46);
  b.add(shell, metal, cx, y + 2.34, cz);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const z = -0.97 + i * 0.55,
        span = (1.95 + Math.sin(((i + 0.5) * Math.PI) / 4) * 0.55) * side;
      const hip = crabPoint(0.65 * side, 2.48, z),
        knee = crabPoint(span, 1.52, z * 1.74),
        foot = crabPoint(span * 1.13, 0.06, z * 2.19 + 0.27);
      limb(hip, knee, 0.28, 0.17, bright);
      limb(knee, foot, 0.18, 0.045, metal);
    }
    const a = crabPoint(0.62 * side, 2.67, 0.64),
      elbow = crabPoint(2.24 * side, 3.56, 0.33),
      wrist = crabPoint(1.69 * side, 4.62, -0.15),
      hinge = crabPoint(1.03 * side, 5.25, -0.36);
    // Folded triangular steel plates catch different highlights around the upper legs.
    const ridge = crabPoint(0.96 * side, 3.04, 1.23),
      shoulder = crabPoint(0.44 * side, 2.58, 1.54);
    s.triangle(shoulder, ridge, elbow, bright, [0, 0, 1]);
    s.triangle(shoulder, elbow, a, dark, [0, 0, 1]);
    s.triangle(ridge, wrist, elbow, metal, [0, 0, 1]);
    limb(a, elbow, 0.46, 0.33, bright);
    limb(elbow, wrist, 0.42, 0.26, metal);
    limb(wrist, hinge, 0.38, 0.31, bright);
    limb(hinge, crabPoint(0.13 * side, 6.05, -0.33), 0.32, 0.035, metal);
    limb(hinge, crabPoint(0.3 * side, 5.87, -0.02), 0.25, 0.027, bright);
    if (detail)
      limb(
        crabPoint(0.37 * side, 2.78, 1.16),
        crabPoint(0.43 * side, 3.07, 1.52),
        0.11,
        0.1,
        dark,
      );
  }
}

export function createMuseumOfVancouver(detail: boolean): THREE.Group {
  const b = new CivicMeshBuilder(),
    s = new FacadeSurface();
  for (const [outline, top] of [
    [mainWing, 8.74],
    [eastWing, 9.18],
  ] as const) {
    extrude(b, outline, -2.5, top - 0.15, chalk);
    extrude(b, outline, top - 0.15, top, 0xb2b4a7);
    foldedPanels(s, outline, top, detail);
  }
  extrude(b, raisedWest, 8.72, 10.79, 0xc4c5bc);
  extrude(b, raisedEast, 9.16, 11.03, 0xc2c5bd);
  rotunda(b, s, detail);
  forecourt(b, s, detail);
  museumLetters(s);
  b.add(s.geometry(), 0xffffff);
  return b.finish('Museum of Vancouver and H.R. MacMillan Space Centre');
}
