import { makeRoomAtlas } from './room-atlas';
import * as THREE from 'three';
import {
  makeGroundOcclusion,
  groundOcclusionGLSL,
  GROUND_GRID,
} from './ground-occlusion';
import { cityReliefShader, citySunOcclusion } from './city-relief';
import { roadWearBaker } from './road-wear';
import type { CityEngine } from './engine';
import type { WeatherSurfaceState } from './weather-policy';

type Receiver = 'asphalt' | 'walk' | 'terrain' | 'regional' | 'roof';
type Material = THREE.MeshStandardMaterial;
const LIGHTS = 12;

// A single 16 KiB noise tile plus mip levels replaces multiple high-frequency
// procedural octaves. Sampling with gradients filters out subpixel grit.
function surfaceGrain() {
  const data = new Uint8Array(128 * 128);
  let seed = 93817;
  for (let i = 0; i < data.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    data[i] = seed >>> 24;
  }
  const map = new THREE.DataTexture(data, 128, 128, THREE.RedFormat);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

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
      bool streetLamp = src.w > 3.5;
      float along = 1.0 - smoothstep(0.025,streetLamp ? 0.35 : 0.39,abs(progress-mirrorAt));
      along*=smoothstep(0.0,0.065,progress);
      float lateral = abs(dot(viewXZ,vec2(-axis.y,axis.x))*inversesqrt(d2)+ripple);
      float span = streetLamp ? 0.49 : src.w < 1.5 ? 0.84 : 0.32;
      float across = 1.0-smoothstep(0.05,span+0.012*sqrt(d2),lateral);
      vec3 hue = streetLamp ? vec3(0.98,0.61,0.29) : src.w < 1.5 ? vec3(0.74,0.46,0.20) :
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

// A restrained pair of wheel paths in each direction. Continuity at road
// junctions is intentionally broken up by cross-traffic and ploughing.
const wheelPaths = `
    float wxAcross = abs(vRoadWear.x);
    float wxHalf = vRoadWear.y;
    float wxRun = smoothstep(0.0,5.0,min(vRoadWear.z,vRoadWear.w))*(1.0-smoothstep(70.0,140.0,wxRange));
    float wxLane = wxHalf<3.1 ? 0.0 : min(2.1,wxHalf*0.51);
    float wxTyre = abs(abs(wxAcross-wxLane)-0.78+wxStone*0.09);
    wxTracks = (1.0-smoothstep(0.09,0.46,wxTyre))*wxRun;
    wxEdge = (1.0-smoothstep(0.06,0.96,wxHalf-wxAcross+wxStone*0.38))*wxRun;
    // Poured drainage strip, dusty gutter and staggered utility repairs.
    float verge=wxHalf-wxAcross+.07*wxStone;
    float jointAA=clamp(fwidth(verge),.014,.23);
    float join=(1.-smoothstep(.0,.029+jointAA,abs(verge-.32)))*min(1.,.04/jointAA);
    float gutter=1.-smoothstep(.27-jointAA,.30+jointAA,verge);
    float bed=abs(wxAcross-min(wxHalf*.73,3.1)+wxStone*.13);
    float cut=(1.-smoothstep(.34,.4+jointAA,bed))*smoothstep(.49,.52,atlasWeatherNoise(wxPos.xz*.071));
    float fines=.28*wxDust+.49*wxStone+.18*wxGrain;
    diffuseColor.rgb*=1.+wxRun*(gutter*(.69+fines)-.44*join-.205*cut-.14*wxEdge);
    diffuseColor.rgb+=wxRun*gutter*vec3(.021,.017,.012);

`;

const grain = `
    vec2 wxDx=dFdx(wxPos.xz), wxDy=dFdy(wxPos.xz);
    float wxStone=0.0, wxGrain=0.0, wxDust=0.0;
    if(wxRange<180.0){
      float wxFade=1.0-smoothstep(95.0,180.0,wxRange);
      wxStone=(textureGrad(uAtlasGrain,wxPos.xz/63.0,wxDx/63.0,wxDy/63.0).r-0.5)*wxFade;
      wxGrain=(textureGrad(uAtlasGrain,wxPos.zx/11.0,wxDx.yx/11.0,wxDy.yx/11.0).r-0.5)*wxFade;
      if(wxRange<42.0)
        wxDust=(textureGrad(uAtlasGrain,wxPos.xz/2.7,wxDx/2.7,wxDy/2.7).r-0.5)*
          (1.0-smoothstep(18.0,42.0,wxRange));
    }
`;

function receiverCode(
  kind: Receiver,
  lanes: boolean,
  concrete: boolean,
  asphalt: boolean,
) {
  const pavement = kind === 'asphalt' || kind === 'walk';
  const local = pavement || kind === 'terrain';
  const masks: Record<Receiver, string> = {
    asphalt:
      '(0.065+0.16*smoothstep(0.30,0.78,wxPatch)+0.41*wxEdge)*(1.0-0.76*wxTracks)',
    walk: '0.40+0.40*smoothstep(0.22,0.80,wxPatch)',
    terrain: '0.60+0.33*smoothstep(0.13,0.70,wxPatch)',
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
    ${
      local
        ? grain +
          `
    float wxTracks=0.0, wxEdge=0.0;
    ${lanes ? wheelPaths : ''}
    float wxMineral=0.22*wxStone+0.32*wxGrain+0.52*wxDust;
    diffuseColor.rgb*=1.0+wxMineral*${kind === 'asphalt' ? '1.0' : '0.55'};
    roughnessFactor=clamp(roughnessFactor+0.14*wxMineral-0.10*wxTracks,0.2,1.0);
    ${
      asphalt
        ? `
      diffuseColor.rgb*=vec3(1.32,1.31,1.38)*(1.0-0.14*wxTracks+0.08*wxEdge);
      totalEmissiveRadiance+=vec3(0.004,0.006,0.009)*wxNight;
    `
        : ''
    }
    ${
      concrete
        ? `
      // Use the same 1.5m saw-cut coordinates as the underlying concrete.
      float wxSlab=atlasWeatherHash(floor(wxPos.xz/1.5))-0.5;
      vec2 wxSaw=abs(fract(wxPos.xz/1.5+.5)-.5);
    float wxSeam=1.-smoothstep(.001,.015+min(.1,wxRange*.0006),min(wxSaw.x,wxSaw.y));
    diffuseColor.rgb*=1.0-wxSeam*.33*(1.-smoothstep(9.,57.,wxRange));
    diffuseColor.rgb*=1.0+0.21*wxSlab*smoothstep(0.50,0.90,wxUp)*(1.0-smoothstep(30.0,85.0,wxRange));
    `
        : ''
    }
    `
        : ''
    }
    ${
      kind === 'terrain'
        ? `
    // Cool the greens of large uniform lawns. Sparse ochre patches and
    // broad tints remain readable where individual blades would alias.
    float wxLawn = smoothstep(.012,.074,diffuseColor.g-max(diffuseColor.r,diffuseColor.b));
    vec2 wxMeadow = vec2(texture2D(uAtlasGrain,wxPos.xz/1780.0).r,texture2D(uAtlasGrain,wxPos.zx/415.0).r);
    float wxGrass=dot(wxMeadow-vec2(.5),vec2(.43,.21));
    diffuseColor.rgb *= mix(vec3(1.0),vec3(.93,.89,1.11)+vec3(1.15,.80,.56)*wxGrass,wxLawn);
    `
        : ''
    }
    float wxCoverage=0.0;
    if (wxSnow > 0.0 && wxUp > 0.24) {
      ${
        local
          ? 'float wxPatch=0.50+0.55*wxStone+0.49*wxGrain+0.37*wxDust;'
          : `
      vec2 wxGrid=wxPos.xz * ${kind === 'regional' ? '0.007' : '0.30'};
      float wxPatch=atlasWeatherNoise(wxGrid)*0.7+atlasWeatherNoise(wxGrid*3.7)*0.3;
      `
      }
      wxCoverage = wxSnow * (${masks[kind]});
      ${
        kind === 'regional'
          ? `
        float wxCrown=smoothstep(460.0,850.0,wxPos.y+wxPatch*180.0-85.0);
        wxCoverage=max(wxCoverage*uAtlasWeather.x,wxCrown*uAtlasWeather.z);
      `
          : ''
      }
      wxCoverage *= smoothstep(0.24,0.78,wxUp);
      vec3 wxPowder=vec3(0.73,0.81,0.89);
      ${local ? 'wxPowder*=1.0+0.09*wxGrain+0.11*wxDust;' : ''}
      diffuseColor.rgb=mix(diffuseColor.rgb,wxPowder,wxCoverage);
      roughnessFactor=mix(roughnessFactor,0.83,wxCoverage);
    }
    ${
      pavement
        ? `
    if (wxWet > 0.001 && wxUp > 0.45) {
      float wxFilm = wxWet * smoothstep(0.45,0.82,wxUp)*(1.0-wxCoverage);
      float wxPool=0.0;
      if (wxRange<88.0) {
        float wxPuddle=0.5+0.55*(atlasWeatherNoise(wxPos.xz*0.86)-0.5)+wxStone*0.46+wxGrain*0.27;
        wxPool=smoothstep(0.38,0.87,wxPuddle+0.10*wxTracks)*
          smoothstep(0.32,0.94,wxWet)*(1.0-smoothstep(30.0,88.0,wxRange));
      }
      float wxFresnel = pow(1.0-clamp(dot(normal,normalize(vViewPosition)),0.0,1.0),3.0);
      diffuseColor.rgb *= 1.0-wxFilm*(0.20+0.12*wxPool);
      roughnessFactor=mix(roughnessFactor,mix(0.41,0.15,wxPool),wxFilm);
      vec3 wxBounce = uAtlasWetSky * (0.046+(0.15+0.18*wxPool)*wxFresnel+0.035*wxPool);
      // Sample the GIS footprint in the reflection direction. Buildings
      // and canopies interrupt sky glints instead of whitening every puddle.
      if (wxRange < 88.0) {
        vec2 mirror = wxPos.xz-cameraPosition.xz;
        vec2 ray = mirror*inversesqrt(max(.1,dot(mirror,mirror)));
        vec2 probe = (wxPos.xz-vec2(${GROUND_GRID.x}.0,${GROUND_GRID.z}.0)+
          ray*14.0+vec2(-ray.y,ray.x)*(.65*wxGrain+.19*wxDust))/${GROUND_GRID.span}.0;
        vec2 cover = textureLod(uGroundCover,probe,.35).rg*uCoverLayers;
        float nearFade=1.0-smoothstep(45.0,88.0,wxRange);
        wxBounce*=1.0-nearFade*min(.76,cover.r*.70+cover.g*.53);
        // Soft reflected warm bands are confined to urban frontages.
        float shimmer=atlasWeatherNoise((probe * ${GROUND_GRID.span}.0)*.73);
        float glow=smoothstep(.48,.82,shimmer)*(.030+.22*wxPool)*wxNight;
        wxBounce+=vec3(1.0,.68,.39)*cover.r*glow*nearFade;
      }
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
  private readonly grain = surfaceGrain();
  private roomAtlas?: THREE.Texture;
  private readonly cover: THREE.DataTexture;
  private readonly visible = new THREE.Vector2();
  private readonly sunPath = new THREE.Vector4();
  private readonly cast = new THREE.Vector3();
  private readonly state = new THREE.Vector4(1, 0, 1, 0);
  private readonly lights = Array.from(
    { length: LIGHTS },
    () => new THREE.Vector4(0, 0, 0, 0),
  );
  private readonly distance = new Float32Array(LIGHTS);
  private readonly forward = new THREE.Vector3();
  private readonly driver = new THREE.Vector4(0, 0, 0, 0);
  constructor(private readonly city: CityEngine) {
    const blocks = city.data.flightBuildingVolumes ?? [];
    const trees = city.detailedTrees?.trees ?? [];
    this.cover = makeGroundOcclusion(
      blocks,
      trees,
      blocks.length || trees.length
        ? city.compatibleGraphics
          ? 1024
          : 2048
        : 1,
      !city.compatibleGraphics,
    );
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
    const asphalt = city.roadMaterials.get('asphalt-fine');
    const bake =
      !city.compatibleGraphics && city.data.roadGraph && asphalt
        ? roadWearBaker(city.data.roadGraph)
        : null;
    for (const mesh of city.roads.children) {
      if (
        bake &&
        mesh instanceof THREE.Mesh &&
        mesh.material === asphalt &&
        !mesh.geometry.hasAttribute('aRoadWear')
      ) {
        const geometry: THREE.BufferGeometry = mesh.geometry;
        const wear = bake(geometry);
        geometry.setAttribute('aRoadWear', wear);
        this.restore.push(() => {
          if (geometry.getAttribute('aRoadWear') === wear)
            geometry.deleteAttribute('aRoadWear');
        });
      }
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
    const asphalt = material === this.city.roadMaterials.get('asphalt-fine');
    // Compatibility devices keep the diffuse lift and wet film without
    // allocating the extra lane coordinates for every road vertex.
    const lanes =
      !this.city.compatibleGraphics && !!this.city.data.roadGraph && asphalt;
    const concrete =
      material === this.city.roadMaterials.get('sidewalk-concrete');
    const local = pavement || receiver === 'terrain';
    const relief =
      !this.city.compatibleGraphics && (local || receiver === 'roof');
    const suffix =
      (relief ? '|roof-field-v1' : '') +
      '|coastal-weather-v3-' +
      receiver +
      (lanes ? '-lanes' : asphalt ? '-road' : concrete ? '-slabs' : '');
    const inject: Material['onBeforeCompile'] = (shader, renderer) => {
      compile.call(material, shader, renderer);
      shader.uniforms.uAtlasWeather = { value: this.state };
      if (local) {
        shader.uniforms.uAtlasGrain = { value: this.grain };
        shader.uniforms.uGroundCover = { value: this.cover };
        shader.uniforms.uCoverLayers = { value: this.visible };
        shader.uniforms.uCoverSun = { value: this.cast };
      }
      if (relief) {
        shader.uniforms.uCitySolar = { value: this.sunPath };
        shader.uniforms.uGroundCover = { value: this.cover };
        if (receiver === 'roof') {
          shader.uniforms.uRooms = {
            value: (this.roomAtlas ??= makeRoomAtlas()),
          };
          shader.uniforms.uPaneClouds = this.city.sky?.material.uniforms
            .atlasCloudBank ?? { value: this.cover };
          shader.uniforms.uPaneTime = this.city.uniforms.time ?? { value: 0 };
        }
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <lights_fragment_end>',
          '#include <lights_fragment_end>\n' +
            citySunOcclusion(receiver === 'roof'),
        );
      }
      if (lanes) {
        shader.vertexShader =
          'attribute vec4 aRoadWear; varying vec4 vRoadWear;\n' +
          shader.vertexShader.replace(
            '#include <begin_vertex>',
            '#include <begin_vertex>\nvRoadWear=aRoadWear/512.0;',
          );
      }
      if (pavement) {
        shader.uniforms.uAtlasWetLights = { value: this.lights };
        shader.uniforms.uAtlasWetDriver = { value: this.driver };
        shader.uniforms.uAtlasWetSky = this.city.uniforms.skyHorizon;
      }
      shader.fragmentShader =
        (local
          ? 'uniform sampler2D uAtlasGrain, uGroundCover; uniform vec2 uCoverLayers; uniform vec3 uCoverSun;\n'
          : '') +
        (relief ? cityReliefShader(receiver === 'roof') : '') +
        (lanes ? 'varying vec4 vRoadWear;\n' : '') +
        common +
        (pavement ? reflections : '') +
        shader.fragmentShader.replace(
          '#include <lights_physical_fragment>',
          receiverCode(receiver, lanes, concrete, asphalt) +
            (local ? groundOcclusionGLSL : '') +
            '\n#include <lights_physical_fragment>',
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

  /** Four each of storefronts, vehicle lights and street lamps. Skip hidden
   * instances and read translations directly from the existing batches. */
  private collect(
    batch: THREE.InstancedMesh,
    type: number,
    start: number,
    end: number,
  ) {
    if (!batch.visible) return;
    const eye = this.city.camera.position;
    for (let i = 0; i < batch.count; i++) {
      const e = batch.instanceMatrix.array,
        base = i * 16;
      const x = e[base + 12] - eye.x,
        z = e[base + 14] - eye.z,
        d = x * x + z * z;
      if (
        d > 3600 ||
        x * this.forward.x + z * this.forward.z < 0 ||
        (type === 4
          ? e[base + 5] === 0
          : x * e[base + 8] + z * e[base + 10] > 0)
      )
        continue;
      let replace = start;
      for (let j = start + 1; j < end; j++)
        if (this.distance[j] > this.distance[replace]) replace = j;
      if (d >= this.distance[replace]) continue;
      this.distance[replace] = d;
      this.lights[replace].set(e[base + 12], e[base + 13], e[base + 14], type);
    }
  }
  update(surface: WeatherSurfaceState) {
    const e = this.city;
    const night = e.uniforms.night.value;
    const sun = e.sun;
    if (sun) {
      const p = sun.position,
        q = sun.target.position;
      const dx = p.x - q.x,
        dy = p.y - q.y,
        dz = p.z - q.z;
      const d = Math.max(1, Math.hypot(dx, dy, dz));
      this.sunPath.set(
        dx / d,
        dy / d,
        dz / d,
        e.settings.buildings
          ? (1 - night) * THREE.MathUtils.smoothstep(sun.intensity, 0.16, 1.06)
          : 0,
      );
    }
    if (sun && (e.compatibleGraphics || e.settings.quality === 'balanced')) {
      const p = sun.position,
        target = sun.target.position;
      const s = 9 / (Math.max(2900, p.y - target.y) * GROUND_GRID.span);
      this.cast.set(
        (p.x - target.x) * s,
        (p.z - target.z) * s,
        Math.min(1, sun.intensity * 0.46) * (1 - night),
      );
    } else this.cast.set(0, 0, 0);
    this.visible.set(e.settings.buildings ? 1 : 0, e.settings.trees ? 1 : 0);
    this.state.set(surface.snow, surface.wetness, surface.mountainSnow, night);
    for (const light of this.lights) light.w = 0;
    if (night <= 0.01 || surface.wetness <= 0.001) return;
    this.distance.fill(Infinity);
    this.driver.set(0, 0, 0, 0);
    if (e.camera.position.y > 185) return;
    this.forward.set(0, 0, -1).applyQuaternion(e.camera.quaternion);
    if (e.settings.buildings && e.streetShowcase)
      this.collect(e.streetShowcase.signMesh, 1, 0, 4);
    const lamps = e.traffic?.nightLights;
    if (e.traffic?.lamps && e.roads.visible)
      this.collect(e.traffic.lamps, 4, 8, 12);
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
    this.grain.dispose();
    this.cover.dispose();
    this.roomAtlas?.dispose();
  }
}
