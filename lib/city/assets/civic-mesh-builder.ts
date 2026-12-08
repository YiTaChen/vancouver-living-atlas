import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** One opaque, vertex-coloured draw per building, including window reveals and roof trim. */
export class CivicMeshBuilder {
  private parts: THREE.BufferGeometry[] = [];

  add(
    geometry: THREE.BufferGeometry,
    color: THREE.ColorRepresentation,
    x = 0,
    y = 0,
    z = 0,
    yaw = 0,
  ) {
    if (yaw) geometry.rotateY(yaw);
    if (x || y || z) geometry.translate(x, y, z);
    if (!geometry.hasAttribute('normal')) geometry.computeVertexNormals();
    const tint = new THREE.Color(color);
    const count = geometry.getAttribute('position').count;
    const existing = geometry.getAttribute('color');
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      colors[3 * i] = tint.r * (existing?.getX(i) ?? 1);
      colors[3 * i + 1] = tint.g * (existing?.getY(i) ?? 1);
      colors[3 * i + 2] = tint.b * (existing?.getZ(i) ?? 1);
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    // These original assets have no texture maps. Keep all parts merge-compatible.
    geometry.deleteAttribute('uv');
    if (!geometry.index)
      geometry.setIndex(Array.from({ length: count }, (_, i) => i));
    this.parts.push(geometry);
  }

  box(
    width: number,
    height: number,
    depth: number,
    color: THREE.ColorRepresentation,
    x: number,
    y: number,
    z: number,
    yaw = 0,
  ) {
    this.add(new THREE.BoxGeometry(width, height, depth), color, x, y, z, yaw);
  }

  finish(name: string): THREE.Group {
    const geometry = mergeGeometries(this.parts);
    if (!geometry) throw new Error('Could not batch ' + name);
    for (const part of this.parts) part.dispose();
    this.parts = [];
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    const mesh = new THREE.Mesh(
      geometry,
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.81,
        metalness: 0.06,
      }),
    );
    mesh.name = name + ' exterior';
    mesh.castShadow = mesh.receiveShadow = true;
    const group = new THREE.Group();
    group.name = name;
    group.add(mesh);
    return group;
  }
}
