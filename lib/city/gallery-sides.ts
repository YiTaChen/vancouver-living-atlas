import * as T from 'three';
import { finishSteps } from './startup-steps';
import { festivalNormals } from './festival-steps';

const tau = Math.PI * 2;
const fir = [0x164738, 0x28664f, 0x1c5643, 0x36745b];
const spruce = [0xe1eef2, 0x96b9b7, 0xd5e3e2, 0x79a3a0];
const cedar = [0xae5734, 0x965137, 0x8d4229, 0xbb6840];
const gold = 0xe8ae55;
const brass = 0xbc7b34;
const timber = 0x532918;
const berry = 0xbb1831;
const ivory = 0xfff3d5;
const paper = [berry, 0x225b52, 0xf2b554, 0xb04a32, ivory, 0x346479];

// One indexed batch per finish. Preserve hard plank edges and rounded metal
// profiles without allocating a scene object per twig, jar or lamp.
class Parts {
  readonly vertices: number[] = [];
  private colors: number[] = [];
  private indices: number[] = [];
  private rgb = new T.Color();
  private point = new T.Vector3();
  private transform = new T.Object3D();

  vertex(x: number, y: number, z: number, tint: number) {
    this.vertices.push(x, y, z);
    this.rgb.setHex(tint).toArray(this.colors, this.colors.length);
    return this.vertices.length / 3 - 1;
  }

  quad(a: number, b: number, c: number, d: number) {
    this.indices.push(a, b, d, b, c, d);
  }

  part(
    g: T.BufferGeometry,
    tint: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h = w,
    d = w,
    roll = 0,
    yaw = 0,
  ) {
    const obj = this.transform;
    obj.position.set(x, y, z);
    obj.scale.set(w, h, d);
    obj.rotation.set(0, yaw, roll, 'YXZ');
    obj.updateMatrix();
    const start = this.vertices.length / 3;
    const p = g.attributes.position;
    this.rgb.setHex(tint);
    for (let i = 0; i < p.count; i++) {
      const v = this.point.fromBufferAttribute(p, i).applyMatrix4(obj.matrix);
      this.vertices.push(v.x, v.y, v.z);
      this.colors.push(this.rgb.r, this.rgb.g, this.rgb.b);
    }
    const index = g.index;
    for (let i = 0; i < (index?.count ?? p.count); i++)
      this.indices.push(start + (index ? index.getX(i) : i));
  }

  *geometry() {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute(
      'position',
      new T.Float32BufferAttribute(this.vertices, 3),
    );
    geometry.setAttribute(
      'color',
      new T.Float32BufferAttribute(this.colors, 3),
    );
    geometry.setIndex(this.indices);
    yield* festivalNormals(geometry);
    geometry.computeBoundingSphere();
    return geometry;
  }
}

