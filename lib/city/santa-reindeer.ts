import * as T from 'three';
import { finishSteps } from './startup-steps';

const tau = Math.PI * 2;
const flanks = [-1, 1];
const cream = 0xffe9bc,
  white = 0xfff8df,
  amber = 0xf7ae2b,
  gold = 0xffdf76,
  bronze = 0x9b5519;
const red = 0xc81b2b,
  wine = 0x760e20,
  leather = 0x431b19,
  horn = 0xcc8a4e,
  charcoal = 0x27212a;
const coats = [0x95502e, 0xb96939, 0x864126, 0xad5c31];
const count = 4;
const joints = 17;
const bodyX = (i: number) => (i < 2 ? 3.5 : 6.5);
const bodyZ = (i: number) => (i % 2 ? 0.86 : -0.86);
type Point = [number, number, number];
type Ring =
  | [number, number, number, number]
  | [number, number, number, number, number];

// Each piece has one rigid articulation and baked vertex colour. The team
// shares one indexed mesh, including the leatherwork and all the brass.
class Team {
  private xyz: number[] = [];
  private colors: number[] = [];
  private triangles: number[] = [];
  private rig: number[] = [];
  private color = new T.Color();
  animal = 0;
  joint = 0;
  eyelid = false;

  private vertex(p: T.Vector3, tint: number, finish: number, value: number) {
    this.xyz.push(p.x + bodyX(this.animal), p.y, p.z + bodyZ(this.animal));
    this.color.setHex(tint).multiplyScalar(value);
    if (tint === coats[this.animal]) {
      const saddle =
        T.MathUtils.smoothstep(p.y, 1.21, 1.47) *
        (1 - T.MathUtils.smoothstep(p.x, 0.26, 0.68));
      this.color.multiplyScalar(
        0.94 - 0.28 * saddle + 0.055 * Math.cos(31 * p.y + 13 * p.x),
      );
    }
    this.colors.push(this.color.r, this.color.g, this.color.b);
    this.rig.push(
      this.animal * joints + this.joint,
      finish + (this.eyelid ? 4 : 0),
    );
  }
  private join(start: number, sides: number) {
    for (let i = 0; i < sides; i++) {
      const a = start + i,
        b = start + ((i + 1) % sides);
      this.triangles.push(a - sides, b - sides, a, b - sides, b, a);
    }
  }
  // Parallel transport keeps the elliptical sections oriented at the hock,
  // neck and antler curves, including where the tangent becomes vertical.
  loft(tint: number, rings: Ring[], sides = 8, finish = 0, tip?: number) {
    const u = new T.Vector3(0, 0, 1),
      v = new T.Vector3(),
      p = new T.Vector3(),
      tangent = new T.Vector3();
    for (let i = 0; i < rings.length; i++) {
      const ring = rings[i];
      tangent
        .fromArray(rings[Math.min(i + 1, rings.length - 1)])
        .sub(p.fromArray(rings[Math.max(0, i - 1)]))
        .normalize();
      if (Math.abs(u.dot(tangent)) > 0.97) u.set(0, 1, 0);
      v.crossVectors(tangent, u).normalize();
      u.crossVectors(v, tangent);
      const start = this.xyz.length / 3;
      for (let j = 0; j < sides; j++) {
        const a = (tau * j) / sides;
        p.fromArray(ring)
          .addScaledVector(u, (ring[4] ?? ring[3]) * Math.cos(a))
          .addScaledVector(v, ring[3] * Math.sin(a));
        const color = tip && i === rings.length - 1 ? tip : tint;
        this.vertex(p, color, finish, 1 + 0.07 * Math.cos(a * 3 + i * 0.48));
      }
      if (i) this.join(start, sides);
    }
  }
  cord(tint: number, r: number, points: Point[], finish = 0, sides = 6) {
    this.loft(
      tint,
      points.map(([x, y, z]) => [x, y, z, r]),
      sides,
      finish,
    );
  }
  round(
    tint: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    angle = 0,
    finish = 0,
    n = 8,
  ) {
    const small = Math.max(w, h, d) < 0.024;
    const segments = n > 8 ? 6 : small ? 3 : 4;
    const rings: Ring[] = [];
    for (let i = 0; i <= segments; i++) {
      const a = (i / segments - 0.5) * Math.PI;
      const f = Math.sin(a) * w;
      rings.push([
        x + Math.cos(angle) * f,
        y + Math.sin(angle) * f,
        z,
        Math.cos(a) * h,
        Math.cos(a) * d,
      ]);
    }
    this.loft(tint, rings, n > 8 ? n : small ? 5 : 7, finish);
  }
  // Oval bands lie perpendicular to the neck and muzzle. Their outer
  // edges are slightly proud of the tinted centre, like rolled piping.
  band(
    tint: number,
    center: Point,
    angle: number,
    r: number,
    d: number,
    width: number,
    trim: number,
  ) {
    const [x, y, z] = center;
    const a = Math.cos(angle),
      b = Math.sin(angle);
    const edge = (t: number, k: number): Ring => [
      x + t * a,
      y + t * b,
      z,
      r + k,
      d + k,
    ];
    this.loft(tint, [edge(-width / 2, 0), edge(width / 2, 0)], 18);
    for (const sign of flanks) {
      const t = (sign * width) / 2;
      this.loft(
        trim,
        [edge(t - 0.007, 0.001), edge(t, 0.006), edge(t + 0.007, 0.001)],
        18,
        1,
      );
    }
  }
  bell(x: number, y: number, z: number, r: number) {
    this.round(amber, x, y, z, r, r, r, 0, 1);
    this.round(gold, x, y + 0.26 * r, z, 1.03 * r, 0.15 * r, 1.03 * r, 0, 1);
    this.cord(
      bronze,
      r * 0.12,
      [
        [x, y + 0.7 * r, z],
        [x, y + 1.57 * r, z],
      ],
      1,
    );
    this.round(
      leather,
      x,
      y - 0.45 * r,
      z + Math.sign(z) * r * 0.845,
      r * 0.13,
      r * 0.28,
      r * 0.11,
    );
  }
  *finish() {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.xyz, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(this.colors, 3));
    g.setAttribute('rig', new T.Float32BufferAttribute(this.rig, 2));
    yield;
    g.setIndex(this.triangles);
    yield;
    g.computeVertexNormals();
    yield;
    g.computeBoundingSphere();
    g.boundingSphere!.radius += 0.85;
    return g;
  }
}

