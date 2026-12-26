import * as THREE from 'three';
import type { RocketState } from '../rocket-state';
import { exhaustNoise } from './rocket-exhaust';

const { smoothstep } = THREE.MathUtils;

/** A transonic condensation cone, a vent-driven fan at the interstage, and
 * the resulting free expanding cloud use the same seamless turbulent field. */
function flow(kind: 'cone' | 'fan' | 'cloud') {
  const cloud = kind === 'cloud',
    cone = kind === 'cone';
  const geometry = new THREE.LatheGeometry(
    Array.from({ length: 13 }, (_, i) => {
      const t = i / 12;
      if (cone)
        return new THREE.Vector2(
          0.91 + 2.62 * t - 1.31 * Math.max(0, t - 0.54),
          -4.7 * t,
        );
      if (cloud)
        return new THREE.Vector2(
          0.58 + 0.53 * t,
          0.18 * Math.sin(t * 7) - 0.08 * t,
        );
      return new THREE.Vector2(0.94 + 3.75 * t, -0.1 - 0.68 * t - 0.69 * t * t);
    }),
    36,
  );
  const material = new THREE.ShaderMaterial({
    depthWrite: false,
    transparent: true,
    forceSinglePass: true,
    side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 }, uAmount: { value: 0 } },
    defines: cone ? { CONE: 1 } : cloud ? { CLOUD: 1 } : { FAN: 1 },
    vertexShader: /*glsl*/ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      uniform float uTime;
      varying vec2 vUv;
      varying float vFacing;
      void main(){
        vUv=uv;
        vec3 p=position;
        float wave=sin(uv.x*31.41593-uTime*3.+uv.y*6.) + .48*cos(uv.x*81.68141+uv.y*7.);
        #ifdef CLOUD
          p.xz*=1.+.068*wave;
          p.y+=wave*.058;
        #else
          p.xz*=1.+.074*wave*uv.y;
          p.y+=wave*uv.y*.29;
        #endif
        vec4 eye = modelViewMatrix*vec4(p,1.);
        vFacing = abs(dot(normalize(normalMatrix*normal),normalize(eye.xyz)));
        gl_Position = projectionMatrix*eye;
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /*glsl*/ `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      uniform float uTime, uAmount;
      varying vec2 vUv;
      varying float vFacing;
      ${exhaustNoise}
      void main(){
        #include <logdepthbuf_fragment>
        float t=vUv.y, angle=6.2831853*vUv.x;
        #ifdef CLOUD
          float rate=.7;
        #else
          float rate=6.;
        #endif
        vec2 field=vec2(sin(angle)*8.+cos(angle)*5.,t*6.-uTime*rate+cos(angle)*1.3);
        float n=eddy(field)*.53+eddy(field*2.21)*.29+eddy(field*5.13)*.18;
        float w=t+(n-.5)*.4;
        #ifdef CONE
          float alpha=smoothstep(.05,.34,w)*(1.-smoothstep(.44,.97,w))*(.13+.98*n*n);
          vec3 color=mix(vec3(.58,.75,.95),vec3(1.25),n);
        #elif defined(CLOUD)
          float alpha=smoothstep(.05,.36,w)*(1.-smoothstep(.63,.95,w))*smoothstep(.41,.82,n)*.84;
          vec3 color=mix(vec3(.55,.045,.002),vec3(1.44,.43,.061),n);
        #else
          float spokes=pow(.5+.5*cos(angle*12.+2.*n),3.);
          float alpha=(1.-smoothstep(.1,.97,w))*(.21+1.1*spokes+.19*n);
          vec3 color=mix(vec3(3.4,2.9,1.84),vec3(1.9,.24,.024),smoothstep(.015,.41,w));
        #endif
        gl_FragColor=vec4(color,clamp(alpha*uAmount*smoothstep(.0,.2,vFacing),0.,1.));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.visible = false;
  return mesh;
}

export function ascentFlow(
  root: THREE.Group,
  booster: THREE.Group,
  h: number,
  r: number,
) {
  const cone = flow('cone'),
    fan = flow('fan'),
    cloud = flow('cloud');
  cone.name = 'Transonic condensation';
  cone.position.y = h * 0.827;
  cone.scale.setScalar(r);
  fan.name = 'Interstage vent plumes';
  fan.position.y = 0.45 * h;
  fan.scale.setScalar(r);
  cloud.name = 'Expanding separation wake';
  cloud.position.y = 0.436 * h;
  cloud.frustumCulled = false;
  root.add(cone);
  booster.add(fan, cloud);
  function show(mesh: typeof cone, amount: number, time: number) {
    mesh.visible = amount > 0.005;
    mesh.material.uniforms.uTime.value = time;
    mesh.material.uniforms.uAmount.value = amount;
  }
  return (state: RocketState | null, time: number, secondsFromCut: number) => {
    if (!state || state.phase !== 'flight') {
      cone.visible = fan.visible = cloud.visible = false;
      return;
    }
    const mach = state.speed / Math.max(295, 340 - 0.004 * state.altitude);
    const humid = 1 - smoothstep(state.altitude, 6500, 16000);
    const vapor =
      smoothstep(mach, 0.83, 0.98) * (1 - smoothstep(mach, 1.05, 1.32)) * humid;
    show(cone, vapor, time);
    const t = secondsFromCut;
    show(
      fan,
      smoothstep(t, -0.55, -0.09) * (1 - smoothstep(t, 0.18, 0.76)),
      time,
    );
    show(
      cloud,
      smoothstep(t, -0.22, 0.11) * (1 - smoothstep(t, 0.24, 1.15)),
      time,
    );
    if (cloud.visible)
      cloud.scale.setScalar((2.7 + Math.max(0, t + 0.17) * 15) * r);
  };
}
