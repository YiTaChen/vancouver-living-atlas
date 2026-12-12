import * as THREE from 'three';
import type { StreetNavigation } from './navigation';

/** Droplets and both moving blades share one glass pass per visible cockpit.
 * Coordinates are attached to the pillars (not the screen or driver's gaze).
 * For each drop, time since last outward/return sweep controls regrowth. */
const glass = `
  varying vec2 windowUV;
  uniform float phase, seconds, rain, night;
  float beadSeed(vec2 p) {
    vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
    q+=dot(q,q.yzx+33.33);
    return fract((q.x+q.y)*q.z);
  }
  vec2 blade(vec2 p) {
    const float sweep = 1.68;
    const float pi = 3.14159265;
    float progress = 0.5 - 0.5*cos(phase*2.0*pi);
    float theta = 0.08 + sweep*progress;
    vec2 axis = vec2(cos(theta), sin(theta));
    float r = dot(p,axis);
    float d = abs(dot(p,vec2(axis.y,-axis.x)));
    float width = mix(0.005,0.010,smoothstep(0.18,0.20,r));
    float rubber = (1.0-smoothstep(width*0.53,width*1.37,d)) * step(0.0,r)*step(r,0.82);
    float angle = (atan(p.y,p.x)-0.08)/sweep;
    float hit = acos(clamp(1.0-2.0*angle,-1.0,1.0))/(2.0*pi);
    float age = min(fract(phase-hit),fract(phase+hit));
    float arc = step(0.0,angle)*step(angle,1.0)*smoothstep(0.16,0.22,length(p))*
      (1.0-smoothstep(0.80,0.83,length(p)));
    return vec2(rubber, mix(1.0,smoothstep(0.02,0.59,age),arc));
  }
  vec2 droplets(vec2 coord) {
    vec2 id=floor(coord);
    float random=beadSeed(id);
    vec2 local=fract(coord)-0.5;
    local -= vec2(beadSeed(id+1.0)-0.5,beadSeed(id+2.0)-0.5)*0.52;
    float cycle=fract(seconds*(0.10+0.22*random)+random*91.0);
    local.y+=cycle*cycle*cycle*0.24;
    local.y*=0.87-0.29*cycle;
    float radius=0.057+0.12*random;
    vec2 p=local/radius;
    float coverage=(1.0-smoothstep(0.56,1.06,length(p)))*
      (1.0-smoothstep(0.76,1.0,cycle))*step(random,0.35+0.65*rain);
    float glint=1.0-smoothstep(0.12,0.53,length(p-vec2(-0.23,0.35)));
    return vec2(coverage,glint);
  }
  void main() {
    vec2 pane = vec2(windowUV.x*1.93,windowUV.y);
    vec2 left = blade(pane-vec2(0.22,0.015));
    vec2 right = blade(pane-vec2(1.05,0.015));
    float arm=max(left.x,right.x);
    vec2 beads=droplets(pane*28.0);
    float alpha=beads.x*min(left.y,right.y)*(0.58+beads.y*0.22);
    vec3 color=mix(vec3(.06,.12,.17),vec3(1.4,1.5,1.6),beads.y);
    color*=1.0-night*0.42;
    gl_FragColor=vec4(mix(color,vec3(.012,.018,.025),arm),max(alpha,arm));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function panel(material: THREE.ShaderMaterial, vertices: number[]) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(vertices, 3),
  );
  geometry.setAttribute(
    'uv',
    new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2),
  );
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'Windshield · rain beads and paired wipers';
  mesh.renderOrder = 10;
  mesh.userData.excludeFromPicking = mesh.userData.excludeFromSSAO = true;
  mesh.raycast = () => {};
  return mesh;
}

export class RainGlass {
  private material = new THREE.ShaderMaterial({
    uniforms: {
      phase: { value: 0 },
      seconds: { value: 0 },
      rain: { value: 0 },
      night: { value: 0 },
    },
    vertexShader: `
      varying vec2 windowUV;
      void main() {
        windowUV=uv;
        gl_Position=projectionMatrix * modelViewMatrix * vec4(position,1.0);
      }
    `,
    fragmentShader: glass,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
  });
  private cabin = panel(
    this.material,
    [
      -0.52, -0.384, -1.031, 1.28, -0.38, -1.157, 1.131, 0.526, -1.146, -0.491,
      0.518, -0.958,
    ],
  );
  private outside = panel(
    this.material,
    [
      0.787, 0.853, 0.865, -0.787, 0.853, 0.865, -0.718, 1.279, 0.506, 0.718,
      1.279, 0.506,
    ],
  );

  update(
    nav: StreetNavigation | null,
    seconds: number,
    dt: number,
    rain: number,
    night: number,
  ) {
    if (!nav || nav.mode !== 'drive' || rain === 0) {
      this.cabin.removeFromParent();
      this.outside.removeFromParent();
      return;
    }
    const u = this.material.uniforms;
    u.phase.value = (u.phase.value + dt * (0.2 + 1.03 * rain)) % 1;
    u.seconds.value = seconds;
    u.rain.value = rain;
    u.night.value = night;
    const cockpit = nav.cockpits.drive;
    if (this.cabin.parent !== cockpit) cockpit.add(this.cabin);
    if (this.outside.parent !== nav.roadster.group)
      nav.roadster.group.add(this.outside);
  }
  dispose() {
    for (const mesh of [this.cabin, this.outside]) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
    }
    this.material.dispose();
  }
}