function antlers(b: Team, s: number) {
  const lift = 0.039 * Math.sin(b.animal * 2 + s);
  // Swept beam, rear crown and brow palms. The forks diverge in all
  // three dimensions so that each rack reads from overhead as well.
  const beam = (points: Ring[]) =>
    b.loft(
      horn,
      points.map(([x, y, z, r]) => [
        x,
        y + lift * Math.max(0, y - 1.94),
        z * s,
        r,
      ]),
      7,
      0,
      cream,
    );
  beam([
    [0.74, 1.892, 0.081, 0.043],
    [0.68, 2.048, 0.155, 0.038],
    [0.51, 2.158, 0.238, 0.034],
    [0.351, 2.214, 0.306, 0.031],
    [0.264, 2.307, 0.355, 0.029],
    [0.25, 2.43, 0.376, 0.026],
    [0.319, 2.544, 0.391, 0.02],
    [0.436, 2.642, 0.394, 0.002],
  ]);
  beam([
    [0.28, 2.305, 0.353, 0.023],
    [0.348, 2.365, 0.392, 0.022],
    [0.475, 2.438, 0.407, 0.015],
    [0.566, 2.548, 0.409, 0.001],
  ]);
  beam([
    [0.318, 2.545, 0.391, 0.016],
    [0.305, 2.621, 0.427, 0.014],
    [0.338, 2.696, 0.432, 0.001],
  ]);
  beam([
    [0.462, 2.174, 0.259, 0.023],
    [0.506, 2.24, 0.264, 0.019],
    [0.589, 2.295, 0.256, 0.016],
    [0.654, 2.41, 0.266, 0.002],
  ]);
  beam([
    [0.544, 2.267, 0.259, 0.014],
    [0.552, 2.36, 0.29, 0.011],
    [0.582, 2.418, 0.295, 0.001],
  ]);
  beam([
    [0.703, 1.996, 0.126, 0.021],
    [0.771, 2.033, 0.143, 0.026],
    [0.934, 2.049, 0.183, 0.023],
    [1.039, 2.12, 0.196, 0.016],
    [1.075, 2.192, 0.218, 0.001],
  ]);
  beam([
    [0.906, 2.046, 0.179, 0.021],
    [0.958, 2.117, 0.223, 0.017],
    [0.936, 2.199, 0.262, 0.001],
  ]);
  b.round(bronze, 0.732, 1.925, 0.092 * s, 0.046, 0.025, 0.048, 0.39, 1);
  b.round(gold, 0.724, 1.94, 0.099 * s, 0.046, 0.011, 0.047, 0.39, 1);
}
function head(b: Team, coat: number) {
  b.joint = 1;
  b.loft(
    coat,
    [
      [0.604, 1.779, 0, 0.03, 0.038],
      [0.656, 1.803, 0, 0.135, 0.107],
      [0.76, 1.813, 0, 0.179, 0.148],
      [0.88, 1.806, 0, 0.16, 0.13],
      [0.972, 1.774, 0, 0.122, 0.099],
      [1.04, 1.731, 0, 0.099, 0.097],
      [1.138, 1.701, 0, 0.085, 0.104],
      [1.185, 1.707, 0, 0.03, 0.055],
    ],
    14,
  );
  b.round(cream, 1.069, 1.67, 0, 0.171, 0.073, 0.105, -0.195, 0, 12);
  b.round(charcoal, 1.192, 1.713, 0, 0.067, 0.059, 0.096, -0.22, 0, 12);
  b.round(cream, 0.925, 1.924, 0, 0.093, 0.016, 0.031, -0.5);
  for (const s of flanks) {
    antlers(b, s);
    // The black waterline, iris and catchlight are separate in profile.
    b.eyelid = true;
    b.round(cream, 0.845, 1.851, s * 0.128, 0.069, 0.055, 0.014, -0.29);
    b.round(0x431e15, 0.855, 1.851, s * 0.137, 0.053, 0.046, 0.019, -0.22);
    b.round(
      0x0f0c17,
      0.864,
      1.853,
      s * 0.147,
      0.036,
      0.038,
      0.017,
      -0.18,
      0.35,
    );
    b.round(white, 0.877, 1.87, s * 0.164, 0.011, 0.014, 0.004, 0, 2);
    b.eyelid = false;
    b.cord(0x572e1d, 0.009, [
      [0.79, 1.901, 0.112 * s],
      [0.827, 1.912, 0.119 * s],
      [0.895, 1.904, 0.104 * s],
    ]);
    b.round(0x100d14, 1.21, 1.721, s * 0.085, 0.019, 0.012, 0.007, 0.1);
    b.cord(
      leather,
      0.005,
      [
        [1.095, 1.651, 0.097 * s],
        [1.154, 1.648, 0.084 * s],
        [1.192, 1.665, 0.061 * s],
      ],
      0,
      5,
    );
    b.cord(wine, 0.018, [
      [0.749, 1.926, 0.11 * s],
      [0.769, 1.797, 0.153 * s],
      [0.841, 1.695, 0.123 * s],
      [1.085, 1.706, 0.102 * s],
    ]);
    b.cord(
      amber,
      0.006,
      [
        [0.74, 1.925, 0.121 * s],
        [0.764, 1.8, 0.169 * s],
        [0.838, 1.697, 0.14 * s],
        [1.085, 1.71, 0.115 * s],
      ],
      1,
    );
    b.round(gold, 0.835, 1.696, 0.146 * s, 0.033, 0.033, 0.012, 0, 1);
    b.round(red, 0.835, 1.696, 0.158 * s, 0.017, 0.017, 0.005);
    b.joint = s < 0 ? 2 : 3;
    b.loft(
      coat,
      [
        [0.68, 1.85, 0.08 * s, 0.032],
        [0.606, 1.889, 0.171 * s, 0.067, 0.044],
        [0.541, 1.952, 0.252 * s, 0.053, 0.034],
        [0.472, 2.01, 0.313 * s, 0.003],
      ],
      9,
      0,
      cream,
    );
    b.loft(
      0xe0a783,
      [
        [0.69, 1.89, 0.132 * s, 0.006],
        [0.64, 1.918, 0.195 * s, 0.035, 0.017],
        [0.549, 1.973, 0.265 * s, 0.019, 0.013],
        [0.487, 2.008, 0.307 * s, 0.001],
      ],
      7,
    );
    b.joint = 1;
  }
  b.band(red, [1.082, 1.703, 0], -0.24, 0.118, 0.114, 0.036, gold);
  if (b.animal === 3) {
    // A faceted ruby in a brass noseband housing guides the team.
    b.cord(leather, 0.018, [
      [1.085, 1.809, 0],
      [1.141, 1.799, 0],
      [1.18, 1.787, 0],
    ]);
    b.cord(
      amber,
      0.009,
      [
        [1.085, 1.826, 0],
        [1.141, 1.816, 0],
        [1.18, 1.804, 0],
      ],
      1,
    );
    b.round(gold, 1.193, 1.755, 0, 0.058, 0.07, 0.089, -0.19, 1);
    b.round(0xff132b, 1.23, 1.77, 0, 0.068, 0.064, 0.075, 0, 2, 10);
    b.round(0xffc6a9, 1.264, 1.803, 0.044, 0.019, 0.013, 0.016, 0, 2);
  }
}

