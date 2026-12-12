import * as THREE from 'three';
import { project } from './geo';
import type { Burst, Show } from './city-events-state';
import { scoreFor } from './bay-score';
import { makeSparks, STRIDE } from './bay-sparks';

import { BARGE, BARGE_YAW, PAD_X } from './bay-stage';
export { BARGE } from './bay-stage';

// Each point covers one projected segment (or tip). This keeps the trail
// continuous when viewed from the beach and still works at a steep angle.
const vertex = `
uniform float seconds;
uniform float showEnd;
uniform float pixelRatio;
uniform vec2 viewport;
attribute vec3 velocity;
attribute vec4 timing;
attribute vec3 tint;
attribute vec4 shape;
varying vec4 glow;
varying vec4 footprint;
varying vec3 effect;
vec3 path(float t){
  return position+velocity*((1.-exp(-timing.z*t))/max(.001,timing.z))-vec3(0.,timing.w*t*t,0.);
}
void main(){
  float life=timing.y;
  float age=seconds-timing.x-shape.z;
  float mode=shape.x;
  bool trail=mode==1.;
  float t=clamp(age,0.,life);
  float v=t/life;
  if(age<0. || age>life+shape.w) {
    gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;return;
  }
  vec3 p=path(t);
  vec3 prev=trail?path(max(0.,min(life,age-shape.w))):p;
  if(p.y<.14){gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;return;}
  float seed=dot(velocity,vec3(.21,.83,-.37))+position.x+position.z;
  float twinkle=sin(23.*age+seed)*sin(7.*age+seed*.3);
  if(mode==5.){
    p.x+=sin(seed+5.*age)*1.42;p.z+=sin(seed*.3+age*4.);
    prev=p;
  }
  vec4 mv=modelViewMatrix*vec4((p+prev)*.5,1.);
  gl_Position=projectionMatrix*mv;
  float metres=.5*viewport.y*projectionMatrix[1][1]/max(90.,-mv.z);
  float density=clamp(pixelRatio,.7,2.);
  float px=clamp(metres*.62,.42*density,1.6*density);
  vec2 axis=vec2(0.);
  float width=shape.y*px;
  float fade=1.-smoothstep(.43,1.,v);
  float light=fade;
  vec3 colour=tint;
  if(trail){
    vec4 a=projectionMatrix*modelViewMatrix*vec4(p,1.);
    vec4 b=projectionMatrix*modelViewMatrix*vec4(prev,1.);
    axis=(a.xy/a.w-b.xy/b.w)*viewport*.25;
    width=max(.38*density,shape.y*.245*px);
    light=fade*min(1.,length(axis)*2.3)*(.27+.65*shape.y/6.)*(.86+.14*twinkle);
    if(shape.w>.071)light*=.87+.42*sin(seed*41.+shape.z*94.+seconds*12.);
  } else if(mode==3.){
    width=shape.y*metres*(.53+v*.47);
    light=pow(1.-v,3.)*.61;
  } else if(mode==4.){
    width=shape.y*metres*(.78+v*.84);
    light=.076*fade*mix(1.,.21,smoothstep(.09,.68,v));
    colour=mix(tint,vec3(.3,.33,.37),.26);
  } else if(mode==5.){
    width=shape.y*px*1.54;
    light=.39*fade*(.57+.43*sin(seed+seconds*5.7));
  } else {
    width*=1.21*(.63+.45*fade);
    light*=(mode==2.?(.89+.65*twinkle):1.16+.19*twinkle);
    if(mode==7.)light*=.13+1.48*smoothstep(.03,.93,twinkle);
    if(mode==6.)colour=mix(colour,vec3(1.,.81,.38),.62*(1.-smoothstep(.02,.35,v)));
  }
  light*=1.-smoothstep(0.,.52,seconds-showEnd+.52);
  gl_PointSize=clamp(2.*max(abs(axis.x),abs(axis.y))+(trail?4.9:1.)*width,1.8,222.);
  footprint=vec4(axis,width,gl_PointSize);
  effect=vec3(mode,seed,t);
  glow=vec4(colour,light);
}`;
const fragment = `
varying vec4 glow;
varying vec4 footprint;
varying vec3 effect;
float hash(vec2 p){return fract(sin(dot(p,vec2(15.871,66.31)))*415.17);}
float noise(vec2 p){
  vec2 a=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(a),hash(a+vec2(1.,0.)),f.x),mix(hash(a+vec2(0.,1.)),hash(a+1.),f.x),f.y);
}
void main(){
  vec2 uv=(gl_PointCoord-.5)*vec2(1.,-1.);
  float r=dot(uv,uv);
  float mode=effect.x;
  float light;
  vec3 colour=glow.rgb;
  if(mode==1.){
    vec2 a=footprint.xy;
    vec2 q=uv*footprint.w;
    float u=clamp(dot(a,q)/max(.0001,dot(a,a)),-1.,1.);
    vec2 d=(q-u*a)/max(.01,footprint.z);
    float ds=dot(d,d);
    light=.81*exp(-3.7*ds)+.155*exp(-.65*ds);
  }else if(mode==3.){
    light=exp(-r*36.)*.46+exp(-r*640.)*.98;
  }else if(mode==4.){
    if(r>.25)discard;
    vec2 q=uv*4.+effect.y*.01+effect.z*.11;
    float mist=noise(q)*.53+noise(q*2.8)*.32+noise(q*8.)*.15;
    light=smoothstep(.24,.84,mist)*(1.-smoothstep(.016,.244,r));
  }else if(mode==5.){
    light=exp(-uv.x*uv.x*19.-uv.y*uv.y*1280.);
  }else{
    float core=exp(-r*101.);
    light=core+exp(-r*19.)*.44;
    colour+=vec3(.34,.22,.16)*core;
  }
  gl_FragColor=vec4(colour*1.21,light*glow.a);
  #include <colorspace_fragment>
}`;

