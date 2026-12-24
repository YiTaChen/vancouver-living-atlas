import * as T from 'three';
import type { CityEngine } from './engine';
import { districtAt, festivalIntensity } from './festival-districts';
import { hash } from './geo';

type Motif = 'Gastown' | 'Fir' | 'Vine' | 'Silk' | 'Star' | 'Jewel';
type XYZ = [number, number, number];
type Lamp = { point: T.Vector3; tint: T.Color; size: number };

const tau = Math.PI * 2;
const iron = 0x273331,
  bronze = 0x916139,
  gilt = 0xf6bb52,
  amber = 0xffc14b,
  warm = 0xffe2a0,
  pearl = 0xfff5cc,
  ice = 0xb8eaff,
  blue = 0x54b7ff,
  ruby = 0xd51231;
const pine = [0x134435, 0x20644c, 0x337754, 0x1c5639];
const capacity = 24;
const maxHalos = 160;

// Lamp templates are expanded once per style, only when a district is first
// reached. Every opaque part shares a single draw including the light bulbs.
export class Workshop {
  private xyz: number[] = [];
  private rgb: number[] = [];
  private watts: number[] = [];
  private indices: number[] = [];
  private tint = new T.Color();
  private point = new T.Vector3();
  private pose = new T.Object3D();
  private box = new T.BoxGeometry();
  private bead = new T.OctahedronGeometry(1);
  private jewel = new T.IcosahedronGeometry(1);
  private ball = new T.IcosahedronGeometry(1, 1);
  readonly lamps: Lamp[] = [];

  private vertex(x: number, y: number, z: number, light: number) {
    this.xyz.push(x, y, z);
    this.rgb.push(this.tint.r, this.tint.g, this.tint.b);
    this.watts.push(light);
    return this.watts.length - 1;
  }

  private stamp(shape: T.BufferGeometry, colour: number, light = 0) {
    this.pose.updateMatrix();
    const p = shape.getAttribute('position'),
      start = this.watts.length;
    this.tint.setHex(colour);
    for (let i = 0; i < p.count; i++) {
      const pt = this.point
        .fromBufferAttribute(p, i)
        .applyMatrix4(this.pose.matrix);
      this.vertex(pt.x, pt.y, pt.z, light);
    }
    for (let i = 0; i < (shape.index?.count ?? p.count); i++)
      this.indices.push(start + (shape.index ? shape.index.getX(i) : i));
  }

  private shape(
    geometry: T.BufferGeometry,
    colour: number,
    at: XYZ,
    light = 0,
  ) {
    this.pose.position.set(...at);
    this.pose.rotation.set(0, 0, 0);
    this.pose.scale.setScalar(1);
    this.stamp(geometry, colour, light);
    geometry.dispose();
  }

  ellipsoid(at: XYZ, scale: XYZ, colour: number, roll = 0, light = 0) {
    this.pose.position.set(...at);
    this.pose.rotation.set(0, 0, roll);
    this.pose.scale.set(...scale);
    this.stamp(this.jewel, colour, light);
  }

  stem(a: XYZ, b: XYZ, r: number, colour: number, light = 0) {
    const start = new T.Vector3(...a),
      end = new T.Vector3(...b);
    this.pose.position.lerpVectors(start, end, 0.5);
    this.pose.quaternion.setFromUnitVectors(
      new T.Vector3(0, 1, 0),
      this.point.subVectors(end, start).normalize(),
    );
    this.pose.scale.set(r, start.distanceTo(end) + r * 0.24, r);
    this.stamp(this.box, colour, light);
  }

  curve(path: XYZ[], radius: number, colour: number, steps: number, light = 0) {
    const line = new T.CatmullRomCurve3(path.map((p) => new T.Vector3(...p)));
    // A triangular section is sufficient for fine copper filaments.
    line.arcLengthDivisions = Math.max(24, steps * 3);
    this.shape(
      new T.TubeGeometry(line, steps, radius, radius <= 0.018 ? 3 : 5, false),
      colour,
      [0, 0, 0],
      light,
    );
  }

