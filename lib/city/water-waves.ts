import * as THREE from 'three';
import type { CityEngine } from './engine';
import {
  coalHarbourReflectionShader,
  makeCoalHarbourHorizon,
} from './coal-harbour-reflection';
import {
  floatplaneReflectionShader,
  updateFloatplaneReflection,
} from './floatplane-reflection';

/** The sea keeps its original 80 km extent. Two horizon-sized triangles cross
 * the flight camera's 6–20 cm near plane and lose world-position interpolation
 * precision on Metal. Bound the faces under the playable harbour, then use
 * wider rings offshore. All cells stay in a single static, pickable mesh.
 */
export function makeSeaGeometry() {
  const coast = Array.from({ length: 33 }, (_, i) => (i - 16) * 500);
  const axis = [
    -40000,
    -24000,
    -16000,
    -12000,
    ...coast,
    12000,
    16000,
    24000,
    40000,
  ];
  const segments = axis.length - 1;
  const geometry = new THREE.PlaneGeometry(80000, 80000, segments, segments);
  const positions = geometry.getAttribute('position');
  const uv = geometry.getAttribute('uv');
  for (let row = 0; row <= segments; row++) {
    for (let col = 0; col <= segments; col++) {
      const vertex = row * axis.length + col;
      positions.setXY(vertex, axis[col], -axis[row]);
      uv.setXY(vertex, 0.5 + axis[col] / 80000, 0.5 - axis[row] / 80000);
    }
  }
  return geometry;
}

/** A short wind chop, tiled continuously across the harbour. Hardware mipmaps
 * average opposing slopes at the horizon and when viewing the entire city. */
function makeChopTexture() {
  const size = 64;
  const heights = new Float32Array(size * size);
  const slopes = new Uint8Array(size * size * 2);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (2 * Math.PI * x) / size;
      const v = (2 * Math.PI * y) / size;
      const bend = 1.2 * Math.sin(u - v) + 0.8 * Math.sin(2 * u + v);
      heights[y * size + x] =
        0.6 * Math.sin(3 * u + 7 * v + bend) +
        0.28 * Math.sin(2 * u - 4 * v + bend) +
        0.16 * Math.sin(6 * u + 11 * v - bend);
    }
  }
  const at = (x: number, y: number) =>
    heights[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = 2 * (y * size + x);
      slopes[i] = Math.round(127.5 + 64 * (at(x + 1, y) - at(x - 1, y)));
      slopes[i + 1] = Math.round(127.5 + 64 * (at(x, y + 1) - at(x, y - 1)));
    }
  }
  const chop = new THREE.DataTexture(slopes, size, size, THREE.RGFormat);
  chop.name = 'Harbour wind chop';
  chop.wrapS = chop.wrapT = THREE.RepeatWrapping;
  chop.magFilter = THREE.LinearFilter;
  chop.minFilter = THREE.LinearMipmapLinearFilter;
  chop.generateMipmaps = true;
  chop.needsUpdate = true;
  return chop;
}

// Keep these phases and amplitudes in lockstep with waveHeight used by floating
// hulls. Evaluate the slope analytically instead of sampling displaced heights
// on both axes at every fragment.
const seaPhases = `
  vec3 seaPhases(vec2 p, float t) {
    return vec3(dot(p, vec2(.14, .09)), dot(p, vec2(-.11, .29)), dot(p, vec2(.64, .30)))
         - t * vec3(1.15, 1.65, 2.40);
  }
`;
const waveHeight = `
  float seaWave(vec2 p, float t) {
    return dot(sin(seaPhases(p, t)), vec3(.24, .13, .045));
  }
`;

const surfaceNormals = `
  vec2 seaPoint = vSeaWorld.xz;
  vec3 phases = seaPhases(seaPoint, uWaveTime);
  // Fade each swell when a pixel covers a significant fraction of its period.
  vec3 waveSlope = cos(phases) * vec3(.24, .13, .045)
                 * (1.0 - smoothstep(vec3(.7), vec3(3.0), fwidth(phases)));
  vec2 swell = vec2(dot(waveSlope, vec3(.14, -.11, .64)), dot(waveSlope, vec3(.09, .29, .30)));
  vec2 drift = uWaveTime * vec2(-.023, .017);
  vec2 broadChop = texture2D(uSeaChop, seaPoint * .027 + drift * .35).rg * 2.0 - 1.0;
  vec2 rotated = vec2(.8 * seaPoint.x - .6 * seaPoint.y, .6 * seaPoint.x + .8 * seaPoint.y);
  vec2 fineChop = texture2D(uSeaChop, rotated * .15 - drift + broadChop * .13).rg * 2.0 - 1.0;
  // Rotate the fine tangent slopes back to the world basis.
  vec2 chop = .20 * broadChop + .12 * vec2(dot(fineChop, vec2(.8,.6)), dot(fineChop, vec2(-.6,.8)));
  vec3 seaNormal = normalize(vec3(-swell.x - chop.x, 1.0, -swell.y - chop.y));
  normal = normalize(mat3(viewMatrix) * seaNormal);
`;

