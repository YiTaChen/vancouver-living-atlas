import * as THREE from 'three';
import type { CityEngine } from './engine';
import { treeRandom } from './assets/tree-structure';

/** Bake two original branch silhouettes into one linear RGBA8 texture.
 * RG = broadleaf coverage and premultiplied light, BA = evergreen.
 * The paired channels let mip filtering preserve a dark, thin branch
 * without the pale fringe of a colour atlas on a white background. */
function growthTile() {
  const size = 128;
  const bytes = new Uint8Array(size * size * 4);
  const r = treeRandom(3857);
  type XY = [number, number];
  for (const channel of [0, 2]) {
    // Taper a stroke from radius a to b. The shaft, vein and each half of
    // a leaf blade use the same subpixel edge filter.
    function stroke(from: XY, to: XY, a: number, b: number, light: number) {
      const [x, y] = from,
        dx = to[0] - x,
        dy = to[1] - y;
      const d = 1 / Math.max(0.0001, dx * dx + dy * dy);
      const extent = Math.max(a, b) + 0.6;
      const startX = Math.max(1, Math.floor(Math.min(x, to[0]) - extent));
      const startY = Math.max(1, Math.floor(Math.min(y, to[1]) - extent));
      const endX = Math.min(size - 2, Math.max(x, to[0]) + extent);
      const endY = Math.min(size - 2, Math.max(y, to[1]) + extent);
      for (let j = startY; j <= endY; j++)
        for (let i = startX; i <= endX; i++) {
          const u = i - x,
            v = j - y,
            t = Math.min(1, Math.max(0, (u * dx + v * dy) * d));
          const coverage = Math.min(
            1,
            0.55 +
              a +
              (b - a) * t -
              Math.sqrt((u - t * dx) ** 2 + (v - t * dy) ** 2),
          );
          if (coverage <= 0) continue;
          const p = (j * size + i) * 4 + channel;
          const tone =
            light * (0.81 + 0.17 * t + (v * dx - u * dy > 0 ? 0.07 : -0.07));
          bytes[p] = Math.round(bytes[p] * (1 - coverage) + 255 * coverage);
          bytes[p + 1] = Math.round(
            bytes[p + 1] * (1 - coverage) + Math.min(1, tone) * 255 * coverage,
          );
        }
    }
    const centre: XY = [64, 2];
    if (!channel) {
      stroke(centre, [60, 106], 1.96, 0.39, 0.14);
      // An ascending stem, alternating laterals and compound terminal sprays.
      for (let i = 0; i < 11; i++) {
        const sign = i % 2 ? -1 : 1;
        const t = i / 11;
        const base: XY = [64 - 3 * t, 13 + t * 80];
        const end: XY = [
          62 + sign * (38 + 6 * r()) * (1 - 0.76 * t * t),
          41 + 62 * t + r() * 9,
        ];
        stroke(base, end, 1.14, 0.34, 0.21);
        for (let j = 0; j < 5; j++) {
          const along = 0.27 + j * 0.18;
          const root: XY = [
            base[0] + (end[0] - base[0]) * along,
            base[1] + (end[1] - base[1]) * along,
          ];
          const bud: XY = [
            root[0] + sign * (r() * 12 - 1),
            root[1] + (j % 2 ? -1 : 1) * (5 + r() * 8),
          ];
          stroke(root, bud, 0.73, 0.28, 0.25);
          const exposure = 0.32 + 0.41 * r() + 0.12 * t;
          for (let k = 0; k < 11; k++) {
            const angle = k * 2.39996 + r() * 0.7;
            const dx = Math.cos(angle),
              dy = Math.sin(angle),
              length = 5.1 + r() * 6.43;
            const p: XY = [
              bud[0] + dx * length * 0.51,
              bud[1] + dy * length * 0.51,
            ];
            const q: XY = [bud[0] + dx * length, bud[1] + dy * length];
            const width = 1.0 + r() * 1.33;
            const light = exposure * (0.67 + r() * 0.68);
            stroke(bud, p, 0.19, width, light * 0.85);
            stroke(p, q, width, 0.13, light);
            stroke(bud, q, 0.3, 0.12, light * 1.08);
          }
        }
      }
    } else {
      // Cedar-like flat sprays with an irregular taper towards the light.
      stroke(centre, [62, 124], 2.32, 0.31, 0.15);
      for (let i = 0; i < 27; i++) {
        const s = i % 2 ? 1 : -1,
          t = i / 27;
        const start: XY = [64 - t * 2, 4 + t * 109];
        const length = (40 + 10 * r()) * (1 - t * 0.81);
        const dy = (r() * 0.56 + 0.26) * length;
        const end: XY = [start[0] + s * length, start[1] + dy];
        const tone = 0.3 + 0.38 * r() + 0.16 * t;
        stroke(start, end, 1.49, 0.41, tone * 0.57);
        for (let j = 0; j < 20; j++) {
          const a = j / 21;
          const base: XY = [start[0] + s * length * a, start[1] + dy * a];
          const tip: XY = [
            base[0] + s * (3 + 9 * r()),
            base[1] + (j % 2 ? -1 : 1) * (3 + r() * 10),
          ];
          stroke(base, tip, 1.21 + r(), 0.37, tone * (0.62 + r() * 0.88));
          stroke(base, [tip[0] + s * 2, tip[1] + 3], 1.2, 0.12, tone * 1.15);
        }
      }
    }
  }
  const tile = new THREE.DataTexture(bytes, size, size);
  tile.name = 'Maple and cedar sprays';
  tile.wrapS = tile.wrapT = THREE.RepeatWrapping;
  tile.anisotropy = 2;
  tile.generateMipmaps = true;
  tile.minFilter = THREE.LinearMipmapLinearFilter;
  tile.magFilter = THREE.LinearFilter;
  tile.needsUpdate = true;
  return tile;
}