  turn(
    at: XYZ,
    profile: [number, number][],
    colour: number,
    segments = 12,
    light = 0,
  ) {
    this.shape(
      new T.LatheGeometry(
        profile.map(([r, y]) => new T.Vector2(r, y)),
        segments,
      ),
      colour,
      at,
      light,
    );
  }

  halo(at: XYZ, colour: number, size: number) {
    this.lamps.push({
      point: new T.Vector3(...at),
      tint: new T.Color(colour),
      size,
    });
  }

  light(at: XYZ, colour: number, r = 0.038, light = 1) {
    this.pose.position.set(...at);
    this.pose.rotation.set(0, 0, 0);
    this.pose.scale.setScalar(r);
    this.stamp(r > 0.12 ? this.ball : this.bead, colour, light);
    this.halo(at, colour, r > 0.12 ? r * 4.7 : r * 6.5);
  }

  // An embossed, two-sided folded star reads from either travel direction.
  star(x: number, y: number, r: number, points: number, cool: boolean) {
    const rim: number[] = [];
    this.tint.setHex(cool ? 0x80e9ff : 0xffbf4c);
    const front = this.vertex(x, y, r * 0.29, 0.56),
      back = this.vertex(x, y, -r * 0.29, 0.56);
    const corner = (i: number): XYZ => {
      const a = (tau * i) / (points * 2);
      const reach = r * (i % 2 ? 0.29 : points === 8 && i % 4 ? 0.67 : 1);
      return [x + Math.sin(a) * reach, y + Math.cos(a) * reach, 0];
    };
    for (let i = 0; i < 2 * points; i++) {
      this.tint.setHex(
        i % 2 ? (cool ? 0x093995 : 0x953004) : cool ? ice : amber,
      );
      rim.push(this.vertex(...corner(i), i % 2 ? 0.08 : 0.33));
    }
    for (let i = 0; i < rim.length; i++) {
      const prev = rim[(i + 1) % rim.length];
      this.indices.push(front, prev, rim[i], back, rim[i], prev);
      this.stem(corner(i), corner(i + 1), r * 0.046, cool ? ice : warm, 0.91);
      if (!(i % 2)) this.light(corner(i), pearl, r * 0.052);
    }
    this.halo([x, y, 0], cool ? 0x207eff : 0xff8811, r * 1.35);
  }

  ring(x: number, y: number) {
    this.shape(new T.TorusGeometry(0.519, 0.135, 6, 32), pine[0], [x, y, 0]);
    // Short opposing sprays break the edge; baubles and berries alternate.
    for (let i = 0; i < 40; i++) {
      const a = (i * tau) / 40,
        s = Math.sin(a),
        c = Math.cos(a);
      const reach = 0.545 + 0.048 * Math.cos(i * 4.1);
      for (const side of [-1, 1]) {
        const tint = pine[(i + (side + 1)) % 4];
        this.ellipsoid(
          [x + s * reach, y + c * reach, 0.078 * side],
          [0.176, 0.092, 0.071],
          tint,
          0.66 - a,
          0.036,
        );
        if (i % 4 === 0)
          this.ellipsoid(
            [x + 0.53 * s, y + 0.53 * c, 0.139 * side],
            [0.072, 0.072, 0.072],
            i % 8 === 0 ? gilt : ruby,
            0,
            0.13,
          );
        else if (i % 2)
          this.light(
            [x + 0.495 * s, y + 0.495 * c, 0.155 * side],
            i % 3 ? warm : pearl,
            0.035,
          );
      }
      if (i % 2 === 0)
        this.light(
          [x + 0.657 * s, y + 0.657 * c, 0],
          i % 3 ? amber : pearl,
          0.037,
        );
    }
    this.stem([x, y + 0.42, 0], [x, y + 0.236, 0], 0.017, gilt);
    this.star(x, y, 0.23, 5, false);
    this.bow(x, y - 0.526);
  }

