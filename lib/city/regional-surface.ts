import type * as THREE from 'three';
import type { CityEngine } from './engine';

// Keep the existing 100 m terrain and live weather receiver. Imperfections
// in the rock, dark gullies and the tree line live in world metres, so the
// detail stays put as the camera crosses the inlet or gains altitude.
const regionalLight = `
  vec3 rangeWorld = cameraPosition - (vec4(vViewPosition,0.) * viewMatrix).xyz;
  vec3 rangeNormal = inverseTransformDirection(normal,viewMatrix);
  vec2 rangePoint = rangeWorld.xz;
  float elevation = rangeWorld.y;
  float north = smoothstep(3650.,5500.,-rangePoint.y);
  float upland = smoothstep(115.,365.,elevation)*north;
  vec2 valleys = texture2D(uRangeGrain,rangePoint/4950.).rg;
  vec2 scree = texture2D(uRangeGrain,rangePoint*vec2(.0015,.00064)+.13*valleys.gr).rg;
  vec2 canopy = texture2D(uRangeGrain,mat2(.0031,.0017,-.0012,.0025)*rangePoint+.31*scree.gr+.48*valleys.rg).rg;
  vec2 knolls = texture2D(uRangeGrain,mat2(.0067,-.0039,.0031,.0069)*rangePoint+.53*canopy.gr+.27*scree.gr).rg;
  float furrow = (.5-scree.x)*.78+(.5-canopy.y)*.72+(.5-knolls.g)*.42;
  float ridge = valleys.x*.31+scree.y*.37+canopy.r*.32;
  float granite = smoothstep(.05,.32,1.-rangeNormal.y+.19*furrow);
  // Sunlit, exposed sides shed snow more readily. Retain high patches in
  // shaded cirques even after temporary snow on the shore has melted away.
  float wind = .65*rangeNormal.z + .35*rangeNormal.x;
  float ice = smoothstep(890.,1100.,elevation-(ridge-.5)*290.+furrow*461.-wind*152.);
  float powder = clamp((material.diffuseColor.b-vColor.b)/max(.15,.89-vColor.b),0.,1.);
  float cover = max(ice, powder*(.83+.17*ridge));
  cover *= 1.-.90*granite*smoothstep(.31,.62,ridge);
  vec3 forest = mix(vec3(.016,.043,.045),vec3(.077,.125,.086),ridge);
  forest *= .65+.74*canopy.r;
  vec3 stone = mix(vec3(.105,.128,.148),vec3(.42,.38,.33),ridge);
  vec3 mountain = mix(forest,stone,max(.65*granite,smoothstep(730.,1100.,elevation+furrow*250.)));
  vec3 snowcap = mix(vec3(.43,.55,.68),vec3(.88,.91,.97),ridge);
  mountain = mix(mountain,snowcap,cover);
  mountain *= .93-.63*furrow+.28*(knolls.g-.5);
  mountain *= .60+smoothstep(.34,.68,valleys.y*.50+ridge*.50)*.72;

  // The coast outside the playable map has no building footprints. Suggest
  // the changing scale of built-up blocks, terraces and vegetation here as
  // colour only. A screen-space footprint filters these marks in wide shots.
  vec2 block = (rangePoint + (valleys.rg-.5)*170.)/vec2(176.,103.);
  vec2 houseID = floor(block*vec2(9.,3.));
  vec2 parcel=textureLod(uRangeGrain,mat2(.129,.36,-.458,.16)*houseID,0.).rg;
  float houseNoise=parcel.r;
  vec2 lot=abs(fract(block*vec2(9.,3.))-.5+.27*(parcel.gr-.5));
  vec2 cell = abs(fract(block+.5)-.5);
  vec2 aa = clamp(fwidth(block),vec2(.001),vec2(.20));
  vec2 grid = smoothstep(vec2(.035)-aa,vec2(.035)+aa,cell);
  float road = 1.-grid.x*grid.y;
  float neighbourhood = smoothstep(.31,.52,valleys.g+.25*(scree.x-.5));
  float developed = neighbourhood*(1.-smoothstep(118.,420.,elevation))*(1.-granite);
  vec2 hAA=min(vec2(.38),aa*vec2(9.,3.));
  vec2 walls=1.-smoothstep(vec2(.30)-hAA,vec2(.30)+hAA,lot);

  float roofDetail = 1.-smoothstep(.025,.105,max(aa.x,aa.y));
  float raw = walls.x*walls.y*houseNoise*smoothstep(.24,.64,parcel.g);
  float rooftops = mix(.12,raw,roofDetail)*smoothstep(.20,.63,canopy.g+.4*(scree.x-.5))*1.12;
  vec3 lots = mix(vec3(.048,.083,.067)*(.31+.81*knolls.r+.5*canopy.r),vec3(.47,.42,.38),rooftops);
  vec3 lowland = mix(forest*vec3(1.4,1.3,1.),mix(lots,vec3(.098,.103,.108),road*.54),developed);
  lowland = mix(lowland,vec3(.74,.81,.87),powder*(.19+.22*developed)*(.65+.9*knolls.r));
  vec3 surface = mix(lowland,mountain,upland);
  material.diffuseContribution=surface;
  material.diffuseColor=surface;
  vec2 lampFootprint = 1.-smoothstep(vec2(.008),vec2(.013)+aa,cell);
  float light = lampFootprint.x*lampFootprint.y*smoothstep(.35,.81,canopy.x);
  light+=roofDetail*raw*smoothstep(.68,.97,houseNoise);
  float evening = uRangeNight*developed*light*(1.-smoothstep(.115,.20,max(aa.x,aa.y)));
  vec3 lamps=mix(vec3(1.,.41,.19),vec3(.91,.95,1.),knolls.r*knolls.r);
  totalEmissiveRadiance += lamps*evening*(.52+1.48*canopy.r);
`;

