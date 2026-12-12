import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Original low-cost crowns for the city-wide tree instances. These are
 * botanical approximations, not surveyed individual crown shapes. The near
 * camera textured trees remain responsible for branches and individual leaves. */
export type CanopyDetail = 'medium' | 'distant';
export const CANOPY_TRIANGLE_BUDGETS = {
  broadleaf: { medium: 240, distant: 60 },
  conifer: { medium: 42, distant: 42 },
} as const;

const TAU = Math.PI * 2;
type Point = readonly [number, number, number];
type Lobe = readonly [Point, Point];

// Overlapping crown sections leave an irregular outline and visible shoulders;
// their centres follow a branching crown instead of three oversized spheres.
const BROADLEAF_LOBES: readonly Lobe[] = [
  [
    [-0.027, 0.785, -0.058],
    [0.225, 0.214, 0.183],
  ],
  [
    [-0.114, 0.625, 0.088],
    [0.184, 0.169, 0.164],
  ],
  [
    [0.13, 0.671, 0.01],
    [0.179, 0.197, 0.205],
  ],
];

/** Baked crown occlusion is deliberately subtle. Existing per-tree green
 * instance colours remain the palette; shaded interiors are not black blobs. */
function crownColor(x: number, y: number, z: number, section: number) {
  const top = THREE.MathUtils.clamp((y - 0.36) / 0.66, 0, 1);
  const exposed = THREE.MathUtils.clamp(Math.hypot(x, z) / 0.26, 0, 1);
  const variation = Math.sin(section * 2.71) * 0.045;
  const light = 0.66 + top * 0.23 + exposed * 0.09 + variation;
  return [light * 0.96, light, light * 0.91];
}