  bow(x: number, y: number) {
    for (const side of [-1, 1]) {
      this.ellipsoid(
        [x + side * 0.214, y + 0.042, 0],
        [0.278, 0.186, 0.216],
        ruby,
        side * 0.229,
        0.18,
      );
      this.ellipsoid(
        [x + side * 0.23, y + 0.034, 0.061],
        [0.166, 0.081, 0.167],
        0x941121,
        side * 0.229,
        0.12,
      );
      // Flared ribbons with notched tips and gold piping.
      this.tint.setHex(0xe81128);
      const ids = [
        [0.02, 0.03],
        [0.194, 0.02],
        [0.346, -0.419],
        [0.216, -0.357],
        [0.164, -0.481],
        [0.076, -0.203],
      ].map(([xx, yy]) => this.vertex(x + side * xx, y + yy, 0.043, 0.163));
      for (let i = 1; i < ids.length - 1; i++)
        this.indices.push(ids[0], ids[i], ids[i + 1]);
      this.stem(
        [x + side * 0.19, y, 0.052],
        [x + side * 0.34, y - 0.405, 0.052],
        0.017,
        gilt,
        0.264,
      );
    }
    this.ellipsoid([x, y, 0], [0.131, 0.147, 0.241], 0xf32639, 0, 0.24);
    for (const side of [-1, 1]) this.light([x, y, side * 0.222], amber, 0.067);
  }

  geometry() {
    for (const g of [this.box, this.ball, this.bead, this.jewel]) g.dispose();
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.xyz, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(this.rgb, 3));
    g.setAttribute('lightLevel', new T.Float32BufferAttribute(this.watts, 1));
    g.setIndex(this.indices);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  }
}

// The atlas poles taper from 13 to 7 cm and the roadway is local -X.
// Sleeves sit around the existing pole; the municipal 8 m lamp stays intact.
function heritage(w: Workshop) {
  w.turn(
    [0, 0, 0],
    [
      [0.228, 0],
      [0.232, 0.091],
      [0.205, 0.161],
      [0.195, 0.498],
      [0.215, 0.571],
      [0.17, 0.715],
      [0.143, 0.855],
      [0.139, 3.77],
      [0.184, 3.865],
      [0.157, 4.03],
      [0.147, 5.56],
      [0.116, 5.91],
      [0.097, 7.85],
    ],
    iron,
    16,
  );
  for (let i = 0; i < 12; i++) {
    const a = (tau * i) / 12,
      x = 0.139 * Math.sin(a),
      z = 0.139 * Math.cos(a);
    w.stem([x, 0.849, z], [x, 3.771, z], 0.018, 0x3a4740);
  }
  for (const [y, r] of [
    [0.113, 0.226],
    [0.64, 0.204],
    [0.817, 0.172],
    [3.89, 0.191],
    [5.111, 0.208],
    [5.883, 0.176],
    [7.81, 0.13],
  ]) {
    w.turn(
      [0, y, 0],
      [
        [0.12, -0.065],
        [r, -0.019],
        [r, 0.025],
        [0.12, 0.07],
      ],
      bronze,
    );
  }
  for (let i = 0; i < 4; i++) {
    const a = (tau * (i + 0.5)) / 4;
    const point = (r: number, y: number): XYZ => [
      r * Math.sin(a),
      y,
      r * Math.cos(a),
    ];
    w.curve(
      [
        point(0.105, 5.07),
        point(0.33, 5.32),
        point(0.61, 5.36),
        point(0.704, 5.568),
      ],
      0.04,
      iron,
      9,
    );
    w.curve(
      [
        point(0.114, 5.56),
        point(0.285, 5.457),
        point(0.396, 5.441),
        point(0.42, 5.52),
        point(0.36, 5.54),
      ],
      0.024,
      bronze,
      8,
    );
    w.turn(
      point(0.704, 5.52),
      [
        [0.047, 0],
        [0.113, 0.056],
        [0.125, 0.122],
        [0.091, 0.158],
      ],
      bronze,
    );
    w.light(point(0.704, 5.859), 0xffe6b5, 0.222);
    w.turn(
      point(0.704, 6.048),
      [
        [0.111, 0],
        [0.111, 0.024],
        [0.043, 0.066],
        [0.014, 0.153],
      ],
      iron,
    );
  }
  // The upper four globes are on a shorter, offset set of arms.
  for (let i = 0; i < 4; i++) {
    const a = (tau * (i + 0.21)) / 4;
    const point = (r: number, y: number): XYZ => [
      r * Math.sin(a),
      y,
      r * Math.cos(a),
    ];
    w.curve(
      [
        point(0.1, 5.91),
        point(0.23, 6.08),
        point(0.414, 6.14),
        point(0.464, 6.256),
      ],
      0.037,
      iron,
      7,
    );
    w.turn(
      point(0.464, 6.21),
      [
        [0.044, 0],
        [0.11, 0.055],
        [0.093, 0.122],
      ],
      bronze,
      8,
    );
    w.light(point(0.464, 6.492), 0xfff1c6, 0.204);
    w.turn(
      point(0.464, 6.664),
      [
        [0.102, 0],
        [0.097, 0.032],
        [0.011, 0.131],
      ],
      iron,
      8,
    );
  }
  w.turn(
    [0, 6.49, 0],
    [
      [0.109, 0],
      [0.164, 0.15],
      [0.131, 0.24],
    ],
    bronze,
  );
  w.light([0, 6.963, 0], pearl, 0.278);
  w.turn(
    [0, 7.211, 0],
    [
      [0.159, 0],
      [0.152, 0.034],
      [0.123, 0.13],
      [0.111, 0.205],
    ],
    bronze,
  );
  w.curve(
    [
      [0, 7.44, 0],
      [-0.28, 7.545, 0],
      [-0.8, 7.636, 0],
      [-1.134, 7.838, 0],
    ],
    0.033,
    bronze,
    12,
  );
}