// Compatible devices shade the water directly in a Basic material. A single
// mip-filtered wind field and one broad swell carry the wave direction across
// near and far views without evaluating the Standard lighting graph.
const compatibleNormals = `
  vec2 p = vSeaWorld.xz;
  float phase = dot(p, vec2(.14, .09)) - 1.15 * uWaveTime;
  float swell = .24 * cos(phase) * (1.0 - smoothstep(.7, 3.0, fwidth(phase)));
  vec2 wind = texture2D(uSeaChop, p * .074 + uWaveTime * vec2(-.013,.009)).rg * 2.0 - 1.0;
  vec2 slope = swell * vec2(.14,.09) + wind * .22;
  vec3 seaNormal = normalize(vec3(-slope.x, 1.0, -slope.y));
`;

const reflectedSky = `
  // Only a grazing facet shows the bright sky. A ray pointing back into the
  // water sees dark water between crests.
  vec3 toEye = normalize(cameraPosition - vSeaWorld);
  vec3 reflected = reflect(-toEye, seaNormal);
  vec3 seaSky = mix(uSeaHorizon, uSeaZenith, smoothstep(0.0, .55, reflected.y));
  float grazing = 1.0 - clamp(dot(toEye, seaNormal), 0.0, 1.0);
  float fresnel = .022 + .90 * pow(grazing, 5.0);
  float skyVisible = smoothstep(-.055, .105, reflected.y);
  vec2 coast = reflectedCoast(vSeaWorld, reflected);
  seaSky = mix(seaSky, uSeaHorizon * vec3(.14, .23, .23), coast.r);
  seaSky = mix(seaSky, uSeaHorizon * vec3(.27, .32, .36), coast.g);
  if (uSeaMoon.w > 0.001) {
    float glint = pow(max(0.0, dot(reflected, uSeaMoon.xyz)), 68.0);
    seaSky += vec3(0.69, 0.81, 1.0) * glint * uSeaMoon.w * (1.0 - max(coast.r, coast.g));
  }
  seaSky = reflectFloatplane(seaSky, vSeaWorld, reflected);
`;
const compatibleLight = `
  float sunAlignment = clamp(dot(reflected, uSeaSun.xyz), 0.0, 1.0);
  float glitter = exp2(260.0 * (sunAlignment - 1.0));
  vec3 totalDiffuse = diffuseColor.rgb * (.06 + 1.8 * uSeaHorizon);
  vec3 totalSpecular = uSeaSunTint * uSeaSun.w * glitter * 2.7;
`;
const combineWaterLight = `
  outgoingLight = mix(totalDiffuse, seaSky, fresnel * skyVisible) + totalSpecular * (1.0 - .8 * max(coast.r, coast.g));
`;

/** The opening orbit does not own a boat or contact surface. Use the same
 * mipmapped wind field and compatible wave normals without those dependencies. */
export function openingSea(material: THREE.MeshBasicMaterial) {
  const time = { value: 0 },
    chop = { value: makeChopTexture() };
  material.customProgramCacheKey = () => 'atlas-opening-chop';
  material.onBeforeCompile = (s) => {
    s.uniforms.uSeaChop = chop;
    s.uniforms.uWaveTime = time;
    s.vertexShader =
      'varying vec3 vSeaWorld;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
      vSeaWorld=(modelMatrix*vec4(position,1.)).xyz;`,
      );
    s.fragmentShader =
      'varying vec3 vSeaWorld; uniform sampler2D uSeaChop; uniform float uWaveTime;\n' +
      s.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
      ${compatibleNormals}
      vec3 eye=normalize(cameraPosition-vSeaWorld);
      float grazing=1.-clamp(dot(eye,seaNormal),0.,1.);
      float reflected=pow(grazing,4.)*smoothstep(-.06,.09,reflect(-eye,seaNormal).y);
      vec3 sky=diffuseColor.rgb*vec3(5.5,2.65,2.2)+vec3(.02);
      outgoingLight=mix(outgoingLight*(1.+slope.y*.7),sky,reflected);
      #include <opaque_fragment>`,
      );
  };
  return { time, dispose: () => chop.value.dispose() };
}

/** Only sailing needs displaced vertices. All views sample the same world-space
 * surface material, in the existing water draw with no reflection render pass. */
