import * as THREE from 'three';

/** Original low-cost crowns for the city-wide tree instances. These are
 * botanical approximations, not surveyed individual crown shapes. The near
 * camera textured trees remain responsible for branches and individual leaves. */
export type CanopyDetail = 'medium' | 'distant' | 'motion';
export const CANOPY_TRIANGLE_BUDGETS = {
  broadleaf: { medium: 240, distant: 60, motion: 14 },
  conifer: { medium: 42, distant: 42, motion: 14 },
} as const;

const TAU = Math.PI * 2;
type Point = readonly [number, number, number];
type Lobe = readonly [Point, Point];

// Overlapping crown sections leave an irregular outline and visible shoulders;
// their centres follow a branching crown instead of three oversized spheres.
const BROADLEAF_LOBES: readonly Lobe[] = [
  [
    [0.005, 0.8, -0.015],
    [0.2, 0.235, 0.19],
  ],
  [
    [-0.12, 0.64, 0.065],
    [0.165, 0.19, 0.17],
  ],
  [
    [0.14, 0.66, -0.03],
    [0.17, 0.21, 0.16],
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
    indices: number[] = [];
  const vertices = new Map<string, number>();
  const vertex = (
    point: THREE.Vector3,
    normal: THREE.Vector3,
    section: number,
  ) => {
    // Share exact corners in first-use order. Position and section determine
    // the baked colour, while each conifer rim needs both shading normals.
    const key = `${section},${point.x},${point.y},${point.z},${normal.x},${normal.y},${normal.z}`;
    const existing = vertices.get(key);
    if (existing !== undefined) {
      indices.push(existing);
      return;
    }
    const index = positions.length / 3;
    vertices.set(key, index);
    indices.push(index);
    positions.push(point.x, point.y, point.z);
    normals.push(normal.x, normal.y, normal.z);
    colors.push(...crownColor(point.x, point.y, point.z, section));
  };

  if (!conifer && detail === 'motion') {
    // Round the three lobes into a single asymmetric crown with the same
    // tilted long axis and raised shoulders. Share the original colour ramp.
    const peak = new THREE.Vector3(0.005, 1, -0.015),
      base = new THREE.Vector3(-0.03, 0.45, 0.01),
      ring = Array.from({ length: 7 }, (_, i) => {
        const a = (i * TAU) / 7;
        const point = new THREE.Vector3(
          0.27 * Math.cos(a),
          0.675 + 0.025 * Math.sin(3 * a),
          0.205 * Math.sin(a) - 0.07 * Math.cos(a),
        );
        const normal = new THREE.Vector3(
          Math.cos(a) + 0.3 * Math.sin(a),
          0.08,
          Math.sin(a),
        ).normalize();
        return { point, normal, section: i % 3 };
      });
    for (const [i, a] of ring.entries()) {
      const b = ring[(i + 1) % ring.length];
      vertex(peak, new THREE.Vector3(0, 1, 0), 0);
      vertex(b.point, b.normal, b.section);
      vertex(a.point, a.normal, a.section);
      vertex(base, new THREE.Vector3(0, -1, 0), 1);
      vertex(a.point, a.normal, a.section);
      vertex(b.point, b.normal, b.section);
    }
  } else if (!conifer) {
    // Three evenly tessellated lobes retain rounded branch masses at 80 triangles each.
    // Distant icosahedra reuse the same branch positions (60 triangles total).
    const primitive =
      detail === 'medium'
        ? new THREE.IcosahedronGeometry(1, 1)
        : new THREE.IcosahedronGeometry(1, 0);
    const source = primitive.index ? primitive.toNonIndexed() : primitive;
    const sourcePosition = source.getAttribute('position');
    for (const [section, [centre, scale]] of BROADLEAF_LOBES.entries()) {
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
          1 + Math.sin(radial.x * 5.1 + radial.z * 3.7 + section) * 0.045;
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
    source.dispose();
    if (source !== primitive) primitive.dispose();
  } else {
    // Four closed, offset bough whorls replace three identical cone hats.
    // Five points per whorl x two fans x four tiers = 40 triangles (was 42).
    const motion = detail === 'motion';
    // Aerial motion can see only the upper fans. Retain the widest rim,
    // an intermediate shoulder and the pointed tip at the original height.
    const tiers = motion
      ? [
          [0.34, 0.69, 0.25],
          [0.54, 0.86, 0.185],
          [0.75, 1, 0.115],
        ]
      : [
          [0.34, 0.67, 0.25],
          [0.49, 0.81, 0.205],
          [0.65, 0.92, 0.15],
          [0.8, 1.0, 0.095],
        ];
    for (const [tier, [base, tip, radius]] of tiers.entries()) {
      const sides = motion && tier === 2 ? 4 : 5;
      const ring: THREE.Vector3[] = [],
        ringNormals: THREE.Vector3[] = [];
      const offsetX = Math.sin(tier * 1.7) * 0.012,
        offsetZ = Math.cos(tier * 2.3) * 0.009;
      for (let side = 0; side < sides; side++) {
        const angle = (side / sides) * TAU + tier * 1.03,
          reach = radius * (0.9 + Math.sin(side * 2.3 + tier * 1.8) * 0.1);
        ring.push(
          new THREE.Vector3(
            offsetX + Math.cos(angle) * reach,
            base + Math.sin(side * 2.1 + tier) * 0.035,
            offsetZ + Math.sin(angle) * reach,
          ),
        );
        ringNormals.push(
          new THREE.Vector3(Math.cos(angle), 0.6, Math.sin(angle)).normalize(),
        );
      }
      const top = new THREE.Vector3(offsetX, tip, offsetZ),
        bottom = new THREE.Vector3(offsetX, base + 0.055, offsetZ);
      for (let side = 0; side < sides; side++) {
        const next = (side + 1) % sides;
        // With Y up, clockwise viewed from above faces outwards.
        vertex(top, new THREE.Vector3(0, 1, 0), tier);
        vertex(ring[next], ringNormals[next], tier);
        vertex(ring[side], ringNormals[side], tier);
        if (motion) continue;
        vertex(bottom, new THREE.Vector3(0, -1, 0), tier);
        vertex(
          ring[side],
          ringNormals[side].clone().setY(-0.55).normalize(),
          tier,
        );
        vertex(
          ring[next],
          ringNormals[next].clone().setY(-0.55).normalize(),
          tier,
        );
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.name = `original-${conifer ? 'conifer' : 'broadleaf'}-canopy-${detail}`;
  geometry.setIndex(indices);
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(positions, 3),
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
    triangles: indices.length / 3,
  };
  return geometry;
}

/** A yaw and a positive uniform scale preserve each face's vertical slope.
 * Sort underside triangles once, retaining the full index for other views.
 * For a camera above the cell, a downward normal n cannot face the eye if
 * -n.y * minimum rise > length(n.xz) * maximum horizontal distance. */
export function prepareConiferOrbit(
  geometry: THREE.BufferGeometry,
  orbitCamera: () => THREE.PerspectiveCamera | undefined,
) {
  const index = geometry.index!,
    position = geometry.attributes.position,
    triangle = new THREE.Triangle(),
    n = new THREE.Vector3(),
    identity = new THREE.Matrix4();
  const faces = Array.from({ length: index.count / 3 }, (_, i) => {
    const a = index.getX(3 * i),
      b = index.getX(3 * i + 1),
      c = index.getX(3 * i + 2);
    triangle.a.fromBufferAttribute(position, a);
    triangle.b.fromBufferAttribute(position, b);
    triangle.c.fromBufferAttribute(position, c);
    triangle.getNormal(n);
    return { a, b, c, slope: n.y < 0 ? Math.hypot(n.x, n.z) / -n.y : Infinity };
  }).sort((a, b) => b.slope - a.slope);
  faces.forEach(({ a, b, c }, i) => index.array.set([a, b, c], 3 * i));
  const slopes = faces.map((f) => f.slope);
  let shortened = false;
  const restore = () => {
    if (shortened) geometry.drawRange.count = Infinity;
    shortened = false;
  };
  return (mesh: THREE.InstancedMesh) => {
    mesh.onBeforeRender = (renderer, scene, camera, g, material) => {
      restore();
      // Matrix updates include rocket bending, fallen trees and detail swaps.
      // Keep complete cells for those and every auxiliary or shadow pass.
      if (
        camera !== orbitCamera() ||
        renderer.shadowMap.enabled ||
        scene.overrideMaterial ||
        material.side !== THREE.FrontSide ||
        g !== geometry ||
        geometry.drawRange.start ||
        geometry.drawRange.count !== Infinity ||
        !mesh.frustumCulled ||
        mesh.instanceMatrix.version ||
        !mesh.matrixWorld.equals(identity)
      )
        return;
      const { center, radius } = mesh.boundingSphere!,
        eye = camera.matrixWorld.elements,
        rise = eye[13] - center.y - radius;
      if (rise < 500) return;
      const distance =
        Math.hypot(eye[12] - center.x, eye[14] - center.z) + radius;
      // Leave a margin near silhouettes for floating-point projection.
      const slope = (rise * 0.95) / distance;
      let count = slopes.length;
      while (slopes[count - 1] < slope) count--;
      if (count === slopes.length) return;
      geometry.drawRange.count = count * 3;
      shortened = true;
    };
    mesh.onAfterRender = mesh.onBeforeShadow = restore;
  };
}

interface CanopyCell {
  mesh: THREE.InstancedMesh;
  original: THREE.BufferGeometry;
  motion: THREE.BufferGeometry;
  diameter: number;
}

/** The temporary geometry is borrowed only by the main orbit beauty pass.
 * Keep the existing instancing, culling bounds, snow and lighting materials.
 * Regional previews and utility scenes never register with this pass. */
export class CanopyMotion {
  private static readonly forests = new WeakMap<THREE.Group, CanopyMotion>();
  static forGroup(group: THREE.Group) {
    return this.forests.get(group);
  }
  private readonly cells: CanopyCell[] = [];
  private readonly identity = new THREE.Matrix4();
  private readonly fir = createCanopyGeometry(true, 'motion');
  private readonly leaf = createCanopyGeometry(false, 'motion');
  constructor(
    group: THREE.Group,
    conifer: THREE.BufferGeometry,
    broadleaf: THREE.BufferGeometry,
  ) {
    CanopyMotion.forests.set(group, this);
    conifer.addEventListener('dispose', () => this.fir.dispose());
    broadleaf.addEventListener('dispose', () => this.leaf.dispose());
  }
  add(mesh: THREE.InstancedMesh, conifer: boolean, height: number) {
    this.cells.push({
      mesh,
      original: mesh.geometry,
      motion: conifer ? this.fir : this.leaf,
      diameter: height * 0.57,
    });
  }
  begin(camera: THREE.Camera, viewportHeight: number) {
    const focal = camera.projectionMatrix.elements[5] * viewportHeight * 0.5;
    for (let i = 0; i < this.cells.length; i++) {
      const { mesh, original, motion, diameter } = this.cells[i];
      const sphere = mesh.boundingSphere;
      if (
        !sphere ||
        !mesh.frustumCulled ||
        mesh.instanceMatrix.version ||
        mesh.geometry !== original ||
        !mesh.matrixWorld.equals(this.identity) ||
        Array.isArray(mesh.material) ||
        mesh.material.side !== THREE.FrontSide
      )
        continue;
      // Apply both limits to the closest edge and the tallest tree in the
      // entire cell. Keep full crowns when zoom, DPR or tree size enlarges them.
      const distance = Math.max(3000, (diameter * focal) / 9) + sphere.radius;
      if (
        sphere.center.distanceToSquared(camera.position) >
        distance * distance
      )
        mesh.geometry = motion;
    }
  }
  restore() {
    for (let i = 0; i < this.cells.length; i++) {
      const { mesh, original, motion } = this.cells[i];
      if (mesh.geometry === motion) mesh.geometry = original;
    }
  }
}