function garland(w: Workshop, accent: number) {
  const path: XYZ[] = [];
  for (let i = 0; i <= 56; i++) {
    const a = (i * tau) / 14;
    const r = 0.169 - i * 0.00061,
      y = 1.17 + i * 0.061;
    const s = Math.sin(a),
      c = Math.cos(a);
    path.push([r * s, y, r * c]);
    w.light(
      [(r + 0.059) * s, y, (r + 0.059) * c],
      i % 5 ? warm : accent,
      i % 3 ? 0.034 : 0.042,
    );
    if (i % 2 === 0)
      w.ellipsoid(
        [r * s, y - 0.018, r * c],
        [0.088, 0.117, 0.091],
        pine[i % 3],
        a,
        0.058,
      );
  }
  w.curve(path, 0.055, pine[0], 56);
}

// Robson Street's winter lights: swept gilded leaves, sapphire and lime glass.
function vine(w: Workshop) {
  const branch: XYZ[] = [
    [-0.08, 3.05, 0],
    [-0.8, 3.47, 0],
    [-1.12, 4.34, 0],
    [-0.72, 5.26, 0],
    [-0.65, 6.08, 0],
    [-1.13, 6.83, 0],
  ];
  w.curve(branch, 0.038, 0xf4ab47, 28, 0.74);
  w.curve(
    [
      [0, 3.24, 0],
      [-0.57, 3.57, 0],
      [-0.89, 4.4, 0],
      [-0.68, 5.19, 0],
    ],
    0.022,
    pearl,
    16,
    0.99,
  );
  w.curve(
    [
      [0, 6, 0],
      [-0.62, 5.96, 0],
      [-1.09, 5.46, 0],
      [-1.28, 4.84, 0],
    ],
    0.022,
    warm,
    16,
    1,
  );
  for (const [x, y, dx, dy] of [
    [-0.17, 3.14, -0.91, -0.04],
    [-0.81, 3.48, -0.86, 0.35],
    [-1.09, 4.16, -0.69, 0.74],
    [-0.88, 4.44, 0.56, 0.62],
    [-0.9, 4.96, -0.76, 0.91],
    [-0.65, 5.53, 0.37, 0.77],
    [-0.66, 6, -1.04, 0.51],
    [-0.95, 6.59, -0.48, 0.71],
    [-0.78, 6.32, 0.41, 0.81],
  ]) {
    const v = (t: number, bend: number): XYZ => [
      x + t * dx - bend * dy,
      y + t * dy + bend * dx,
      0,
    ];
    for (const [s, c] of [
      [1, 0xf8ac30],
      [-1, pearl],
    ]) {
      w.curve(
        [v(0, 0), v(0.33, 0.117 * s), v(0.66, 0.12 * s + 0.05), v(1, 0)],
        0.023,
        c,
        7,
        0.96,
      );
    }
    w.curve([v(0, 0), v(0.46, 0.025), v(0.754, 0.067)], 0.015, warm, 5, 0.72);
    w.light(v(1, 0), pearl, 0.035);
    w.halo(v(0.5, 0), warm, 0.65);
  }
  for (const [x, top, y, r, c] of [
    [-0.54, 3.555, 2.807, 0.197, 0x0048cd],
    [-1.46, 4.55, 4.041, 0.172, 0x65ce08],
    [-0.53, 4.85, 4.279, 0.213, 0x006add],
    [-1.32, 6.32, 5.76, 0.207, 0x0048cd],
    [-0.525, 6.805, 6.403, 0.146, 0x65ce08],
  ]) {
    w.stem([x, top, 0], [x, y + r, 0], 0.015, gilt, 0.65);
    w.turn(
      [x, y + r - 0.035, 0],
      [
        [0.073, 0],
        [0.064, 0.064],
        [0.012, 0.081],
      ],
      gilt,
      8,
      0.48,
    );
    w.light([x, y, 0], c, r, 0.51);
    for (const side of [-1, 1])
      w.light([x - 0.31 * r, y + 0.49 * r, side * 0.799 * r], ice, 0.028);
  }
}