export function addSailingWaves(e: CityEngine) {
  const centre = { value: new THREE.Vector2() },
    active = { value: 0 },
    time = { value: 0 },
    planePose = { value: new THREE.Vector4(0, 0, 0, -1) },
    sun = { value: new THREE.Vector4() },
    chop = { value: makeChopTexture() },
    coastline = { value: makeCoalHarbourHorizon() };
  e.extraTextures.add(chop.value);
  e.extraTextures.add(coastline.value);
  const previous = e.water.material as THREE.MeshStandardMaterial;
  const compatible = e.compatibleGraphics;
  const sea = compatible
    ? new THREE.MeshBasicMaterial({ color: previous.color })
    : previous;
  if (compatible) {
    e.water.material = sea;
    previous.dispose();
  }
  const material = sea.clone();
  const decorate = (mat: THREE.Material, patch: boolean) => {
    mat.onBeforeCompile = (s) => {
      s.uniforms.uSeaMoon = e.skyEffects?.moonWaterLight ?? {
        value: new THREE.Vector4(0, -1, 0, 0),
      };
      if (compatible) {
        s.uniforms.uSeaSun = sun;
        s.uniforms.uSeaSunTint = { value: e.sun.color };
      }
      s.uniforms.uWaveCentre = centre;
      s.uniforms.uWaveActive = active;
      s.uniforms.uWaveTime = time;
      s.uniforms.uFloatplanePose = planePose;
      s.uniforms.uSeaChop = chop;
      s.uniforms.uCoalHarbourHorizon = coastline;
      s.uniforms.uSeaHorizon = e.uniforms.skyHorizon;
      s.uniforms.uSeaZenith = e.uniforms.skyZenith;
      const declarations = `
        uniform vec2 uWaveCentre;
        uniform float uWaveActive, uWaveTime;
        varying vec3 vSeaWorld;
      `;
      s.vertexShader =
        declarations + (patch ? seaPhases + waveHeight : '') + s.vertexShader;
      s.vertexShader = s.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>\nvSeaWorld=(modelMatrix*vec4(position,1.)).xyz;${patch ? 'float f=1.-smoothstep(65.,88.,distance(vSeaWorld.xz,uWaveCentre));transformed.y+=seaWave(vSeaWorld.xz,uWaveTime)*f; vSeaWorld.y+=(transformed.y-position.y);' : ''}`,
      );
      s.fragmentShader =
        declarations +
        `
        uniform vec4 uSeaMoon;
        uniform sampler2D uSeaChop;
        uniform vec3 uSeaHorizon, uSeaZenith;
      ` +
        (compatible
          ? 'uniform vec4 uSeaSun; uniform vec3 uSeaSunTint;\n'
          : seaPhases) +
        coalHarbourReflectionShader +
        floatplaneReflectionShader +
        s.fragmentShader;
      s.fragmentShader = s.fragmentShader.replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>\n${patch ? 'if(distance(vSeaWorld.xz,uWaveCentre)>88.)discard;' : 'if(uWaveActive>.5&&distance(vSeaWorld.xz,uWaveCentre)<=88.)discard;'}`,
      );
      if (!compatible) {
        s.fragmentShader = s.fragmentShader.replace(
          '#include <normal_fragment_maps>',
          '#include <normal_fragment_maps>\n' + surfaceNormals,
        );
      }
      const waterLight = compatible
        ? compatibleNormals + reflectedSky + compatibleLight
        : reflectedSky;
      s.fragmentShader = s.fragmentShader.replace(
        '#include <opaque_fragment>',
        waterLight + combineWaterLight + '\n#include <opaque_fragment>',
      );
    };
    mat.customProgramCacheKey = () =>
      `harbour-${patch ? 'wave-patch' : 'sea'}-${compatible ? 'compatible' : 'lit'}-3`;
    mat.needsUpdate = true;
  };
  decorate(sea, false);
  decorate(material, true);
  const geometry = new THREE.PlaneGeometry(180, 180, 72, 72).rotateX(
    -Math.PI / 2,
  );
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'Sailing wave patch';
  mesh.position.y = 0.1;
  mesh.visible = false;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  e.scene.add(mesh);
  return {
    patch: mesh,
    update(world = e) {
      const boat = world.navigation?.boat,
        on =
          world.navigation?.mode === 'boat' && boat?.state.surfaceId === 'sea';
      updateFloatplaneReflection(
        planePose.value,
        world.flight?.state,
        world.waterWorld,
      );
      if (compatible) {
        const direction = e.sky.material.uniforms.sunPosition.value;
        const inverseLength = 1 / Math.max(1, direction.length());
        sun.value.set(
          direction.x * inverseLength,
          direction.y * inverseLength,
          direction.z * inverseLength,
          direction.y > 0 ? e.sun.intensity : 0,
        );
      }
      active.value = on ? 1 : 0;
      mesh.visible = Boolean(on);
      // Shared simulation time keeps bow/stern response locked to visible crests.
      time.value = on ? boat!.time : e.uniforms.time.value;
      if (on) {
        centre.value.set(boat!.state.x, boat!.state.z);
        mesh.position.set(boat!.state.x, 0.1, boat!.state.z);
      }
    },
  };
}
