import * as THREE from 'three';

const noise = /*glsl*/ `
float hash(vec2 p){
  vec3 v=fract(p.xyx*vec3(.1031,.103,.0973));
  v+=dot(v,v.yzx+33.33);
  return fract((v.x+v.y)*v.z);
}
float turbulence(vec2 p){
  vec2 i=floor(p),f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);
}
`;

/** One smoothly sampled thermal boundary. The broad side (+Z) takes the
 * pressure wave in the belly-first attitude, the wake streams away from it. */
function shockShell(length: number) {
  const g = new THREE.PlaneGeometry(1, 1, 80, 32);
  const p = g.getAttribute('position'),
    uv = g.getAttribute('uv');
  for (let i = 0; i < p.count; i++) {
    const theta = uv.getX(i) * Math.PI * 2,
      t = uv.getY(i);
    const spread = Math.sin((Math.min(1, t * 3.7) * Math.PI) / 2);
    const x = Math.cos(theta),
      y = Math.sin(theta);
    const w = 1.36 * spread + 1.39 * t;
    const axial =
      Math.sign(y) *
      Math.pow(Math.abs(y), 0.55) *
      (length * 0.54 * spread + 1.7 * t);
    // Include the outboard nose pins inside the leading shock.
    const bow = 0.59 * Math.exp(-(((axial - length * 0.18) / 1.68) ** 2));
    p.setXYZ(
      i,
      Math.sign(x) * Math.pow(Math.abs(x), 0.55) * w,
      axial,
      1.42 + bow - t * t * 10,
    );
  }
  g.computeVertexNormals();
  return g;
}

