import * as THREE from 'three';
import type { CityEngine } from './engine';
import { project } from './geo';
import { streetShowcaseWeight } from './street-quality-profile';

// Downtown lights are anchored to existing tree slots, preserving all sidewalk,
// doorway and road clearances. Each neighbourhood has its own accent colour.
const districts = [
  { p: project([-123.1186, 49.2895]), r: 335, accent: 0x96dfff }, // waterfront
  { p: project([-123.1266, 49.2907]), r: 330, accent: 0xb5faff },
  { p: project([-123.1075, 49.284]), r: 255, accent: 0xff453b }, // Gastown
  { p: project([-123.1208, 49.2758]), r: 295, accent: 0xff9469 }, // Yaletown
  { p: project([-123.1325, 49.296]), r: 180, accent: 0x75ffc7 }, // park entrance
  { p: project([-123.1406, 49.287]), r: 245, accent: 0xffcd62 }, // English Bay
  { p: project([-123.1243, 49.2842]), r: 310, accent: 0xff4462 }, // Robson
];
type Anchor = {
  x: number;
  y: number;
  z: number;
  h: number;
  id: number;
  accent: number;
  feature: boolean;
};
const count = 72;
const vertex = `
attribute vec3 tint;
attribute float size;
uniform float seconds;
uniform float ratio;
varying vec3 glow;
void main(){
  vec4 mv=modelViewMatrix*vec4(position,1.);
  gl_Position=projectionMatrix*mv;
  gl_PointSize=ratio*clamp(size*320./max(-mv.z,1.),2.,22.);
  glow=tint*(1.-smoothstep(180.,460.,-mv.z))*(1.+.17*sin(seconds*1.6+position.x*13.+position.y*8.));
}`;
const fragment = `
varying vec3 glow;
void main(){
  vec2 delta=gl_PointCoord-.5;
  float d=dot(delta,delta);
  gl_FragColor=vec4(glow*(exp(-d*80.)*2.5+exp(-d*15.)*.34),1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
export class HolidayLights {
  private anchors: Anchor[] = [];
  private batch = new THREE.Group();
  private bulbs = new THREE.Points(
    new THREE.BufferGeometry(),
    new THREE.ShaderMaterial({
      uniforms: { seconds: { value: 0 }, ratio: { value: 1 } },
      vertexShader: vertex,
      fragmentShader: fragment,
      depthWrite: false,
      transparent: true,
      blending: THREE.AdditiveBlending,
    }),
  );
  private ornaments = new THREE.InstancedMesh(
    new THREE.OctahedronGeometry(1),
    new THREE.MeshBasicMaterial(),
    count * 18,
  );
  private previous = new THREE.Vector3(Infinity, Infinity, Infinity);
  private revision = -1;
  private length = 0;
  private cursor = 0;
  private readonly matrix = new THREE.Matrix4();
  private readonly color = new THREE.Color();
  constructor(private city: CityEngine) {
    this.batch.name = 'Holiday canopies, ribbon ornaments and seawall lights';
    this.batch.visible = false;
    this.ornaments.count = 0;
    for (const mesh of [this.ornaments, this.bulbs]) {
      mesh.userData.appearanceOnly = true;
      mesh.userData.cameraCollision = false;
      mesh.userData.travelOcclusion = false;
      mesh.frustumCulled = false;
      mesh.raycast = () => {};
      this.batch.add(mesh);
    }
    this.city.vegetation.add(this.batch);
    const cap = count * 180;
    for (const [key, stride] of [
      ['position', 3],
      ['tint', 3],
      ['size', 1],
    ] as const) {
      this.bulbs.geometry.setAttribute(
        key,
        new THREE.BufferAttribute(
          new Float32Array(cap * stride),
          stride,
        ).setUsage(THREE.DynamicDrawUsage),
      );
    }
    this.bulbs.geometry.setDrawRange(0, 0);
  }
  /** A bounded survey pass also runs on Balanced, where the optional high
   * quality scenery queue may be entirely disabled. */
  private survey() {
    const trees = this.city.detailedTrees!.trees;
    const end = Math.min(trees.length, this.cursor + 720);
    for (; this.cursor < end; this.cursor++) {
      const { x, y, z, h } = trees[this.cursor];
      if (h > 23) continue;
      for (const { p, r, accent } of districts) {
        const d = (x - p[0]) ** 2 + (z - p[1]) ** 2;
        if (d > r * r) continue;
        const nearShops = streetShowcaseWeight(x, z) > 0.55;
        if (this.cursor % 3 === 0 || nearShops || d < 90 ** 2)
          this.anchors.push({
            x,
            y,
            z,
            h,
            id: this.cursor,
            accent,
            feature: (this.cursor % 8 === 0 || d < 42 ** 2) && h >= 6,
          });
        break;
      }
    }
  }
  update(enabled: boolean, time: number) {
    const camera = this.city.camera.position;
    this.batch.visible = enabled && this.city.settings.trees && camera.y < 360;
    if (!this.batch.visible) return;
    if (this.cursor < this.city.detailedTrees!.trees.length) this.survey();
    this.bulbs.material.uniforms.seconds.value = time / 1000;
    this.bulbs.material.uniforms.ratio.value =
      this.city.renderer.getPixelRatio();
    const revision = this.city.vehicleImpacts?.revision ?? 0;
    if (
      this.length === this.anchors.length &&
      this.revision === revision &&
      camera.distanceToSquared(this.previous) < 24 * 24
    )
      return;
    this.previous.copy(camera);
    this.revision = revision;
    this.length = this.anchors.length;
    const dist = (t: Anchor) => (t.x - camera.x) ** 2 + (t.z - camera.z) ** 2;
    const nearby = this.anchors
      .filter(
        (t) =>
          dist(t) < 430 ** 2 &&
          !this.city.vehicleImpacts?.isBroken('tree:' + t.id),
      )
      .sort((a, b) => dist(a) - dist(b))
      .slice(0, count);
    let i = 0;
    const { position, tint, size } = this.bulbs.geometry.attributes;
    const point = (x: number, y: number, z: number, c: number, s: number) => {
      this.color.setHex(c);
      position.setXYZ(i, x, y, z);
      tint.setXYZ(i, this.color.r, this.color.g, this.color.b);
      size.setX(i++, s);
    };
    this.ornaments.count = 0;
    const piece = (
      mesh: THREE.InstancedMesh,
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      d: number,
      c: number,
    ) => {
      this.matrix.makeScale(w, h, d).setPosition(x, y, z);
      mesh.setMatrixAt(mesh.count, this.matrix);
      mesh.setColorAt(mesh.count++, this.color.setHex(c));
    };
    const gold = 0xffcd68;
    for (const t of nearby) {
      const { x, y, z, h, accent } = t;
      const radius = h * 0.011 + 0.035;
      const top = Math.min(6.9, h * 0.56);
      for (let j = 0; j < 42; j++) {
        const a = j * 0.74;
        point(
          x + Math.cos(a) * radius,
          y + 0.5 + (j * (top - 0.5)) / 42,
          z + Math.sin(a) * radius,
          j % 5 === 0 ? accent : gold,
          0.74,
        );
      }
      // A red bow, gold centre and two tails on four sides of the trunk.
      for (let j = 0; j < 4; j++) {
        const a = j * Math.PI * 0.5,
          c = Math.cos(a),
          s = Math.sin(a);
        const dx = x + c * radius,
          dz = z + s * radius;
        for (const sign of [-1, 1]) {
          piece(
            this.ornaments,
            dx + s * 0.125 * sign,
            y + 2.17,
            dz + c * 0.125 * sign,
            0.128,
            0.13,
            0.128,
            0xc82135,
          );
        }
        piece(
          this.ornaments,
          dx + c * 0.045,
          y + 2.15,
          dz + s * 0.045,
          0.074,
          0.078,
          0.074,
          gold,
        );
      }
      // Two scalloped runs follow the living crown. No second, conical
      // tree over the trunk of a broadleaf. Retain the lamp cap per slot.
      const bulbs = t.feature ? 65 : 52;
      for (let band = 0; band < 2; band++) {
        for (let j = 0; j < bulbs; j++) {
          const a = (j * Math.PI * 2) / bulbs + band * 0.48;
          const sag = 0.5 - 0.5 * Math.cos(5 * a);
          const r = h * (band ? 0.248 : 0.218) + 0.045;
          point(
            x + r * Math.sin(a),
            y + h * (0.535 + band * 0.182 - 0.071 * sag),
            z + r * Math.cos(a),
            j % 4 === 0 ? accent : j % 5 === 0 ? 0xfff1cb : gold,
            j % 5 === 0 ? 1.28 : 0.94,
          );
        }
      }
    }
    this.bulbs.geometry.setDrawRange(0, i);
    for (const attr of [position, tint, size]) attr.needsUpdate = true;
    this.ornaments.instanceMatrix.needsUpdate = true;
    if (this.ornaments.instanceColor)
      this.ornaments.instanceColor.needsUpdate = true;
  }
  dispose() {
    this.batch.removeFromParent();
    for (const m of [this.bulbs, this.ornaments]) {
      m.geometry.dispose();
      m.material.dispose();
    }
    this.ornaments.dispose();
  }
}
