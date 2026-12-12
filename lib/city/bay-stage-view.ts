import * as THREE from 'three';
import type { BayFireworks } from './bay-fireworks';
import { createFestivalBarge } from './bay-barge';
import {
  BARGE,
  BARGE_LENGTH,
  BARGE_WIDTH,
  BARGE_YAW,
  DECK_Y,
  PAD_X,
} from './bay-stage';
import { project } from './geo';

// A single two-level footprint catches the coloured light on the deck
// and breaks up lamp reflections in the water. No extra scene light pass.
function makeLightSheet() {
  const positions: number[] = [];
  function plane(x: number, y: number, z: number) {
    positions.push(-x, y, z, x, y, z, x, y, -z, -x, y, -z);
  }
  plane(BARGE_LENGTH / 2 + 7, 0.28, BARGE_WIDTH / 2 + 36);
  plane(BARGE_LENGTH / 2 - 1.45, DECK_Y + 0.066, BARGE_WIDTH / 2 - 0.25);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(positions, 3),
  );
  geometry.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uSeconds: { value: 0 },
      uNight: { value: 0 },
      uPulse: { value: PAD_X.map(() => new THREE.Color(0)) },
    },
    transparent: true,
    depthWrite: false,
    premultipliedAlpha: true,
    toneMapped: false,
    vertexShader: `
      varying vec3 local;
      void main() {
        local = position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }
    `,
    fragmentShader: `
      varying vec3 local;
      uniform float uSeconds, uNight;
      uniform vec3 uPulse[${PAD_X.length}];
      const float pitch=${(PAD_X[1] - PAD_X[0]).toFixed(2)};
      const float firstPad=${PAD_X[0].toFixed(2)};
      const float halfBeam=${(BARGE_WIDTH / 2).toFixed(2)};
      const float halfLength=${(BARGE_LENGTH / 2).toFixed(2)};
      void main(){
        float x=local.x, z=abs(local.z);
        int mark=int(clamp(floor((x-firstPad)/pitch+.5),0.,${PAD_X.length - 1}.));
        float side=x-(firstPad+float(mark)*pitch);
        vec3 energy=uPulse[mark];
        vec3 gold=vec3(1.,.50,.15)*uNight;
        if(local.y>1.){
          float falloff=1.-smoothstep(.0,6.,length(vec2(side,local.z*.83)));
          float workLight=1.-smoothstep(.0,3.5,length(vec2(mod(x,pitch)-.5*pitch,z-halfBeam)));
          gl_FragColor=vec4(energy*falloff*falloff*.85+gold*.135*workLight,0.);
        }else{
          float outward=max(0.,z-halfBeam);
          float edge=length(max(abs(local.xz)-vec2(halfLength-1.,halfBeam),vec2(0.)));
          float contact=.56*(1.-smoothstep(.0,4.6,edge));
          float t=uSeconds;
          float disturbance=sin(z*3.3+.9*t+.58*x)+.48*sin(z*9.2-1.4*t+.28*x);
          float shimmer=.22+.78*smoothstep(-.72,.77,disturbance);
          float ripple=sin(4.7*z+disturbance*2.3+.84*t)*(.71+.047*outward);
          float lamp=abs(mod(x+ripple,pitch)-pitch*.5);
          float beam=1.-smoothstep(.12,1.2+.052*outward,lamp);
          float lamps=beam*(1.-smoothstep(.0,20.,outward))*(1.-smoothstep(56.,60.,abs(x)));
          float flash=(1.-smoothstep(0.,5.8,abs(side+ripple)))*(1.-smoothstep(0.,34.,outward));
          float rim=1.-smoothstep(.0,.65,abs(outward-.62+disturbance*.13));
          vec3 glints=gold*lamps*.55+energy*flash*.74+vec3(.034,.068,.092)*rim;
          gl_FragColor=vec4(glints*shimmer*smoothstep(.0,.28,outward),contact);
        }
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.userData.appearanceOnly = true;
  mesh.raycast = () => {};
  mesh.name = 'English Bay • deck spill and reflected lamps';
  mesh.renderOrder = 5;
  return mesh;
}

/** One anchored vessel per scene, independent of the much shorter show
 * lifetime. Keep this transform rigid for collision, the waterline and cues. */
export class FestivalStage {
  private readonly vessel = createFestivalBarge();
  readonly root = this.vessel.root;
  private readonly sheet = makeLightSheet();
  private readonly off = PAD_X.map(() => new THREE.Color(0));
  private disposed = false;

  constructor() {
    const [x, z] = project(BARGE);
    this.root.position.set(x, 0, z);
    this.root.rotation.y = BARGE_YAW;
    this.root.add(this.sheet);
  }

  update(fx: BayFireworks | null, night: number, idleSeconds = 0) {
    const u = this.sheet.material.uniforms;
    u.uNight.value = night;
    u.uSeconds.value = fx?.show.elapsed ?? idleSeconds;
    u.uPulse.value = fx?.deckLights ?? this.off;
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.sheet.removeFromParent();
    this.sheet.geometry.dispose();
    this.sheet.material.dispose();
    this.vessel.dispose();
  }
}