// Use the same subpixel coverage in the colour and sunlight passes. At long
// range preserve the branch outline instead of filling in the entire card.
const crownSample = `
  vec4 sprig = texture2D(uGrowth,clamp(vGrowth.xy,.003,.997));
  vec2 leaf = mix(sprig.rg,sprig.ba,vGrowth.z);
  float footprint = max(fwidth(vGrowth.x),fwidth(vGrowth.y));
  float mip = smoothstep(0.013,0.22,footprint);
  float woody = 1.0-step(-.5,vGrowth.x);
  vec2 edge = abs(vGrowth.xy-.5);
  float rim = smoothstep(.31,.5,max(edge.x,edge.y));
  float coverage = leaf.x - rim*.46*smoothstep(.09,.48,footprint);
  if (woody<.5 && coverage < mix(.45,.209,mip)) discard;
`;

const crownLighting = `
  vec2 flecks = texture2D(uGrowth, vLeafField).ga;
  float fleck = dot(flecks,vec2(.57,.43));
  float luma = clamp(leaf.y/max(.06,leaf.x),.0,1.);
  float exposed = vGrowth.w;
  luma=clamp(.47+(luma-.47)*1.20+(fleck-.17)*.89,.04,1.);

  vec3 lift = mix(vec3(.43,.56,.66),vec3(1.41,1.29,1.19),luma);
  lift *= mix(.38,1.27,exposed);
  diffuseColor.rgb *= lift*mix(vec3(.84,.83,.91),vec3(.71,.74,.78),vGrowth.z);
  diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.064,.044,.032),woody);
  // Each spray receives skylight from its position in the crown, on both
  // faces. The weaker card normal preserves the curvature of each cluster.
  vec3 sky = normalize(mat3(viewMatrix)*vTreeNormal);
  normal = normalize(sky + normal*.31 + vec3(.44,.53,.17)*(luma-.45)+vec3(.20,-.31,.15)*(flecks.x-flecks.y));
  float up = inverseTransformDirection(normal,viewMatrix).y;
  float frost = uTreeSnow * smoothstep(.14,.97,up*.42+.54*exposed+(luma-.43)*1.84)*(1.-woody);
  diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.67,.75,.83),frost*.68);
  roughnessFactor = mix(.94,.54,uTreeWet*(1.-frost)*luma);
  totalEmissiveRadiance += diffuseColor.rgb*(.045+.11*luma)*(1.-uTreeNight)*(1.-woody);
`;

