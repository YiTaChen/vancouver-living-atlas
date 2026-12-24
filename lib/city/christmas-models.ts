import * as T from 'three';
import { hash } from './geo';

const turn = Math.PI * 2;
const pine = [0x104a39, 0x1a5e49, 0x277459, 0x134635];
const red = 0xd41636;
const gold = 0xffb23e;
const light = 0xffdf92;
const ivory = 0xfff4cf;

// Bake the small repeated shapes into a single indexed, vertex-coloured
// geometry per finish. No scene nodes, materials or draw calls per ornament.
class Batch {
  private positions: number[] = [];
  private colors: number[] = [];
  private index: number[] = [];
  private color = new T.Color();
  private point = new T.Vector3();
  private transform = new T.Object3D();

  vertex(x: number, y: number, z: number, color: number) {
    this.color.setHex(color);
    this.colors.push(this.color.r, this.color.g, this.color.b);
    this.positions.push(x, y, z);
    return this.positions.length / 3 - 1;
  }

  faces(...indices: number[]) {
    this.index.push(...indices);
  }

  part(
    shape: T.BufferGeometry,
    color: number,
    x: number,
    y: number,
    z: number,
    width: number,
    height = width,
    depth = width,
    yaw = 0,
    roll = 0,
  ) {
    const object = this.transform;
    object.position.set(x, y, z);
    object.rotation.set(0, yaw, roll, 'YXZ');
    object.scale.set(width, height, depth);
    object.updateMatrix();
    const p = shape.getAttribute('position'),
      start = this.positions.length / 3;
    for (let i = 0; i < p.count; i++) {
      const v = this.point
        .fromBufferAttribute(p, i)
        .applyMatrix4(object.matrix);
      this.vertex(v.x, v.y, v.z, color);
    }
    const index = shape.getIndex();
    if (index) {
      for (let i = 0; i < index.count; i++)
        this.index.push(start + index.getX(i));
    } else {
      for (let i = 0; i < p.count; i++) this.index.push(start + i);
    }
  }

  // A folded five-point star, with a raised centre on both sides.
  star(x: number, y: number, radius: number) {
    const front = this.vertex(x, y, radius * 0.36, ivory);
    const back = this.vertex(x, y, -radius * 0.36, ivory);
    const rim = Array.from({ length: 10 }, (_, i) => {
      const a = (i * turn) / 10,
        r = i % 2 ? radius * 0.44 : radius;
      return this.vertex(
        x + Math.sin(a) * r,
        y + Math.cos(a) * r,
        0,
        i % 2 ? 0xef8223 : light,
      );
    });
    rim.forEach((v, i) => {
      const next = rim[(i + 1) % rim.length];
      this.faces(front, next, v, back, v, next);
    });
  }

  geometry() {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.positions, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(this.colors, 3));
    if (this.index.length) {
      g.setIndex(this.index);
      g.computeVertexNormals();
    }
    return g;
  }
}

function presents(
  body: Batch,
  box: T.BoxGeometry,
  ball: T.IcosahedronGeometry,
) {
  for (let i = 0; i < 10; i++) {
    const a = (turn * i) / 10;
    const x = 1.21 * Math.sin(a),
      z = 1.21 * Math.cos(a);
    const h = 0.26 + hash(i) * 0.35,
      y = 0.26 + h / 2;
    const ribbon = i % 3 === 0 ? red : gold;
    body.part(box, [ivory, red, 0x235775][i % 3], x, y, z, 0.52, h, 0.48, a);
    body.part(box, ribbon, x, y, z, 0.528, h + 0.012, 0.078, a);
    body.part(box, ribbon, x, y, z, 0.076, h + 0.016, 0.488, a);
    for (const side of [-1, 1]) {
      body.part(
        ball,
        ribbon,
        x + Math.cos(a) * 0.08 * side,
        y + h / 2 + 0.062,
        z - Math.sin(a) * 0.08 * side,
        0.108,
        0.055,
        0.064,
        a,
        side * 0.47,
      );
    }
  }
}

/** Model coordinates are metres for a ten-metre tree. The scalloped skirts
 * overlap; lights drape from the tips and the baubles hang from the swags. */
