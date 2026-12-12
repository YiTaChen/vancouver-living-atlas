import * as THREE from 'three';
import { project } from './geo';
import type { Show } from './city-events-state';

export const BARGE: [number, number] = [-123.1514, 49.2822];
const palettes = [
  [0xffc458, 0xf84558, 0xffffff, 0x57e7cc],
  [0x92deff, 0x6d80ff, 0xfff1ba, 0xeb7bff],
  [0xff9e55, 0xffde86, 0xffefbc, 0xfffaf6],
  [0xee726c, 0xff87c0, 0xffd270, 0x94cbff],
  [0x61ffce, 0x6bc5ff, 0xeb91ff, 0xffffff],
];
// Birth times, velocities, drag and trails are evaluated by the GPU. Only
// currently airborne shells are submitted. All shells share one draw call.
const vertex = `
uniform float seconds;
uniform float pixelRatio;
attribute vec3 velocity;
attribute vec3 timing;
attribute vec3 tint;
varying vec3 glow;
varying float water;
void main(){
  water=step(timing.z,0.);
  float age=seconds-timing.x;
  float life=timing.y;
  if(age<0. || age>life){
    gl_Position=vec4(2.,2.,2.,1.); gl_PointSize=1.; glow=vec3(0.); return;
  }
  float drag=velocity.y>100.?0.02:0.9;
  vec3 p=position+velocity*((1.-exp(-drag*age))/drag);
  p.y-=5.*age*age;
  if(water>0.) {
    // Narrow, moving flecks catch the burst on the bay surface.
    p=position;
    p.x+=sin(seconds*6.+p.z)*.8;
    p.z+=cos(seconds*3.+p.x)*.6;
  }
  vec4 mv=modelViewMatrix*vec4(p,1.);
  gl_Position=projectionMatrix*mv;
  float fade=1.-smoothstep(.32,1.,age/life);
  gl_PointSize=clamp(abs(timing.z)*pixelRatio*700./max(100.,-mv.z)*(.65+.35*fade),1.3,24.);
  glow=tint*fade*(1.+.13*sin(45.*age+velocity.x));
}`;
const fragment = `
varying vec3 glow;
varying float water;
void main(){
  vec2 d=gl_PointCoord-.5;
  d.y*=1.+water*4.;
  float r2=dot(d,d);
  float light=exp(-r2*120.)*2.5+exp(-r2*18.)*.42;
  gl_FragColor=vec4(glow*light,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
export class BayFireworks {
  private geometry = new THREE.BufferGeometry();
  private material = new THREE.ShaderMaterial({
    uniforms: { seconds: { value: 0 }, pixelRatio: { value: 1 } },
    vertexShader: vertex,
    fragmentShader: fragment,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
  readonly dots = new THREE.Points(this.geometry, this.material);
  private pages: { time: number; first: number; last: number }[] = [];
  constructor(readonly show: Show) {
    const [x, z] = project(BARGE);
    this.dots.position.set(x, 0, z);
    this.dots.name = 'English Bay • evening lights';
    this.dots.userData.appearanceOnly = true;
    this.dots.raycast = () => {};
    this.dots.renderOrder = 9;
    this.geometry.boundingSphere = new THREE.Sphere(
      new THREE.Vector3(0, 110, 0),
      405,
    );
    let seed = show.seed;
    const rand = () =>
      (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
    const positions: number[] = [],
      velocities: number[] = [],
      times: number[] = [],
      tints: number[] = [];
    const palette = palettes[show.palette].map((hex) => new THREE.Color(hex));
    const gold = new THREE.Color(0xffd080);
    const tau = 2 * Math.PI;
    let count = 0;
    for (let t = 0; t < show.duration - 4;) {
      const finale = t > show.duration - 11;
      const kind = show.order[count++ % show.order.length];
      const first = times.length / 3;
      const lateral = (rand() - 0.5) * 290;
      const x = lateral * 0.65,
        z = lateral * 0.76;
      const altitude = 95 + rand() * 86;
      const add = (
        y: number,
        vx: number,
        vy: number,
        vz: number,
        birth: number,
        life: number,
        size: number,
        c: THREE.Color,
        strength: number,
      ) => {
        positions.push(x, y, z);
        velocities.push(vx, vy, vz);
        times.push(birth, life, size);
        tints.push(c.r * strength, c.g * strength, c.b * strength);
      };
      for (let j = 0; j < 19; j++)
        add(
          1,
          0,
          (altitude + 4) / 0.892,
          0,
          t + j * 0.008,
          0.9,
          6 - j * 0.21,
          gold,
          1 - j / 20,
        );
      const rays =
        kind === 'palm' ? 26 : kind === 'ring' || kind === 'heart' ? 122 : 190;
      const size = 61 + rand() * 31;
      const base = Math.floor(rand() * 4);
      const tilt = rand() * 0.75 - 0.375;
      for (let j = 0; j < rays; j++) {
        const angle = (tau * j) / rays;
        const h = rand() * 2 - 1;
        let radius = size * (0.85 + rand() * 0.15);
        let a = Math.cos(angle) * Math.sqrt(1 - h * h),
          b = h,
          c = Math.sin(angle) * Math.sqrt(1 - h * h);
        if (kind === 'ring') {
          a = Math.cos(angle);
          b = Math.sin(angle) * Math.cos(tilt);
          c = Math.sin(angle) * Math.sin(tilt);
          radius = size;
        }
        if (kind === 'heart') {
          a = Math.sin(angle) ** 3;
          b =
            (13 * Math.cos(angle) -
              5 * Math.cos(angle * 2) -
              2 * Math.cos(angle * 3) -
              Math.cos(angle * 4)) /
            16;
          c = 0;
          radius = size;
        }
        if (kind === 'palm') {
          a = Math.cos(angle);
          c = Math.sin(angle);
          b = 0.2 + rand() * 0.7;
        }
        if (kind === 'willow') {
          b = 0.32 + h * 0.52;
          radius *= 0.82;
        }
        const inner = kind === 'diadem' && j % 3 === 0;
        if (inner) radius *= 0.42;
        const color =
          kind === 'willow'
            ? gold
            : palette[(base + (inner || j % 10 === 0 ? 1 : 0)) % 4];
        const tail =
          kind === 'willow'
            ? 13
            : kind === 'palm'
              ? 17
              : kind === 'peony'
                ? 5
                : 6;
        const life = (kind === 'willow' ? 3.05 : 1.65) + rand() * 0.42;
        for (let k = 0; k < tail; k++) {
          const f = k / tail;
          add(
            altitude,
            (0.65 * a + 0.76 * c) * radius,
            b * radius,
            (0.76 * a - 0.65 * c) * radius,
            t + 0.9 + f * (kind === 'palm' ? 0.76 : 0.4),
            life - f * 0.72,
            (kind === 'palm' ? 8 : 6) * (1 - 0.55 * f),
            color,
            k === 0 ? 1.9 : 0.48 * (1 - f),
          );
        }
      }
      // Scatter on a small patch of open water well away from the promenade.
      for (let j = 0; j < 140; j++) {
        const cross = (rand() + rand() - 1) * 43;
        const along = rand() * 240;
        positions.push(
          x + cross * 0.65 + along * 0.76,
          0.44,
          z + cross * 0.76 - along * 0.65,
        );
        velocities.push(0, 0, 0);
        times.push(t + 0.92 + rand() * 0.29, 1.3 + rand(), -9 - rand() * 12);
        const c = kind === 'willow' ? gold : palette[base];
        const intensity = 0.18 * rand();
        tints.push(c.r * intensity, c.g * intensity, c.b * intensity);
      }
      this.pages.push({ time: t, first, last: times.length / 3 });
      t +=
        (finale ? 0.24 : kind === 'willow' ? 0.75 : 0.49) +
        rand() * (finale ? 0.16 : 0.36);
    }
    for (const [name, data] of Object.entries({
      position: positions,
      velocity: velocities,
      timing: times,
      tint: tints,
    }))
      this.geometry.setAttribute(
        name,
        new THREE.Float32BufferAttribute(data, 3),
      );
  }
  update(ratio: number) {
    const t = this.show.elapsed;
    let first = -1,
      last = 0;
    for (const page of this.pages) {
      if (page.time > t) break;
      if (page.time < t - 4.8) continue;
      if (first < 0) first = page.first;
      last = page.last;
    }
    this.geometry.setDrawRange(
      Math.max(0, first),
      first < 0 ? 0 : last - first,
    );
    this.material.uniforms.seconds.value = t;
    this.material.uniforms.pixelRatio.value = ratio;
  }
  dispose() {
    this.dots.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }
}