// A single painted sheet for the hanging sign, chalkboard and counter badge.
// UV rectangles are separate so the chalkboard can sit back inside the tent.
function lettering(cocoa: boolean) {
  if (typeof document === 'undefined') return;
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const accent = cocoa ? '#891928' : '#164839';
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, 1024, 512);
  ctx.fillStyle = '#172824';
  ctx.fillRect(0, 256, 512, 256);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.strokeStyle = '#eec57b';
  ctx.lineWidth = 5;
  for (const x of [13, 23]) ctx.strokeRect(x, x, 1024 - 2 * x, 256 - 2 * x);
  const letter = (
    label: string,
    x: number,
    y: number,
    font: string,
    width: number,
    ink = '#fff4d3',
  ) => {
    ctx.font = font;
    ctx.fillStyle = ink;
    ctx.fillText(label, x, y, width);
  };
  letter(
    'V A N C O U V E R',
    512,
    58,
    'bold 28px Georgia, serif',
    390,
    '#f7ce83',
  );
  letter(
    cocoa ? 'Hot Chocolate' : 'Seasonal Market',
    512,
    153,
    'bold italic 106px Georgia, serif',
    716,
  );
  for (const x of [80, 944, 768]) {
    ctx.save();
    ctx.translate(x, x === 768 ? 403 : 136);
    if (x === 768) ctx.scale(1.75, 1.75);
    for (let i = 0; i < 6; i++) {
      ctx.rotate(Math.PI / 3);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, 45);
      ctx.moveTo(-11, 31);
      ctx.lineTo(0, 21);
      ctx.lineTo(11, 31);
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.strokeRect(12, 268, 488, 232);
  letter(
    cocoa ? 'COCOA BAR' : 'HANDMADE',
    256,
    314,
    'bold 46px Georgia, serif',
    450,
    '#efc576',
  );
  letter(
    cocoa ? 'Dark chocolate  ·  Mint' : 'Ornaments  ·  Gifts',
    256,
    386,
    'italic 42px Georgia, serif',
    454,
  );
  letter(
    cocoa ? 'Marshmallows & cream' : 'Made in British Columbia',
    256,
    446,
    'italic 37px Georgia, serif',
    454,
  );
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  const mat = new T.MeshBasicMaterial({
    map,
    toneMapped: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  mat.addEventListener('dispose', () => map.dispose());
  const points: number[] = [],
    uv: number[] = [];
  function panel(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    u: number,
    v: number,
    du: number,
  ) {
    for (const [a, b] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 0],
      [1, 1],
      [0, 1],
    ]) {
      points.push(x + w * (a - 0.5), y + h * (b - 0.5), z);
      uv.push(u + du * (0.008 + a * 0.984), v + 0.004 + b * 0.492);
    }
  }
  panel(0, 2.54, 1.526, 2.46, 0.53, 0, 0.5, 1);
  panel(0, 1.836, -1.035, 1.48, 0.76, 0, 0, 0.5);
  panel(0, 0.58, 1.223, 1.02, 0.51, 0.5, 0, 0.5);
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(points, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  return new T.Mesh(g, mat);
}

/** Art Gallery plaza concessions. Metres, origin on ground, counter faces +Z. */
export function makeBooth(side: number) {
  return finishSteps(boothSteps(side));
}

export function* boothSteps(side: number): Generator<void, T.Group> {
  const cocoa = side < 0;
  const group = new T.Group();
  group.name = cocoa ? 'Gallery • hot chocolate' : 'Gallery • seasonal market';
  const body = new Parts(),
    cloth = new Parts(),
    light = new Parts();
  const cube = new T.BoxGeometry();
  const drum = new T.CylinderGeometry(1, 1, 1, 12);
  const cup = new T.CylinderGeometry(1, 0.75, 1, 12);
  const branch = new T.ConeGeometry(1, 1, 5);
  const pearl = new T.IcosahedronGeometry(1);
  const bead = new T.OctahedronGeometry(1);
  const box = (
    tint: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    roll = 0,
    yaw = 0,
  ) => body.part(cube, tint, x, y, z, w, h, d, roll, yaw);
  const round = (
    tint: number,
    x: number,
    y: number,
    z: number,
    r: number,
    h: number,
  ) => body.part(drum, tint, x, y, z, r, h, r);
  const glow: number[] = [];
  function bulb(x: number, y: number, z: number, r = 0.025) {
    light.part(
      bead,
      glow.length % 4 ? 0xffd17a : 0xfff4d4,
      x,
      y,
      z,
      r,
      r * 1.22,
      r,
    );
    glow.push(x, y, z);
  }
  const lacquer = cocoa ? 0x921b2a : 0x155143;
  let seed = cocoa ? 572 : 1938;
  const random = () =>
    ((seed = Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;

  // Tensioned marquee. Curved seams converge on a finial. Each stretched bay
  // dips towards its centre and ends in a scalloped double-piped valance.
  const corners = [
    [-2.23, 1.43],
    [2.23, 1.43],
    [2.23, -1.43],
    [-2.23, -1.43],
  ];
  for (let face = 0; face < 4; face++) {
    yield;
    const [x0, z0] = corners[face],
      [x1, z1] = corners[(face + 1) % 4];
    const scallops = face % 2 ? 7 : 11;
    let previous: number[] = [];
    for (let i = 0; i <= scallops * 6; i++) {
      const t = i / (scallops * 6);
      const x = T.MathUtils.lerp(x0, x1, t),
        z = T.MathUtils.lerp(z0, z1, t);
      const hem = 0.5 - 0.5 * Math.cos(t * tau * scallops);
      const sag = Math.sin(t * Math.PI);
      const seam = 2.85 - 0.075 * sag;
      const row: number[] = [];
      for (let j = 0; j <= 9; j++) {
        const a = j / 9;
        const y =
          seam +
          (1.36 + 0.075 * sag) * a -
          (0.27 + 0.16 * sag) * Math.sin(Math.PI * a);
        row.push(
          cloth.vertex(
            x * (1 - a * 0.992),
            y,
            z * (1 - a * 0.992),
            i % 6 === 0 ? 0xead6b1 : 0xfff2d8,
          ),
        );
      }
      if (i > 0)
        for (let k = 1; k < row.length; k++)
          cloth.quad(previous[k - 1], row[k - 1], row[k], previous[k]);
      const base = seam - 0.17 - 0.048 * hem;
      const edge = [
        cloth.vertex(x, seam, z, berry),
        cloth.vertex(x, seam - 0.043, z, berry),
        cloth.vertex(x, base + 0.058, z, ivory),
        cloth.vertex(x, base + 0.035, z, ivory),
        cloth.vertex(x, base + 0.032, z, berry),
        cloth.vertex(x, base, z, berry),
      ];
      if (i > 0)
        for (let k = 1; k < edge.length; k++)
          cloth.quad(
            previous[row.length + k],
            edge[k],
            edge[k - 1],
            previous[row.length + k - 1],
          );
      previous = row.concat(edge);
      if (i % 4 === 0 && (face !== 0 || Math.abs(x) > 1.31))
        bulb(x * 1.008, base - 0.026, z * 1.008, 0.033);
    }
  }
  glow.push(0, 4.55, 0.058, 0, 4.55, -0.058);
  round(brass, 0, 4.24, 0, 0.047, 0.18);
  body.part(pearl, gold, 0, 4.35, 0, 0.083);
  for (let i = 0; i < 8; i++) {
    const a = (i * tau) / 8;
    light.part(
      branch,
      0xffdc86,
      -0.1 * Math.sin(a),
      4.55 + 0.1 * Math.cos(a),
      0,
      0.055,
      i % 2 ? 0.13 : 0.24,
      0.055,
      a,
    );
  }

  // Interlocking planks, brass corner guards, deep back wall and cedar shelves.
  yield;
  box(timber, 0, 0.085, 0, 3.63, 0.17, 2.5);
  box(0x42271d, 0, 1.4, -1.18, 3.48, 2.62, 0.08);
  for (let i = 0; i < 22; i++) {
    const x = (i - 10.5) * 0.154;
    for (const z of [-1.119, -1.24])
      box(cedar[i % 4], x, 1.39, z, 0.148, 2.45, 0.042);
    box(cedar[(i * 3) % 4], x, 0.57, 1.128, 0.149, 0.79, 0.067);
  }
  // Rear wall faces the pavement. Herringbone half-timbering frames a lit wreath.
  for (const y of [0.22, 1.12, 2.56])
    box(timber, 0, y, -1.284, 3.56, 0.097, 0.068);
  for (let i = 0; i < 48; i++) {
    const a = (tau * i) / 48,
      x = 0.468 * Math.cos(a),
      y = 1.794 + 0.468 * Math.sin(a);
    body.part(
      branch,
      fir[i % 4],
      x,
      y,
      -1.343,
      0.104,
      0.315,
      0.098,
      a + (i % 2 ? 0.45 : -0.41),
    );
    if (i % 3 === 0) bulb(x, y, -1.444, 0.036);
    if (i % 4 === 1) body.part(pearl, berry, x, y, -1.419, 0.051);
  }
  for (const z of [0.078, 0.62]) box(timber, 0, 2.678, z, 3.46, 0.099, 0.09);
  for (const sign of [-1, 1]) {
    yield;
    box(timber, sign * 0.86, 0.67, -1.284, 1.84, 0.084, 0.06, sign * 0.469);
    body.part(
      pearl,
      berry,
      0.138 * sign,
      1.356,
      -1.462,
      0.162,
      0.104,
      0.073,
      0.29 * sign,
    );
    box(berry, 0.093 * sign, 1.214, -1.441, 0.109, 0.305, 0.049, 0.41 * sign);
    for (const z of [-1.19, 1.15]) {
      const x = sign * 1.74;
      box(timber, x, 1.39, z, 0.154, 2.78, 0.154);
      for (const y of [0.24, 1, 2.57]) box(brass, x, y, z, 0.17, 0.056, 0.17);
      box(cedar[1], sign * 1.46, 2.41, z, 0.115, 0.79, 0.115, sign * 0.785);
    }
    for (let i = 0; i < 7; i++)
      box(cedar[i % 4], sign * 1.745, 0.24 + i * 0.117, 0, 0.094, 0.111, 2.27);
    box(timber, sign * 1.74, 1.036, 0, 0.18, 0.089, 2.44);
    for (const dir of [-1, 1]) {
      box(
        timber,
        sign * 1.81,
        0.57,
        0,
        2.392,
        0.066,
        0.043,
        dir * 0.347,
        Math.PI / 2,
      );
      box(
        timber,
        sign * 1.74,
        2.39,
        dir * 0.905,
        0.79,
        0.086,
        0.096,
        dir * -0.785,
        Math.PI / 2,
      );
    }
    box(brass, sign * 1.83, 1.036, 0, 0.017, 0.022, 2.3);
    box(timber, sign * 1.74, 2.684, 0, 0.18, 0.17, 2.52);
    box(timber, 0, 2.684, sign * 1.18, 3.72, 0.17, 0.19);
    box(lacquer, sign * 0.87, 0.573, 1.18, 1.67, 0.66, 0.052);
    for (const y of [0.255, 0.888])
      box(brass, sign * 0.87, y, 1.21, 1.67, 0.021, 0.026);
    // Gilt inset panels.
    box(gold, sign * 0.56, 0.569, 1.214, 0.022, 0.63, 0.018);
    box(gold, sign * 1.66, 0.569, 1.214, 0.022, 0.63, 0.018);
    for (const dir of [-1, 1])
      box(
        gold,
        sign * 1.11,
        0.57,
        1.216,
        0.42,
        0.043,
        0.026,
        (dir * Math.PI) / 4,
      );
    for (const y of [1.2, 1.63, 2.06])
      box(0xbc7445, sign * 1.25, y, -0.935, 0.828, 0.055, 0.36);
    // Hanging brass lamps and their shades.
    const x = sign * 1.06;
    round(timber, x, 2.416, 0.62, 0.012, 0.492);
    body.part(branch, brass, x, 2.2, 0.62, 0.172, 0.187, 0.172);
    light.part(pearl, 0xffda91, x, 2.083, 0.62, 0.079, 0.105, 0.079);
    bulb(x, 2.08, 0.68, 0.037);
  }
  body.part(pearl, gold, 0, 1.353, -1.512, 0.083);
  box(timber, 0, 0.968, 1.08, 3.74, 0.118, 0.69);
  box(0xd38a51, 0, 1.046, 1.08, 3.795, 0.05, 0.73);
  box(gold, 0, 0.976, 1.428, 3.72, 0.024, 0.012);
  box(timber, 0, 2.54, 1.442, 2.57, 0.62, 0.15);
  box(gold, 0, 2.54, 1.518, 2.498, 0.572, 0.012);
  box(gold, 0, 1.836, -1.067, 1.53, 0.81, 0.058);
  box(gold, 0, 0.58, 1.2, 1.071, 0.552, 0.04);
  yield;

  // Swags composed of paired cedar sprays, berries, ribbon knots and warm bulbs.
  function swag(
    x0: number,
    len: number,
    y0: number,
    z: number,
    dip: number,
    amount: number,
  ) {
    for (let i = 0; i <= amount; i++) {
      const t = i / amount,
        x = x0 + t * len,
        y = y0 - dip * Math.sin(t * Math.PI);
      for (const dir of [-1, 1]) {
        body.part(
          branch,
          fir[i % 4],
          x,
          y + dir * 0.043,
          z + random() * 0.042,
          0.068,
          0.24,
          0.074,
          Math.PI / 2 + dir * (0.39 + random() * 0.43),
        );
      }
      if (i % 2 === 0) bulb(x, y + (i % 4 ? 0.041 : -0.041), z + 0.108, 0.029);
      if (i % 5 === 1)
        body.part(pearl, i % 3 ? berry : gold, x, y - 0.061, z + 0.083, 0.046);
    }
  }
  for (const sign of [-1, 1]) {
    yield;
    swag(sign < 0 ? -1.79 : 0, 1.79, 0.91, 1.395, 0.235, 28);
    swag(sign < 0 ? -2.14 : 1.27, 0.87, 2.7, 1.49, 0.156, 15);
    const x = sign * 1.74;
    for (let i = 0; i < 32; i++) {
      const a = i * 0.51;
      body.part(
        branch,
        fir[i % 4],
        x + 0.099 * Math.sin(a),
        1.08 + i * 0.047,
        1.16 + 0.099 * Math.cos(a),
        0.075,
        0.215,
        0.075,
        0.7 * Math.sin(a),
      );
      if (i % 2 === 0)
        bulb(
          x + 0.148 * Math.sin(a),
          1.126 + i * 0.047,
          1.16 + 0.148 * Math.cos(a),
        );
    }
    for (const dir of [-1, 1]) {
      body.part(
        pearl,
        berry,
        x + 0.111 * dir,
        2.54,
        1.63,
        0.135,
        0.099,
        0.068,
        0.32 * dir,
      );
      box(berry, x + 0.076 * dir, 2.406, 1.6, 0.099, 0.269, 0.03, 0.44 * dir);
    }
    body.part(pearl, gold, x, 2.54, 1.675, 0.066);
  }

  // Flocked spruce planters. The pale needles are part of the festival display.
  function planter(x: number, z: number, h: number) {
    body.part(cup, lacquer, x, 0.229, z, 0.244, 0.458, 0.244);
    for (const y of [0.1, 0.409])
      round(gold, x, y, z, 0.195 + y * 0.139, 0.032);
    round(0x4a3024, x, 0.459, z, 0.222, 0.02);
    round(timber, x, 0.55, z, 0.045, 0.29);
    for (let j = 0; j < 7; j++) {
      const y = 0.715 + (j * h) / 7,
        r = 0.385 - j * 0.042;
      body.part(branch, fir[j % 4], x, y + 0.068, z, r * 0.78, 0.425, r * 0.78);
      for (let i = 0; i < 15; i++) {
        const a = (tau * i) / 15 + j * 0.75,
          dx = Math.sin(a),
          dz = Math.cos(a);
        const l = r * (0.45 + random() * 0.075);
        const axis = a + Math.PI / 2;
        for (const layer of [0, 1]) {
          const w = (0.052 + 0.18 * r) * (layer ? 0.78 : 1);
          body.part(
            branch,
            layer ? spruce[(i + j) % 4] : fir[(i + j) % 4],
            x + l * dx,
            y + layer * 0.046,
            z + l * dz,
            w,
            r * 1.075,
            w,
            2.08,
            axis,
          );
        }
        if (i % 4 === 0)
          bulb(x + r * 0.91 * dx, y - 0.203 * r, z + r * 0.91 * dz, 0.027);
        if (i % 5 === 3)
          body.part(
            pearl,
            j % 2 ? gold : berry,
            x + r * 0.86 * dx,
            y - 0.266 * r,
            z + r * 0.86 * dz,
            0.043,
          );
      }
    }
    const top = 0.715 + (6 * h) / 7;
    body.part(branch, ivory, x, top + 0.189, z, 0.074, 0.193, 0.074);
    bulb(x, top + 0.28, z, 0.034);
  }
  yield;
  planter(-2.048, 1.18, cocoa ? 1.36 : 1.12);
  yield;
  planter(2.048, 1.18, cocoa ? 1.06 : 1.49);
  yield;

  function gift(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    i: number,
  ) {
    const color = paper[i % paper.length],
      trim =
        color === ivory || color === paper[2] ? berry : i % 3 ? gold : ivory;
    box(color, x, y + h / 2, z, w, h, w * 0.82);
    box(trim, x, y + h / 2, z, w * 0.135, h + 0.006, w * 0.855);
    box(trim, x, y + h / 2, z, w + 0.008, h + 0.008, w * 0.12);
    for (const s of [-1, 1])
      body.part(
        pearl,
        trim,
        x + s * w * 0.12,
        y + h + w * 0.08,
        z,
        w * 0.143,
        w * 0.078,
        w * 0.074,
        s * 0.41,
      );
  }

  for (const sign of [-1, 1])
    for (let row = 0; row < 3; row++)
      for (let i = 0; i < 3; i++) {
        const x = sign * (0.984 + i * 0.258),
          y = 1.228 + row * 0.43;
        if (cocoa) {
          const h = 0.176 + 0.09 * random();
          round(
            [0x632e1c, 0xdebb89, 0x983633][(row + i) % 3],
            x,
            y + h / 2,
            -0.91,
            0.098,
            h,
          );
          round(ivory, x, y + h * 0.5, -0.91, 0.099, 0.073);
          round(gold, x, y + h, -0.91, 0.104, 0.029);
        } else
          gift(
            x,
            y,
            -0.92,
            0.217,
            0.165 + random() * 0.095,
            i + row * 2 + (sign < 0 ? 1 : 0),
          );
      }
  yield;
  if (cocoa) {
    for (const x of [-1.42, -0.99]) {
      round(timber, x, 1.116, 1.019, 0.17, 0.09);
      round(0xbe6743, x, 1.418, 1.019, 0.161, 0.51);
      for (const s of [-1, 1]) {
        for (const y of [1.426, 1.56])
          box(brass, x + s * 0.174, y, 1.019, 0.057, 0.021, 0.032);
        round(timber, x + s * 0.196, 1.494, 1.019, 0.017, 0.145);
      }
      box(ivory, x, 1.518, 1.182, 0.133, 0.064, 0.009);
      box(brass, x, 1.518, 1.189, 0.088, 0.013, 0.009);
      for (const y of [1.19, 1.609, 1.687])
        round(gold, x, y, 1.019, 0.168, 0.023);
      body.part(pearl, brass, x, 1.68, 1.019, 0.172, 0.049, 0.172);
      round(0x42271d, x, 1.741, 1.019, 0.042, 0.043);
      box(brass, x, 1.323, 1.223, 0.053, 0.05, 0.137);
      round(0x282021, x, 1.313, 1.275, 0.022, 0.097);
      box(berry, x, 1.373, 1.273, 0.029, 0.044, 0.089);
    }
    for (let i = 0; i < 6; i++) {
      const x = -0.578 + i * 0.216,
        z = 1.17 + random() * 0.112;
      body.part(cup, berry, x, 1.155, z, 0.068, 0.166, 0.068);
      round(ivory, x, 1.147, z, 0.062, 0.044);
      round(ivory, x, 1.242, z, 0.072, 0.015);
      round(0x633822, x, 1.25, z, 0.064, 0.004);
      for (let j = 0; j < 4; j++)
        body.part(
          pearl,
          ivory,
          x + random() * 0.056 - 0.028,
          1.26,
          z + random() * 0.056 - 0.028,
          0.018,
        );
      // Peppermint stirrers lean out of the whipped cream.
      const tilt = i % 2 ? 0.24 : -0.24;
      for (let j = 0; j < 6; j++) {
        box(
          j % 2 ? berry : ivory,
          x - 0.022 * j * Math.sin(tilt),
          1.254 + 0.022 * j * Math.cos(tilt),
          z,
          0.018,
          0.022,
          0.018,
          tilt,
        );
      }
    }
    for (let i = 0; i < 3; i++) {
      const x = 0.818 + i * 0.305;
      round(ivory, x, 1.084, 1.122, 0.161, 0.025);
      for (let j = 0; j <= 2 + i; j++) {
        round(0xd48c46, x, 1.11 + j * 0.032, 1.12, 0.114, 0.03);
        for (let k = 0; k < 4; k++)
          body.part(
            pearl,
            timber,
            x + 0.075 * Math.sin(k * 1.54),
            1.127 + j * 0.032,
            1.12 + 0.075 * Math.cos(k * 1.54),
            0.011,
          );
      }
    }
  } else {
    for (let i = 0; i < 6; i++) {
      const x = (i - 2.5) * 0.513;
      if (i === 1 || i === 4) {
        // Carved toy sentries in wool hats and brass-buttoned tunics.
        const z = 1.058;
        round(timber, x, 1.103, z, 0.178, 0.06);
        for (const s of [-1, 1]) {
          round(0x253851, x + s * 0.044, 1.21, z, 0.037, 0.155);
          box(timber, x + s * 0.044, 1.148, z + 0.036, 0.081, 0.065, 0.119);
          round(berry, x + s * 0.109, 1.391, z, 0.036, 0.157);
          body.part(pearl, gold, x + s * 0.109, 1.29, z, 0.036);
        }
        round(berry, x, 1.367, z, 0.09, 0.22);
        round(timber, x, 1.317, z, 0.092, 0.033);
        round(0xeac097, x, 1.54, z, 0.097, 0.13);
        round(0x293039, x, 1.68, z, 0.113, 0.166);
        round(gold, x, 1.631, z, 0.115, 0.024);
        for (const s of [-1, 1]) {
          body.part(pearl, 0x251d1c, x + s * 0.036, 1.555, z + 0.089, 0.011);
          box(
            timber,
            x + s * 0.033,
            1.505,
            z + 0.092,
            0.072,
            0.021,
            0.022,
            s * 0.187,
          );
        }
        for (let j = 0; j < 3; j++)
          body.part(pearl, gold, x, 1.37 + j * 0.038, z + 0.091, 0.013);
        continue;
      }
      gift(x, 1.073, 1.067, 0.421, 0.262, i);
      if (i % 2) gift(x + 0.017, 1.345, 1.067, 0.25, 0.221, i + 2);
      else {
        for (let j = 0; j < 3; j++)
          body.part(
            branch,
            fir[j],
            x,
            1.47 + j * 0.078,
            1.067,
            0.115 - j * 0.023,
            0.181,
            0.115 - j * 0.023,
          );
        bulb(x, 1.735, 1.067, 0.033);
      }
    }
  }
  // A second row of pendants under the awning.
  for (let i = -9; i <= 9; i++) {
    const h = 0.108 + 0.148 * (1 - Math.cos(i * 0.69));
    round(timber, i * 0.184, 2.635 - h / 2, 0.078, 0.006, h);
    bulb(i * 0.184, 2.635 - h, 0.078, 0.041);
  }

  // Create the label texture and render materials only at commit, so a
  // cancelled booth never leaves a partial sign or a detached canvas.
  yield;
  const bodyGeometry = yield* body.geometry();
  yield;
  const roofGeometry = yield* cloth.geometry();
  const bulbGeometry = yield* light.geometry();
  yield;
  const signs = lettering(cocoa);
  if (signs) group.add(signs);
  function finish(geometry: T.BufferGeometry, name: string) {
    const warmth = { value: 0 };
    const material = new T.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.77,
      side: T.DoubleSide,
    });
    material.onBeforeCompile = (shader) => {
      shader.uniforms.boothWarmth = warmth;
      // Local falloff from the pendants, with cool, shaded backs. Keep the
      // normal city lighting and shadows without extra scene lights.
      shader.vertexShader =
        'varying float pendantLight; varying vec3 stallPosition;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `
          #include <begin_vertex>
          stallPosition = position;
          vec3 lamp = vec3(1.06,2.08,.62) - vec3(abs(position.x),position.yz);
          vec3 ray = vec3(sign(position.x)*lamp.x,lamp.yz);
          float facing = max(dot(normal,normalize(ray)),0.);
          pendantLight = .25 + (.45+facing*1.2)/(1.+dot(ray,ray)*.56)
            + .19*normal.y + .09*normal.z;
        `,
        );
      shader.fragmentShader =
        'varying float pendantLight; varying vec3 stallPosition; uniform float boothWarmth;\n' +
        shader.fragmentShader.replace(
          '#include <emissivemap_fragment>',
          `
          #include <emissivemap_fragment>
          // Local metre-scale grain on the cedar cladding. Filter the small
          // rings out before they can alias in street and panorama views.
          vec2 plank = abs(stallPosition.z)>1.09?stallPosition.xy:stallPosition.yz;
          float ring = plank.x*212. + 2.*sin(plank.y*9. + .4*sin(plank.x*71.));
          float grain = (.063*sin(ring)+.043*sin(ring*2.72)) *
                        (1.-smoothstep(.4,1.6,fwidth(ring)));
          if(stallPosition.z < -1.09 || abs(stallPosition.x)>1.69)
            diffuseColor.rgb *= 1.+grain;
          totalEmissiveRadiance += diffuseColor.rgb * vec3(1.,.59,.27) * boothWarmth * pendantLight;
        `,
        );
    };
    const mesh = new T.Mesh(geometry, material);
    mesh.name = name;
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    return warmth;
  }
  const wood = finish(bodyGeometry, 'Cedar stand and wares');
  const roof = finish(roofGeometry, 'Tensioned canvas');
  const lights = new T.MeshBasicMaterial({
    vertexColors: true,
    toneMapped: false,
  });
  group.add(new T.Mesh(bulbGeometry, lights));
  const points = new T.BufferGeometry();
  points.setAttribute('position', new T.Float32BufferAttribute(glow, 3));
  const strength = { value: 0.21 };
  const halo = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    uniforms: { strength },
    vertexShader: `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*p;
        gl_PointSize=clamp(185.*projectionMatrix[1][1]/max(.5,-p.z),2.,75.);
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      uniform float strength;
      void main(){
        #include <logdepthbuf_fragment>
        float a=max(0.,1.-length(gl_PointCoord*2.-1.));
        gl_FragColor=vec4(1.,.53,.12,strength*a*a*a);
      }`,
  });
  group.add(new T.Points(points, halo));
  for (const shape of [cube, drum, cup, branch, pearl, bead]) shape.dispose();
  group.userData.updateNight = (night: number, seconds = 0) => {
    wood.value = 0.12 + 0.52 * night;
    roof.value = 0.04 + 0.38 * night;
    strength.value = 0.085 + 0.75 * night;
    lights.color.setScalar(
      1 + night * (0.63 + 0.052 * Math.sin(seconds * 1.71 + side)),
    );
    signs?.material.color.setScalar(1 - 0.13 * night);
  };
  group.userData.updateNight(0, 0);
  return group;
}
