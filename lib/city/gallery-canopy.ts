import * as T from 'three';
import { FestivalLights } from './gallery-tree';
import { maples, posts } from './gallery-site';

type Uniform = { value: number };
// Shallow swags span only the side cafés. Pleated paper lanterns have
// contrasting facets and a solid core so they also read in daylight.
export function makeCanopy(
  floor: (x: number, z: number) => number,
  night: Uniform,
  seconds: Uniform,
  screen: Uniform,
) {
  const group = new T.Group(),
    lights = new FestivalLights();
  const cord: number[] = [],
    facets: number[] = [],
    rgb: number[] = [];
  const tint = new T.Color();
  const triangle = (
    a: T.Vector3,
    b: T.Vector3,
    c: T.Vector3,
    colour: number,
  ) => {
    facets.push(...a.toArray(), ...b.toArray(), ...c.toArray());
    tint.setHex(colour);
    for (let i = 0; i < 3; i++) rgb.push(tint.r, tint.g, tint.b);
  };
  const segment = (a: T.Vector3, b: T.Vector3) =>
    cord.push(...a.toArray(), ...b.toArray());
  const lamp = (at: T.Vector3, angle: number, r: number, red: boolean) => {
    const lamp = at.clone();
    lamp.y -= r + 0.34;
    segment(at, lamp);
    function vec(a: number, scale: number, h = 0) {
      const u = Math.sin(a) * r * scale;
      return new T.Vector3(
        lamp.x + u * Math.cos(angle) + h * Math.sin(angle),
        lamp.y + Math.cos(a) * r * scale,
        lamp.z - u * Math.sin(angle) + h * Math.cos(angle),
      );
    }
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8,
        b = a + Math.PI / 8;
      const v = vec(a, i % 2 ? 0.29 : i % 4 ? 0.83 : 1);
      const w = vec(b, i % 2 ? (i % 4 === 1 ? 0.83 : 1) : 0.29);
      for (const side of [-1, 1])
        triangle(
          v,
          w,
          vec(0, 0, side * r * 0.25),
          i % 2 ? (red ? 0xdf1e0e : 0xffb741) : 0xffefb0,
        );
    }
    lights.add(lamp.x, lamp.y, lamp.z, red ? 0xff671a : 0xffcd4d, -9, 0.04);
  };
  const pole = new T.CylinderGeometry(0.036, 0.065, 5.4, 9);
  const uprights = new T.InstancedMesh(
    pole,
    new T.MeshStandardMaterial({ color: 0x3b2f27, metalness: 0.35 }),
    posts.length,
  );
  for (const [i, [x, z]] of posts.entries()) {
    const height = floor(x, z);
    uprights.setMatrixAt(
      i,
      new T.Matrix4().makeTranslation(x, height + 2.7, z),
    );
    const near = maples.slice(x < 0 ? 0 : 4, x < 0 ? 4 : 8);
    for (const [k, [tx, tz]] of near.entries()) {
      if (Math.abs(tz - z) > 17) continue;
      const start = new T.Vector3(x, height + 5.35, z),
        end = new T.Vector3(tx, floor(tx, tz) + 5.58, tz);
      const n = Math.ceil(start.distanceTo(end) / 0.36);
      let prev = start;
      for (let j = 1; j <= n; j++) {
        const t = j / n;
        const p = start.clone().lerp(end, t);
        p.y -= 3.8 * t * (1 - t);
        segment(prev, p);
        prev = p;
        const bulb = p.clone();
        bulb.y -= 0.084;
        segment(p, bulb);
        lights.add(
          bulb.x,
          bulb.y,
          bulb.z,
          j % 3 ? 0xffb446 : 0xffe6a3,
          2.35,
          0.08,
        );
        if (j === Math.round(0.43 * n))
          lamp(p, Math.atan2(z - tz, tx - x), 0.46, (i + k) % 2 === 0);
      }
    }
  }
  function shape(positions: number[]) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    return g;
  }
  const paper = shape(facets);
  paper.setAttribute('color', new T.Float32BufferAttribute(rgb, 3));
  const silk = new T.MeshBasicMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    toneMapped: false,
  });
  group.userData.updateNight = (n: number) =>
    silk.color.setScalar(0.78 + 1.88 * n);
  group.name = 'Lanterns above the cafés';
  group.add(
    uprights,
    new T.LineSegments(
      shape(cord),
      new T.LineBasicMaterial({
        color: 0x241e18,
        transparent: true,
        opacity: 0.56,
      }),
    ),
    new T.Mesh(paper, silk),
    lights.points(night, seconds, screen),
  );
  return group;
}