function gasMaterial(plasma: boolean) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    uniforms: { clock: { value: 0 }, amount: { value: 1 }, cold: { value: 0 } },
    defines: plasma ? { ENTRY: 1 } : {},
    vertexShader: /*glsl*/ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec2 vUv;
      varying float edge;
      uniform float clock;
      void main() {
        vUv=uv;
        vec3 p=position;
        float phase=uv.x*18.84956+uv.y*8.-clock*19.;
        #ifdef ENTRY
          p.xy*=1.+uv.y*.074*sin(phase);
        #else
          p.xz*=1.+uv.y*.082*sin(phase);
        #endif
        vec4 eye=modelViewMatrix*vec4(p,1.);
        edge=1.-abs(dot(normalize(normalMatrix*normal),normalize(eye.xyz)));
        gl_Position=projectionMatrix*eye;
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /*glsl*/ `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      uniform float clock,amount,cold;
      varying vec2 vUv;
      varying float edge;
      ${noise}
      void main() {
        #include <logdepthbuf_fragment>
        float t=vUv.y;
        vec2 flow=vec2(vUv.x*32.,t*9.-clock*7.);
        float eddy=turbulence(flow)*.63+turbulence(flow*2.56)*.37;
        #ifdef ENTRY
          float front=1.-smoothstep(.18,.46,t);
          float heat=clamp(front*.48+eddy*.42+edge*.46,0.,1.);
          vec3 color=mix(vec3(1.44,.024,.005),vec3(2.05,.22,.023),heat);
          color=mix(color,vec3(3.4,1.5,.61),smoothstep(.76,1.,heat));
          color=mix(color,vec3(.65,.14,1.),smoothstep(.48,.96,t));
          float alpha=(.17+.71*edge+.19*front)*(.31+eddy*.78)*(1.-smoothstep(.27,.93,t+(.5-eddy)*.27));
        #else
          float cells=pow(max(0.,cos(t*39.+eddy*1.3)),3.);
          vec3 color=mix(vec3(2.4,2.35,3.4),vec3(.49,.14,1.36),smoothstep(.03,.56,t)*(.77-cells*.53));
          color=mix(color,vec3(1.8,.5,.09),smoothstep(.44,.9,t));
          color=mix(color,vec3(.64,.84,1.),cold);
          float alpha=(.62+.24*cells+.22*edge)*(.55+eddy*.7)*(1.-smoothstep(.19,1.,t+(.5-eddy)*.1));
        #endif
        gl_FragColor=vec4(color,clamp(alpha*amount,0.,1.));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

/** A nozzle at y=0 with flow in local -Y, including visible shock diamonds. */
function plume(radius: number) {
  return new THREE.LatheGeometry(
    Array.from({ length: 37 }, (_, i) => {
      const t = i / 36;
      return new THREE.Vector2(
        radius * (0.98 + 0.15 * Math.cos(t * 38) + t * 0.7),
        -t,
      );
    }),
    16,
  );
}

export function flightPlumes(
  parent: THREE.Group,
  mounts: number[][],
  diameter: number,
) {
  const gas = gasMaterial(false),
    jet = plume(diameter * 0.5);
  const engines = new THREE.Group();
  engines.name = 'Landing burn';
  parent.add(engines);
  for (const [x, y, z] of mounts) {
    const exhaust = new THREE.Mesh(jet, gas);
    exhaust.position.set(x, y, z);
    exhaust.name = 'Landing exhaust shock cells';
    engines.add(exhaust);
  }
  return (time: number, burn: number, active = mounts.length) => {
    gas.uniforms.clock.value = time;
    gas.uniforms.amount.value = Math.min(1, burn * 4);
    engines.visible = burn > 0.005;
    engines.children.forEach((node, i) => {
      // Roll one chamber off at a time while keeping each nozzle anchored.
      const throttle = Math.max(0, Math.min(1, active - i));
      node.visible = throttle > 0.005;
      const spread = Math.sqrt(throttle);
      node.scale.set(
        spread,
        burn * throttle * (7.1 + 0.26 * Math.cos(time * 34 + i * 4.1)),
        spread,
      );
    });
  };
}

export function atmosphericEntry(parent: THREE.Group, aspect: number) {
  const material = gasMaterial(true);
  const plasma = new THREE.Mesh(shockShell(0.582 * aspect), material);
  plasma.name = 'Compression layer and ionized wake';
  plasma.position.y = 0.709 * aspect;
  parent.add(plasma);
  const thrusters = attitudeJets(parent, aspect, 0.69, 0.49);
  return (time: number, intensity: number, jets: number) => {
    plasma.visible = intensity > 0.005;
    material.uniforms.amount.value = intensity;
    material.uniforms.clock.value = time;
    thrusters(time, jets);
  };
}

export function attitudeJets(
  parent: THREE.Group,
  aspect: number,
  fore: number,
  aft: number,
) {
  const mist = gasMaterial(false);
  const thrusters = new THREE.Group();
  thrusters.name = 'Attitude control jets';
  parent.add(thrusters);
  mist.uniforms.cold.value = 1;
  const gas = plume(0.086);
  for (const side of [-1, 1]) {
    const puff = new THREE.Mesh(gas, mist);
    puff.position.set(0, aspect * (side > 0 ? fore : aft), 1.065 * side);
    puff.rotation.x = (-side * Math.PI) / 2;
    thrusters.add(puff);
  }
  return (time: number, jets: number) => {
    thrusters.visible = jets > 0.005;
    mist.uniforms.amount.value = jets * 0.65;
    mist.uniforms.clock.value = time;
    for (const puff of thrusters.children)
      puff.scale.y = jets * (1.75 + 0.2 * Math.sin(time * 32));
  };
}

/** Instanced, soft-edged billows of condensed water over the deluge apron.
 * Driven entirely by the controller clock; no particle queue after reset. */
export function deckVapor(parent: THREE.Group, radius: number, launch = false) {
  const grid = new THREE.PlaneGeometry(1, 1);
  const g = new THREE.InstancedBufferGeometry();
  g.index = grid.index;
  g.attributes = grid.attributes;
  g.instanceCount = launch ? 148 : 72;
  g.setAttribute(
    'seed',
    new THREE.InstancedBufferAttribute(
      Float32Array.from({ length: g.instanceCount }, (_, i) => i),
      1,
    ),
  );
  const material = new THREE.ShaderMaterial({
    defines: launch ? { LIFTOFF: 1 } : {},
    transparent: true,
    depthWrite: false,
    uniforms: {
      clock: { value: 0 },
      amount: { value: 0 },
      snow: { value: 0 },
      night: { value: 0 },
    },
    vertexShader: /*glsl*/ `
    #include <common>
    #include <logdepthbuf_pars_vertex>
    attribute float seed;
    uniform float clock, amount;
    varying vec3 cloud;
    void main(){
      float age=fract(seed*.7289+clock*.42);
      float theta=seed*2.3999632;
      float r=.2+age*(5.7+sin(seed));
      float size=.95+age*3.75;
      vec3 center=vec3(cos(theta)*r,age*(1.56+.8*sin(seed*2.))+.16,sin(theta)*r);
      #ifdef LIFTOFF
      // Persistent banks of water vapour pour out of the two trenches.
      // A low central gap preserves the view of the engine bells.
      float side=mod(seed,2.)<1.?-1.:1.;
      float phase=fract(seed*.0367+sin(seed)*.31);
      float drift=clamp(.14+amount*.85,0.,1.);
      float reach=2.+drift*(1.25+phase*10.2);
      center.x=side*reach+cos(theta+clock*.34)*1.14;
      center.y=.13+drift*(.23+phase*phase*(1.9+sin(seed)*1.16))+age*.78;
      center.z=sin(theta)*(.61+phase*4.2);
      size=(1.1+phase*3.8+age*1.4)*(.72+.42*drift);
      #endif
      vec4 view=modelViewMatrix*vec4(center,1.);
      view.xy+=position.xy*size*length(modelMatrix[0].xyz);
      cloud=vec3(uv-.5,age);
      gl_Position=projectionMatrix*view;
      #include <logdepthbuf_vertex>
    }`,
    fragmentShader: /*glsl*/ `
    #include <common>
    #include <logdepthbuf_pars_fragment>
    uniform float clock,amount,snow,night;
    varying vec3 cloud;
    ${noise}
    void main(){
      #include <logdepthbuf_fragment>
      float age=cloud.z;
      float n=turbulence(cloud.xy*5.+vec2(age*3.,-clock*.32));
      float a=(1.-smoothstep(.04,.48,length(cloud.xy)+(.5-n)*.17))*sin(age*3.14159);
      vec3 c=mix(vec3(.52,.59,.64),vec3(.97,1.,1.),.27+snow*.3+n*.36);
      c*=1.-.73*night;
      c+=vec3(.53,.25,.12)*(1.-smoothstep(.1,.49,age));
      #ifdef LIFTOFF
      float noise2=turbulence(cloud.xy*13.-vec2(age*3.,clock*.66));
      float edge=length(cloud.xy)+(.5-n)*.17+(.5-noise2)*.095;
      a=(1.-smoothstep(.22,.495,edge))*sin(age*3.14159);
      float lit=.44+.29*n+.19*noise2+cloud.y*.56;
      c=mix(vec3(.11,.145,.195),vec3(1.48,1.42,1.37),smoothstep(.19,.94,lit))*(1.-.76*night);
      c+=vec3(1.36,.5,.11)*pow(1.-age,3.)*amount;
      #endif
      gl_FragColor=vec4(c,a*amount*.59);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  });
  const clouds = new THREE.Mesh(g, material);
  clouds.scale.setScalar(radius);
  clouds.name = 'Quench steam and windblown snow';
  clouds.frustumCulled = false;
  parent.add(clouds);
  return (time: number, amount: number, snow: number, night: number) => {
    clouds.visible = amount > 0.005;
    material.uniforms.clock.value = time;
    material.uniforms.amount.value = amount;
    material.uniforms.snow.value = snow;
    material.uniforms.night.value = night;
  };
}
