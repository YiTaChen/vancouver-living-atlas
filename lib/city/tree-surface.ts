import * as THREE from 'three';
import type { CityEngine } from './engine';

/** One seamless, linear 64 KiB tile shared by all tree batches. The red
 * channel stores clump depth, green stores overlapping leaf shapes and BA
 * stores their slopes. Mip filtering naturally closes gaps at city scale. */
function growthTile() {
  const size = 128;
  const bytes = new Uint8Array(size * size * 4);
  let seed = 3857;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < bytes.length; i += 4) bytes[i + 2] = bytes[i + 3] = 128;
  const scatter = (count: number, radius: number, channel: number) => {
    for (let n = 0; n < count; n++) {
      const x = random() * size,
        y = random() * size,
        a = random() * Math.PI,
        c = Math.cos(a),
        s = Math.sin(a),
        r = radius * (0.7 + random() * 0.6),
        w = r * (channel ? 0.48 : 0.78);
      for (let j = Math.floor(y - r); j <= y + r; j++) {
        for (let i = Math.floor(x - r); i <= x + r; i++) {
          const u = (i - x) * c + (j - y) * s,
            v = (j - y) * c - (i - x) * s,
            depth = 1 - (u / r) ** 2 - (v / w) ** 2;
          if (depth <= 0) continue;
          const p = ((j & (size - 1)) * size + (i & (size - 1))) * 4;
          const value = (channel ? 0.36 + depth * 0.64 : depth) * 255;
          if (value <= bytes[p + channel]) continue;
          bytes[p + channel] = value;
          if (channel) {
            bytes[p + 2] = 128 + 124 * ((u / r) * c - (v / w) * s);
            bytes[p + 3] = 128 + 124 * ((u / r) * s + (v / w) * c);
          }
        }
      }
    }
  };
  scatter(100, 10, 0);
  scatter(1650, 2.75, 1);
  const tile = new THREE.DataTexture(bytes, size, size);
  tile.name = 'Foliage density and slope';
  tile.wrapS = tile.wrapT = THREE.RepeatWrapping;
  tile.generateMipmaps = true;
  tile.minFilter = THREE.LinearMipmapLinearFilter;
  tile.magFilter = THREE.LinearFilter;
  tile.needsUpdate = true;
  return tile;
}

const crownSample = `
  // Triplanar projections keep leaves compact on steep and sloping faces.
  vec3 treeN = normalize(vTreeNormal);
  vec3 weights = treeN * treeN;
  vec4 sprigX = texture2D(uGrowth, vGrowth.zy*0.43);
  vec4 sprigY = texture2D(uGrowth, vGrowth.xz*0.57);
  vec4 sprigZ = texture2D(uGrowth, vGrowth.xy*0.48);
  vec4 sprig = sprigX*weights.x + sprigY*weights.y + sprigZ*weights.z;
  float density = dot(sprig.rg,vec2(0.41,0.59));
`;

const crownLighting = `
  float rim = 1.0 - abs(dot(normal,normalize(vViewPosition)));
  float nearTree = 1.0-smoothstep(55.0,185.0,length(vViewPosition));
  float fringe = max(smoothstep(0.32,1.0,rim),smoothstep(0.68,1.0,vGrowth.w));
  if (density < (0.205+fringe*0.38)*nearTree) discard;
  vec3 slope = vec3(sprig.b-0.5,sprig.a-0.5,sprig.g-0.5);
  normal = normalize(normal + mat3(viewMatrix) * slope * 1.14);
  float up = inverseTransformDirection(normal,viewMatrix).y;
  float tip = smoothstep(0.25,0.82,density);
  diffuseColor.rgb *= mix(vec3(0.49,0.59,0.66),vec3(1.68,1.50,1.27),tip);
  float frost = uTreeSnow * smoothstep(0.25,1.15,up + (density-0.54)*2.5);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.68,0.76,0.83), frost*0.76);
  roughnessFactor = mix(0.91,0.48,uTreeWet*(1.0-frost)*tip);
  // Diffuse transmission through backlit leaves, fading with daylight.
  totalEmissiveRadiance += diffuseColor.rgb * (0.035+0.095*rim)*(1.0-uTreeNight);
`;

export function createTreeSurfaces(
  city: Pick<CityEngine, 'extraTextures' | 'weather' | 'uniforms'>,
) {
  const tile = growthTile();
  city.extraTextures.add(tile);
  const crown = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.91,
  });
  const depth = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
  });
  const trunk = new THREE.MeshStandardMaterial({
    color: 0x806e5a,
    roughness: 1,
  });
  const wetness = {
    get value() {
      return city.weather?.wetness ?? 0;
    },
  };
  const snow = {
    get value() {
      return city.weather?.snowCover ?? 0;
    },
  };

  for (const material of [crown, depth, trunk]) {
    const bark = material === trunk;
    const key = bark ? 'bark' : material === depth ? 'depth' : 'crown';
    material.customProgramCacheKey = () => 'atlas-tree-v1-' + key;
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uGrowth = { value: tile };
      shader.uniforms.uTreeWet = wetness;
      shader.uniforms.uTreeSnow = snow;
      shader.uniforms.uTreeNight = city.uniforms.night;
      const varying =
        'varying vec4 vGrowth;\n' + (bark ? '' : 'varying vec3 vTreeNormal;\n');
      shader.vertexShader =
        varying +
        (bark ? '' : 'attribute float aTreeMargin;\n') +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
        ${
          bark
            ? 'vGrowth=vec4(uv,position.y,0.0);'
            : `
          vec4 growthPosition = vec4(position,1.0);
          vTreeNormal = normal;
          #ifdef USE_INSTANCING
            growthPosition = instanceMatrix * growthPosition;
            vTreeNormal = mat3(instanceMatrix)*normal;
          #endif
          vGrowth=vec4((modelMatrix*growthPosition).xyz,aTreeMargin);
        `
        }`,
        );
      const declarations =
        varying +
        `uniform sampler2D uGrowth;
        uniform float uTreeWet;
        uniform float uTreeSnow;
        uniform float uTreeNight;
      `;
      if (material === depth) {
        shader.fragmentShader =
          declarations +
          shader.fragmentShader.replace(
            '#include <alphatest_fragment>',
            crownSample + 'if(density<0.35) discard;',
          );
      } else {
        const lighting = bark
          ? `
          vec2 grain=texture2D(uGrowth,vGrowth.xy*vec2(3.0,1.75)).rg;
          diffuseColor.rgb *= 0.58 + dot(grain,vec2(0.60,0.29));
          roughnessFactor -= uTreeWet * 0.24;
        `
          : crownSample + crownLighting;
        shader.fragmentShader =
          declarations +
          shader.fragmentShader.replace(
            '#include <lights_physical_fragment>',
            lighting + '\n#include <lights_physical_fragment>',
          );
      }
    };
  }
  return { crown, depth, trunk };
}
