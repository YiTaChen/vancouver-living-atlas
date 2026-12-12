import * as THREE from 'three';
import type { CityEngine } from './engine';
import type { WeatherSurfaceState } from './weather-policy';

type Receiver = 'asphalt' | 'walk' | 'terrain' | 'regional' | 'roof';
type Material = THREE.MeshStandardMaterial;
const LIGHTS = 8;

/** World-space deposition masks stay fixed when the camera moves. All affected
 * receivers are existing opaque meshes, so no geometry or depth pass is added. */
const common = `
  uniform vec4 uAtlasWeather;
  float atlasWeatherHash(vec2 p) {
    vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
    q+=dot(q,q.yzx+33.33);
    return fract((q.x+q.y)*q.z);
  }
  float atlasWeatherNoise(vec2 p) {
    vec2 i=floor(p), f=fract(p);
    f=f*f*(3.0-2.0*f);
    return mix(mix(atlasWeatherHash(i),atlasWeatherHash(i+vec2(1,0)),f.x),
               mix(atlasWeatherHash(i+vec2(0,1)),atlasWeatherHash(i+1.0),f.x),f.y);
  }
`;
const reflections = `
  uniform vec4 uAtlasWetLights[${LIGHTS}];
  uniform vec4 uAtlasWetDriver;
  uniform vec3 uAtlasWetSky;
  // Mirror each emitter about the local road plane. Width and length describe
  // blurred highlights on rough asphalt, not a second render of the whole city.
  vec3 atlasWetGlints(vec3 at, float ripple) {
    vec3 sum = vec3(0.0);
    vec2 viewXZ = at.xz - cameraPosition.xz;
    float eye = max(0.32, cameraPosition.y - at.y);
    for (int i = 0; i < ${LIGHTS}; i++) {
      vec4 src = uAtlasWetLights[i];
      if (src.w < 0.5) continue;
      vec2 axis = src.xz-cameraPosition.xz;
      float d2 = max(dot(axis,axis),1.0);
      float progress = dot(viewXZ,axis) / d2;
      float mirrorAt = eye / (eye+max(0.28,src.y-at.y));
      float along = 1.0 - smoothstep(0.025,0.39,abs(progress-mirrorAt));
      float lateral = abs(dot(viewXZ,vec2(-axis.y,axis.x))*inversesqrt(d2)+ripple);
      float span = src.w < 1.5 ? 0.84 : 0.32;
      float across = 1.0-smoothstep(0.05,span+0.012*sqrt(d2),lateral);
      vec3 hue = src.w < 1.5 ? vec3(0.74,0.46,0.20) :
        src.w < 2.5 ? vec3(1.35,1.25,1.06) : vec3(0.96,0.055,0.026);
      sum += hue * along * across * (1.0-smoothstep(1600.0,3600.0,d2));
    }
    // The player's own twin headlamps illuminate the wet lane ahead.
    vec2 travel = uAtlasWetDriver.zw;
    vec2 car = at.xz-uAtlasWetDriver.xy;
    float forward = dot(car,travel);
    float sideways = abs(dot(car,vec2(-travel.y,travel.x)));
    float spread = 0.45+0.15*max(0.0,forward);
    float beam = smoothstep(1.95,3.3,forward)*(1.0-smoothstep(4.0,22.0,forward));
    sum += vec3(0.38,0.39,0.42) * beam *
      (1.0 - smoothstep(0.07,spread,abs(sideways-0.68+ripple)));
    return sum;
  }
`;