/** One transparent draw call, no per-frame particle uploads or allocations. */
export class BayFireworks {
  private geometry = new THREE.BufferGeometry();
  private material = new THREE.ShaderMaterial({
    uniforms: {
      seconds: { value: 0 },
      showEnd: { value: 0 },
      pixelRatio: { value: 1 },
      viewport: { value: new THREE.Vector2(1440, 900) },
    },
    vertexShader: vertex,
    fragmentShader: fragment,
    blending: THREE.AdditiveBlending,
    transparent: true,
    toneMapped: false,
    depthWrite: false,
  });
  readonly dots = new THREE.Points(this.geometry, this.material);
  // Re-evaluated from score time. A seek, replay or tab pause neither
  // leaves phantom deck lights nor requires another animation clock.
  readonly deckLights = PAD_X.map(() => new THREE.Color(0));
  private readonly pages: ReturnType<typeof makeSparks>['pages'];
  constructor(
    readonly show: Show,
    selection?: Burst | readonly Burst[],
  ) {
    const [x, z] = project(BARGE);
    this.dots.position.set(x, 0, z);
    this.dots.rotation.y = BARGE_YAW;
    this.dots.name = 'English Bay • festival of light';
    this.dots.userData.appearanceOnly = true;
    this.dots.raycast = () => {};
    this.dots.renderOrder = 9;
    this.geometry.boundingSphere = new THREE.Sphere(
      new THREE.Vector3(0, 117, 0),
      475,
    );
    const { pages, data } = makeSparks(scoreFor(show, selection), show.seed);
    this.pages = pages;
    const buffer = new THREE.InterleavedBuffer(data, STRIDE);
    for (const [name, n, offset] of [
      ['position', 3, 0],
      ['velocity', 3, 3],
      ['timing', 4, 6],
      ['tint', 3, 10],
      ['shape', 4, 13],
    ] as const) {
      this.geometry.setAttribute(
        name,
        new THREE.InterleavedBufferAttribute(buffer, n, offset),
      );
    }
    this.material.uniforms.showEnd.value = show.duration;
    const rect = new THREE.Vector4();
    this.dots.onBeforeRender = (renderer) => {
      renderer.getCurrentViewport(rect);
      this.material.uniforms.viewport.value.set(rect.z, rect.w);
    };
    this.update(1);
  }
  update(ratio: number) {
    const t = this.show.elapsed;
    let first = -1,
      last = 0;
    for (const light of this.deckLights) light.setRGB(0, 0, 0);
    for (const page of this.pages) {
      if (page.time > t) break;
      if (page.end <= t) continue;
      const age = t - page.time;
      if (age < 0.72 && t < this.show.duration) {
        const energy = (1 - age / 0.72) ** 3;
        const light = this.deckLights[page.mark];
        const c = page.colour;
        light.r += energy * (0.58 + (0.75 * ((c >> 16) & 255)) / 255);
        light.g += energy * (0.3 + (0.75 * ((c >> 8) & 255)) / 255);
        light.b += energy * (0.1 + (0.75 * (c & 255)) / 255);
      }
      if (first < 0) first = page.first;
      last = page.last;
    }
    this.geometry.setDrawRange(
      Math.max(0, first),
      first < 0 || t >= this.show.duration ? 0 : last - first,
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
