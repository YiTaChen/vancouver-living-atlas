import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { finishSteps } from './startup-steps';

type V = [number, number, number];
type Ring = [number, number, number, number, number]; // y, x, z, radii X and Z
const tau = Math.PI * 2;
const scarlet = 0xea1327,
  plum = 0x94102b,
  berry = 0xbf091c,
  oxblood = 0x520e21,
  gold = 0xffbd3c,
  brass = 0xcc7523,
  champagne = 0xffdf78,
  pearl = 0xfff1c7,
  wool = 0xfffff3,
  cream = 0xefe1c8,
  pine = 0x074c45,
  jade = 0x029775,
  leather = 0x39202a,
  boot = 0x291d28,
  peach = 0xffb88e,
  rouge = 0xef7962,
  rose = 0xe6484d;

// A soft key, cool skylight and warm bounce travel with the model. Use the
// same shader for wood, velvet, brass and lamp glass, including the tiny
// presents: strong silhouettes remain readable against a dark skyline.
function lacquer() {
  return new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: { night: { value: 0.5 }, seconds: { value: 0 } },
    vertexShader: `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      attribute vec3 pigment;
      attribute vec2 finish;
      varying vec3 paint, normalW, toEye;
      varying vec2 surface;
      void main(){
        vec4 world=modelMatrix*vec4(position,1.);
        normalW=mat3(modelMatrix)*normal;
        toEye=cameraPosition-world.xyz;
        paint=pigment;
        surface=finish;
        gl_Position=projectionMatrix*viewMatrix*world;
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      uniform float night,seconds;
      varying vec3 paint, normalW, toEye;
      varying vec2 surface;
      void main(){
        #include <logdepthbuf_fragment>
        vec3 n=normalize(normalW)*(gl_FrontFacing?1.:-1.);
        vec3 eye=normalize(toEye);
        vec3 key=normalize(vec3(.48,.76,.44));
        float light=.5+.5*dot(n,key);
        float sky=.5+.5*n.y;
        float edge=pow(1.-max(0.,dot(n,eye)),3.);
        float polish=surface.x;
        float emit=surface.y;
        vec3 fill=mix(vec3(.33,.22,.21),vec3(.53,.58,.7),sky);
        vec3 diffuse=fill+vec3(1.,.90,.75)*light*light*.86;
        diffuse+=vec3(.33,.19,.1)*max(dot(n,eye),0.);
        diffuse*=mix(vec3(1.),vec3(.85,.78,.83),night);
        vec3 lit=paint*diffuse;
        lit+=edge*mix(vec3(.05,.06,.08),vec3(.31,.23,.14),polish);
        vec3 sheen=mix(vec3(1.),paint,polish);
        float shine=pow(max(0.,dot(n,normalize(eye+key))),mix(18.,76.,polish));
        lit+=sheen*(.024+polish*1.35)*shine;
        lit+=paint*polish*pow(sky,5.)*.56;
        lit+=paint*emit*(1.+night*1.12)*(.98+.02*sin(seconds*3.7));
        gl_FragColor=vec4(lit,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

// Merge all the fixed pieces in each moving part as it is sculpted. Only
// the joint transforms and the two lighting uniforms change during travel.
class Sculpt {
  private xyz: number[] = [];
  private normals: number[] = [];
  private rgb: number[] = [];
  private finish: number[] = [];
  private indices: number[] = [];
  private tint = new T.Color();
  private pos = new T.Vector3();
  private n = new T.Vector3();
  private normalMatrix = new T.Matrix3();
  private pose = new T.Object3D();
  private medium = new T.SphereGeometry(1, 11, 7);
  private fine = new T.SphereGeometry(1, 19, 13);
  private small = new T.SphereGeometry(1, 8, 5);
  private bead = new T.IcosahedronGeometry(1);
  private box = new T.BoxGeometry();

  private stamp(g: T.BufferGeometry, c: number, polish = 0, light = 0) {
    this.pose.updateMatrix();
    this.normalMatrix.getNormalMatrix(this.pose.matrix);
    this.tint.setHex(c);
    const start = this.xyz.length / 3;
    const p = g.getAttribute('position'),
      n = g.getAttribute('normal');
    for (let i = 0; i < p.count; i++) {
      const v = this.pos
        .fromBufferAttribute(p, i)
        .applyMatrix4(this.pose.matrix);
      const q = this.n
        .fromBufferAttribute(n, i)
        .applyMatrix3(this.normalMatrix)
        .normalize();
      this.xyz.push(v.x, v.y, v.z);
      this.normals.push(q.x, q.y, q.z);
      this.rgb.push(this.tint.r, this.tint.g, this.tint.b);
      this.finish.push(polish, light);
    }
    const ix = g.index;
    if (ix)
      for (let i = 0; i < ix.count; i++) this.indices.push(start + ix.getX(i));
    else for (let i = 0; i < p.count; i++) this.indices.push(start + i);
  }

  private transform(v: V, scale: V, rot: V = [0, 0, 0]) {
    this.pose.position.set(...v);
    this.pose.scale.set(...scale);
    this.pose.rotation.set(...rot);
  }

  shape(
    g: T.BufferGeometry,
    c: number,
    v: V = [0, 0, 0],
    polish = 0,
    light = 0,
    rot?: V,
  ) {
    this.transform(v, [1, 1, 1], rot);
    this.stamp(g, c, polish, light);
    g.dispose();
  }

  oval(c: number, at: V, r: V, rot?: V, polish = 0, light = 0) {
    this.transform(at, r, rot);
    const size = Math.max(...r);
    this.stamp(
      size < 0.025
        ? this.bead
        : size < 0.082
          ? this.small
          : size < 0.246
            ? this.medium
            : this.fine,
      c,
      polish,
      light,
    );
  }

  block(c: number, at: V, size: V, bevel = 0, polish = 0, rot?: V) {
    if (bevel > 0)
      this.shape(
        new RoundedBoxGeometry(...size, 1, bevel),
        c,
        at,
        polish,
        0,
        rot,
      );
    else {
      this.transform(at, size, rot);
      this.stamp(this.box, c, polish);
    }
  }

  wire(
    c: number,
    r: number,
    pts: V[],
    polish = 0,
    light = 0,
    steps = pts.length * 3,
  ) {
    const curve = new T.CatmullRomCurve3(pts.map((p) => new T.Vector3(...p)));
    curve.arcLengthDivisions = steps * 3;
    this.shape(
      new T.TubeGeometry(
        curve,
        Math.max(2, Math.ceil(steps * 0.85)),
        r,
        r < 0.015 ? 4 : r < 0.032 ? 5 : 7,
      ),
      c,
      [0, 0, 0],
      polish,
      light,
    );
  }

  // Shared indexed loops for the folded velvet, leather and fluted brass.
  private loops(
    c: number,
    sections: number,
    sides: number,
    point: (i: number, a: number) => V,
    polish: number,
    light: number,
  ) {
    const verts: number[] = [],
      indices: number[] = [];
    for (let i = 0; i < sections; i++)
      for (let j = 0; j < sides; j++) {
        verts.push(...point(i, (j * tau) / sides));
        if (!i) continue;
        const a = i * sides + j,
          b = i * sides + ((j + 1) % sides);
        indices.push(a - sides, a, b, b, b - sides, a - sides);
      }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(verts, 3));
    g.setIndex(indices);
    g.computeVertexNormals();
    this.shape(g, c, [0, 0, 0], polish, light);
  }

  loft(c: number, rings: Ring[], polish = 0, light = 0, sides = 24, folds = 0) {
    this.loops(
      c,
      rings.length,
      sides,
      (i, a) => {
        const [y, x, z, rx, rz] = rings[i];
        const k = 1 + folds * Math.cos(8 * a + i * 0.23);
        return [x + Math.cos(a) * rx * k, y, z + Math.sin(a) * rz * k];
      },
      polish,
      light,
    );
  }

  // Taper a brush stroke along a 3D spline, transporting a normal to keep
  // tight bends smooth. Used for locks of hair, the hat and runner curls.
  stroke(
    c: number,
    path: [number, number, number, number][],
    polish = 0,
    light = 0,
    sides = 9,
  ) {
    const spline = new T.CatmullRomCurve3(
      path.map(([x, y, z]) => new T.Vector3(x, y, z)),
    );
    const steps = (path.length - 1) * 4;
    const u = new T.Vector3(0, 0, 1),
      v = new T.Vector3();
    const centre = new T.Vector3(),
      axis = new T.Vector3();
    let radius = 0;
    this.loops(
      c,
      steps + 1,
      sides,
      (i, a) => {
        if (a === 0) {
          spline.getPoint(i / steps, centre);
          spline.getTangent(i / steps, axis);
          if (!i && Math.abs(axis.z) > 0.87) u.set(1, 0, 0);
          v.crossVectors(u, axis).normalize();
          u.crossVectors(axis, v).normalize();
          const j = Math.min(Math.floor(i / 4), path.length - 2);
          radius = T.MathUtils.lerp(path[j][3], path[j + 1][3], i / 4 - j);
        }
        const s = radius * Math.sin(a),
          q = radius * Math.cos(a);
        return [
          centre.x + u.x * q + v.x * s,
          centre.y + u.y * q + v.y * s,
          centre.z + u.z * q + v.z * s,
        ];
      },
      polish,
      light,
    );
  }

  torus(
    c: number,
    at: V,
    r: number,
    thick: number,
    rot: V = [0, 0, 0],
    polish = 0.7,
  ) {
    this.shape(new T.TorusGeometry(r, thick, 5, 20), c, at, polish, 0, rot);
  }

  mesh(name: string, material: T.Material) {
    return finishSteps(this.meshSteps(name, material));
  }

  *meshSteps(name: string, material: T.Material) {
    const g = new T.BufferGeometry();
    for (const [name, data, n] of [
      ['position', this.xyz, 3],
      ['normal', this.normals, 3],
      ['pigment', this.rgb, 3],
      ['finish', this.finish, 2],
    ] as const) {
      g.setAttribute(name, new T.Float32BufferAttribute(data, n));
    }
    g.setIndex(this.indices);
    yield;
    g.computeBoundingSphere();
    for (const primitive of [
      this.medium,
      this.fine,
      this.small,
      this.box,
      this.bead,
    ])
      primitive.dispose();
    const mesh = new T.Mesh(g, material);
    mesh.name = name;
    mesh.raycast = () => {};
    mesh.userData.sheltered = true;
    return mesh;
  }
}

const paper = [
  [0xd51033, 0xffc74e, 0xffe687],
  [0x008676, 0xffc65f, 0xfff3bf],
  [0xd08828, 0xbd1531, 0xffeeae],
  [0x1879bb, 0xf0edf8, 0xfadf71],
  [0x8c2862, 0xffc657, 0xffeceb],
];

function parcel(
  w: Sculpt,
  variant: number,
  x: number,
  y: number,
  z: number,
  size: number,
  bow = true,
) {
  const [wrap, satin, edge] =
    paper[Math.abs(Math.trunc(variant)) % paper.length];
  const scale = (p: V): V => [p[0] * size, p[1] * size, p[2] * size];
  const point = (p: V): V => [
    x + p[0] * size,
    y + p[1] * size,
    z + p[2] * size,
  ];
  w.block(
    wrap,
    point([0, 0.355, 0]),
    scale([0.955, 0.71, 0.879]),
    0.024 * size,
    0.1,
  );
  w.block(
    wrap,
    point([0, 0.722, 0]),
    scale([1, 0.137, 0.918]),
    0.017 * size,
    0.17,
  );
  w.block(edge, point([0, 0.671, 0]), scale([1.006, 0.023, 0.921]), 0, 0.54);
  for (const side of [-1, 1]) {
    w.block(
      satin,
      point([0, 0.4, side * 0.444]),
      scale([0.152, 0.782, 0.034]),
      0,
      0.53,
    );
    w.block(
      satin,
      point([side * 0.481, 0.4, 0]),
      scale([0.046, 0.782, 0.152]),
      0,
      0.53,
    );
    for (let i = 0; i < 4; i++) {
      const px = i % 2 ? 0.275 : -0.275,
        py = i < 2 ? 0.179 : 0.483;
      w.oval(
        edge,
        point([px, py, 0.441 * side]),
        scale([0.028, 0.028, 0.008]),
        undefined,
        0.51,
      );
      w.oval(
        edge,
        point([0.478 * side, py, px]),
        scale([0.008, 0.028, 0.028]),
        undefined,
        0.51,
      );
    }
  }
  w.block(satin, point([0, 0.799, 0]), scale([0.158, 0.036, 0.924]), 0, 0.55);
  w.block(satin, point([0, 0.801, 0]), scale([1.009, 0.028, 0.158]), 0, 0.55);
  if (!bow) return;
  for (let i = 0; i < 4; i++) {
    const a = ((i + 0.41) * tau) / 4;
    const knot = (r: number, h: number, s: number): V =>
      point([
        r * Math.cos(a) - s * Math.sin(a),
        h,
        r * Math.sin(a) + s * Math.cos(a),
      ]);
    w.wire(
      satin,
      0.04 * size,
      [
        knot(0, 0.846, 0),
        knot(0.174, 1.015, -0.018),
        knot(0.305, 0.988, 0),
        knot(0.29, 0.89, 0.033),
        knot(0, 0.845, 0),
      ],
      0.57,
      0.047,
      13,
    );
  }
  w.oval(
    edge,
    point([0, 0.904, 0]),
    scale([0.111, 0.092, 0.112]),
    undefined,
    0.67,
  );
}

export function makeGift(variant: number) {
  const gift = new T.Group();
  gift.name = 'Ribboned parcel';
  gift.userData.sheltered = true;
  const w = new Sculpt();
  parcel(w, variant, 0, 0, 0, 0.85);
  gift.add(w.mesh('Lidded box and satin rosette', lacquer()));
  return gift;
}

// Outer profile from the raised seat down to the turned prow.
const rail: [number, number][] = [
  [-1.43, 1.262],
  [-1.331, 1.168],
  [-1.12, 1.133],
  [-0.782, 1.157],
  [-0.543, 1.315],
  [-0.395, 1.279],
  [-0.228, 1.052],
  [0.055, 0.953],
  [0.46, 0.868],
  [0.761, 0.896],
  [0.995, 1.041],
  [1.166, 1.224],
  [1.313, 1.253],
  [1.404, 1.219],
];
const sill: [number, number][] = [
  [1.27, 0.85],
  [1.105, 0.577],
  [0.929, 0.475],
  [0.566, 0.414],
  [-0.36, 0.402],
  [-0.961, 0.46],
  [-1.145, 0.565],
  [-1.268, 0.788],
  [-1.395, 1.121],
];

function lantern(w: Sculpt, s: number) {
  const x = 1.2,
    z = 0.65 * s,
    y = 1.34;
  const profile = (p: [number, number][]): Ring[] =>
    p.map(([h, r]) => [y + h, x, z, r, Math.min(0.129, r)]);
  w.loft(
    brass,
    profile([
      [-0.385, 0.037],
      [-0.225, 0.048],
      [-0.186, 0.121],
      [-0.147, 0.117],
      [-0.128, 0.09],
    ]),
    0.84,
    0,
    8,
  );
  w.loft(
    0xffc345,
    profile([
      [-0.14, 0.098],
      [0.104, 0.14],
      [0.13, 0.121],
    ]),
    0.18,
    1.62,
    8,
  );
  w.loft(
    brass,
    profile([
      [0.107, 0.141],
      [0.133, 0.161],
      [0.152, 0.156],
      [0.221, 0.062],
      [0.239, 0.031],
      [0.278, 0],
    ]),
    0.83,
    0.05,
    8,
  );
  for (let i = 0; i < 4; i++) {
    const a = (i * tau) / 4,
      c = Math.cos(a),
      d = Math.sin(a);
    w.wire(
      0x7a4721,
      0.012,
      [
        [x + c * 0.103, y - 0.158, z + d * 0.103],
        [x + c * 0.146, y + 0.121, z + d * 0.117],
      ],
      0.8,
      0,
      2,
    );
  }
  w.torus(gold, [x, y + 0.278, z], 0.043, 0.01);
  w.oval(pearl, [x, y - 0.153, z], [0.122, 0.02, 0.122], undefined, 0.6, 0.29);
}

function* filigree(w: Sculpt, s: number) {
  const side = (path: [number, number][], z = 0.691): V[] =>
    path.map(([x, y]) => [x, y, s * z]);
  w.wire(gold, 0.039, side(rail, 0.658), 0.79, 0.086, 53);
  for (const [x, y] of [rail[0], rail[rail.length - 1]])
    w.oval(gold, [x, y, s * 0.657], [0.064, 0.066, 0.063], undefined, 0.78);
  w.wire(brass, 0.029, side(sill, 0.649), 0.72, 0.027, 34);
  w.wire(
    champagne,
    0.013,
    side([
      [-1.345, 1.1],
      [-1.05, 1.05],
      [-0.815, 1.076],
      [-0.582, 1.215],
      [-0.446, 1.143],
      [-0.22, 0.949],
      [0.15, 0.832],
      [0.617, 0.769],
      [0.909, 0.867],
      [1.219, 1.126],
      [1.33, 1.154],
    ]),
    0.71,
    0.089,
    34,
  );
  w.wire(
    gold,
    0.015,
    side([
      [-1.254, 0.936],
      [-1.089, 0.645],
      [-0.884, 0.555],
      [-0.439, 0.493],
      [0.413, 0.494],
      [0.909, 0.552],
      [1.104, 0.686],
      [1.265, 0.971],
    ]),
    0.75,
    0.065,
    29,
  );
  for (const outline of [
    [
      [-0.286, 0.691],
      [-0.515, 0.711],
      [-0.724, 0.878],
      [-0.643, 1.023],
      [-0.532, 0.948],
      [-0.602, 0.905],
    ],
    [
      [-0.352, 0.653],
      [-0.621, 0.601],
      [-0.834, 0.692],
      [-0.998, 0.931],
      [-1.126, 0.873],
      [-1.058, 0.799],
    ],
    [
      [0.111, 0.65],
      [0.273, 0.626],
      [0.475, 0.677],
      [0.763, 0.683],
      [0.996, 0.778],
      [1.051, 0.933],
      [0.964, 0.9],
    ],
  ] as [number, number][][])
    w.wire(gold, 0.016, side(outline), 0.76, 0.051, 25);
  for (const [x, y] of [
    [-0.602, 0.905],
    [-1.058, 0.799],
    [0.964, 0.9],
  ]) {
    w.oval(
      champagne,
      [x, y, s * 0.692],
      [0.034, 0.033, 0.024],
      undefined,
      0.62,
      0.13,
    );
  }
  yield;
  // A gilded compass rose with an enamel field and raised crystal boss.
  const cx = -0.092,
    cy = 0.704;
  w.oval(pine, [cx, cy, s * 0.686], [0.205, 0.19, 0.026], undefined, 0.42);
  w.torus(gold, [cx, cy, s * 0.707], 0.198, 0.023);
  for (let i = 0; i < 8; i++) {
    const a = (tau * i) / 8,
      dx = Math.cos(a),
      dy = Math.sin(a);
    w.oval(
      i % 2 ? champagne : gold,
      [cx + dx * 0.086, cy + dy * 0.086, s * 0.721],
      [i % 2 ? 0.053 : 0.093, 0.026, 0.017],
      [0, 0, a],
      0.78,
      0.13,
    );
  }
  w.oval(
    pearl,
    [cx, cy, s * 0.745],
    [0.039, 0.039, 0.034],
    undefined,
    0.4,
    0.71,
  );
  for (let i = 1; i < rail.length - 1; i++) {
    const [x, y] = rail[i];
    w.oval(
      pearl,
      [x, y, s * 0.692],
      [0.024, 0.024, 0.023],
      undefined,
      0.4,
      0.93,
    );
  }
}

function* runner(w: Sculpt, s: number) {
  const z = 0.552 * s;
  const rail: V[] = [
    [-1.554, 0.233, z],
    [-1.426, 0.145, z],
    [-1.185, 0.067, z],
    [-0.82, 0.05, z],
    [0.46, 0.05, z],
    [0.915, 0.053, z],
    [1.271, 0.113, z],
    [1.515, 0.282, z],
    [1.568, 0.49, z],
    [1.454, 0.599, z],
    [1.354, 0.563, z],
    [1.336, 0.464, z],
    [1.42, 0.454, z],
  ];
  // Flat ground-bearing shoe below the rolled brass edge.
  w.block(brass, [-0.129, 0.009, z], [1.55, 0.018, 0.061], 0.008, 0.84);
  w.wire(gold, 0.046, rail, 0.84, 0.068, 50);
  w.wire(
    0xffe297,
    0.013,
    rail.map(([x, y]) => [x, y, z + s * 0.042]),
    0.87,
    0.09,
    50,
  );
  w.oval(champagne, [1.42, 0.454, z], [0.057, 0.057, 0.064], undefined, 0.83);
  yield;
  w.oval(
    brass,
    [-1.554, 0.231, z],
    [0.077, 0.061, 0.052],
    [0, 0, -0.338],
    0.78,
  );
  for (const x of [-0.914, 0.726]) {
    for (const d of [-1, 1]) {
      w.wire(
        brass,
        0.034,
        [
          [x, 0.064, z],
          [x + d * 0.132, 0.117, z],
          [x + d * 0.136, 0.282, z],
          [x + d * 0.282, 0.51, z],
        ],
        0.74,
        0.02,
        12,
      );
      w.wire(
        gold,
        0.019,
        [
          [x, 0.118, z],
          [x + d * 0.086, 0.234, z],
          [x + d * 0.195, 0.236, z],
          [x + d * 0.205, 0.171, z],
          [x + d * 0.152, 0.168, z],
        ],
        0.8,
        0.02,
        12,
      );
    }
    w.oval(gold, [x, 0.136, z], [0.073, 0.064, 0.056], undefined, 0.8);
    w.block(oxblood, [x, 0.46, z], [0.486, 0.077, 0.127], 0.024, 0.2);
  }
  w.wire(
    gold,
    0.014,
    [
      [-0.739, 0.397, z],
      [-0.376, 0.249, z],
      [-0.046, 0.333, z],
      [0.314, 0.224, z],
      [0.656, 0.405, z],
    ],
    0.82,
    0.11,
    26,
  );
  for (const [x, y] of [
    [-0.376, 0.25],
    [0.314, 0.226],
  ]) {
    w.loft(
      gold,
      [
        [y - 0.1, x, z, 0.066, 0.066],
        [y - 0.075, x, z, 0.063, 0.063],
        [y - 0.031, x, z, 0.041, 0.041],
        [y - 0.016, x, z, 0.039, 0.039],
        [y, x, z, 0.008, 0.008],
      ],
      0.89,
      0.09,
      10,
    );
    w.oval(brass, [x, y - 0.105, z], [0.021, 0.023, 0.021], undefined, 0.7);
  }
}

function* carriage(w: Sculpt) {
  w.block(oxblood, [-0.048, 0.528, 0], [2.28, 0.176, 1.255], 0.082, 0.28);
  w.block(0x743024, [-0.079, 0.639, 0], [2.193, 0.101, 1.213], 0.031, 0.28);
  yield;
  // Rolled rear back and prow shells enclose a fully lined footwell.
  for (const [points, colour] of [
    [
      [
        [-1.075, 0.486],
        [-1.246, 0.688],
        [-1.425, 1.219],
        [-1.349, 1.248],
        [-1.184, 0.801],
        [-0.952, 0.549],
      ],
      berry,
    ],
    [
      [
        [0.923, 0.486],
        [1.149, 0.631],
        [1.362, 1.099],
        [1.401, 1.231],
        [1.33, 1.232],
        [1.179, 0.94],
        [0.842, 0.604],
      ],
      scarlet,
    ],
  ] as [[number, number][], number][]) {
    const path = new T.Shape(points.map((p) => new T.Vector2(...p)));
    w.shape(
      new T.ExtrudeGeometry(path, { depth: 1.211, bevelEnabled: false }),
      colour,
      [0, 0, -0.606],
      0.28,
    );
  }
  yield;
  for (const [x, y] of [
    [-1.397, 1.237],
    [1.37, 1.218],
  ]) {
    w.wire(
      gold,
      0.049,
      [
        [x, y, -0.656],
        [x, y + 0.064, 0],
        [x, y, 0.656],
      ],
      0.81,
      0.04,
      16,
    );
    w.wire(
      brass,
      0.017,
      [
        [x, y - 0.109, -0.6],
        [x, y - 0.08, 0],
        [x, y - 0.109, 0.6],
      ],
      0.76,
      0.04,
      16,
    );
  }
  yield;
  w.block(oxblood, [-0.186, 0.886, 0], [0.77, 0.355, 1.13], 0.092, 0.24);
  w.block(pine, [-0.19, 1.051, 0], [0.838, 0.17, 1.171], 0.077, 0.13);
  w.block(
    oxblood,
    [-0.507, 1.254, 0],
    [0.158, 0.781, 1.174],
    0.071,
    0.28,
    [0, 0, 0.202],
  );
  w.block(
    pine,
    [-0.426, 1.29, 0],
    [0.165, 0.713, 1.128],
    0.081,
    0.25,
    [0, 0, 0.205],
  );
  w.wire(
    gold,
    0.031,
    [
      [-0.559, 1.619, -0.575],
      [-0.584, 1.662, 0],
      [-0.559, 1.619, 0.575],
    ],
    0.8,
    0.12,
    16,
  );
  yield;
  const side = new T.Shape([...rail, ...sill].map((p) => new T.Vector2(...p)));
  for (const s of [-1, 1]) {
    w.shape(
      new T.ExtrudeGeometry(side, {
        depth: 0.055,
        bevelEnabled: true,
        bevelSegments: 2,
        bevelThickness: 0.015,
        bevelSize: 0.013,
      }),
      scarlet,
      [0, 0, s * 0.628 - 0.0275],
      0.245,
    );
    yield;
    yield* filigree(w, s);
    yield;
    yield* runner(w, s);
    yield;
    lantern(w, s);
    w.torus(gold, [1.42, 0.87, s * 0.59], 0.062, 0.014);
    w.wire(
      brass,
      0.029,
      [
        [1.2, 0.831, s * 0.563],
        [1.372, 0.865, s * 0.59],
      ],
      0.69,
      0,
      3,
    );
    yield;
  }
  // Raised luggage-board trim and mirrored gilded swags across the back.
  for (const side of [-1, 1]) {
    w.wire(
      gold,
      0.019,
      [
        [-1.373, 1.027, side * 0.58],
        [-1.327, 0.908, side * 0.443],
        [-1.302, 0.875, side * 0.295],
        [-1.333, 0.923, side * 0.15],
        [-1.369, 1.044, 0],
      ],
      0.8,
      0.064,
    );
    w.wire(
      brass,
      0.016,
      [
        [-1.281, 0.819, side * 0.531],
        [-1.24, 0.695, side * 0.344],
        [-1.216, 0.653, 0],
      ],
      0.65,
    );
    for (let i = 0; i < 3; i++) {
      const z = side * (0.153 + 0.142 * i);
      w.oval(
        pearl,
        [i === 1 ? -1.32 : -1.351, i === 1 ? 0.865 : 0.929, z],
        [0.034, 0.034, 0.034],
        undefined,
        0.7,
        0.253,
      );
    }
  }
  w.shape(
    new T.TorusGeometry(0.124, 0.015, 6, 24).rotateY(Math.PI / 2),
    gold,
    [-1.338, 0.956, 0],
    0.75,
    0.057,
    [0, 0, 0.354],
  );
  for (let i = 0; i < 8; i++) {
    const a = (tau * i) / 8;
    w.oval(
      champagne,
      [
        -1.357 - 0.018 * Math.cos(a),
        0.952 + 0.045 * Math.cos(a),
        0.049 * Math.sin(a),
      ],
      [0.021, i % 2 ? 0.043 : 0.064, 0.018],
      [a, 0, 0.354],
      0.69,
      0.076,
    );
  }
  yield;
  // Front wreath around a luminous brass star.
  w.shape(
    new T.TorusGeometry(0.188, 0.043, 8, 30).rotateY(Math.PI / 2),
    pine,
    [1.314, 0.922, 0],
    0.14,
    0,
    [0, 0, -0.427],
  );
  for (let j = 0; j < 24; j++) {
    const a = (tau * j) / 24;
    w.oval(
      j % 2 ? pine : 0x176854,
      [
        1.321 + 0.076 * Math.cos(a),
        0.917 + 0.171 * Math.cos(a),
        0.188 * Math.sin(a),
      ],
      [0.043, 0.052, 0.063],
      [a + 0.45, 0, -0.425],
      0.04,
    );
  }
  for (let i = 0; i < 12; i++) {
    const a = (tau * i) / 12;
    w.oval(
      i % 3 ? champagne : rose,
      [
        1.367 + 0.076 * Math.cos(a),
        0.911 + 0.171 * Math.cos(a),
        0.19 * Math.sin(a),
      ],
      [0.029, 0.034, 0.03],
      undefined,
      0.46,
      0.22,
    );
  }
  for (let i = 0; i < 5; i++) {
    const a = (tau * i) / 5;
    w.oval(
      gold,
      [
        1.334 + 0.029 * Math.cos(a),
        0.917 + 0.065 * Math.cos(a),
        0.067 * Math.sin(a),
      ],
      [0.015, 0.081, 0.034],
      [a, 0, -0.34],
      0.81,
      0.19,
    );
  }
}

function* cargo(w: Sculpt) {
  const x = -0.947,
    z = -0.185;
  w.loft(
    0x026651,
    [
      [0.673, x, z, 0.209, 0.311],
      [0.88, x, z, 0.295, 0.347],
      [1.19, x, z, 0.355, 0.386],
      [1.402, x, z, 0.353, 0.349],
      [1.599, x - 0.052, z, 0.248, 0.268],
      [1.731, x - 0.077, z, 0.139, 0.149],
      [1.793, x - 0.1, z, 0.11, 0.112],
      [1.855, x - 0.112, z, 0.147, 0.172],
      [1.95, x - 0.153, z, 0.216, 0.217],
      [1.971, x - 0.143, z, 0.182, 0.185],
      [1.913, x - 0.124, z, 0.083, 0.104],
      [1.865, x - 0.117, z, 0.002, 0.002],
    ],
    0.035,
    0,
    40,
    0.082,
  );
  for (let i = 0; i < 3; i++) {
    w.torus(
      i === 1 ? champagne : gold,
      [x - 0.09, 1.758 + i * 0.026, z],
      0.137,
      0.019,
      [Math.PI / 2, 0, 0],
    );
  }
  for (const d of [-1, 1]) {
    w.wire(
      champagne,
      0.019,
      [
        [x - 0.09, 1.788, z + 0.118],
        [x - 0.065 + d * 0.144, 1.883, z + 0.226],
        [x - 0.09 + d * 0.226, 1.802, z + 0.193],
        [x - 0.09, 1.775, z + 0.141],
        [x - 0.111 + d * 0.135, 1.56, z + 0.324],
      ],
      0.41,
      0.064,
    );
    w.oval(
      gold,
      [x - 0.111 + d * 0.135, 1.558, z + 0.33],
      [0.041, 0.063, 0.041],
      undefined,
      0.68,
    );
  }
  w.block(oxblood, [-0.938, 0.75, 0.296], [0.588, 0.188, 0.579], 0.027, 0.15);
  yield;
  parcel(w, 3, -0.985, 0.837, 0.35, 0.48, false);
  parcel(w, 2, -0.984, 1.222, 0.361, 0.436, false);
  yield;
  parcel(w, 0, -1.117, 1.572, 0.34, 0.293);
  yield;
  parcel(w, 4, -0.821, 1.572, 0.358, 0.259);
}

// The round cheeks and smile are visible between the raised moustache and
// the lower crescent of the beard. Every lock has its own curved silhouette.
function* face() {
  const w = new Sculpt();
  w.oval(peach, [0, 0.004, 0], [0.303, 0.332, 0.327]);
  w.oval(cream, [-0.164, -0.027, 0], [0.208, 0.307, 0.345]);
  for (let i = -4; i <= 4; i++) {
    const a = i * 0.351;
    w.oval(
      i % 2 ? 0xfff9ec : cream,
      [-0.161 - 0.162 * Math.cos(a), -0.089, 0.28 * Math.sin(a)],
      [0.073, 0.19, 0.087],
      [Math.sin(a) * 0.33, 0, 0.151],
    );
    w.oval(
      i % 2 ? cream : 0xfff6e4,
      [-0.164 - 0.152 * Math.cos(a), 0.064, 0.287 * Math.sin(a)],
      [0.071, 0.13, 0.087],
      [Math.sin(a) * 0.39, 0, 0.236],
    );
  }
  w.oval(cream, [0.141, -0.237, 0], [0.246, 0.256, 0.306], [0, 0, 0.296]);
  yield;
  for (const s of [-1, 1]) {
    w.oval(peach, [-0.026, -0.003, s * 0.317], [0.069, 0.092, 0.055]);
    w.oval(rouge, [-0.012, -0.009, s * 0.36], [0.035, 0.058, 0.018]);
    w.oval(wool, [-0.08, 0.091, s * 0.288], [0.129, 0.112, 0.081]);
    w.oval(
      cream,
      [0.079, -0.007, s * 0.29],
      [0.083, 0.161, 0.052],
      [0, 0, 0.431],
    );
    w.oval(peach, [0.184, -0.036, s * 0.179], [0.121, 0.103, 0.116]);
    w.oval(
      0xff8c72,
      [0.263, -0.056, s * 0.206],
      [0.05, 0.059, 0.064],
      [0, -s * 0.442, 0],
    );
    w.oval(
      0xffab89,
      [0.292, -0.042, s * 0.216],
      [0.019, 0.026, 0.028],
      undefined,
      0.034,
    );
    // Warm brown eyes, raised inner brows and half-moon spectacles.
    w.oval(
      wool,
      [0.273, 0.063, s * 0.121],
      [0.049, 0.067, 0.057],
      [0, -s * 0.354, 0],
    );
    w.oval(
      0x552d29,
      [0.311, 0.059, s * 0.117],
      [0.023, 0.053, 0.036],
      [0, -s * 0.261, 0],
      0.083,
    );
    w.oval(
      0x1e1720,
      [0.327, 0.056, s * 0.115],
      [0.014, 0.041, 0.026],
      undefined,
      0.17,
    );
    w.oval(
      wool,
      [0.338, 0.079, s * 0.114 + 0.008],
      [0.009, 0.012, 0.011],
      undefined,
      0.12,
      0.237,
    );
    w.stroke(wool, [
      [0.274, 0.143, s * 0.038, 0.012],
      [0.281, 0.158, s * 0.091, 0.033],
      [0.253, 0.163, s * 0.161, 0.027],
      [0.216, 0.125, s * 0.202, 0.006],
    ]);
    w.torus(
      0xda8d3b,
      [0.34, 0.037, s * 0.132],
      0.089,
      0.007,
      [0, Math.PI / 2 - s * 0.264, 0],
      0.92,
    );
    w.wire(
      brass,
      0.007,
      [
        [0.315, 0.053, s * 0.218],
        [0.202, 0.052, s * 0.281],
        [0.033, 0.049, s * 0.329],
      ],
      0.8,
    );
    w.stroke(wool, [
      [0.089, 0.036, s * 0.295, 0.019],
      [0.136, -0.063, s * 0.283, 0.052],
      [0.214, -0.133, s * 0.287, 0.066],
      [0.284, -0.155, s * 0.27, 0.038],
      [0.306, -0.114, s * 0.295, 0.002],
    ]);
  }
  yield;
  // Layer the curls, tapering towards a wind-swept centre tuft.
  for (let i = -4; i <= 4; i++) {
    const d = i / 4,
      a = Math.abs(d),
      s = i < 0 ? -1 : 1;
    const z = d * 0.268;
    w.stroke(
      [wool, 0xfff9e8, 0xf2eee5][Math.abs(i) % 3],
      [
        [0.293 - 0.131 * a, -0.111 + 0.033 * a, z, 0.06],
        [0.327 - 0.117 * a, -0.214 + 0.085 * a, z * 1.065, 0.078],
        [0.342 - 0.102 * a, -0.36 + 0.165 * a, z * 1.008, 0.073 - 0.013 * a],
        [0.31 - 0.105 * a, -0.448 + 0.186 * a, z * 0.951, 0.052],
        [0.356 - 0.124 * a, -0.499 + 0.202 * a, z * 0.89 + 0.012 * s, 0.007],
      ],
      0.012,
      0,
      10,
    );
  }
  w.oval(0x6f1831, [0.351, -0.143, 0], [0.056, 0.081, 0.116], [0, 0, 0.1]);
  w.oval(0xe9736b, [0.391, -0.183, 0], [0.018, 0.024, 0.069]);
  w.oval(wool, [0.39, -0.111, 0], [0.026, 0.025, 0.091]);
  for (const s of [-1, 1]) {
    w.stroke(
      wool,
      [
        [0.342, -0.042, 0.013 * s, 0.033],
        [0.36, -0.061, 0.063 * s, 0.058],
        [0.358, -0.071, 0.138 * s, 0.052],
        [0.326, -0.064, 0.211 * s, 0.029],
        [0.305, -0.03, 0.245 * s, 0.011],
        [0.29, -0.011, 0.242 * s, 0.003],
      ],
      0.036,
      0,
      11,
    );
  }
  w.wire(
    brass,
    0.006,
    [
      [0.361, 0.047, -0.05],
      [0.368, 0.055, 0],
      [0.361, 0.047, 0.05],
    ],
    0.78,
  );
  w.oval(0xff9971, [0.352, 0.006, 0], [0.085, 0.076, 0.099], undefined, 0.056);
  w.oval(0xffbd94, [0.415, 0.032, 0.019], [0.021, 0.019, 0.041]);
  yield;
  w.stroke(
    scarlet,
    [
      [0, 0.197, 0, 0.31],
      [-0.032, 0.331, 0, 0.275],
      [-0.113, 0.48, 0.011, 0.19],
      [-0.268, 0.525, 0.017, 0.128],
      [-0.393, 0.463, 0.044, 0.084],
      [-0.457, 0.316, 0.073, 0.019],
    ],
    0.058,
    0,
    24,
  );
  w.oval(wool, [-0.008, 0.221, 0], [0.36, 0.081, 0.349]);
  for (let j = 0; j < 23; j++) {
    const a = (j * tau) / 23;
    w.oval(
      j % 4 === 0 ? 0xfbf5e5 : wool,
      [
        0.307 * Math.cos(a) - 0.003,
        0.212 + 0.012 * Math.sin(a * 3),
        0.294 * Math.sin(a),
      ],
      [0.078, 0.074, 0.077],
    );
  }
  // Hand-embroidered stars on the slouched velvet cap.
  for (const s of [-1, 1]) {
    w.oval(
      gold,
      [-0.069, 0.372, s * 0.24],
      [0.029, 0.027, 0.014],
      undefined,
      0.62,
      0.11,
    );
    w.oval(
      pearl,
      [-0.17, 0.46, s * 0.195],
      [0.018, 0.018, 0.011],
      undefined,
      0.41,
      0.15,
    );
  }
  return w;
}

function pompom() {
  const w = new Sculpt();
  w.oval(cream, [0, 0, 0], [0.111, 0.109, 0.116]);
  for (let i = 0; i < 12; i++) {
    const a = (tau * i) / 12;
    w.oval(
      wool,
      [0.077 * Math.sin(a), 0.076 * Math.cos(a), 0.056 * Math.sin(a * 3)],
      [0.045, 0.05, 0.056],
    );
  }
  return w;
}

function* driver(w: Sculpt) {
  for (const s of [-1, 1]) {
    const z = s * 0.219;
    w.stroke(
      plum,
      [
        [-0.298, 1.129, z, 0.154],
        [0.009, 1.163, z, 0.18],
        [0.383, 1.122, z, 0.146],
        [0.481, 1.007, z, 0.129],
        [0.499, 0.883, z, 0.111],
      ],
      0.018,
      0,
      14,
    );
    w.oval(scarlet, [0.36, 1.123, z], [0.165, 0.133, 0.133], [0, 0, -0.464]);
    w.oval(
      boot,
      [0.543, 0.883, z],
      [0.123, 0.201, 0.126],
      [0, 0, 0.208],
      0.226,
    );
    w.oval(
      leather,
      [0.524, 0.984, z],
      [0.14, 0.077, 0.146],
      [0, 0, 0.218],
      0.31,
    );
    w.oval(boot, [0.688, 0.781, z], [0.246, 0.102, 0.13], [0, 0, 0.045], 0.34);
    w.oval(
      0x15131d,
      [0.668, 0.714, z],
      [0.241, 0.044, 0.127],
      [0, 0, 0.025],
      0.181,
    );
    w.block(
      gold,
      [0.637, 0.91, z],
      [0.029, 0.076, 0.105],
      0.009,
      0.71,
      [0, 0, 0.22],
    );
    w.block(
      leather,
      [0.652, 0.906, z],
      [0.011, 0.048, 0.054],
      0,
      0.16,
      [0, 0, 0.22],
    );
  }
  w.loft(
    scarlet,
    [
      [1.077, -0.084, 0, 0.286, 0.311],
      [1.17, -0.086, 0, 0.388, 0.387],
      [1.305, -0.077, 0, 0.408, 0.399],
      [1.473, -0.076, 0, 0.388, 0.374],
      [1.607, -0.103, 0, 0.325, 0.348],
      [1.727, -0.113, 0, 0.247, 0.279],
      [1.766, -0.097, 0, 0.119, 0.192],
    ],
    0.042,
    0,
    32,
    0.021,
  );
  w.oval(cream, [-0.067, 1.152, 0], [0.409, 0.093, 0.409]);
  w.wire(wool, 0.054, [
    [0.284, 1.156, 0],
    [0.336, 1.324, 0],
    [0.292, 1.516, 0],
    [0.176, 1.709, 0],
  ]);
  yield;
  // Leather belt, buckle framework, prong and pearl shirt studs.
  w.loft(
    boot,
    [
      [1.269, -0.078, 0, 0.422, 0.407],
      [1.301, -0.078, 0, 0.427, 0.413],
      [1.39, -0.074, 0, 0.414, 0.406],
      [1.41, -0.074, 0, 0.399, 0.396],
    ],
    0.24,
    0,
    32,
  );
  w.block(gold, [0.356, 1.336, 0], [0.06, 0.139, 0.202], 0.016, 0.84);
  w.block(boot, [0.389, 1.336, 0], [0.019, 0.083, 0.139], 0.006, 0.22);
  w.block(champagne, [0.401, 1.336, 0.026], [0.01, 0.019, 0.097], 0, 0.74);
  for (const [x, y] of [
    [0.359, 1.468],
    [0.305, 1.568],
    [0.25, 1.664],
  ])
    w.oval(gold, [x, y, 0], [0.027, 0.034, 0.034], undefined, 0.78, 0.071);
  for (let i = 0; i < 17; i++) {
    const a = (i * tau) / 17;
    w.oval(
      i % 3 ? wool : cream,
      [-0.095 + 0.234 * Math.cos(a), 1.708, 0.288 * Math.sin(a)],
      [0.102, 0.095, 0.106],
    );
  }
  yield;
  // The far mitten holds both leather reins. Endpoints match the team's
  // traces exactly; the waving arm is articulated separately.
  w.stroke(
    berry,
    [
      [-0.189, 1.596, -0.302, 0.142],
      [0.012, 1.483, -0.414, 0.144],
      [0.184, 1.432, -0.446, 0.126],
      [0.361, 1.504, -0.412, 0.114],
    ],
    0.047,
    0,
    14,
  );
  w.oval(wool, [0.368, 1.509, -0.412], [0.072, 0.141, 0.126], [0, 0, 0.292]);
  w.oval(
    pine,
    [0.477, 1.549, -0.402],
    [0.135, 0.093, 0.107],
    [0, 0, 0.282],
    0.134,
  );
  w.oval(jade, [0.469, 1.623, -0.353], [0.068, 0.055, 0.049], [0, 0, 0.494]);
  for (const s of [-1, 1]) {
    const path: V[] = [
      [0.533, 1.54, -0.383],
      [0.775, 1.439, s > 0 ? -0.054 : -0.407],
      [1.084, 1.342, s > 0 ? 0.249 : -0.422],
      [1.334, 1.317, 0.404 * s],
      [1.419, 1.297, 0.431 * s],
      [1.455, 1.101, 0.533 * s],
      [1.42, 0.87, 0.59 * s],
    ];
    w.torus(gold, [1.355, 1.313, 0.409 * s], 0.042, 0.011, [0, Math.PI / 2, 0]);
    w.wire(leather, 0.016, path, 0.22);
    w.wire(
      gold,
      0.005,
      path.map(([x, y, z]) => [x, y + 0.014, z]),
      0.63,
    );
    for (let j = 1; j < 3; j++)
      w.oval(gold, path[j], [0.028, 0.027, 0.026], undefined, 0.82, 0.094);
  }
}

function upperArm() {
  const w = new Sculpt();
  w.oval(scarlet, [0, 0.145, 0], [0.152, 0.245, 0.152], undefined, 0.054);
  w.oval(berry, [0, 0.327, 0], [0.134, 0.141, 0.133]);
  return w;
}
function mitten() {
  const w = new Sculpt();
  w.stroke(
    scarlet,
    [
      [0, -0.015, 0, 0.124],
      [0, 0.126, 0, 0.14],
      [0, 0.238, 0, 0.122],
      [0, 0.314, 0, 0.099],
    ],
    0.021,
    0,
    16,
  );
  w.oval(wool, [0, 0.305, 0], [0.141, 0.074, 0.137]);
  for (let j = 0; j < 11; j++) {
    const a = (tau * j) / 11;
    w.oval(
      j % 3 ? wool : cream,
      [0.111 * Math.sin(a), 0.302, 0.111 * Math.cos(a)],
      [0.045, 0.064, 0.046],
    );
  }
  w.oval(pine, [0, 0.441, 0], [0.115, 0.155, 0.099], undefined, 0.107);
  w.oval(
    jade,
    [0.094, 0.414, 0.015],
    [0.062, 0.089, 0.06],
    [0, 0, -0.684],
    0.057,
  );
  // The star is embroidered on the back of the waving mitten.
  for (let i = 0; i < 6; i++) {
    const a = (i * tau) / 6;
    w.oval(
      champagne,
      [0.029 * Math.cos(a), 0.455 + 0.029 * Math.sin(a), 0.099],
      [0.029, 0.009, 0.008],
      [0, 0, a],
      0.37,
      0.082,
    );
  }
  return w;
}

export function makeSleigh() {
  return finishSteps(sleighSteps());
}

// Only the completed model leaves this generator. Nothing is attached to the
// city or uploaded to the renderer while the sculpting work is in progress.
export function* sleighSteps() {
  const group = new T.Group();
  group.name = 'The North Wind';
  group.userData.sheltered = true;
  const material = lacquer();
  const fixed = new Sculpt();
  yield;
  yield* carriage(fixed);
  yield;
  yield* cargo(fixed);
  yield;
  yield* driver(fixed);
  yield;
  const cabin = yield* fixed.meshSteps('Gilded sleigh and driver', material);
  yield;
  const portrait = yield* face();
  yield;
  const head = portrait.mesh('Santa • smile and spectacles', material);
  yield;
  const bob = pompom().mesh('Wool tassel', material);
  const sleeve = upperArm().mesh('Velvet sleeve', material);
  yield;
  const glove = mitten().mesh('Waving mitten', material);
  yield;
  const box = new Sculpt();
  parcel(box, 0, 0, 0, 0, 0.85);
  const held = box.mesh('Parcel in hand', material);
  head.add(bob);
  group.add(cabin, head, sleeve, glove, held);

  // The wrist path has an exact knot at the hand-off halfway through the
  // roof stop. The detached present continues from the same base and scale.
  const toss = new T.CatmullRomCurve3(
    [
      [0.134, 2.041, 0.718],
      [-0.386, 1.906, 0.745],
      [-0.787, 1.558, 0.531],
      [-0.41, 1.539, 0.931],
      [0.16, 1.813, 0.977],
      [0.281, 1.955, 0.901],
      [0.306, 1.876, 0.79],
      [0.222, 1.994, 0.747],
      [0.134, 2.041, 0.718],
    ].map(([x, y, z]) => new T.Vector3(x, y, z)),
  );
  const shoulder = new T.Vector3(-0.134, 1.596, 0.304);
  const yAxis = new T.Vector3(0, 1, 0),
    palm = new T.Vector3(),
    axis = new T.Vector3();
  const elbow = new T.Vector3(),
    bend = new T.Vector3(),
    direction = new T.Vector3(),
    reach = new T.Vector3();
  let disposed = false;
  let watchedAt = -Infinity;
  function update(t: number, flight: number, night: number, delivery: number) {
    if (disposed) return;
    material.uniforms.night.value = night;
    material.uniforms.seconds.value = t;
    const d = T.MathUtils.clamp(delivery, 0, 1);
    const action =
      T.MathUtils.smoothstep(d, 0, 0.15) *
      (1 - T.MathUtils.smoothstep(d, 0.765, 1));
    // Follow the parcel to the roof as the arm returns to its wave. On
    // takeoff, ease the gaze back to the team when delivery resets to zero.
    if (d === 1) watchedAt = t;
    const watching =
      (1 - flight) *
      (d > 0
        ? T.MathUtils.smoothstep(d, 0.765, 1)
        : t >= watchedAt
          ? 1 - T.MathUtils.smoothstep(t - watchedAt, 0, 0.46)
          : 0);
    const rocking = Math.sin(t * 2.12) * flight;
    const wave = Math.sin(t * 5.55) + 0.21 * Math.sin(t * 9.16);
    head.position.set(-0.066, 2.065 + 0.009 * rocking, 0);
    head.rotation.set(
      0.048 * Math.sin(t * 1.92),
      -0.281 - 0.183 * Math.sin(t * 1.176) - action * 1.053 - watching * 0.95,
      -0.042 +
        0.036 * rocking +
        0.037 * Math.cos(t * 2.82) -
        action * 0.211 -
        watching * 0.407,
    );
    bob.position.set(
      -0.459 - 0.021 * rocking,
      0.269 + 0.012 * Math.sin(t * 6.14),
      0.077 + 0.037 * Math.sin(t * 3.52),
    );
    palm.set(
      -0.082 + 0.048 * Math.cos(t * 3.66),
      2.042 - 0.025 * wave * wave + 0.015 * rocking,
      0.764 + 0.152 * wave,
    );
    palm.lerp(toss.getPoint(d, reach), action);
    // Approach release along the tangent of the free parcel's arc. Continue
    // briefly through the follow-through without overextending the arm.
    if (d > 0.417 && d < 0.542) {
      const a = ((Math.min(d, 0.51) - 0.5) * 2) / 0.89;
      const weight =
        T.MathUtils.smoothstep(d, 0.417, 0.5) *
        (1 - T.MathUtils.smoothstep(d, 0.5, 0.542));
      palm.lerp(
        reach.set(
          0.16 + 0.54 * a,
          1.813 + 1.32 * a - 3.26 * a * a,
          0.977 + 1.24 * a,
        ),
        weight,
      );
    }
    // Two fixed-length bones: project the bend direction into the plane
    // normal to the wrist, then solve the elbow circle on that plane.
    axis.subVectors(palm, shoulder);
    const distance = Math.min(0.81, axis.length());
    axis.normalize();
    palm.copy(shoulder).addScaledVector(axis, distance);
    bend
      .set(-0.21, -0.59, 0.83)
      .addScaledVector(axis, -bend.dot(axis))
      .normalize();
    const along =
      (distance * distance + 0.37 ** 2 - 0.441 ** 2) / (2 * distance);
    elbow
      .copy(shoulder)
      .addScaledVector(axis, along)
      .addScaledVector(bend, Math.sqrt(Math.max(0, 0.37 ** 2 - along ** 2)));
    sleeve.position.copy(shoulder);
    sleeve.quaternion.setFromUnitVectors(
      yAxis,
      direction.subVectors(elbow, shoulder).normalize(),
    );
    glove.position.copy(elbow);
    glove.quaternion.setFromUnitVectors(
      yAxis,
      direction.subVectors(palm, elbow).normalize(),
    );
    glove.rotateY(-0.29 + 0.145 * wave * (1 - action));
    held.visible = d > 0.218 && d < 0.5;
    if (held.visible) {
      const size = T.MathUtils.smootherstep(d, 0.218, 0.432);
      held.scale.setScalar(size);
      held.position.copy(palm);
      held.position.y += 0.127;
      held.position.z += 0.143 * size;
      held.rotation.y = 0.426 * (1 - T.MathUtils.smootherstep(d, 0.251, 0.5));
    }
  }
  update(0, 1, 0.5, 0);
  return {
    group,
    update,
    dispose() {
      if (disposed) return;
      disposed = true;
      group.removeFromParent();
      for (const m of [cabin, head, bob, sleeve, glove, held])
        m.geometry.dispose();
      material.dispose();
      group.clear();
    },
  };
}