export function makeChristmasTree() {
  const fir = new Batch(),
    body = new Batch(),
    lights = new Batch(),
    glow = new Batch();
  const box = new T.BoxGeometry(),
    ball = new T.IcosahedronGeometry(1),
    bulb = new T.OctahedronGeometry(1);
  const drum = new T.CylinderGeometry(1, 1, 1, 24);
  body.part(drum, 0x71362a, 0, 0.65, 0, 0.28, 1.45, 0.28);
  body.part(drum, 0x852334, 0, -0.17, 0, 1.72, 0.84, 1.72);
  body.part(drum, gold, 0, 0.2, 0, 1.74, 0.085, 1.74);
  presents(body, box, ball);
  for (let tier = 0; tier < 8; tier++) {
    const y = 1.38 + tier * 0.91,
      r = 2.42 - tier * 0.262,
      count = 80 - tier * 6;
    const angle = (i: number) => (turn * i) / count + tier * 0.54;
    const ring = (h: number, radius: number, ruffle: number) =>
      Array.from({ length: count }, (_, i) => {
        const a = angle(i),
          variation = hash(500 * tier + i);
        const lobe = (i % 2 ? -0.35 : 0.55) + 0.42 * variation;
        const reach = radius + lobe * ruffle;
        return fir.vertex(
          Math.sin(a) * reach,
          h - lobe * ruffle,
          Math.cos(a) * reach,
          pine[Math.floor(variation * 4)],
        );
      });
    const rows = [
      ring(y + 1.48, 0.018, 0),
      ring(y + 0.66, 0.65 * r, 0.09),
      ring(y + 0.47, 0.85 * r, 0.145),
      ring(y + 0.39, 0.78 * r, 0.072),
      ring(y, r, 0.18),
      ring(y - 0.02, 0.024, 0),
    ];
    for (let j = 1; j < rows.length; j++) {
      const top = rows[j - 1],
        bottom = rows[j];
      for (let i = 0; i < count; i++) {
        const next = (i + 1) % count;
        fir.faces(
          top[i],
          bottom[i],
          bottom[next],
          top[i],
          bottom[next],
          top[next],
        );
      }
    }
    let previous = 0;
    for (let i = 0; i <= count; i++) {
      const a = angle(i),
        x = (r + 0.04) * Math.sin(a),
        z = (r + 0.04) * Math.cos(a);
      const h = y - 0.01 - 0.155 * (1 - Math.cos(a * 7 + tier));
      const v = lights.vertex(x, h, z, gold);
      lights.vertex(x, h + 0.035, z, light);
      if (i > 0)
        lights.faces(previous, v, v + 1, previous, v + 1, previous + 1);
      previous = v;
      if (i === count) continue;
      const c = i % 7 === 0 ? 0xff5330 : i % 3 ? light : ivory;
      lights.part(bulb, c, x, h, z, 0.063);
      glow.vertex(x, h, z, c);
      if (i % 5 === 0) {
        body.part(
          ball,
          (i + tier) % 2 ? red : gold,
          x,
          h - 0.14,
          z,
          0.13,
          0.145,
          0.13,
        );
      }
    }
  }
  lights.part(drum, gold, 0, 9.15, 0, 0.042, 0.6, 0.042);
  lights.star(0, 9.53, 0.68);
  glow.vertex(0, 9.53, 0.27, light);
  glow.vertex(0, 9.53, -0.27, light);
  return {
    fir: fir.geometry(),
    body: body.geometry(),
    lights: lights.geometry(),
    glow: glow.geometry(),
  };
}

/** Local -X is the existing lamp's short arm. A bracket holds the wreath
 * perpendicular to the street so both directions of travel see the bow. */
