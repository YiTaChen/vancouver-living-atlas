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

/** Extend the existing Sky draw, preserving Three's scattering and cloud shader.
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
  // Composite clouds after the horizon blend. The stock noise is unsigned
  // and its original colour is almost black below the horizon. Reuse its two
  // five-octave samples, with a bounded projection at glancing angles.
  const fragment = material.fragmentShader;
  const begin = fragment.indexOf('if ( direction.y > 0.0 && cloudCoverage');
  const end = fragment.indexOf('gl_FragColor = vec4( texColor, 1.0 );', begin);
  if (begin < 0 || end < 0) throw new Error('Unexpected Three Sky shader');
  material.fragmentShader =
    `uniform vec3 atlasHorizon, atlasZenith;
uniform float atlasSkyMix, atlasSunset, atlasDaylight;\n` +
    (fragment.slice(0, begin) + fragment.slice(end)).replace(
      'gl_FragColor = vec4( texColor, 1.0 );',
      `float atlasElevation = smoothstep(-0.025, 0.58, direction.y);
    vec3 atlasVault = mix(atlasHorizon, atlasZenith, atlasElevation);
    // Limit the broad atmospheric glare before blending. The separate sun
    // disc remains bright, while its neighbouring sky keeps colour and detail.
    float scatteringLuma = dot(texColor, vec3(0.2126, 0.7152, 0.0722));
    texColor /= 1.0 + 0.48 * scatteringLuma;
    float sunward = smoothstep(-0.20, 0.96, cosTheta);
    float lowSky = 1.0 - smoothstep(0.06, 0.65, direction.y);
    atlasVault = mix(atlasVault, vec3(1.35, 0.62, 0.28),
                     atlasSunset * lowSky * sunward * 0.80);
    texColor = mix(texColor, atlasVault, max(atlasSkyMix, atlasSunset * 0.76));
    if (direction.y > 0.0) {
      vec2 q = direction.xz / (0.105 + direction.y);
      vec2 drift = time * vec2(0.0027, -0.0013);
      // Wide banks with thinner wind-sheared filaments. Keep the field
      // anchored in world direction when the player turns the camera.
      vec2 uv = q * vec2(0.95, 1.50) + vec2(21.3, 12.7) + drift;
      float bank = fbm(uv);
      vec2 fine = mat2(2.1,-1.6,1.6,2.1)*uv + bank*1.1 + drift;
      float wisps = fbm(fine);
      float loft = bank * 0.70 + wisps * 0.30;
      float edge = 0.73 - 0.56*cloudCoverage;
      float mask = smoothstep(edge-0.08,edge+0.10,loft);
      float rim = 1.0-smoothstep(0.36,0.69,bank*0.80 + 0.20*wisps);
      float storm = smoothstep(0.77,1.0,cloudCoverage);
      vec3 silver = mix(vec3(0.34,0.44,0.58), vec3(1.40,1.50,1.60),
                        0.10+0.69*rim+0.21*sunward);
      silver *= 1.0-0.40*storm;
      silver = mix(silver, vec3(1.56,0.66,0.28)*(0.48+rim),
                   atlasSunset*(0.22+0.64*sunward));
      vec3 bankLight = mix(atlasVault*(1.08+0.68*rim),silver,atlasDaylight);
      float distanceFade = smoothstep(0.008,0.22,direction.y);
      texColor = mix(texColor,bankLight,mask*cloudDensity*distanceFade);
    }
    // Let the water, distant ranges and sky meet in the same air colour.
    texColor = mix(atlasHorizon,texColor,smoothstep(-0.025,0.115,direction.y));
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
