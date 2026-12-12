import * as THREE from 'three';
import {
  installCityMaterialLibrary,
  type CityMaterialLibrary,
} from './material-library';

/** Clipped Water Street corridor; authored PBR without frame-end seams. */
export function heritagePavingMaterial(
  base: THREE.MeshStandardMaterial,
  sidewalk: boolean,
  library: CityMaterialLibrary,
) {
  const material = base.clone();
  material.name = sidewalk
    ? 'Water Street brick footway'
    : 'Water Street brick carriageway';
  material.map = null;
  material.normalMap = null;
  material.color.setHex(0xffffff);
  material.onBeforeCompile = (shader) => {
    installCityMaterialLibrary(shader, library);
    shader.vertexShader =
      'attribute vec4 aHeritagePaving; varying vec2 vPavingMetres;\n' +
      shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvPavingMetres=aHeritagePaving.xy;',
    );
    shader.fragmentShader =
      'varying vec2 vPavingMetres;\n' + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      CitySurface pavingSurface=citySurface(5.0,vPavingMetres);
      diffuseColor.rgb=pavingSurface.color;
      // Restore the scale of the individual pavers when the atlas drops
      // to a low mip. Stagger rows in the surveyed street coordinate frame.
      vec2 bricks=vPavingMetres/vec2(.224,.112);
      vec2 footprint=max(fwidth(bricks),vec2(.001));
      bricks.x+=.5*mod(floor(bricks.y),2.0);
      vec2 joint=abs(fract(bricks+.5)-.5);
      vec2 gaps=1.0-smoothstep(vec2(.013,.026)-footprint*.48,vec2(.013,.026)+footprint*.48,joint);
      vec3 id=fract(floor(bricks).xyx*vec3(.1031,.103,.0973));
      id+=dot(id,id.yzx+33.33);
      float variation=fract((id.x+id.y)*id.z);
      float resolved=1.0-smoothstep(.24,.95,max(footprint.x,footprint.y));
      diffuseColor.rgb*=1.0+resolved*(.36*(variation-.5)-.52*max(gaps.x,gaps.y));
      diffuseColor.rgb*=${sidewalk ? 'vec3(1.29,1.42,1.53)' : 'vec3(.90,1.03,1.14)'};`,
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      '#include <roughnessmap_fragment>\nroughnessFactor=pavingSurface.roughness;',
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_maps>',
      'normal=citySurfaceNormal(pavingSurface,-vViewPosition,normal,.65);',
    );
  };
  material.customProgramCacheKey = () => `water-st-city-pbr-v3-${sidewalk}`;
  return material;
}