function* animal(b: Team) {
  const coat = coats[b.animal];
  b.joint = 0;
  b.loft(
    coat,
    [
      [-0.731, 1.141, 0, 0.05, 0.057],
      [-0.669, 1.148, 0, 0.198, 0.175],
      [-0.537, 1.164, 0, 0.277, 0.25],
      [-0.409, 1.174, 0, 0.295, 0.276],
      [-0.244, 1.169, 0, 0.282, 0.258],
      [-0.031, 1.139, 0, 0.316, 0.253],
      [0.16, 1.134, 0, 0.35, 0.267],
      [0.36, 1.155, 0, 0.354, 0.274],
      [0.529, 1.189, 0, 0.298, 0.232],
      [0.63, 1.21, 0, 0.191, 0.144],
      [0.65, 1.24, 0, 0.054, 0.034],
    ],
    16,
  );
  b.round(0xe6b783, 0.07, 0.89, 0, 0.47, 0.097, 0.203, -0.08, 0, 12);
  b.round(cream, -0.624, 1.182, 0, 0.117, 0.195, 0.19, 0.17);
  b.loft(
    coat,
    [
      [0.29, 1.188, 0, 0.229, 0.198],
      [0.413, 1.362, 0, 0.276, 0.224],
      [0.529, 1.527, 0, 0.233, 0.18],
      [0.646, 1.709, 0, 0.167, 0.149],
      [0.746, 1.857, 0, 0.121, 0.106],
    ],
    13,
  );
  b.loft(
    cream,
    [
      [0.532, 0.887, 0, 0.003],
      [0.627, 1.058, 0, 0.094, 0.14],
      [0.676, 1.224, 0, 0.121, 0.191],
      [0.709, 1.39, 0, 0.124, 0.161],
      [0.756, 1.595, 0, 0.069, 0.114],
      [0.797, 1.764, 0, 0.048, 0.083],
    ],
    12,
  );
  for (const s of flanks)
    for (let k = 0; k < 3; k++) {
      const x = 0.583 + k * 0.035,
        y = 1.064 + k * 0.08;
      b.loft(
        cream,
        [
          [x + 0.034, y + 0.157, 0.157 * s, 0.044],
          [x + 0.052, y + 0.042, 0.15 * s, 0.041],
          [x + 0.045, y - 0.114, 0.144 * s, 0.002],
        ],
        6,
      );
    }
  yield;
  // Saddle girth and broad collar with hand-spaced collar bells.
  b.band(wine, [0.184, 1.138, 0], 0.01, 0.364, 0.284, 0.114, amber);
  b.band(red, [0.51, 1.481, 0], 0.981, 0.289, 0.218, 0.099, gold);
  b.band(leather, [0.505, 1.476, 0], 0.981, 0.29, 0.22, 0.026, amber);
  for (const s of flanks) {
    const point = (x: number, y: number, z: number): Point => [x, y, s * z];
    const path = [
      point(-0.754, 1.168, 0),
      point(-0.711, 1.17, 0.125),
      point(-0.65, 1.175, 0.197),
      point(-0.43, 1.16, 0.286),
      point(-0.218, 1.16, 0.27),
      point(0.171, 1.17, 0.291),
      point(0.402, 1.179, 0.286),
      point(0.598, 1.201, 0.219),
      point(0.797, 1.238, 0.102),
      point(0.811, 1.24, 0),
    ];
    b.cord(leather, 0.037, path, 0, 7);
    b.cord(
      red,
      0.019,
      path.map(([x, y, z]) => [x, y, z + s * 0.026]),
      0,
      6,
    );
    b.cord(
      amber,
      0.008,
      path.map(([x, y, z]) => [x, y + 0.026, z + s * 0.026]),
      1,
    );
    b.cord(wine, 0.028, [
      point(0.52, 1.484, 0.219),
      point(0.415, 1.37, 0.224),
      point(0.297, 1.174, 0.295),
    ]);
    b.round(amber, 0.298, 1.175, 0.315 * s, 0.07, 0.07, 0.019, 0, 1, 10);
    b.round(wine, 0.298, 1.175, 0.334 * s, 0.052, 0.052, 0.012);
    b.round(gold, 0.298, 1.175, 0.346 * s, 0.028, 0.028, 0.011, 0, 1);
    for (const [x, y, z] of [
      [0.344, 1.524, 0.184],
      [0.485, 1.398, 0.236],
      [0.645, 1.306, 0.204],
      [0.76, 1.27, 0.116],
    ])
      b.bell(x, y, s * z, 0.035);
  }
  b.bell(0.829, 1.171, 0, 0.051);
  b.joint = 4;
  b.loft(
    cream,
    [
      [-0.57, 1.324, 0, 0.047],
      [-0.704, 1.339, 0, 0.076, 0.091],
      [-0.809, 1.299, 0, 0.063, 0.069],
      [-0.86, 1.247, 0, 0.005],
    ],
    9,
  );
  yield;
  head(b, coat);
  yield;
  for (let i = 0; i < 4; i++) leg(b, coat, i);
}