function lantern(w: Workshop, x: number, y: number) {
  const profile: [number, number][] = [
    [0.247, -0.542],
    [0.417, -0.448],
    [0.54, -0.278],
    [0.586, 0],
    [0.54, 0.278],
    [0.417, 0.448],
    [0.247, 0.542],
  ];
  w.turn([x, y, 0], profile, 0xec1510, 20, 0.58);
  for (let i = 0; i < 12; i++) {
    const a = (i * tau) / 12;
    w.curve(
      profile.map(([r, h]) => [x + r * Math.cos(a), y + h, r * Math.sin(a)]),
      0.014,
      i % 2 ? 0xb81511 : amber,
      10,
      0.504,
    );
    for (const side of [-1, 1])
      w.light(
        [x + 0.34 * Math.cos(a), y + 0.503 * side, 0.34 * Math.sin(a)],
        warm,
        0.035,
      );
  }
  for (const side of [-1, 1]) {
    w.turn(
      [x, y + 0.551 * side, 0],
      [
        [0.27, -0.064],
        [0.292, -0.037],
        [0.27, 0.04],
        [0.21, 0.082],
      ],
      gilt,
      16,
      0.45,
    );
    w.turn(
      [x, y + 0.479 * side, 0],
      [
        [0.395, -0.016],
        [0.395, 0.016],
      ],
      amber,
      16,
      0.95,
    );
  }
  w.turn(
    [x, y - 0.684, 0],
    [
      [0.115, 0],
      [0.053, 0.083],
    ],
    ruby,
    8,
    0.4,
  );
  w.light([x, y - 0.677, 0], amber, 0.085);
  for (let i = -4; i <= 4; i++)
    w.stem(
      [x + i * 0.014, y - 0.7, 0],
      [x + i * 0.032, y - 1.05 + 0.02 * Math.abs(i), 0],
      0.027,
      i % 2 ? ruby : amber,
      0.41,
    );
  w.halo([x, y, 0], 0xff3214, 2.16);
}

