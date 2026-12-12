import bevel from './street-bevel.json';
import * as THREE from 'three';

export type P = [number, number, number];
export type Finish = readonly [
  rgb: number,
  roughness: number,
  metalness: number,
];
export type Detail = 'player' | 'near' | 'mid';
// -1 marks the painted sheet metal, so fleet instance colour never tints the glass,
// trim, signal lenses, stripes, wheel rims or passengers' windows.
export const paint: Finish = [-1, 0.21, 0.39];
export const rubber: Finish = [0x15191d, 0.87, 0.015];
export const trim: Finish = [0x161d24, 0.47, 0.14];
export const metal: Finish = [0xd0d7dc, 0.18, 0.78];
export const satin: Finish = [0x697e89, 0.31, 0.58];
export const glass: Finish = [0x142630, 0.094, 0.43];
export const frontGlass: Finish = [0x1d3442, 0.106, 0.39];
export const head: Finish = [0xf3faff, 0.17, 0.12];
export const rear: Finish = [0xe12826, 0.19, 0.08];
export const orange: Finish = [0xff9b26, 0.26, 0.12];
export const cream: Finish = [0xf5ede0, 0.27, 0.21];
export const gold: Finish = [0xffbf33, 0.24, 0.36];
export const blue: Finish = [0x2584ff, 0.21, 0.14];
export const dark: Finish = [0x101820, 0.51, 0.17];
export const noWheel = [0, 0, 0, 0] as const;
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export const steps = (n: number, a = 0, b = 1) =>
  Array.from({ length: n + 1 }, (_, i) => mix(a, b, i / n));
export const clamp = (t: number) => Math.max(0, Math.min(1, t));
export const ease = (x: number) => {
  const t = clamp(x);
  return t * t * (3 - 2 * t);
};
export type Surface = (u: number, v: number) => P;

function facing(a: P, b: P, c: P, axis: readonly number[]) {
  const x = b[0] - a[0],
    y = b[1] - a[1],
    z = b[2] - a[2],
    i = c[0] - a[0],
    j = c[1] - a[1],
    k = c[2] - a[2];
  return (
    (y * k - z * j) * axis[0] +
    (z * i - x * k) * axis[1] +
    (x * j - y * i) * axis[2]
  );
}
/** One indexed mesh per car. A patch shares normals internally, separate
 * panels keep the hard edge of a shut line, a lamp bezel or a wheel arch. */
export class Panels {
  private positions: number[] = [];
  private colors: number[] = [];
  private finishes: number[] = [];
  private anchors: number[] = [];
  private indices: number[] = [];
  private color = new THREE.Color();
  private seams = new Map<number, number[]>();
  // Only the exterior shell is stitched. Trim and glazing retain hard edges.
  continuousSkin = false;
  private remember([x, y, z]: P, index: number) {
    const key =
      (Math.round(x * 10000) * 65536 + Math.round(y * 10000)) * 65536 +
      Math.round(z * 10000);
    const indices = this.seams.get(key);
    if (indices) indices.push(index);
    else this.seams.set(key, [index]);
  }
  wheel: readonly number[] = noWheel;
  constructor(
    private readonly bodyColor: number,
    private readonly npc: boolean,
  ) {}