const shoulder = [0.403, 1.153],
  hip = [-0.428, 1.172];
const wrist = [0.433, 0.551],
  hock = [-0.54, 0.549];
const frontToe = [0.438, 0.123],
  rearToe = [-0.506, 0.123];
function leg(b: Team, coat: number, i: number) {
  const front = i < 2;
  const z = (i % 2 === 0 ? -1 : 1) * (front ? 0.161 : 0.151);
  b.joint = 5 + i * 3;
  b.loft(
    coat,
    front
      ? [
          [0.421, 1.289, z, 0.086, 0.066],
          [0.39, 1.139, z, 0.151, 0.119],
          [0.349, 0.961, z, 0.119, 0.104],
          [0.379, 0.843, z, 0.081, 0.073],
          [0.42, 0.695, z, 0.05, 0.046],
          [0.433, 0.553, z, 0.048, 0.042],
          [0.435, 0.524, z, 0.023, 0.019],
        ]
      : [
          [-0.448, 1.323, z, 0.082, 0.07],
          [-0.482, 1.212, z, 0.16, 0.128],
          [-0.475, 1.108, z, 0.197, 0.143],
          [-0.433, 1.017, z, 0.188, 0.122],
          [-0.389, 0.934, z, 0.156, 0.11],
          [-0.365, 0.849, z, 0.116, 0.098],
          [-0.409, 0.749, z, 0.094, 0.079],
          [-0.523, 0.605, z, 0.058, 0.054],
          [-0.544, 0.555, z, 0.049, 0.042],
          [-0.538, 0.513, z, 0.025, 0.019],
        ],
    10,
  );
  const [kx, ky] = front ? wrist : hock;
  const [x, y] = front ? frontToe : rearToe;
  b.joint++;
  b.round(0x6e3926, kx, ky, z, 0.054, 0.058, 0.049);
  b.loft(0x5c3224, [
    [kx, ky, z, 0.047, 0.043],
    [kx, 0.483, z, 0.039],
    [x - 0.009, 0.289, z, 0.028],
    [x, 0.196, z, 0.033],
    [x, y, z, 0.045],
  ]);
  b.loft(cream, [
    [x - 0.005, 0.255, z, 0.033],
    [x, 0.197, z, 0.037],
    [x, 0.146, z, 0.044],
    [x, 0.124, z, 0.04],
  ]);
  b.joint++;
  b.round(cream, x, y, z, 0.042, 0.041, 0.042);
  // Each cloven hoof has two flared toes and a small rear dewclaw.
  for (const s of flanks) {
    const lateral = z + 0.026 * s;
    b.loft(charcoal, [
      [x, y + 0.013, lateral, 0.031, 0.019],
      [x + 0.009, 0.093, lateral, 0.047, 0.026],
      [x + 0.024, 0.031, lateral, 0.071, 0.033],
      [x + 0.024, 0, lateral, 0.067, 0.032],
      [x + 0.024, 0, lateral, 0.001, 0.001],
    ]);
  }
  b.round(leather, x - 0.045, y - 0.018, z, 0.013, 0.023, 0.015, -0.26);
}

