import * as THREE from 'three';
import type { FlightState } from './flight-state';

const lifetime = 2.8;
const interval = 0.12;
const rows = Math.ceil(lifetime / interval) + 2;

interface FloatContact {
  x: number;
  y: number;
  z: number;
  yaw: number;
  time: number;
  distance: number;
  strength: number;
}

/** Two strips of foam stay at the places the floats actually crossed the water. */
export class FloatplaneWake {
  private contacts: FloatContact[] = [];
  private touching = false;
  private positions = new THREE.Float32BufferAttribute(
    new Float32Array(rows * 4 * 3),
    3,
  ).setUsage(THREE.DynamicDrawUsage);
  private uv = new THREE.Float32BufferAttribute(
    new Float32Array(rows * 4 * 2),
    2,
  ).setUsage(THREE.DynamicDrawUsage);
  private alpha = new THREE.Float32BufferAttribute(
    new Float32Array(rows * 4),
    1,
  ).setUsage(THREE.DynamicDrawUsage);
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;

  constructor() {
    const geometry = new THREE.BufferGeometry();
    const indices: number[] = [];
    for (let row = 1; row < rows; row++) {
      for (const side of [0, 2]) {
        const i = (row - 1) * 4 + side;
        indices.push(i, i + 1, i + 4, i + 1, i + 5, i + 4);
      }
    }
    geometry.setIndex(indices);
    geometry.setAttribute('position', this.positions);
    geometry.setAttribute('uv', this.uv);
    geometry.setAttribute('foamStrength', this.alpha);
    geometry.boundingSphere = new THREE.Sphere();
    const material = new THREE.MeshBasicMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      forceSinglePass: true,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    material.onBeforeCompile = (shader) => {
      shader.vertexShader =
        'attribute float foamStrength; varying vec3 vFoam;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\n vFoam = vec3(uv, foamStrength);',
        );
      shader.fragmentShader =
        'varying vec3 vFoam;\n' +
        shader.fragmentShader.replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float across = vFoam.x;
          float along = vFoam.y;
          float eddy = sin(along * 1.8 + across * 5.) * sin(along * 0.83 - across * 8.);
          float width = abs(across + eddy * 0.17);
          float foam = (1.0 - smoothstep(0.22, 1.0, width)) * (0.61 + 0.39 * eddy);
          diffuseColor.a *= foam * vFoam.z;`,
        );
    };
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.name = 'Floatplane water tracks';
    this.mesh.visible = false;
  }

  update(
    state: FlightState,
    surfaceHeight: number | null,
    time: number,
    night: number,
  ) {
    while (this.contacts.length && time - this.contacts[0].time > lifetime)
      this.contacts.shift();
    const drawing = surfaceHeight !== null && state.speed > 1;
    let tip: FloatContact | undefined;
    if (drawing) {
      if (!this.touching) this.contacts.length = 0;
      const previous = this.contacts.at(-1);
      const x = state.x - Math.sin(state.yaw) * 1.8;
      const z = state.z + Math.cos(state.yaw) * 1.8;
      const point = {
        x,
        y: surfaceHeight + 0.035,
        z,
        yaw: state.yaw,
        time,
        distance: previous
          ? previous.distance + Math.hypot(x - previous.x, z - previous.z)
          : 0,
        strength: THREE.MathUtils.smoothstep(state.speed, 1, 11),
      };
      if (!previous || time - previous.time >= interval)
        this.contacts.push(point);
      else tip = point;
    }
    this.touching = drawing;
    const count = this.contacts.length + (tip ? 1 : 0);
    this.mesh.visible = count >= 2;
    if (!this.mesh.visible) return;

    const bounds = this.mesh.geometry.boundingSphere!;
    const head = tip ?? this.contacts[count - 1];
    bounds.center.set(head.x, head.y, head.z);
    let radius = 0;
    for (let row = 0; row < count; row++) {
      const p = this.contacts[row] ?? tip!;
      const age = (time - p.time) / lifetime;
      const separation = 1.48 + age * (2 + p.strength * 3.5);
      const width = 0.22 + p.strength * 0.33 + age * 1.15;
      for (let vertex = 0; vertex < 4; vertex++) {
        const side = vertex < 2 ? -1 : 1;
        const edge = vertex % 2 === 0 ? -1 : 1;
        const offset = side * separation + edge * width;
        const i = row * 4 + vertex;
        this.positions.setXYZ(
          i,
          p.x + Math.cos(p.yaw) * offset,
          p.y,
          p.z + Math.sin(p.yaw) * offset,
        );
        this.uv.setXY(i, edge, p.distance + side * 7);
        this.alpha.setX(i, p.strength * (1 - age) ** 1.6);
      }
      radius = Math.max(
        radius,
        Math.hypot(p.x - head.x, p.z - head.z) + separation + width,
      );
    }
    bounds.radius = radius;
    this.positions.needsUpdate =
      this.uv.needsUpdate =
      this.alpha.needsUpdate =
        true;
    this.mesh.geometry.setDrawRange(0, (count - 1) * 12);
    this.mesh.material.color.setScalar(0.87 - night * 0.68);
  }
}