function receiverCode(kind: Receiver) {
  const pavement = kind === 'asphalt' || kind === 'walk';
  const masks: Record<Receiver, string> = {
    asphalt: '0.33 * smoothstep(0.49,0.84,wxPatch)',
    walk: '0.75 * smoothstep(0.32,0.72,wxPatch)',
    terrain: '0.94 * smoothstep(0.11,0.57,wxPatch)',
    roof: '0.86 * smoothstep(0.05,0.49,wxPatch)',
    regional: '0.74 * smoothstep(0.24,0.64,wxPatch)',
  };
  return `
    vec3 wxPos = cameraPosition - (vec4(vViewPosition,0.0)*viewMatrix).xyz;
    float wxUp = inverseTransformDirection(normal,viewMatrix).y;
    float wxSnow = uAtlasWeather.x;
    float wxWet = uAtlasWeather.y;
    float wxNight = uAtlasWeather.w;
    float wxRange = length(vViewPosition);
    ${kind === 'regional' ? 'wxSnow=max(wxSnow,uAtlasWeather.z);' : ''}
    if (wxSnow > 0.0 && wxUp > 0.24) {
      vec2 wxGrid=wxPos.xz * ${kind === 'regional' ? '0.007' : '0.30'};
      float wxPatch=atlasWeatherNoise(wxGrid)*0.7+atlasWeatherNoise(wxGrid*3.7)*0.3;
      float wxCoverage = wxSnow * ${masks[kind]};
      ${
        kind === 'regional'
          ? `
        float wxCrown=smoothstep(460.0,850.0,wxPos.y+wxPatch*180.0-85.0);
        wxCoverage=max(wxCoverage*uAtlasWeather.x,wxCrown*uAtlasWeather.z);
      `
          : ''
      }
      wxCoverage *= smoothstep(0.24,0.78,wxUp);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(0.73,0.81,0.89),wxCoverage);
      roughnessFactor=mix(roughnessFactor,0.83,wxCoverage);
    }
    ${
      pavement
        ? `
    if (wxWet > 0.001 && wxUp > 0.45) {
      float wxFilm = wxWet * smoothstep(0.45,0.82,wxUp);
      float wxPool=0.0;
      float wxGrain=0.0;
      if (wxRange<140.0) {
        float wxPuddle=atlasWeatherNoise(wxPos.xz*0.66);
        wxGrain = atlasWeatherNoise(wxPos.xz*9.3)-0.5;
        wxPool=smoothstep(0.49,0.58,wxPuddle+wxGrain*0.12)*
          smoothstep(0.32,0.94,wxWet)*(1.0-smoothstep(88.0,140.0,wxRange));
      }
      float wxFresnel = pow(1.0-clamp(dot(normal,normalize(vViewPosition)),0.0,1.0),3.0);
      diffuseColor.rgb *= 1.0-wxFilm*(0.36+0.25*wxPool);
      roughnessFactor=mix(roughnessFactor,mix(0.37,0.095,wxPool),wxFilm);
      vec3 wxBounce = uAtlasWetSky * (0.042+0.33*wxFresnel+0.09*wxPool);
      if(wxNight>0.01 && wxRange<65.0)
        wxBounce+=atlasWetGlints(wxPos,wxGrain*0.29)*wxNight*(0.26+0.47*wxPool+wxGrain*0.37);
      totalEmissiveRadiance += wxBounce*wxFilm*${kind === 'walk' ? '0.54' : '1.0'};
    }
    `
        : ''
    }
  `;
}