// One planar rigid transform per joint, with the lateral spread authored
// in the mesh. A child pivots about its bind-pose location in the parent.
function pivot(
  m: T.Vector4,
  parent: T.Vector4,
  x: number,
  y: number,
  angle: number,
) {
  const c = Math.cos(angle),
    s = Math.sin(angle);
  const a = parent.x * c - parent.y * s,
    b = parent.y * c + parent.x * s;
  m.set(
    a,
    b,
    parent.z + (parent.x - a) * x - (parent.y - b) * y,
    parent.w + (parent.y - b) * x + (parent.x - a) * y,
  );
}
function point(out: T.Vector3, m: T.Vector4, x: number, y: number, z: number) {
  return out.set(m.x * x - m.y * y + m.z, m.y * x + m.x * y + m.w, z);
}

function gait(poses: T.Vector4[], animal: number, t: number, flight: number) {
  const x = bodyX(animal);
  const base = joints * animal;
  const body = poses[base],
    head = poses[base + 1];
  const phase =
    t * tau * 1.37 + animal * 1.3 + 0.19 * Math.sin(t * 1.5 + animal);
  const lift =
    flight *
    (0.209 + 0.073 * Math.cos(phase * 2) + 0.032 * Math.sin(t * 4.7 + animal));
  const pitch = flight * (0.027 + 0.056 * Math.sin(phase - 0.4));
  // Let the runners unload before the wrists fold. Keep the last few
  // centimetres of descent vertical so every toe can settle flat again.
  const stride = flight * flight * (3 - 2 * flight);
  pivot(body, poses[count * joints], x, 1.136, pitch);
  body.w += lift;
  pivot(
    head,
    body,
    x + 0.709,
    1.822,
    0.036 * Math.sin(2 * t + animal) +
      flight * 0.064 * Math.sin(phase + 1) -
      (1 - flight) *
        0.134 *
        Math.max(0, Math.sin(1.31 * t + animal * 1.74)) ** 5,
  );
  for (let j = 0; j < 2; j++) {
    const twitch = Math.pow(
      Math.max(0, Math.sin(t * 2.65 + animal * 1.12 + j * 1.83)),
      16,
    );
    pivot(
      poses[base + 2 + j],
      head,
      x + 0.672,
      1.855,
      0.21 * twitch - 0.039 * Math.sin(t * 3 + animal + j),
    );
  }
  pivot(
    poses[base + 4],
    body,
    x - 0.625,
    1.32,
    -0.165 * Math.sin(t * 3 + animal) -
      flight * (0.34 + 0.19 * Math.sin(phase)),
  );
  for (let i = 0; i < 4; i++) {
    const front = i < 2;
    const a = phase + (i % 2 === 0 ? -0.37 : 0.37) + (front ? 0 : 1.77);
    const reach = Math.sin(a);
    const fold = Math.max(0, Math.cos(a));
    const drive = front
      ? 0.32 + 0.44 * reach + 0.22 * fold
      : -0.235 - 0.565 * reach - 0.14 * fold;
    const bend = front
      ? -0.08 - 0.55 * (1 - reach) - 0.54 * fold
      : 0.07 + 0.29 * (1 - reach) + 0.34 * fold;
    const toe = front
      ? -0.21 - 0.41 * fold
      : -0.49 + 0.22 * reach - 0.18 * fold;
    const [ax, ay] = front ? shoulder : hip,
      [bx, by] = front ? wrist : hock,
      [cx, cy] = front ? frontToe : rearToe;
    const j = base + 5 + i * 3;
    pivot(poses[j], body, x + ax, ay, drive * stride);
    pivot(poses[j + 1], poses[j], x + bx, by, bend * stride);
    pivot(poses[j + 2], poses[j + 1], x + cx, cy, toe * stride);
  }
}

