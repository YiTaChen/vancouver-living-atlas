import * as T from 'three';
import { FestivalLights, randomSequence } from './gallery-tree';

const tau = Math.PI * 2;
const warmWhite = [0xffa025, 0xffb642, 0xffc356, 0xffda82, 0xffe199, 0xffedbc];

/** Two draws per tree. A transported frame keeps both bark and lights
 * attached to the same tapering, crooked centreline at every fork. */
export function makeGroveTree(
  seed: number,
  night: { value: number },
  seconds: { value: number },
  screen: { value: number },
): T.Group {
  const random = randomSequence(Math.imul(seed, 0x9e3779b1));
  const between = (lo: number, hi: number) => lo + random() * (hi - lo);
  const leds = new FestivalLights();
  const positions: number[] = [],
    indices: number[] = [],
    colors: number[] = [];
  const v = new T.Vector3(),
    tangent = new T.Vector3(),
    u = new T.Vector3(),
    w = new T.Vector3();
  const tint = new T.Color(0x594135);

  // Sample the rendered polygon rather than a nominal cylinder. The ribbon
  // follows the bark facets even where a change in diameter bends the wire.
  const lower = new T.Vector3(),
    upper = new T.Vector3(),
    normal = new T.Vector3();
  function edge(index: number, sides: number, theta: number, out: T.Vector3) {
    const arc = ((theta % tau) * sides) / tau;
    const j = Math.floor(arc);
    return out
      .fromArray(positions, 3 * (index + j))
      .lerp(v.fromArray(positions, 3 * (index + ((j + 1) % sides))), arc - j);
  }

  function branch(path: T.Vector3[], base: number, tip: number, order: number) {
    const sides = [10, 7, 5, 4, 3][order];
    const last = path.length - 1;
    const wire: number[] = [];
    let angle = between(0, tau);
    u.set(1, 0, 0);
    let previousRadius = base;
    for (let i = 0; i <= last; i++) {
      const centre = path[i];
      tangent
        .subVectors(path[Math.min(i + 1, last)], path[Math.max(i - 1, 0)])
        .normalize();
      if (Math.abs(u.dot(tangent)) > 0.96) u.set(0, 0, 1);
      w.crossVectors(tangent, u).normalize();
      u.crossVectors(w, tangent);
      const radius =
        (base + ((tip - base) * i) / last) *
        (i === 0 && order === 0 ? 1.58 : 1);
      const start = positions.length / 3;
      for (let j = 0; j < sides; j++) {
        const a = (tau * j) / sides;
        const r = radius * between(0.93, 1.07);
        v.copy(centre)
          .addScaledVector(u, r * Math.cos(a))
          .addScaledVector(w, r * Math.sin(a));
        positions.push(v.x, v.y, v.z);
        const grain = (0.89 + 0.18 * Math.sin(j * 8.72)) * between(0.86, 1.17);
        colors.push(tint.r * grain, tint.g * grain, tint.b * grain);
        if (i) {
          const a = start + j,
            b = start + ((j + 1) % sides);
          indices.push(a - sides, b - sides, a, b - sides, b, a);
        }
      }
      if (!i) continue;
      const from = path[i - 1],
        length = from.distanceTo(centre);
      // Dense helical strings on the trunk, relaxing to a single line of
      // pin lights on the fine branches. Leave the smallest tips unwrapped.
      if (order < 4 && centre.y > 0.1) {
        const turn = (tau * length) / (0.12 + 0.042 * order);
        const wireLength = Math.hypot(
          length,
          (previousRadius + radius) * 0.5 * turn,
        );
        const count = Math.ceil(wireLength / (0.078 + 0.011 * order));
        for (let j = 0; j < count; j++) {
          const t = (j + 0.5) / count;
          const theta = angle + t * turn;
          edge(start - sides, sides, theta, lower);
          edge(start, sides, theta, upper);
          v.lerpVectors(lower, upper, t);
          normal.lerpVectors(from, centre, t).sub(v).normalize();
          v.addScaledVector(normal, -0.006);
          if (v.y < 0.13) continue;
          if (order === 0 && v.y < 3.8) {
            wire.push(v.x, v.y - 0.004, v.z, v.x, v.y + 0.004, v.z);
            v.addScaledVector(normal, -0.004);
          }
          const colour = warmWhite[Math.floor(random() * warmWhite.length)];
          leds.add(
            v.x,
            v.y,
            v.z,
            colour,
            between(1.28, 2.21),
            between(0.12, 0.58),
          );
          if (random() < 0.035) leds.add(v.x, v.y, v.z, 0xff8818, -4.1, 0.32);
        }
        angle += turn;
      }
      previousRadius = radius;
    }
    for (let i = 0; i < wire.length; i += 6) {
      const a = positions.length / 3;
      for (let j = 0; j < 6; j++) positions.push(wire[i + j]);
      colors.push(0.014, 0.013, 0.009, 0.014, 0.013, 0.009);
      if (i) indices.push(a - 2, a, a - 1, a - 1, a, a + 1);
    }
  }

  // A trunk and a central leader, with staggered side limbs that grow out
  // into the street and then turn upwards towards the light.
  const height = between(8.65, 9.55);
  const stem = [new T.Vector3(0, -0.19, 0)];
  for (const y of [
    0.18,
    1.35,
    2.44,
    2.96,
    3.58,
    4.11,
    4.64,
    5.19,
    5.72,
    6.31,
    7.13,
    height - 0.67,
    height,
  ]) {
    const spread = y < 2 ? 0.03 : 0.17;
    stem.push(
      new T.Vector3(between(-spread, spread), y, between(-spread, spread)),
    );
  }
  branch(stem, 0.213, 0.016, 0);

  function reach(from: T.Vector3, a: number, out: number, rise: number) {
    return new T.Vector3(
      from.x + out * Math.cos(a),
      from.y + rise * Math.min(1, (9.85 - from.y) / 1.35),
      from.z + out * Math.sin(a),
    );
  }
  function spray(
    origin: T.Vector3,
    angle: number,
    width: number,
    rise: number,
    order: number,
  ) {
    const steps = [0, 6, 4, 3, 2][order];
    const path = [origin];
    const curl = between(-0.56, 0.56);
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const azimuth = angle + curl * t + between(-0.15, 0.15);
      path.push(
        reach(
          path[i - 1],
          azimuth,
          (width * (1.52 - t)) / steps,
          ((rise * (0.52 + t)) / steps) * between(0.78, 1.18),
        ),
      );
    }
    const base = [0, 0.099, 0.053, 0.025, 0.009][order] * between(0.84, 1.13);
    branch(path, base, base * 0.16, order);
    if (order === 4) return;
    for (let i = 0; i < (order === 1 ? 3 : 2); i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const next = angle + between(0.57, 1.4) * side;
      const at = path[(order === 1 ? 2 : 1) + i];
      const size = [0, 1.18, 0.68, 0.38][order];
      spray(
        at,
        next,
        between(0.48, 1.08) * size,
        between(0.45, 1.35) * size,
        order + 1,
      );
    }
  }
  const azimuth = between(0, tau);
  for (let i = 0; i < 9; i++) {
    const origin = stem[i + 3];
    const a = azimuth + i * 2.39996 + between(-0.3, 0.3);
    const out = between(2.45, 3.46) - Math.max(0, i - 4) * 0.37;
    const up =
      (height - origin.y) * between(0.52 + i * 0.032, 0.67 + i * 0.032);
    spray(origin, a, out, up, 1);
  }

  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const bark = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 1,
    emissive: 0x241408,
  });
  const group = new T.Group();
  group.name = 'Festival avenue / winter maple';
  group.add(new T.Mesh(geometry, bark), leds.points(night, seconds, screen));
  return group;
}