export function createCanopyGeometry(
  conifer: boolean,
  detail: CanopyDetail = 'medium',
): THREE.BufferGeometry {
  const positions: number[] = [],
    normals: number[] = [],
    colors: number[] = [],
    margins: number[] = [];
  const vertex = (
    point: THREE.Vector3,
    normal: THREE.Vector3,
    section: number,
    margin = 0,
  ) => {
    positions.push(point.x, point.y, point.z);
    normals.push(normal.x, normal.y, normal.z);
    margins.push(margin);
    colors.push(...crownColor(point.x, point.y, point.z, section));
  };

  if (!conifer) {
    // 80 triangles on the leader, 32 on each of five lateral masses.
    // The distant mesh keeps the three main centres at 20 triangles each.
    const leader = new THREE.IcosahedronGeometry(
      1,
      detail === 'medium' ? 1 : 0,
    );
    const branch =
      detail === 'medium' ? new THREE.OctahedronGeometry(1, 1) : leader;
    const lobes: Lobe[] = [...BROADLEAF_LOBES];
    if (detail === 'medium')
      lobes.push(
        [
          [-0.164, 0.746, -0.057],
          [0.153, 0.131, 0.163],
        ],
        [
          [0.053, 0.777, 0.139],
          [0.171, 0.138, 0.141],
        ],
        [
          [0.098, 0.623, -0.152],
          [0.165, 0.137, 0.133],
        ],
      );
    for (const [section, [centre, scale]] of lobes.entries()) {
      const sourcePosition = (section === 0 ? leader : branch).getAttribute(
        'position',
      );
      const rotation = new THREE.Matrix4().makeRotationFromEuler(
        new THREE.Euler(
          Math.sin(section * 1.3) * 0.18,
          section * 2.399963,
          Math.cos(section * 1.7) * 0.16,
        ),
      );
      for (let i = 0; i < sourcePosition.count; i++) {
        const radial = new THREE.Vector3()
          .fromBufferAttribute(sourcePosition, i)
          .applyMatrix4(rotation);
        // A position-based ripple keeps shared vertices welded while removing
        // regular polyhedron edges. It is deterministic across loads and LODs.
        const ripple =
          1 +
          Math.sin(radial.x * 5.1 + radial.z * 3.7 + section) * 0.09 +
          Math.cos(radial.y * 7.2 - radial.z * 4.3 + section) * 0.065;
        const point = new THREE.Vector3(
          centre[0] + radial.x * scale[0] * ripple,
          centre[1] + radial.y * scale[1] * ripple,
          centre[2] + radial.z * scale[2] * ripple,
        );
        const normal = new THREE.Vector3(
          radial.x / scale[0],
          radial.y / scale[1],
          radial.z / scale[2],
        ).normalize();
        vertex(point, normal, section);
      }
    }
    leader.dispose();
    if (branch !== leader) branch.dispose();
  } else {
    // Four closed, offset bough whorls replace three identical cone hats.
    // Five points per whorl x two fans x four tiers = 40 triangles (was 42).
    const tiers = [
      [0.34, 0.67, 0.25],
      [0.49, 0.81, 0.205],
      [0.65, 0.92, 0.15],
      [0.8, 1.0, 0.095],
    ];
    for (const [tier, [base, tip, radius]] of tiers.entries()) {
      const ring: THREE.Vector3[] = [],
        ringNormals: THREE.Vector3[] = [];
      const offsetX = Math.sin(tier * 1.7) * 0.012,
        offsetZ = Math.cos(tier * 2.3) * 0.009;
      for (let side = 0; side < 5; side++) {
        const angle = (side / 5) * TAU + tier * 1.03,
          reach = radius * (0.9 + Math.sin(side * 2.3 + tier * 1.8) * 0.1);
        ring.push(
          new THREE.Vector3(
            offsetX + Math.cos(angle) * reach,
            base + Math.sin(side * 2.1 + tier) * 0.055,
            offsetZ + Math.sin(angle) * reach,
          ),
        );
        ringNormals.push(
          new THREE.Vector3(Math.cos(angle), 0.12, Math.sin(angle)).normalize(),
        );
      }
      const top = new THREE.Vector3(offsetX, tip, offsetZ),
        bottom = new THREE.Vector3(offsetX, base + 0.025, offsetZ);
      for (let side = 0; side < 5; side++) {
        const next = (side + 1) % 5;
        // With Y up, clockwise viewed from above faces outwards.
        vertex(top, new THREE.Vector3(0, 1, 0), tier);
        vertex(ring[next], ringNormals[next], tier, 1);
        vertex(ring[side], ringNormals[side], tier, 1);
        vertex(bottom, new THREE.Vector3(0, -1, 0), tier);
        vertex(
          ring[side],
          ringNormals[side].clone().setY(-0.49).normalize(),
          tier,
          1,
        );
        vertex(
          ring[next],
          ringNormals[next].clone().setY(-0.49).normalize(),
          tier,
          1,
        );
      }
    }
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
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeBoundingBox();
  // Keep the full canopy within the existing 0.3 x tree-height clearance disk
  // and make source height exact. No municipal XY/height or collision changes.
  const bounds = geometry.boundingBox!,
    maxRadius = positions.reduce(
      (max, _, index) =>
        index % 3 === 0
          ? Math.max(max, Math.hypot(positions[index], positions[index + 2]))
          : max,
      0,
    ),
    horizontal = Math.min(1, 0.285 / maxRadius);
  geometry.scale(horizontal, 1 / bounds.max.y, horizontal);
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

/** Spend the original cylinder's 20 triangles on a tapered stem and two
 * branch forks. The buried base and the tip inside the crown need no caps.
 * All offsets use the same normalized coordinates and rotation as the crown. */
export function createTreeTrunkGeometry() {
  const stem = new THREE.CylinderGeometry(0.006, 0.013, 0.64, 6, 1, true);
  stem.translate(0, 0.31, 0);
  const pieces: THREE.BufferGeometry[] = [stem];
  for (const [i, [centre]] of BROADLEAF_LOBES.slice(1).entries()) {
    const base = new THREE.Vector3(0, 0.28 + i * 0.065, 0);
    const tip = new THREE.Vector3(...centre);
    const axis = tip.clone().sub(base);
    const fork = new THREE.ConeGeometry(0.008, axis.length(), 4, 1, true);
    fork.applyQuaternion(
      new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        axis.normalize(),
      ),
    );
    const middle = base.lerp(tip, 0.5);
    fork.translate(middle.x, middle.y, middle.z);
    pieces.push(fork);
  }
  const trunk = mergeGeometries(pieces);
  for (const piece of pieces) piece.dispose();
  return trunk;
}