function template(motif: Motif) {
  const w = new Workshop();
  if (motif === 'Gastown') heritage(w);
  garland(
    w,
    motif === 'Silk' || motif === 'Jewel'
      ? ruby
      : motif === 'Vine' || motif === 'Star'
        ? blue
        : amber,
  );
  if (motif === 'Vine') vine(w);
  else {
    const x = -1.048,
      y = 4.254;
    w.turn(
      [0, 5.144, 0],
      [
        [0.117, -0.139],
        [0.175, -0.088],
        [0.175, 0.088],
        [0.117, 0.139],
      ],
      bronze,
    );
    w.stem([-0.113, 5.144, 0], [-1.589, 5.144, 0], 0.074, iron);
    w.curve(
      [
        [0, 5.558, 0],
        [-0.45, 5.281, 0],
        [-0.968, 5.283, 0],
        [-1.343, 5.148, 0],
      ],
      0.029,
      bronze,
      10,
    );
    w.light([-1.59, 5.144, 0], amber, 0.072);
    w.stem([x, 5.155, 0], [x, y + 0.579, 0], 0.029, gilt, 0.34);
    if (motif === 'Silk') lantern(w, x, y);
    else if (motif === 'Gastown' || motif === 'Fir') w.ring(x, y);
    else {
      const cool = motif === 'Star';
      w.star(x, y, 0.629, cool ? 8 : 5, cool);
      const outline: XYZ[] = [];
      for (let i = 0; i <= 28; i++) {
        const a = (tau * i) / 28;
        const p: XYZ = [x + 0.745 * Math.cos(a), y + 0.745 * Math.sin(a), 0];
        outline.push(p);
        if (i < 28) w.light(p, i % 2 ? pearl : cool ? blue : ruby, 0.051);
      }
      w.curve(outline, 0.023, gilt, 32, 0.47);
      for (let i = -1; i <= 1; i++) {
        const xx = x + i * 0.394,
          tip = y - (i ? 0.816 : 1.09);
        w.stem(
          [xx, y - (i ? 0.627 : 0.74), 0],
          [xx, tip, 0],
          0.017,
          gilt,
          0.41,
        );
        w.ellipsoid(
          [xx, tip, 0],
          [0.091, 0.164, 0.091],
          cool ? blue : ruby,
          0,
          0.79,
        );
        w.light([xx, tip - 0.148, 0], pearl, 0.036);
      }
    }
  }
  return { geometry: w.geometry(), lamps: w.lamps };
}

const distanceFade = `
  float distanceFade(vec3 at) {
    vec3 delta=at-cameraPosition;
    return (1.-smoothstep(86.,133.,length(delta.xz))) *
      (1.-smoothstep(26.,40.,abs(delta.y)));
  }`;