export function createTreeSurfaces(
  city: Pick<CityEngine, 'extraTextures' | 'weather' | 'uniforms'>,
) {
  const tile = growthTile();
  city.extraTextures.add(tile);
  const crown = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.91,
    side: THREE.DoubleSide,
  });
  const depth = new THREE.MeshDepthMaterial({
    side: THREE.DoubleSide,
    depthPacking: THREE.RGBADepthPacking,
  });
  const trunk = new THREE.MeshStandardMaterial({
    color: 0x736450,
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
    material.customProgramCacheKey = () => 'atlas-tree-v2-' + key;
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uGrowth = { value: tile };
      shader.uniforms.uTreeWet = wetness;
      shader.uniforms.uTreeSnow = snow;
      shader.uniforms.uTreeNight = city.uniforms.night;
      const varying =
        'varying vec4 vGrowth;\n' +
        (bark ? '' : 'varying vec3 vTreeNormal; varying vec2 vLeafField;\n');
      shader.vertexShader =
        varying +
        (bark ? '' : 'attribute float aTreeMargin;\nattribute vec2 aSprig;\n') +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
        // Diversify proportions along a row, using the same scale on the
        // leader, branch attachments and foliage, independent of LOD.
        float treeSeed = .5;
        float treeHeight = 10.;
        #ifdef USE_INSTANCING
          treeSeed=fract(dot(instanceMatrix[3].xz,vec2(.1783,.5723)));
          treeHeight=length(instanceMatrix[1].xyz);
          transformed.xz*=mix(.8,1.,treeSeed);
          transformed.y+=.15*(treeSeed-.55)*sin(3.14159265*position.y)*smoothstep(.18,.54,position.y);
          transformed.y+=.16*(treeSeed-.5)*position.x*smoothstep(.3,.56,position.y)*(1.-smoothstep(.8,.98,position.y));
          transformed.xz+=vec2(.65-treeSeed,.45-treeSeed)*.025*smoothstep(.3,.73,position.y);
          transformed.xz*=min(1.,.285/max(.00001,length(transformed.xz)));
        #endif
        ${
          bark
            ? 'vGrowth=vec4(uv*vec2(1.,treeHeight*.21),position.y,treeSeed);'
            : `
          vLeafField=vec2(position.x+position.z*.69,position.y-position.z*.58)*10.+treeSeed;
          vTreeNormal=vec3(position.x, (position.y-.59)*.83+.051, position.z);
          #ifdef USE_INSTANCING
            vTreeNormal = mat3(instanceMatrix)*vTreeNormal;
          #endif
          float outer=clamp(length(position.xz)*4.68,.0,1.);
          float upper=smoothstep(.35,.95,position.y);
          vGrowth=vec4(aSprig,aTreeMargin,.12+.47*outer+.41*upper);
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
            crownSample,
          );
      } else {
        const lighting = bark
          ? `
          vec2 barkUV=vGrowth.xy*vec2(1.31,.56)+vGrowth.w;
          float crevice=texture2D(uGrowth,barkUV).g;
          vec2 grain=texture2D(uGrowth,barkUV*vec2(2.1,1.48)+.03*crevice).ga;
          float foot=smoothstep(-.012,.09,vGrowth.z);
          diffuseColor.rgb *= (.52+.48*foot)*(.58+crevice*.88+dot(grain,vec2(.38,.22)));
          diffuseColor.rgb *= mix(vec3(.71,.68,.69),vec3(1.09,1.11,1.17),vGrowth.w);
          normal=normalize(normal+vec3(.12,.01,.09)*(grain.x-grain.y));
          roughnessFactor -= uTreeWet * .24;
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
  return { crown, depth, trunk, growth: tile };
}