export function makeChristmasWreath() {
  const body = new Batch(),
    lights = new Batch();
  const box = new T.BoxGeometry(),
    ball = new T.IcosahedronGeometry(1),
    bulb = new T.OctahedronGeometry(1);
  const x = -0.87,
    y = 4.32;
  body.part(box, 0x4a5246, -0.7, y + 0.73, 0, 1.58, 0.07, 0.08);
  for (let i = 0; i < 28; i++) {
    const a = (turn * i) / 28,
      xx = x + 0.57 * Math.sin(a),
      yy = y + 0.57 * Math.cos(a);
    body.part(ball, pine[i % 4], xx, yy, 0, 0.235, 0.166, 0.15, 0, -a + 0.42);
    for (const side of [-1, 1]) {
      lights.part(bulb, i % 3 ? light : ivory, xx, yy, side * 0.145, 0.052);
      if (i % 3 === 0)
        body.part(
          ball,
          red,
          xx + 0.08 * Math.sin(a),
          yy + 0.08 * Math.cos(a),
          side * 0.13,
          0.072,
        );
    }
  }
  lights.part(box, gold, x, y + 0.4, 0, 0.012, 0.2, 0.012);
  lights.star(x, y, 0.335);
  for (const side of [-1, 1]) {
    body.part(
      ball,
      red,
      x + side * 0.21,
      y - 0.55,
      0,
      0.259,
      0.179,
      0.192,
      0,
      side * 0.25,
    );
    body.part(
      box,
      red,
      x + side * 0.158,
      y - 0.82,
      0,
      0.15,
      0.52,
      0.075,
      0,
      0.43 * side,
    );
  }
  body.part(ball, gold, x, y - 0.58, 0, 0.135, 0.14, 0.224);
  for (let i = 0; i < 50; i++) {
    const a = (i * turn) / 10;
    lights.part(
      bulb,
      i % 6 ? light : 0xff5837,
      0.137 * Math.sin(a),
      1.7 + i * 0.067,
      0.137 * Math.cos(a),
      0.045,
    );
  }
  return { body: body.geometry(), lights: lights.geometry() };
}

// One span runs between two surveyed lamp shafts. Its instance transform
// adjusts both the length and the vertical grade of the supporting cable.
export function makeLightSpan() {
  const batch = new Batch();
  const bulb = new T.OctahedronGeometry(1);
  const bar = new T.BoxGeometry();
  for (let i = 0; i <= 112; i++) {
    const t = i / 112;
    const x = 45 * t;
    const y = 7.35 - 6.8 * t * (1 - t);
    if (i > 0) {
      const dx = 45 / 112;
      const dy = (6.8 * (2 * t - 1 - 1 / 112)) / 112;
      batch.part(
        bar,
        0x726142,
        x - dx / 2,
        y - dy / 2,
        0,
        Math.hypot(dx, dy),
        0.024,
        0.024,
        0,
        Math.atan2(dy, dx),
      );
    }
    batch.part(
      bulb,
      i % 8 ? (i % 3 ? light : ivory) : 0xff713c,
      x,
      y - 0.05,
      0,
      0.081,
      0.108,
      0.081,
    );
    const drop = i % 8 === 0 ? 0.45 : i % 4 === 0 ? 0.28 : 0;
    if (drop) {
      batch.part(bar, gold, x, y - drop / 2, 0, 0.024, drop, 0.024);
      batch.part(bulb, ivory, x, y - drop, 0, 0.066, 0.1, 0.066);
    }
    if (i === 24 || i === 56 || i === 88) {
      const cy = y - 0.95;
      // Six branching rays, readable against dark shop fronts from either side.
      for (let j = 0; j < 6; j++) {
        const a = (turn * j) / 6;
        const dx = -Math.sin(a),
          dy = Math.cos(a);
        batch.part(
          bar,
          ivory,
          x + 0.25 * dx,
          cy + 0.25 * dy,
          0,
          0.043,
          0.5,
          0.043,
          0,
          a,
        );
        for (const sign of [-1, 1]) {
          const b = a + sign * 0.85;
          batch.part(
            bar,
            light,
            x + 0.26 * dx - 0.1 * Math.sin(b),
            cy + 0.26 * dy + 0.1 * Math.cos(b),
            0,
            0.036,
            0.2,
            0.036,
            0,
            b,
          );
        }
      }
      batch.part(bulb, 0xff804b, x, cy, 0, 0.11);
    }
  }
  return batch.geometry();
}
