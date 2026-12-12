import * as THREE from 'three';
import type { Sky } from 'three/addons/objects/Sky.js';
import type { WeatherKind } from './weather-policy';
import { sunAngle } from './clock';

export const ATMOSPHERES = ['clear', 'overcast'] as const;
export type AtmosphereMode = (typeof ATMOSPHERES)[number];
export function normalizeAtmosphere(value: unknown): AtmosphereMode {
  return value === 'overcast' ? 'overcast' : 'clear';
}

// Reuse the two PMREM families. The visible vault and diffuse bounce can
// still distinguish seven skies without capturing seven environment maps.
const skyConditions = {
  clear: { cover: 0.4, opacity: 0.86, lift: 0, mist: 0 },
  overcast: { cover: 0.79, opacity: 0.88, lift: 0.04, mist: 0 },
  drizzle: { cover: 0.83, opacity: 0.9, lift: 0.06, mist: 0.15 },
  rain: { cover: 0.88, opacity: 0.94, lift: 0.1, mist: 0.08 },
  downpour: { cover: 0.96, opacity: 0.98, lift: 0.08, mist: 0.03 },
  fog: { cover: 0.94, opacity: 0.25, lift: 0.09, mist: 0.82 },
  snow: { cover: 0.87, opacity: 0.84, lift: 0.13, mist: 0.45 },
} as const satisfies Record<
  WeatherKind,
  { cover: number; opacity: number; lift: number; mist: number }
>;

/** An authored coastal light palette, not live weather or an astronomical model.
 * All colors are linear Three Colors; texture/color-space conversion stays in
 * the existing renderer pipeline. Geometry and shadow-pass counts do not vary.
 */
export function sampleAtmosphere(
  hour: number,
  mode: AtmosphereMode = 'clear',
  weather: WeatherKind = mode,
) {
  const angle = sunAngle(Number.isFinite(hour) ? hour : 16),
    altitude = Math.sin(angle),
    day = Math.max(0, altitude),
    night = 1 - THREE.MathUtils.smoothstep(day, 0, 0.38),
    cloud = normalizeAtmosphere(mode) === 'overcast' ? 1 : 0,
    conditions =
      skyConditions[weather] ?? skyConditions[normalizeAtmosphere(mode)],
    warmth =
      (1 - THREE.MathUtils.smoothstep(altitude, 0.04, 0.65)) *
      THREE.MathUtils.smoothstep(altitude, -0.2, 0.05),
    daylight = Math.sqrt(day),
    horizon = new THREE.Color(0x2b4159)
      .lerp(new THREE.Color(cloud ? 0xc6d4de : 0xb8d4e8), daylight)
      .lerp(new THREE.Color(0xefab78), warmth * (cloud ? 0.15 : 0.78)),
    zenith = new THREE.Color(0x101c35)
      .lerp(new THREE.Color(cloud ? 0x8297ac : 0x3b79b9), daylight)
      .lerp(new THREE.Color(0x605d82), warmth * (cloud ? 0.12 : 0.3))
      .lerp(horizon, conditions.mist),
    // Urban night fill represents aggregate building/street bounce; the dark
    // visible sky itself is too dim to use as the hemisphere light source.
    hemisphereSky = new THREE.Color(0xa7c0dd).lerp(
      new THREE.Color(cloud ? 0xdde7ee : 0xcbe2fb),
      daylight,
    ),
    hemisphereGround = new THREE.Color(0x88868b)
      .lerp(new THREE.Color(0xa19788), daylight)
      .lerp(new THREE.Color(0xc5d3de), weather === 'snow' ? 0.46 : 0)
      .lerp(new THREE.Color(0xb5896d), warmth * 0.2),
    sunColor = new THREE.Color(0xfff2df).lerp(
      new THREE.Color(0xffad73),
      warmth * (1 - cloud * 0.7),
    );
  return {
    angle,
    day,
    night,
    cloud,
    warmth,
    horizon,
    zenith,
    hemisphereSky,
    hemisphereGround,
    sunColor,
    sunIntensity: 0.04 + day * 2.38 * (1 - cloud * 0.76),
    ambientIntensity: 0.61 + daylight * (1.23 + cloud * 0.41) + conditions.lift,
    environmentIntensity: 0.004 + daylight * 0.024,
    exposure: 1.08 + night * 0.11,
    fogDensity: 0.000087 + cloud * 0.000042 + warmth * 0.00001,
    // Preserve the physical clear-sky scattering, while coastal overcast gets
    // a broad neutral vault consistent with its diffuse illumination.
    skyMix: Math.max(
      cloud ? 0.94 : 0.74,
      1 - THREE.MathUtils.smoothstep(altitude, -0.1, 0.15),
    ),
    cloudCoverage: conditions.cover,
    cloudDensity: conditions.opacity,
    celestialVisibility: cloud ? 0.12 : 1,
    environmentPhase: (altitude > 0.33
      ? 'day'
      : altitude > -0.09
        ? 'twilight'
        : 'night') as 'day' | 'twilight' | 'night',
  };
}
export type AtmosphereSample = ReturnType<typeof sampleAtmosphere>;