// All traces and cheek reins are one dynamic batch. The ring endpoints
// follow the same joint matrices as the brass fastenings on the harness.
function makeTraces(poses: T.Vector4[]) {
  const steps = 11,
    sides = 5,
    total = count * 4 * (steps + 1) * sides;
  const vertices = new T.BufferAttribute(
    new Float32Array(total * 3),
    3,
  ).setUsage(T.DynamicDrawUsage);
  const normals = new T.BufferAttribute(
    new Float32Array(total * 3),
    3,
  ).setUsage(T.DynamicDrawUsage);
  const rgb: number[] = [],
    rig: number[] = [],
    indices: number[] = [];
  const tint = new T.Color();
  for (let i = 0; i < count * 4; i++) {
    for (let j = 0; j <= steps; j++) {
      const start = (i * (steps + 1) + j) * sides;
      for (let k = 0; k < sides; k++) {
        const trim = j === 1 || j === steps - 1;
        tint.setHex(trim ? gold : k === 4 ? red : i % 2 ? leather : wine);
        rgb.push(tint.r, tint.g, tint.b);
        rig.push(count * joints, trim ? 1 : 0);
        if (j) {
          const a = start + k,
            b = start + ((k + 1) % sides);
          indices.push(a - sides, b - sides, a, b - sides, b, a);
        }
      }
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', vertices);
  geometry.setAttribute('normal', normals);
  geometry.setAttribute('rig', new T.Float32BufferAttribute(rig, 2));
  geometry.setAttribute('color', new T.Float32BufferAttribute(rgb, 3));
  geometry.setIndex(indices);
  geometry.boundingSphere = new T.Sphere(new T.Vector3(4, 1, 0), 4.5);
  const start = new T.Vector3(),
    end = new T.Vector3(),
    path = new T.Vector3(),
    tangent = new T.Vector3(),
    north = new T.Vector3(0, 0, 1),
    u = new T.Vector3(),
    v = new T.Vector3(),
    n = new T.Vector3();
  function update(flight: number) {
    let index = 0;
    for (let i = 0; i < count; i++) {
      const x = bodyX(i),
        z = bodyZ(i);
      const body = poses[i * joints],
        head = poses[i * joints + 1];
      for (const s of flanks) {
        const lateral = z + s * 0.341;
        if (i < 2) start.set(1.42, 0.87, z > 0 ? 0.59 : -0.59);
        else
          point(start, poses[(i - 2) * joints], x - 3 + 0.298, 1.175, lateral);
        point(end, body, x + 0.298, 1.175, lateral);
        cord(0.017, 0.225 - 0.148 * flight, s * (i < 2 ? 0.118 : 0.077));
        start.copy(end);
        point(end, head, x + 0.835, 1.696, z + 0.16 * s);
        cord(0.009, 0.057, 0.062 * s);
      }
    }
    vertices.needsUpdate = normals.needsUpdate = true;
    function cord(r: number, sag: number, bow: number) {
      for (let j = 0; j <= steps; j++) {
        const t = j / steps;
        path.lerpVectors(start, end, t);
        path.y -= 4 * sag * t * (1 - t);
        path.z += 4 * bow * t * (1 - t);
        tangent.subVectors(end, start);
        tangent.y -= 4 * sag * (1 - 2 * t);
        tangent.z += 4 * bow * (1 - 2 * t);
        tangent.normalize();
        v.crossVectors(tangent, north).normalize();
        u.crossVectors(v, tangent);
        for (let k = 0; k < sides; k++) {
          const a = (tau * k) / sides;
          n.copy(u).multiplyScalar(Math.cos(a)).addScaledVector(v, Math.sin(a));
          vertices.setXYZ(
            index,
            path.x + r * n.x,
            path.y + r * n.y,
            path.z + r * n.z,
          );
          normals.setXYZ(index, n.x, n.y, n.z);
          index++;
        }
      }
    }
  }
  return { geometry, update };
}

// A soft moving rim, warm key and cool sky fill keep the coat readable
// without adding lights to the city or flattening all the shapes at night.
function finish(poses: T.Vector4[], night: { value: number }) {
  return new T.ShaderMaterial({
    uniforms: { poses: { value: poses }, night, seconds: { value: 0 } },
    toneMapped: false,
    vertexColors: true,
    vertexShader: `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      attribute vec2 rig;
      uniform float seconds;
      uniform vec4 poses[${count * joints + 1}];
      varying vec3 albedo, surface, eye;
      varying float sky, polish;
      void main(){
        vec4 m=poses[int(rig.x)];
        mat2 bend=mat2(m.x,m.y,-m.y,m.x);
        vec3 n=vec3(bend*normal.xy,normal.z);
        surface=normalMatrix*n;
        sky=n.y;
        albedo=color;
        polish=mod(rig.y,4.);
        vec2 p=position.xy;
        if(rig.y>3.5){
          float animal=floor(rig.x/${joints}.);
          float blink=smoothstep(.988,.9999,sin(seconds*(1.54+.07*animal)+2.17*animal));
          p.y=mix(p.y,1.85,.96*blink);
        }
        vec4 view=modelViewMatrix*vec4(bend*p+m.zw,position.z,1.);
        eye=-view.xyz;
        gl_Position=projectionMatrix*view;
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      uniform float night;
      varying vec3 albedo, surface, eye;
      varying float sky, polish;
      void main(){
        #include <logdepthbuf_fragment>
        vec3 n=normalize(surface);
        vec3 v=normalize(eye);
        vec3 key=normalize(vec3(.37,.74,.64));
        float light=max(dot(n,key),0.);
        float rim=pow(1.-clamp(dot(n,v),0.,1.),3.);
        float shine=pow(max(0.,dot(n,normalize(v+key))),32.);
        vec3 fill=mix(vec3(.38,.27,.25),vec3(.48,.56,.71),sky*.5+.5);
        vec3 rgb=albedo*(fill+vec3(1.,.84,.63)*light*(.87+.11*night));
        rgb+=vec3(1.,.76,.42)*(rim*(.12+.14*night)+shine*(.033+.83*polish));
        rgb+=albedo*polish*.39;
        if(polish>1.5)rgb=albedo*vec3(2.3,1.54,1.52);
        gl_FragColor=vec4(rgb,1.);
        #include <colorspace_fragment>
      }
    `,
  });
}

function ruby(night: { value: number }) {
  const material = new T.ShaderMaterial({
    uniforms: { night },
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    toneMapped: false,
    vertexShader: `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec2 disc;
      void main(){
        disc=uv*2.-1.;
        vec4 p=modelViewMatrix[3];
        float scale=length(modelMatrix[0].xyz);
        p.z+=.077*scale;
        p.xy+=(uv-.5)*max(.6*scale,-p.z*.009);
        gl_Position=projectionMatrix*p;
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      uniform float night;
      varying vec2 disc;
      void main(){
        #include <logdepthbuf_fragment>
        float d=dot(disc,disc);
        float a=.62*exp(-7.*d)+.28*exp(-40.*d);
        gl_FragColor=vec4(1.,.004,.012,a*(.45+.55*night));
        #include <colorspace_fragment>
      }`,
  });
  return new T.Mesh(new T.PlaneGeometry(0.12, 0.12), material);
}

export function makeReindeer() {
  return finishSteps(reindeerSteps());
}

// Build into the same indexed arrays in joint order. An interrupted build
// never publishes a partial team or uploads any buffers.
export function* reindeerSteps() {
  const group = new T.Group();
  group.name = 'Holiday caribou team';
  group.userData.sheltered = true;
  const poses = Array.from(
    { length: count * joints + 1 },
    () => new T.Vector4(1, 0, 0, 0),
  );
  const model = new Team();
  for (let i = 0; i < count; i++) {
    model.animal = i;
    yield* animal(model);
    yield;
  }
  const night = { value: 0 };
  const material = finish(poses, night);
  const team = new T.Mesh(yield* model.finish(), material);
  team.name = 'Caribou • four in hand';
  yield;
  const traces = makeTraces(poses);
  const lines = new T.Mesh(traces.geometry, material);
  lines.name = 'Caribou • traces and reins';
  const lamp = ruby(night);
  lamp.name = 'Caribou • ruby bridle lamp';
  team.raycast = lines.raycast = lamp.raycast = () => {};
  lamp.userData.excludeFromSSAO = true;
  group.add(team, lines, lamp);
  let disposed = false;
  function update(t: number, flight: number, level: number) {
    if (disposed) return;
    night.value = level;
    material.uniforms.seconds.value = t;
    for (let i = 0; i < count; i++) gait(poses, i, t, flight);
    traces.update(flight);
    point(
      lamp.position,
      poses[3 * joints + 1],
      bodyX(3) + 1.245,
      1.773,
      bodyZ(3),
    );
  }
  update(0, 0, 0);
  function dispose() {
    if (disposed) return;
    disposed = true;
    group.removeFromParent();
    group.clear();
    team.geometry.dispose();
    lines.geometry.dispose();
    material.dispose();
    lamp.geometry.dispose();
    lamp.material.dispose();
  }
  return { group, update, dispose };
}
