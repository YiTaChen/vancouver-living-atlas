import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { treeRandom } from './tree-structure';

export type CanopyDetail = 'medium' | 'distant';
export const CANOPY_TRIANGLE_BUDGETS = {
  broadleaf: { medium: 240, distant: 60 },
  conifer: { medium: 42, distant: 42 },
} as const;

const TAU = 2 * Math.PI;
const up = new THREE.Vector3(0, 1, 0);
const leaders = [
  new THREE.Vector3(-0.081, 0.509, 0.077),
  new THREE.Vector3(0.088, 0.526, 0.015),
  new THREE.Vector3(-0.006, 0.585, -0.021),
];
type V = THREE.Vector3;

/** Each leaf fan starts on a shared branch in crown space. Fan orientations
 * stay fixed as the camera moves, including in the sun shadow pass. The same
 * tips drive both broadleaf levels, keeping the outer silhouette registered. */
export function createCanopyGeometry(
  conifer: boolean,
  detail: CanopyDetail = 'medium',
): THREE.BufferGeometry {
  const positions: number[] = [],
    normals: number[] = [],
    colors: number[] = [],
    sprigs: number[] = [],
    margins: number[] = [];
  const random = treeRandom(conifer ? 87371 : 59971);
  const vertex = (p: V, n: V, u: number, v: number, hue: number) => {
    positions.push(p.x, p.y, p.z);
    normals.push(n.x, n.y, n.z);
    margins.push(conifer ? 1 : 0);
    sprigs.push(u, v);
    const exposure = Math.min(1, Math.hypot(p.x, p.z) * 4.9);
    const sky = THREE.MathUtils.clamp((p.y - 0.33) / 0.66, 0, 1);
    const shade = 0.655 + 0.23 * sky + 0.1 * exposure;
    colors.push(
      shade * (0.92 + hue * 0.13),
      shade,
      shade * (1.015 - hue * 0.15),
    );
  };

  // Two intersecting tapered triangles hold each woody shoot in the same
  // foliage batch. Negative local coordinates distinguish wood in the shader.
  function shoot(a: V, b: V, radius: number) {
    const axis = b.clone().sub(a).normalize();
    const x = axis.clone().cross(up).normalize().multiplyScalar(radius);
    const y = axis.clone().cross(x);
    for (const dir of [x, y]) {
      const n = dir.clone().cross(axis).normalize();
      vertex(a.clone().sub(dir), n, -1, -1, 0);
      vertex(a.clone().add(dir), n, -1, -1, 0);
      vertex(b, n, -1, -1, 0);
    }
  }

  // Normals follow the volume of each spray instead of the supporting
  // planes. The fine-scale lighting signal lives in the branch texture.
  function fan(a: V, b: V, width: number, twist: number, index: number) {
    const axis = b.clone().sub(a);
    width = Math.min(width, axis.length() * 1.45);
    axis.normalize();
    const x = axis.clone().cross(up).normalize().applyAxisAngle(axis, twist);
    const n = x.clone().cross(axis).normalize();
    const flip = index % 2;
    const hue = ((index * 53) % 77) / 77;
    const corners = [
      a.clone().addScaledVector(x, -width * 0.42),
      a.clone().addScaledVector(x, width * 0.42),
      b.clone().addScaledVector(x, width * 0.55),
      b.clone().addScaledVector(x, -width * 0.55),
    ];
    const ns = corners.map((p, i) =>
      n
        .clone()
        .addScaledVector(x, i === 0 || i === 3 ? -0.8 : 0.8)
        .addScaledVector(axis, i >= 2 ? 0.58 : -0.24)
        .normalize(),
    );
    for (const i of [0, 1, 2, 0, 2, 3])
      vertex(
        corners[i],
        ns[i],
        i === 1 || i === 2 ? 1 - flip : flip,
        i >= 2 ? 1 : 0,
        hue,
      );
  }
  if (!conifer) {
    // Three irregular leaders, each splitting at five successive nodes.
    // 15 primary pairs + four offset sprays per node and tapered twigs.
    for (const [index, start] of leaders.entries()) {
      const angle = Math.atan2(start.z, start.x);
      const tip = new THREE.Vector3(
        Math.cos(angle) * 0.1,
        0.704 + index * 0.046,
        Math.sin(angle) * 0.1,
      );
      if (detail === 'medium') shoot(start, tip, 0.0068);
      for (let j = 0; j < 5; j++) {
        const k = index * 5 + j;
        const base = start.clone().lerp(tip, j * 0.215);
        const az =
          angle + [-0.68, 0.76, 0.11, -0.54, 0.36][j] + (random() - 0.5) * 0.37;
        const radius =
          [0.181, 0.191, 0.177, 0.146, 0.068][j] * (0.91 + 0.13 * random());
        const end = new THREE.Vector3(
          Math.cos(az) * radius,
          0.485 + 0.084 * j + 0.05 * random() + index * 0.031,
          Math.sin(az) * radius,
        );
        const root = base.clone().lerp(end, 0.31);
        if (detail === 'medium') {
          shoot(base, end, 0.0054 - j * 0.0005);
          // A dogleg branch visible through gaps in the lower canopy.
          if (j < 2) {
            const elbow = root.clone().lerp(end, 0.47);
            elbow.y += 0.03;
            shoot(root, elbow, 0.0035);
            shoot(
              elbow,
              end.clone().add(new THREE.Vector3(-0.045, 0.041, 0.016)),
              0.0027,
            );
          }
        }
        const ray = end.clone().sub(root).normalize();
        const top = end.clone().addScaledVector(ray, 0.054);
        top.y += j < 3 ? 0.07 : 0.103;
        const width = detail === 'medium' ? 0.2 : 0.244;
        fan(root, top, width, az * 0.57, k);
        const curl = top
          .clone()
          .add(
            new THREE.Vector3(
              Math.sin(az) * 0.045,
              -0.035,
              Math.cos(az) * 0.045,
            ),
          );
        fan(root, curl, width * 0.94, az * 0.57 + 1.52, k + 1);
        if (detail === 'medium') {
          for (let l = 0; l < 4; l++) {
            const r = treeRandom(6389 + (k * 4 + l) * 7919);
            const dir = az + [-1.1, 1.19, -0.41, 2.96][l] + r() * 0.48;
            const offset = 0.072 + r() * 0.052;
            const edge = end
              .clone()
              .add(
                new THREE.Vector3(
                  Math.cos(dir) * offset,
                  (l < 2 ? -0.041 : 0.065) + r() * 0.046,
                  Math.sin(dir) * offset,
                ),
              );
            fan(
              root.clone().lerp(end, 0.27),
              edge,
              0.146 + r() * 0.081,
              r() * TAU,
              k * 5 + l,
            );
          }
        }
      }
    }
  } else {
    // Crossed leaders keep the tree full from every viewpoint. Around
    // them, the overlapping outer sprays droop in successive whorls.
    for (let i = 0; i < 3; i++) {
      const apex = new THREE.Vector3(0.011, 0.974, 0.005);
      fan(new THREE.Vector3(0, 0.264, 0), apex, 0.351, i * 1.047, i);
    }
    for (let k = 0; k < 16; k++) {
      const t = k / 16;
      const a = k * 2.39996 + random() * 0.28;
      const radius = (0.231 - 0.151 * t) * (0.83 + random() * 0.22);
      const base = 0.31 + t * 0.515;
      const root = new THREE.Vector3(
        Math.cos(a) * 0.013,
        base + 0.221 - t * 0.091,
        Math.sin(a) * 0.013,
      );
      const tip = new THREE.Vector3(
        Math.cos(a) * radius,
        base + (random() - 0.5) * 0.061,
        Math.sin(a) * radius,
      );
      fan(root, tip, 0.334 - 0.187 * t, (random() - 0.5) * 0.87, k);
    }
    const tip = new THREE.Vector3(0.011, 1.005, 0.005);
    for (let i = 0; i < 2; i++)
      fan(new THREE.Vector3(0, 0.726, 0), tip, 0.117, i * 1.577, i);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.name = `original-${conifer ? 'conifer' : 'broadleaf'}-canopy-${detail}`;
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(positions, 3),
  );
  geometry.setAttribute(
    'aTreeMargin',
    new THREE.Float32BufferAttribute(margins, 1),
  );
  geometry.setAttribute('aSprig', new THREE.Float32BufferAttribute(sprigs, 2));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  // Project only the outlying card corners onto the clearance disk. Limbs
  // stay attached to the trunk anchors. Keep base nodes fixed below y=0.60.
  geometry.computeBoundingBox();
  const bounds = geometry.boundingBox!;
  const p = geometry.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i);
    const f = Math.min(1, 0.285 / Math.max(0.001, Math.hypot(x, z)));
    p.setXYZ(
      i,
      x * f,
      Math.max(
        0.25,
        y > 0.6 ? 0.6 + (y - 0.6) * (0.4 / (bounds.max.y - 0.6)) : y,
      ),
      z * f,
    );
  }
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  geometry.userData = {
    originalProceduralAsset: true,
    conifer,
    detail,
    normalizedHeight: 1,
    maximumCrownRadius: 0.285,
    triangles: positions.length / 9,
  };
  return geometry;
}