// Keep the marine layer near the water. High peaks see cleaner air even
// with the camera at sea level. Full fog and storms still hide the range.
// Blend in linear light here, before the output colour transform.
const aerialPerspective = `
  #if defined(USE_FOG) && defined(FOG_EXP2)
    float distanceM=length(vViewPosition);
    float altitude=smoothstep(100.,1170.,elevation);
    float storm=smoothstep(.00012,.00040,fogDensity);
    float thinning=mix(.72,.36,altitude)*(1.-storm)+storm;
    float extinction=distanceM*fogDensity*thinning;
    float haze=1.-exp(-extinction*(.78+.32*extinction));
    vec3 air=mix(uRangeZenith,uRangeHorizon,.37-.21*altitude);
    air = mix(air,uRangeHorizon,smoothstep(.35,2.0,extinction));
    outgoingLight=mix(outgoingLight,air,haze);
  #endif
`;

export function installRegionalSurface(
  material: THREE.MeshStandardMaterial,
  city: CityEngine,
) {
  const bank = city.sky?.material.uniforms.atlasCloudBank;
  if (!bank) return;
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'attribute vec3 aRegionalCoast;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
       transformed.xz+=aRegionalCoast.xz;
       transformed.y=mix(transformed.y,.75,aRegionalCoast.y);`,
      );
    shader.uniforms.uRangeGrain = bank;
    shader.uniforms.uRangeHorizon = city.uniforms.skyHorizon;
    shader.uniforms.uRangeZenith = city.uniforms.skyZenith;
    shader.uniforms.uRangeNight = city.uniforms.night;
    shader.fragmentShader =
      'uniform sampler2D uRangeGrain; uniform vec3 uRangeHorizon, uRangeZenith; uniform float uRangeNight;\n' +
      shader.fragmentShader
        .replace(
          '#include <lights_physical_fragment>',
          '#include <lights_physical_fragment>\n' + regionalLight,
        )
        .replace(
          '#include <opaque_fragment>',
          aerialPerspective + '\n#include <opaque_fragment>',
        )
        .replace(
          '#include <fog_fragment>',
          '#ifndef FOG_EXP2\n#include <fog_fragment>\n#endif',
        );
  };
  material.customProgramCacheKey = () => 'atlas-regional-surface-r1';
}
