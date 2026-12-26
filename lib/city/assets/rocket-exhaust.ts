import * as THREE from 'three';

/** Bounded 3D exhaust shells: no texture downloads, sprites or per-frame meshes. */
export function rocketExhaustGeometry(
  radius: number,
  length: number,
  core = false,
) {
  const rows = core ? 30 : 18;
  const profile = Array.from({ length: rows + 1 }, (_, i) => {
    const t = i / rows;
    const width = core
      ? radius * (0.92 + 0.056 * Math.cos(t * Math.PI * 12)) * (1 - t * 0.57)
      : radius * (0.97 + t * 0.78) * (1 - Math.max(0, t - 0.65) * 0.5);
    return new THREE.Vector2(width, (t - 0.5) * length);
  });
  return new THREE.LatheGeometry(profile, core ? 12 : 20);
}

export const exhaustNoise = /*glsl*/ `
  float hashNoise(vec2 p) {
    vec3 v = fract(p.xyx * vec3(.1031, .103, .0973));
    v += dot(v, v.yzx + 33.33);
    return fract((v.x+v.y)*v.z);
  }
  float eddy(vec2 p) {
    vec2 i=floor(p), f=fract(p);
    f=f*f*(3.-2.*f);
    return mix(mix(hashNoise(i),hashNoise(i+vec2(1.,0.)),f.x),
      mix(hashNoise(i+vec2(0.,1.)),hashNoise(i+vec2(1.,1.)),f.x),f.y);
  }
`;

const vertexShader = /*glsl*/ `
  #include <common>
  #include <logdepthbuf_pars_vertex>
  uniform float uTime, uCore, uExpansion;
  varying vec2 vUv;
  varying vec3 vNormalView, vPositionView;
  void main() {
    vUv = uv;
    vec3 p = position;
    float t = uv.y;
    float phase = modelMatrix[3].x * .07 + modelMatrix[3].z * .11;
    float wave = sin(uv.x * 18.84956 + t * 19. - uTime * 21. + phase);
    // Keep the throat fixed. Expansion in thin air starts downstream of the bell.
    p.xz *= 1. + uExpansion * (2.95 - 2.18 * uCore) * t
      + wave * t * (.145 - uCore * .085);
    vec4 view = modelViewMatrix * vec4(p, 1.);
    vPositionView = view.xyz;
    vNormalView = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * view;
    #include <logdepthbuf_vertex>
  }
`;

const fragmentShader = /*glsl*/ `
  #include <common>
  #include <logdepthbuf_pars_fragment>
  uniform float uTime, uCore, uExpansion;
  varying vec2 vUv;
  varying vec3 vNormalView, vPositionView;
  ${exhaustNoise}
  void main() {
    #include <logdepthbuf_fragment>
    float t = vUv.y;
    float theta = vUv.x * 6.283185;
    vec2 flowUV=vec2(sin(theta)*4.+cos(theta)*3.,t*9.-uTime*6.);
    float flow=.62*eddy(flowUV)+.38*eddy(flowUV*2.3+vec2(3.4,uTime*.7));
    float edge = 1. - abs(dot(normalize(vNormalView), normalize(-vPositionView)));
    float tail = 1. - smoothstep(.32, 1., t + (.5-flow)*.38);
    float shock = pow(max(0., cos(t * 37.69911 + flow*.79)), 4.)*(1.-uExpansion*.82);
    vec3 hot = mix(vec3(2.8,1.67,.82),vec3(1.84,.28,.013),smoothstep(.0,.24,t));
    vec3 outer = mix(hot, vec3(.93,.049,.003), smoothstep(.22,.94,t));
    vec3 inner = mix(vec3(1.2,1.4,2.),vec3(1.3,.38,.1),t)*(.69+shock*.66);
    // Lower pressure disperses the orange wake. The core stays blue-white.
    // A warm shear layer outlines the blue-white core even against a
    // snow-bright sky. Edge taper avoids drawn outlines on grazing angles.
    float rim = smoothstep(.012,.14,t)*(.24+.58*edge+.17*flow);
    outer = mix(outer, vec3(1.72,.177,.012), rim);
    outer = mix(outer, vec3(.56,.62,1.3), uExpansion*.9);
    float glow = (1.-smoothstep(.04,.22,t))*.22;
    float envelope=(.59+glow)*(.27+flow*1.42)*(1.-uExpansion*.85)*(1.-edge*.45);
    float alpha = tail*mix(envelope,(.20+shock*.19+glow)*(.62+flow*.68)*(1.-.55*edge),uCore);
    gl_FragColor = vec4(mix(outer, inner, uCore), alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function rocketExhaustMaterial(core = false, basic = false) {
  const options = {
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    blending: core ? THREE.AdditiveBlending : THREE.NormalBlending,
  } as const;
  const uniforms = {
    uTime: { value: 0 },
    uCore: { value: core ? 1 : 0 },
    uExpansion: { value: 0 },
  };
  // Retain the Scout/Atlas unlit material path and share one pressure/flow
  // profile across their nozzles and Titan's dedicated volume shaders.
  const material = basic
    ? new THREE.MeshBasicMaterial(options)
    : new THREE.ShaderMaterial({
        ...options,
        uniforms,
        vertexShader,
        fragmentShader,
      });
  if (material instanceof THREE.MeshBasicMaterial) {
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = vertexShader;
      shader.fragmentShader = fragmentShader;
    };
    material.customProgramCacheKey = () => 'ascent-exhaust-v1';
  }
  material.name = core
    ? 'Blue-white exhaust shock cells'
    : 'Turbulent amber exhaust volume';
  return { material, uniforms };
}