/** Use the existing 20 triangles for a tapered leader and two lower forks.
 * A gentle lean breaks up ruler-straight rows at street level. */
export function createTreeTrunkGeometry() {
  const stem = new THREE.CylinderGeometry(0.006, 0.013, 0.62, 6, 1, true);
  stem.translate(0, 0.3, 0);
  const tilt = leaders[2].clone().setY(0).divideScalar(leaders[2].y);
  const p = stem.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const y = Math.max(0, p.getY(i));
    p.setXYZ(i, p.getX(i) + y * tilt.x, p.getY(i), p.getZ(i) + y * tilt.z);
  }
  const pieces: THREE.BufferGeometry[] = [stem];
  for (const [i, end] of leaders.slice(0, 2).entries()) {
    const base = tilt
      .clone()
      .setY(1)
      .multiplyScalar(0.276 + i * 0.068);
    const tip = end.clone().lerp(base, -0.25);
    const axis = tip.clone().sub(base);
    const fork = new THREE.ConeGeometry(0.008, axis.length(), 4, 1, true);
    fork.applyQuaternion(
      new THREE.Quaternion().setFromUnitVectors(up, axis.normalize()),
    );
    const middle = base.lerp(tip, 0.5);
    fork.translate(middle.x, middle.y, middle.z);
    pieces.push(fork);
  }
  const trunk = mergeGeometries(pieces);
  for (const piece of pieces) piece.dispose();
  return trunk;
}