/** A tile of two uncorrelated, periodic density fields. Filtered reads in
 * the sky replace the stock per-pixel hash octaves. The same source can be
 * sampled at a range of distances by the regional terrain and reflections. */
function cloudBankTexture() {
  const size = 256;
  const data = new Uint8Array(size * size * 2);
  const field = new Float32Array(size * size);
  const lattice = new Float32Array(128 * 128);
  let seed = 8721;
  for (let c = 0; c < 2; c++) {
    field.fill(0);
    for (
      let cells = 4, amplitude = 0.67;
      cells <= 128;
      cells *= 2, amplitude *= 0.62
    ) {
      for (let i = 0; i < cells * cells; i++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        lattice[i] = seed / 4294967296 - 0.5;
      }
      const mask = cells - 1;
      for (let y = 0; y < size; y++) {
        const v = (y * cells) / size;
        const top = Math.floor(v);
        const bottom = ((top + 1) & mask) * cells;
        const fy = v - top,
          t = fy * fy * (3 - 2 * fy);
        for (let x = 0; x < size; x++) {
          const u = (x * cells) / size;
          const left = Math.floor(u),
            right = (left + 1) & mask;
          const fx = u - left,
            s = fx * fx * (3 - 2 * fx);
          const a =
            lattice[top * cells + left] * (1 - s) +
            lattice[top * cells + right] * s;
          const b =
            lattice[bottom + left] * (1 - s) + lattice[bottom + right] * s;
          field[y * size + x] += amplitude * (a * (1 - t) + b * t);
        }
      }
    }
    const mean = field.reduce((sum, d) => sum + d, 0) / field.length;
    for (let i = 0; i < field.length; i++)
      data[i * 2 + c] = Math.max(
        0,
        Math.min(255, Math.round(128 + 255 * (field[i] - mean))),
      );
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGFormat);
  texture.name = 'Coastal air • filtered cloud bank';
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

/** Extend the existing Sky draw, preserving Three's scattering model.
 * The night palette keeps the sky continuous through sunset rather than hiding
 * the mesh at a threshold. Sun, moon and aurora remain separate existing draws.
 */
export function installAtmosphereSky(sky: Sky) {
  // The visible shader places all six cube faces at infinity. SSAO overrides
  // it with a normal material, turning those faces into a false occluder.
  sky.userData.excludeFromSSAO = true;
  const material = sky.material;
  if (material.uniforms.atlasHorizon) return;
  material.uniforms.atlasHorizon = { value: new THREE.Color() };
  material.uniforms.atlasZenith = { value: new THREE.Color() };
  material.uniforms.atlasSkyMix = { value: 0 };
  material.uniforms.atlasSunset = { value: 0 };
  material.uniforms.atlasDaylight = { value: 0 };
  const bank = cloudBankTexture();
  material.uniforms.atlasCloudBank = { value: bank };
  material.addEventListener('dispose', () => bank.dispose());
  // Composite lit clouds after the horizon blend.
  const fragment = material.fragmentShader;
  const begin = fragment.indexOf('if ( direction.y > 0.0 && cloudCoverage');
  const end = fragment.indexOf('gl_FragColor = vec4( texColor, 1.0 );', begin);
  if (begin < 0 || end < 0) throw new Error('Unexpected Three Sky shader');
  material.fragmentShader =
    `uniform sampler2D atlasCloudBank;
uniform vec3 atlasHorizon, atlasZenith;
uniform float atlasSkyMix, atlasSunset, atlasDaylight;\n` +
    (fragment.slice(0, begin) + fragment.slice(end)).replace(
      'gl_FragColor = vec4( texColor, 1.0 );',
      `float skyHeight = max(0.0,direction.y);
    float sunward = smoothstep(-0.20, 0.96, cosTheta);
    float lowSky = 1.0 - smoothstep(0.06, 0.65, direction.y);
    float clearAir = 1.0 - smoothstep(0.46,0.81,cloudCoverage);
    float atlasElevation = 1.0-exp(-skyHeight*(2.7+clearAir*7.1));
    vec3 atlasVault = mix(atlasHorizon,atlasZenith,atlasElevation);
    // The anti-solar sky quickly turns blue above the thin marine layer.
    float blue = clearAir*atlasDaylight*atlasElevation*(1.0-.56*sunward);
    atlasVault *= 1.0-vec3(.81,.51,.16)*blue;
    float scatteringLuma = dot(texColor, vec3(0.2126, 0.7152, 0.0722));
    texColor /= 1.0 + 0.48 * scatteringLuma;
    atlasVault = mix(atlasVault, vec3(1.69, .47, .112),
                     atlasSunset * lowSky * sunward * 0.86);
    texColor = mix(texColor, atlasVault, max(atlasSkyMix, atlasSunset * 0.76));
    float forwardLobe=1.0/(1.0+max(0.,1.-cosTheta)*38.);
    texColor += vec3(.77,.54,.31)*forwardLobe*clearAir*(atlasDaylight+atlasSunset);

    if(direction.y>0.0) {
      vec2 q = direction.xz / (.105 + skyHeight);
      vec2 drift = time * vec2(.00031,-.00016);
      vec2 uv = q * vec2(.097,.15) + vec2(.31,.72) + drift;

      // Two wind layers, one broad cloud bank and a higher veil of cirrus.
      // The second density channel distorts each bank into smaller cumuli.
      vec2 swell = texture2D(atlasCloudBank,uv).rg;
      vec2 wisps = texture2D(atlasCloudBank,mat2(1.2,1.1,-5.4,6.8)*uv + .85*drift).rg;
      float veil=smoothstep(.53,.77,wisps.g+.24*(swell.g-.5))*.25;
      texColor=mix(texColor,atlasHorizon*(.9+.5*sunward),veil*clearAir*atlasDaylight);
      vec2 cell = mat2(2.9,-1.9,1.9,2.9)*uv + .076*swell.gr + .47*drift;
      vec2 billow = texture2D(atlasCloudBank,cell).rg;
      vec2 curl = texture2D(atlasCloudBank,cell*3.77+.13*billow.gr+drift).rg;
      float cloud = .61*swell.r + .19*billow.g + .11*curl.r+.09*wisps.r;
      float tuft=1.-abs(2.*curl.g-1.);
      cloud+=.068*(tuft-.65);
      float edge = .517 - .67*(cloudCoverage-.4);
      float mask = smoothstep(edge-.036, edge+.048,cloud);
      float depth = smoothstep(edge-.025,edge+.17,cloud);
      float thick = smoothstep(.52,.84,cloudCoverage);
      // Offset reads along the light approximate self-shadow and the bright
      // lip of sun-facing vapour. Near the horizon include the cloud tops.
      vec2 lightAxis = vSunDirection.xz - direction.xz*vSunDirection.y;
      vec2 toward = lightAxis * vec2(.034, .053);
      vec2 upwind = texture2D(atlasCloudBank,uv+toward).rg;
      float occluder = .64*upwind.r
        +.22*texture2D(atlasCloudBank,cell+1.40*toward).g
        +.14*texture2D(atlasCloudBank,cell*3.77+.13*billow.gr+drift+2.6*toward).r;
      float exposure = smoothstep(-.048,.11,cloud-occluder+.035*(1.-depth));
      float cap = (1.-smoothstep(.0,.105,cloud-edge))*(.4+.6*sunward);
      float lit = clamp(.43*exposure+.29*cap+.14*(1.-depth),0.,1.);
      // Thick stratus still carries gradients even with full coverage.
      float windShadow=clamp(.56-.74*(cloud-.42)+.51*(swell.g-.5)+.29*(exposure-.5),.04,.92);
      lit=mix(lit,windShadow,.84*thick);
      vec3 shade = mix(vec3(.155,.207,.30),vec3(.16,.21,.30),thick);
      vec3 white = mix(vec3(1.55,1.62,1.79),vec3(.82,.88,.95),thick);
      vec3 silver = mix(shade,white,smoothstep(.04,.89,lit));
      silver += vec3(1.24,.96,.68)*cap*forwardLobe;
      vec3 gold = mix(vec3(.17,.082,.12),vec3(2.25,.70,.167),lit*(.50+.50*sunward));
      silver = mix(silver,gold,atlasSunset*(.45+.55*sunward));
      float day = min(1.,atlasDaylight+.43*atlasSunset);
      vec3 bankLight=mix(atlasVault*(.72+lit),silver,day);
      float distanceFade = smoothstep(.045,mix(.210,.129,clearAir),direction.y);
      texColor = mix(texColor,bankLight,mask*cloudDensity*distanceFade);
    }
    texColor = mix(atlasHorizon,texColor,smoothstep(-.004,mix(.184,.072,clearAir),direction.y));
    gl_FragColor = vec4( texColor, 1.0 );`,
    );
  material.needsUpdate = true;
}

export function applyAtmosphereSky(sky: Sky, state: AtmosphereSample) {
  const u = sky.material.uniforms;
  u.sunPosition.value.set(
    Math.cos(state.angle) * 4500,
    Math.sin(state.angle) * 5000,
    1400,
  );
  u.turbidity.value = state.cloud ? 5.8 : 3;
  u.rayleigh.value = state.cloud ? 1.1 : 1.7;
  u.mieCoefficient.value = state.cloud ? 0.009 : 0.005;
  u.mieDirectionalG.value = 0.8;
  u.cloudCoverage.value = state.cloudCoverage;
  u.cloudDensity.value = state.cloudDensity;
  u.atlasDaylight.value = Math.sqrt(state.day);
  u.showSunDisc.value = false;
  u.atlasHorizon.value.copy(state.horizon);
  u.atlasZenith.value.copy(state.zenith);
  u.atlasSkyMix.value = state.skyMix;
  u.atlasSunset.value = state.warmth * (1 - state.cloud * 0.88);
}

export const ATMOSPHERE_ENV_SIZE = 128;
export const ATMOSPHERE_ENV_LIMIT = 3;

/** Three roughness-aware PMREM snapshots. Clear/overcast and day/twilight/night
 * are authored phases, not exact per-minute reflections. A three-entry LRU
 * prevents time scrubbing/weather changes from growing GPU memory. The normal
 * 10 Hz lighting tick only looks up a map, and never generates one per frame.
 */
export class AtmosphereEnvironment {
  private targets = new Map<string, THREE.WebGLRenderTarget>();
  private disposed = false;
  constructor(
    private renderer: THREE.WebGLRenderer,
    private source: Sky,
  ) {}
  get(mode: AtmosphereMode, phase: AtmosphereSample['environmentPhase']) {
    if (this.disposed)
      throw new Error('Atmosphere environment has been disposed');
    mode = normalizeAtmosphere(mode);
    const key = `${mode}:${phase}`;
    const cached = this.targets.get(key);
    if (cached) {
      this.targets.delete(key);
      this.targets.set(key, cached);
      return cached;
    }
    const sky = this.source.clone();
    sky.material = this.source.material.clone();
    // ShaderMaterial.clone also clones sampler uniforms. All probes should
    // reuse the visible sky's single GPU allocation and its lifetime.
    sky.material.uniforms.atlasCloudBank.value =
      this.source.material.uniforms.atlasCloudBank.value;
    sky.visible = true;
    applyAtmosphereSky(
      sky,
      sampleAtmosphere(
        phase === 'day' ? 13.25 : phase === 'twilight' ? 19.8 : 23,
        mode,
      ),
    );
    const scene = new THREE.Scene();
    scene.add(sky);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    let target: THREE.WebGLRenderTarget;
    try {
      target = pmrem.fromScene(scene, 0.04, 0.1, 40000, {
        size: ATMOSPHERE_ENV_SIZE,
      });
    } finally {
      sky.material.dispose();
      pmrem.dispose();
    }
    // Commit only a complete target. A failed generation leaves the previous
    // usable environment cached; it must never be evicted before its replacement.
    this.targets.set(key, target);
    while (this.targets.size > ATMOSPHERE_ENV_LIMIT) {
      const first = this.targets.keys().next().value!;
      this.targets.get(first)!.dispose();
      this.targets.delete(first);
    }
    return target;
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.targets.forEach((target) => target.dispose());
    this.targets.clear();
  }
}