export function enamel(night: { value: number }) {
  const material = new T.MeshStandardMaterial({
    roughness: 0.47,
    metalness: 0.2,
    side: T.DoubleSide,
    vertexColors: true,
  });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uFixtureNight = night;
    shader.vertexShader =
      `
      attribute float lightLevel;
      varying float vWatt;
      varying float vFade;
      ${distanceFade}
    ` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      vWatt=lightLevel;
      vFade=distanceFade((modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.)).xyz);
    `,
      );
    shader.fragmentShader =
      `
      uniform float uFixtureNight;
      varying float vWatt;
      varying float vFade;
    ` +
      shader.fragmentShader
        .replace(
          '#include <clipping_planes_fragment>',
          `
      #include <clipping_planes_fragment>
      if (vFade<1. && fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))))>=vFade) discard;
    `,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `
      #include <emissivemap_fragment>
      totalEmissiveRadiance+=diffuseColor.rgb*(vWatt*mix(.34,2.32,uFixtureNight)+.146*uFixtureNight);
    `,
        );
  };
  material.customProgramCacheKey = () => 'festival-enamel-1';
  return material;
}

// A single run of sprites for all active districts. Their centres are brought
// to the near edge of each bulb so its own glass doesn't mask the glow.
export function bulbs(e: CityEngine, limit = maxHalos * capacity) {
  const geometry = new T.BufferGeometry();
  const attribute = (name: string, n: number) => {
    const a = new T.BufferAttribute(new Float32Array(n * limit), n).setUsage(
      T.DynamicDrawUsage,
    );
    geometry.setAttribute(name, a);
    return a;
  };
  const position = attribute('position', 3),
    tint = attribute('tint', 3),
    radius = attribute('radius', 1);
  const height = { value: 1 };
  const material = new T.ShaderMaterial({
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    uniforms: {
      uNight: e.snowCover.night,
      uTime: e.uniforms?.time ?? { value: 0 },
      uHeight: height,
    },
    vertexShader: `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      uniform float uNight, uTime, uHeight;
      attribute vec3 tint;
      attribute float radius;
      varying vec4 vGlow;
      ${distanceFade}
      void main(){
        vec4 eye=modelViewMatrix*vec4(position,1.);
        eye.z+=radius*.21;
        gl_Position=projectionMatrix*eye;
        float px=uHeight*projectionMatrix[1][1]*radius/max(1.,-eye.z);
        gl_PointSize=clamp(px,2.,160.);
        float twinkle=.94+.06*sin(uTime*1.47+dot(position,vec3(7.,23.,11.)));
        float intensity=mix(.087,.92,uNight)*distanceFade(position)*twinkle;
        vGlow=vec4(tint,intensity*min(px*.59,1.));
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: `
      #include <logdepthbuf_pars_fragment>
      varying vec4 vGlow;
      void main(){
        #include <logdepthbuf_fragment>
        vec2 q=2.*gl_PointCoord-1.;
        float r=dot(q,q);
        float halo=exp(-29.*r)+.235*exp(-5.*r);
        gl_FragColor=vec4(vGlow.rgb,vGlow.a*halo);
        #include <colorspace_fragment>
      }`,
  });
  const points = new T.Points(geometry, material);
  points.name = 'Festival bulb halos';
  points.visible = false;
  points.frustumCulled = false;
  points.userData.excludeFromSSAO = true;
  points.raycast = () => {};
  const p = new T.Vector3();
  let count = 0;
  return {
    points,
    height,
    append(lamps: Lamp[], m: T.Matrix4) {
      for (const l of lamps) {
        p.copy(l.point).applyMatrix4(m);
        position.setXYZ(count, p.x, p.y, p.z);
        tint.setXYZ(count, l.tint.r, l.tint.g, l.tint.b);
        radius.setX(count, l.size);
        count++;
      }
    },
    flush() {
      geometry.setDrawRange(0, count);
      points.visible = count > 0;
      if (count)
        for (const a of [position, tint, radius]) {
          a.clearUpdateRanges();
          a.addUpdateRange(0, count * a.itemSize);
          a.needsUpdate = true;
        }
      count = 0;
    },
  };
}

function choose(x: number, z: number): Motif | null {
  const d = districtAt(x, z);
  const seed = Math.round(x) * 7919 + Math.round(z);
  const activity = festivalIntensity(x, z);
  const quiet = d === 'residential' || d === 'park';
  // The commercial streets have a continuous procession of motifs.
  // On quieter blocks the same occasional pole is chosen on every visit.
  const main =
    d === 'gastown' || d === 'robson' || d === 'chinatown' || d === 'granville';
  const density = main
    ? 1
    : quiet
      ? 0.042 + 0.41 * activity
      : 0.32 + 0.76 * activity;
  if (hash(seed) > density) return null;
  switch (d) {
    case 'gastown':
      return 'Gastown';
    case 'chinatown':
      return 'Silk';
    case 'robson':
      return 'Vine';
    case 'waterfront':
    case 'island':
      return 'Star';
    case 'granville':
      return 'Jewel';
    case 'westend':
    case 'downtown':
      return hash(seed + 7) < 0.44 ? 'Star' : 'Fir';
    default:
      return 'Fir';
  }
}

type Batch = { mesh: T.InstancedMesh; lamps: Lamp[] };
type Anchor = { i: number; distance: number; kind: Motif };

