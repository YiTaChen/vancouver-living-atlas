import * as THREE from 'three';

type Point = [number, number, number];

const up = new THREE.Vector3(0, 1, 0);
const cube = new THREE.BoxGeometry();

/** Bake rigid pieces into one indexed mesh per moving part. All dimensions here
 * are in hull radii so the same launch tower fits Scout, Atlas and Titan. */
export class RecoveryParts {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly colors: number[] = [];
  private readonly indices: number[] = [];

  add(g: THREE.BufferGeometry, color: number, matrix?: THREE.Matrix4) {
    const p = new THREE.Vector3(),
      n = new THREE.Vector3();
    const normal = matrix && new THREE.Matrix3().getNormalMatrix(matrix);
    const c = new THREE.Color(color);
    const attr = g.getAttribute('position'),
      normals = g.getAttribute('normal');
    const offset = this.positions.length / 3;
    for (let i = 0; i < attr.count; i++) {
      p.fromBufferAttribute(attr, i);
      n.fromBufferAttribute(normals, i);
      if (matrix && normal) {
        p.applyMatrix4(matrix);
        n.applyNormalMatrix(normal);
      }
      this.positions.push(p.x, p.y, p.z);
      this.normals.push(n.x, n.y, n.z);
      this.colors.push(c.r, c.g, c.b);
    }
    const count = g.index?.count ?? attr.count;
    for (let i = 0; i < count; i++)
      this.indices.push(offset + (g.index ? g.index.getX(i) : i));
    if (g !== cube) g.dispose();
  }

  box(color: number, center: Point, size: Point) {
    this.add(
      cube,
      color,
      new THREE.Matrix4().makeScale(...size).setPosition(...center),
    );
  }

  beam(color: number, start: Point, end: Point, width: number, depth = width) {
    const a = new THREE.Vector3(...start),
      d = new THREE.Vector3(...end).sub(a);
    const scale = new THREE.Vector3(width, d.length(), depth);
    const transform = new THREE.Matrix4().compose(
      a.addScaledVector(d, 0.5),
      new THREE.Quaternion().setFromUnitVectors(up, d.normalize()),
      scale,
    );
    this.add(cube, color, transform);
  }

  tube(
    color: number,
    center: Point,
    radius: number,
    height: number,
    segments = 12,
  ) {
    this.add(
      new THREE.CylinderGeometry(radius, radius, height, segments).translate(
        ...center,
      ),
      color,
    );
  }

  mesh(parent: THREE.Object3D, name: string, material: THREE.Material) {
    const g = new THREE.BufferGeometry();
    g.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(this.positions, 3),
    );
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    g.setIndex(this.indices);
    const m = new THREE.Mesh(g, material);
    m.name = name;
    m.castShadow = m.receiveShadow = !(
      material instanceof THREE.MeshBasicMaterial
    );
    parent.add(m);
    return m;
  }
}

export const steel = 0x8b9ba4,
  graphite = 0x28333d,
  iron = 0x4c5d68,
  ice = 0xe5f1f9,
  yellow = 0xf8ad42,
  red = 0xc14429;

export function recoveryMetal() {
  // Ambient fill stays readable in night-mode even without renderer IBL.
  return new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.56,
    metalness: 0.32,
  });
}
