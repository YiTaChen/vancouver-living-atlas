import * as T from 'three';

const count = 184;

// Bright motes are left in world space by each runner. One point batch for
// the lamps and wake, with real depth tests against the roof and the team.
export function makeWake() {
  const geometry = new T.BufferGeometry();
  const points = new T.BufferAttribute(new Float32Array(count * 3), 3).setUsage(
    T.DynamicDrawUsage,
  );
  const metadata = new T.BufferAttribute(
    new Float32Array(count * 3),
    3,
  ).setUsage(T.DynamicDrawUsage);
  geometry.setAttribute('position', points);
  geometry.setAttribute('glint', metadata);
  const material = new T.ShaderMaterial({
    depthWrite: false,
    transparent: true,
    blending: T.AdditiveBlending,
    uniforms: {
      seconds: { value: 0 },
      screen: { value: 0 },
      fade: { value: 1 },
    },
    vertexShader: `
    #include <common>
    #include <logdepthbuf_pars_vertex>
    uniform float seconds,screen,fade;
    attribute vec3 glint;
    varying vec3 tint;
    varying vec2 light;
    void main(){
      float age=seconds-glint.x;
      float seed=glint.y;
      float lamp=glint.z;
      float life=1.0-smoothstep(.05,1.45,age);
      float pulse=.5+.5*cos(seed*184.5+age*10.);
      vec3 p=position;
      if(lamp<.5){
        p.y+=age*(.3*sin(45.*seed)-.48*age);
        p.xz+=age*vec2(sin(72.*seed),cos(72.*seed))*.45;
      }
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      float pixels=screen/max(1.,gl_Position.w);
      float distant=smoothstep(32.,210.,gl_Position.w);
      gl_PointSize=lamp>.5 ? clamp(pixels*1.4,9.,168.) : clamp(pixels*(.18+.44*seed),1.8,74.);
      tint=mix(vec3(1.,.39,.07),vec3(1.,.92,.52),seed);
      light=vec2(lamp,fade*(lamp>.5 ? (.62+.23*pulse+.4*distant) : life*(.43+.85*pulse)));
      #include <logdepthbuf_vertex>
    }`,
    fragmentShader: `
    #include <common>
    #include <logdepthbuf_pars_fragment>
    varying vec3 tint;
    varying vec2 light;
    void main(){
      #include <logdepthbuf_fragment>
      vec2 p=abs(gl_PointCoord*2.-1.);
      float r=length(p);
      float glow=pow(max(0.,1.-r),3.);
      float star=pow(max(0.,1.-min(p.x,p.y)*11.-max(p.x,p.y)),2.);
      float a=light.x>.5 ? .8*glow+.25*star : 1.55*glow+star;
      gl_FragColor=vec4(tint,light.y*a);
      #include <colorspace_fragment>
    }`,
  });
  const mesh = new T.Points(geometry, material);
  mesh.frustumCulled = false;
  mesh.name = 'Sleigh bells and stardust';
  const from = new T.Vector3(),
    to = new T.Vector3(),
    p = new T.Vector3();
  let next = 2,
    used = 2,
    last = -1;
  return {
    mesh,
    clear() {
      next = used = 2;
      last = -1;
    },
    update(
      team: T.Group,
      time: number,
      flight: number,
      screen: number,
      fade: number,
    ) {
      const u = material.uniforms;
      u.seconds.value = time;
      u.screen.value = screen;
      u.fade.value = fade;
      for (let j = 0; j < 2; j++) {
        p.set(1.2, 1.34, j ? -0.65 : 0.65).applyMatrix4(team.matrixWorld);
        points.setXYZ(j, p.x, p.y, p.z);
        metadata.setXYZ(j, 0, 0.22, j + 1);
      }
      to.set(-1.51, 0.27, 0).applyMatrix4(team.matrixWorld);
      if (last >= 0 && flight > 0.16) {
        const n = Math.min(24, Math.ceil((time - last) * 83));
        for (let i = 1; i <= n; i++) {
          const seed = Math.random();
          p.set(
            0,
            0.1 + (Math.random() - 0.5) * 0.35 * flight,
            (next % 2 ? 0.55 : -0.55) + (seed - 0.5) * 0.22,
          )
            .applyQuaternion(team.parent!.quaternion)
            .multiplyScalar(team.parent!.scale.x);
          p.addScaledVector(from, 1 - i / n).addScaledVector(to, i / n);
          points.setXYZ(next, p.x, p.y, p.z);
          metadata.setXYZ(next, last + ((time - last) * i) / n, seed, 0);
          used = Math.min(count, used + 1);
          next = next + 1 === count ? 2 : next + 1;
        }
      }
      from.copy(to);
      last = time;
      geometry.setDrawRange(0, used);
      points.needsUpdate = metadata.needsUpdate = true;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

// A local patch on the actual flat roof gives the runners, hooves and
// gifts contact shadows, without turning on a second dynamic shadow pass.
export function roofPatch(gift = false) {
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      light: { value: 1 },
      alpha: { value: 1 },
      gift: { value: Number(gift) },
    },
    vertexShader: `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec2 at;
      void main(){
        at=uv*2.-1.;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      varying vec2 at;
      uniform float light,alpha,gift;
      float bell(vec2 p){return pow(max(0.,1.-dot(p,p)),3.);}
      void main(){
        #include <logdepthbuf_fragment>
        vec2 p=at*vec2(6.3,3.1);
        float pool=bell((p+vec2(2.,0.))/vec2(4.3,3.1));
        float s=bell((p+vec2(3.,0.))/vec2(2.9,1.4));
        vec2 hooves=vec2(abs(p.x-2.)-1.5,abs(p.y)-.86);
        s+=bell(hooves/vec2(1.42,.62));
        if(gift>.5){s=bell(at*1.75);pool=bell(at);}
        float bounce=light*.49*pool;
        gl_FragColor=vec4(mix(vec3(1.,.40,.05),vec3(.012,.018,.042),min(1.,s*1.76)),alpha*(bounce+.47*s));
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new T.Mesh(
    new T.PlaneGeometry(gift ? 2.45 : 12.6, gift ? 2.45 : 6.2).rotateX(
      -Math.PI / 2,
    ),
    material,
  );
  mesh.name = gift ? 'Ribbon reflection' : 'Roof lanterns';
  return mesh;
}