  private vertex(f: Finish, point: P, light = 1) {
    const i = this.positions.length / 3;
    this.positions.push(...point);
    const body = f[0] === -1;
    this.color.setHex(body ? this.bodyColor : f[0]);
    this.colors.push(
      this.color.r * light,
      this.color.g * light,
      this.color.b * light,
    );
    this.finishes.push(body ? 1 : 0, f[1], f[2]);
    if (this.npc) this.anchors.push(...this.wheel);
    return i;
  }
  face(f: Finish, a: P, b: P, c: P, d?: P) {
    const i = this.vertex(f, a);
    this.indices.push(i, this.vertex(f, b), this.vertex(f, c));
    if (d) this.indices.push(i, i + 2, this.vertex(f, d));
  }
  quad(f: Finish, a: P, b: P, c: P, d: P, axis: readonly number[]) {
    if (facing(a, b, c, axis) < 0) this.face(f, a, d, c, b);
    else this.face(f, a, b, c, d);
  }
  patch(
    f: Finish,
    us: readonly number[],
    vs: readonly number[],
    sample: Surface,
    axis: readonly number[],
    light?: (u: number, v: number) => number,
  ) {
    const n = us.length,
      start = this.positions.length / 3;
    const corners: P[] = [];
    for (const v of vs)
      for (const u of us) {
        const a = sample(u, v);
        corners.push(a);
        const vertex = this.vertex(f, a, light?.(u, v));
        if (
          this.continuousSkin &&
          f === paint &&
          (u === us[0] ||
            u === us[n - 1] ||
            v === vs[0] ||
            v === vs[vs.length - 1])
        )
          this.remember(a, vertex);
      }
    for (let row = 0; row < vs.length - 1; row++)
      for (let col = 0; col < n - 1; col++) {
        const i = row * n + col,
          a = start + i,
          b = a + 1,
          c = b + n,
          d = a + n;
        if (facing(corners[i], corners[i + 1], corners[i + n + 1], axis) < 0)
          this.indices.push(a, d, c, a, c, b);
        else this.indices.push(a, b, c, a, c, d);
      }
  }
  /** Rings are CCW viewed from the advancing end. */
  loft(f: Finish, a: P[], b: P[]) {
    for (let i = 0; i < a.length; i++) {
      const j = (i + 1) % a.length;
      this.face(f, a[i], a[j], b[j], b[i]);
    }
  }
  cap(f: Finish, ring: P[]) {
    for (let i = 1; i < ring.length - 1; i++)
      this.face(f, ring[0], ring[i], ring[i + 1]);
  }
  box(
    f: Finish,
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    length: number,
  ) {
    // Reuse the Blender bevel topology. Stretch only the flat portion so
    // a thin chrome strip retains circular, millimetre-scale end radii.
    if (!this.npc) {
      const r = Math.min(0.024, Math.min(width, height, length) * 0.32);
      const v = (a: number, size: number) =>
        Math.sign(a) * (size * 0.5 - ((1 - Math.abs(a)) * r) / 0.45);
      const start = this.positions.length / 3;
      for (const [i, j, k] of bevel.vertices)
        this.vertex(f, [x + v(i, width), y + v(j, height), z + v(k, length)]);
      for (const i of bevel.triangles) this.indices.push(start + i);
      return;
    }
    const x0 = x - width / 2,
      x1 = x + width / 2,
      y0 = y - height / 2,
      y1 = y + height / 2;
    const section = (q: number): P[] => [
      [x0, y0, q],
      [x1, y0, q],
      [x1, y1, q],
      [x0, y1, q],
    ];
    const a = section(z - length / 2),
      b = section(z + length / 2);
    this.loft(f, a, b);
    this.face(f, b[0], b[1], b[2], b[3]);
    this.face(f, a[3], a[2], a[1], a[0]);
  }
  finish() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(this.positions, 3),
    );
    geometry.setAttribute(
      'color',
      new THREE.Float32BufferAttribute(this.colors, 3),
    );
    geometry.setAttribute(
      'fleetFinish',
      new THREE.Float32BufferAttribute(this.finishes, 3),
    );
    if (this.npc)
      geometry.setAttribute(
        'trafficWheel',
        new THREE.Float32BufferAttribute(this.anchors, 4),
      );
    geometry.setIndex(this.indices);
    geometry.computeVertexNormals();
    const normals = geometry.getAttribute('normal');
    const total = new THREE.Vector3(),
      sample = new THREE.Vector3();
    for (const seam of this.seams.values()) {
      if (seam.length < 2) continue;
      total.set(0, 0, 0);
      for (const i of seam) total.add(sample.fromBufferAttribute(normals, i));
      if (total.lengthSq() <= 0.001) continue;
      total.normalize();
      for (const i of seam) normals.setXYZ(i, total.x, total.y, total.z);
    }
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return geometry;
  }
}