export class WeatherSurfaces {
  private readonly restore: Array<() => void> = [];
  private readonly installed = new Set<Material>();
  private readonly state = new THREE.Vector4(1, 0, 1, 0);
  private readonly lights = Array.from(
    { length: LIGHTS },
    () => new THREE.Vector4(0, 0, 0, 0),
  );
  private readonly distance = new Float32Array(LIGHTS);
  private readonly forward = new THREE.Vector3();
  private readonly driver = new THREE.Vector4(0, 0, 0, 0);
  private readonly matrix = new THREE.Matrix4();
  constructor(private readonly city: CityEngine) {
    const receive = (o: THREE.Object3D, kind: Receiver) => {
      if (
        o instanceof THREE.Mesh &&
        o.material instanceof THREE.MeshStandardMaterial
      )
        this.wrap(o.material, kind);
    };
    for (const mesh of city.scene.children)
      if (mesh.userData.regionalTerrain) receive(mesh, 'regional');
    for (const mesh of city.terrain.children)
      if (mesh.userData.walkSurface && !mesh.userData.waterId)
        receive(mesh, 'terrain');
    for (const mesh of city.roads.children) {
      if (mesh.userData.asphaltSurface) receive(mesh, 'asphalt');
      else if (
        /^(Clipped sidewalks|Water Street brick footways)/.test(mesh.name)
      )
        receive(mesh, 'walk');
    }
    for (const [id, m] of city.roadMaterials) {
      if (id === 'asphalt-fine' || id === 'sidewalk-concrete')
        this.wrap(m, id === 'asphalt-fine' ? 'asphalt' : 'walk');
    }
    if (city.data.rocketBuildingMesh)
      receive(city.data.rocketBuildingMesh, 'roof');
  }
  private wrap(material: Material, receiver: Receiver) {
    if (this.installed.has(material)) return;
    this.installed.add(material);
    // Preserve hook identity for teardown. Both calls below bind material.
    // oxlint-disable-next-line typescript/unbound-method
    const compile = material.onBeforeCompile;
    // oxlint-disable-next-line typescript/unbound-method
    const key = material.customProgramCacheKey;
    const pavement = receiver === 'asphalt' || receiver === 'walk';
    const suffix = '|coastal-weather-v1-' + receiver;
    const inject: Material['onBeforeCompile'] = (shader, renderer) => {
      compile.call(material, shader, renderer);
      shader.uniforms.uAtlasWeather = { value: this.state };
      if (pavement) {
        shader.uniforms.uAtlasWetLights = { value: this.lights };
        shader.uniforms.uAtlasWetDriver = { value: this.driver };
        shader.uniforms.uAtlasWetSky = this.city.uniforms.skyHorizon;
      }
      shader.fragmentShader =
        common +
        (pavement ? reflections : '') +
        shader.fragmentShader.replace(
          '#include <lights_physical_fragment>',
          receiverCode(receiver) + '\n#include <lights_physical_fragment>',
        );
    };
    const cache = () => key.call(material) + suffix;
    material.onBeforeCompile = inject;
    material.customProgramCacheKey = cache;
    material.needsUpdate = true;
    this.restore.push(() => {
      if (material.onBeforeCompile === inject)
        material.onBeforeCompile = compile;
      if (material.customProgramCacheKey === cache)
        material.customProgramCacheKey = key;
      material.needsUpdate = true;
    });
  }

  /** Keep only four storefront signs and two mirrored pairs of vehicle lamps
   * in view. Source meshes already contain the render-admitted instances. */
  private collect(
    batch: THREE.InstancedMesh,
    type: number,
    start: number,
    end: number,
  ) {
    if (!batch.visible) return;
    const eye = this.city.camera.position;
    for (let i = 0; i < batch.count; i++) {
      batch.getMatrixAt(i, this.matrix);
      const e = this.matrix.elements;
      const x = e[12] - eye.x,
        z = e[14] - eye.z,
        d = x * x + z * z;
      if (
        d > 3600 ||
        x * this.forward.x + z * this.forward.z < 0 ||
        x * e[8] + z * e[10] > 0
      )
        continue;
      let replace = start;
      for (let j = start + 1; j < end; j++)
        if (this.distance[j] > this.distance[replace]) replace = j;
      if (d >= this.distance[replace]) continue;
      this.distance[replace] = d;
      this.lights[replace].set(e[12], e[13], e[14], type);
    }
  }
  update(surface: WeatherSurfaceState) {
    const e = this.city;
    const night = e.uniforms.night.value;
    this.state.set(surface.snow, surface.wetness, surface.mountainSnow, night);
    if (night <= 0.01 || surface.wetness <= 0.001) return;
    this.distance.fill(Infinity);
    for (const light of this.lights) light.w = 0;
    this.driver.set(0, 0, 0, 0);
    if (e.camera.position.y > 185) return;
    this.forward.set(0, 0, -1).applyQuaternion(e.camera.quaternion);
    if (e.settings.buildings && e.streetShowcase)
      this.collect(e.streetShowcase.signMesh, 1, 0, 4);
    const lamps = e.traffic?.nightLights;
    if (e.settings.traffic && lamps?.group.visible) {
      this.collect(lamps.headlampBatch, 2, 4, 6);
      this.collect(lamps.taillampBatch, 3, 6, 8);
    }
    const nav = e.navigation;
    if (nav?.mode === 'drive') {
      this.driver.set(
        nav.position.x,
        nav.position.z,
        Math.sin(nav.yaw),
        Math.cos(nav.yaw),
      );
    }
  }
  dispose() {
    for (const release of this.restore) release();
    this.restore.length = 0;
    this.installed.clear();
  }
}