export function makeFixtures(e: CityEngine) {
  const group = new T.Group();
  group.name = 'District streetlamp decorations';
  group.userData.sheltered = true;
  group.visible = false;
  const glass = enamel(e.snowCover.night);
  const glow = bulbs(e);
  group.add(glow.points);
  const batches = new Map<Motif, Batch>();
  function batch(kind: Motif) {
    const prior = batches.get(kind);
    if (prior) return prior;
    const { geometry, lamps } = template(kind);
    const mesh = new T.InstancedMesh(geometry, glass, capacity);
    mesh.name = 'Festival poles • ' + kind;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.count = 0;
    mesh.raycast = () => {};
    group.add(mesh);
    const b = { mesh, lamps };
    batches.set(kind, b);
    return b;
  }
  const matrix = new T.Matrix4();
  const last = new T.Vector3();
  const facing = new T.Quaternion();
  const projection = new T.Matrix4();
  const frustum = new T.Frustum();
  const bounds = new T.Sphere();
  let source: T.InstancedMesh | undefined;
  let version = -1,
    length = 0,
    disposed = false;
  function update(camera: T.Camera) {
    if (disposed) return;
    glow.height.value = e.renderer.domElement?.height ?? 800;
    const poles = e.traffic?.lampPoles;
    const live = poles?.visible && e.roads.visible ? poles : undefined;
    const origin = camera.position;
    // A lamp impact zeros its matrix and increments the instance attribute
    // version. Resample immediately even when the driver has stopped moving.
    if (
      live &&
      live === source &&
      version === live.instanceMatrix.version &&
      length === live.count &&
      last.distanceToSquared(origin) < 9 &&
      Math.abs(facing.dot(camera.quaternion)) > 0.999 &&
      projection.equals(camera.projectionMatrix)
    )
      return;
    if (!source && !live) return;
    source = live;
    version = live?.instanceMatrix.version ?? -1;
    length = live?.count ?? 0;
    last.copy(origin);
    facing.copy(camera.quaternion);
    projection.copy(camera.projectionMatrix);
    for (const { mesh } of batches.values()) mesh.count = 0;
    if (live) {
      // The city updates decorations before rendering the current camera.
      // Compose its current pose here instead of using last frame's view.
      matrix.makeRotationFromQuaternion(facing).setPosition(origin).invert();
      frustum.setFromProjectionMatrix(matrix.premultiply(projection));
      const anchors: Anchor[] = [];
      const a = live.instanceMatrix.array;
      for (let i = 0; i < length; i++) {
        const j = i * 16,
          x = a[j + 12],
          y = a[j + 13],
          z = a[j + 14];
        if (!a[j + 5] || Math.abs(origin.y - y) > 44) continue;
        const distance = (origin.x - x) ** 2 + (origin.z - z) ** 2;
        if (distance > 137 ** 2) continue;
        // Keep one movement threshold of slack around all six planes.
        bounds.center.set(x, y + 4, z);
        bounds.radius = 8 + 0.093 * bounds.center.distanceTo(origin);
        if (!frustum.intersectsSphere(bounds)) continue;
        const kind = choose(x, z);
        if (kind) anchors.push({ i, kind, distance });
      }
      anchors.sort((a, b) => a.distance - b.distance);
      for (let k = 0; k < Math.min(capacity, anchors.length); k++) {
        const { i, kind } = anchors[k];
        const { mesh, lamps } = batch(kind);
        live.getMatrixAt(i, matrix);
        mesh.setMatrixAt(mesh.count++, matrix);
        glow.append(lamps, matrix);
      }
    }
    for (const { mesh } of batches.values()) {
      mesh.visible = mesh.count > 0;
      if (mesh.visible) {
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingSphere();
      }
    }
    glow.flush();
    group.visible = glow.points.visible;
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    group.removeFromParent();
    for (const { mesh } of batches.values()) {
      mesh.dispose();
      mesh.geometry.dispose();
    }
    glass.dispose();
    glow.points.geometry.dispose();
    glow.points.material.dispose();
    batches.clear();
    group.clear();
    source = undefined;
  }
  return { group, update, dispose };
}
