import * as THREE from 'three';
import type {
  PedestrianRenderPose,
  PedestrianVariant,
} from './pedestrian-renderer';
import { hash } from '../geo';

const colors = [
  0xb92937, 0x184762, 0xe9ad30, 0x135956, 0x824163, 0x384451, 0x317fc5,
];
/** Stature, authored height before scaling, lateral scale. The arm on the
 * positive X side of the rigid-limb source is free even on the tote model. */
const body: Record<PedestrianVariant, readonly [number, number, number]> = {
  commuter: [1.78, 1.784, 1],
  raincoat: [1.67, 1.8, 1.04],
  runner: [1.86, 1.79, 0.9],
  tote: [1.6, 1.826, 1.12],
};

export function hasUmbrella(seed: number, rain: number) {
  return rain > 0 && hash(seed * 29 + 73) < 0.29 + 0.46 * rain;
}

/** One opaque batch. The pole, ferrule, contrasting stitched panels and rim
 * share one geometry and take a stable tint from the pedestrian identity. */
function umbrellaGeometry() {
  const xyz: number[] = [],
    rgb: number[] = [];
  const point = (angle: number, r: number, y: number): number[] => [
    Math.sin(angle) * r,
    y,
    Math.cos(angle) * r,
  ];
  function triangle(a: number[], b: number[], c: number[], shade: number) {
    xyz.push(...a, ...b, ...c);
    for (let j = 0; j < 9; j++) rgb.push(shade);
  }
  const segments = 12;
  const bands = [
    [0, 1],
    [0.28, 0.973],
    [0.51, 0.908],
    [0.635, 0.828],
    [0.635, 0.813],
  ];
  for (let i = 0; i < segments; i++) {
    const a = (i * Math.PI * 2) / segments,
      b = ((i + 1) * Math.PI * 2) / segments;
    for (let k = 1; k < bands.length; k++) {
      const [r0, y0] = bands[k - 1],
        [r1, y1] = bands[k];
      const shade = k === 4 ? 0.3 : i % 2 ? 0.74 : 1;
      const p = point(a, r0, y0),
        q = point(b, r0, y0),
        s = point(a, r1, y1),
        t = point(b, r1, y1);
      triangle(p, s, t, shade);
      if (k > 1) triangle(p, t, q, shade);
    }
  }
  for (const [r, y0, y1] of [
    [0.014, 0, 1.035],
    [0.024, -0.09, 0.058],
  ]) {
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3,
        b = ((i + 1) * Math.PI) / 3;
      const p = point(a, r, y0),
        q = point(b, r, y0),
        s = point(a, r, y1),
        t = point(b, r, y1);
      triangle(p, q, s, 0.15);
      triangle(s, q, t, 0.15);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
  g.computeVertexNormals();
  return g;
}

const up = new THREE.Vector3(0, 1, 0);
export class PedestrianUmbrellas {
  readonly mesh: THREE.InstancedMesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >;
  private readonly transform = new THREE.Object3D();
  private readonly direction = new THREE.Vector3();
  private readonly color = new THREE.Color();
  constructor(readonly capacity: number) {
    this.mesh = new THREE.InstancedMesh(
      umbrellaGeometry(),
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        side: THREE.DoubleSide,
        roughness: 0.62,
      }),
      capacity,
    );
    this.mesh.name = 'City life / hand-held umbrellas';
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0;
    this.mesh.visible = false;
    this.mesh.raycast = () => {};
    this.mesh.userData.travelOcclusion = false;
  }
  update(poses: readonly PedestrianRenderPose[]) {
    const mesh = this.mesh;
    mesh.count = 0;
    for (let i = 0; i < poses.length && mesh.count < this.capacity; i++) {
      const p = poses[i],
        open = p.umbrellaOpen ?? 0;
      if (open <= 0.02 || !p.variant || p.visible === false) continue;
      const [height, source, width] = body[p.variant],
        k = height / source;
      // Exactly match the lift and left arm motion used by the pedestrian shader.
      const phase = p.phaseRadians,
        walk = p.walkWeight ?? 0;
      const angle = -0.3 * Math.sin(phase) * walk + 0.12 * (p.yieldWeight ?? 0);
      const lift = walk * (0.035 + 0.008 * (1 - Math.cos(2 * phase)));
      const x = 0.31 * width * k,
        y =
          (1.36 - 0.565 * Math.cos(angle) - 0.006 * Math.sin(angle)) * k + lift;
      const z = (-0.565 * Math.sin(angle) + 0.006 * Math.cos(angle)) * k;
      const c = Math.cos(p.yawRadians),
        s = Math.sin(p.yawRadians);
      const [px, py, pz] = p.position;
      this.transform.position.set(
        px + c * x + s * z,
        py + y,
        pz - s * x + c * z,
      );
      const dx = 0.19 - x,
        dz = 0.08 - z * 0.65;
      this.direction.set(
        c * dx + s * dz,
        height + lift + 0.39 - y,
        -s * dx + c * dz,
      );
      this.transform.scale.set(open, this.direction.length(), open);
      this.transform.quaternion.setFromUnitVectors(
        up,
        this.direction.normalize(),
      );
      this.transform.updateMatrix();
      mesh.setMatrixAt(mesh.count, this.transform.matrix);
      mesh.setColorAt(
        mesh.count,
        this.color.setHex(colors[(p.umbrellaSeed ?? 0) % colors.length]),
      );
      mesh.count++;
    }
    mesh.visible = mesh.count > 0;
    if (mesh.visible) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  }
  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
  }
}
