import * as T from 'three';

type Surface = 'outdoor' | 'road' | 'forest' | 'map' | 'terrain';
type Shader = Parameters<T.Material['onBeforeCompile']>[0];

// A periodic, mipmapped value field in world metres. One small shared texture
// keeps roof flecks, wind-scoured patches and powder grain stable during travel.
function powder() {
  const size = 128;
  const bytes = new Uint8Array(size * size);
  let seed = 21836;
  for (let i = 0; i < bytes.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    bytes[i] = seed >>> 24;
  }
  const texture = new T.DataTexture(bytes, size, size, T.RedFormat);
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.magFilter = T.LinearFilter;
  texture.minFilter = T.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

const header = /* glsl */ `
varying vec3 snowRelative;
uniform sampler2D snowPowder;
uniform vec4 streetBounds;
uniform sampler2D streetGlow;
uniform float snowTree;
vec3 seasonalLight(vec3 base) {
  if(streetBounds.w<=0.)return vec3(0.);
  vec3 world=snowRelative+cameraPosition;
  vec2 offset=(world.xz-streetBounds.xy)*streetBounds.z;
  float radius=distance(offset,vec2(.5));
  if(radius>=.48)return vec3(0.);
  vec4 light=texture2D(streetGlow, offset);
  float height=world.y-(light.a*127.5-6.);
  float falloff=1.-smoothstep(1.65,8.,abs(height-1.5));
  return (1.-.935*snowTree)*(.028+sqrt(max(base,vec3(0.)))*.37)*light.rgb*streetBounds.w*
    falloff*(1.-smoothstep(.28,.48,radius));
}
uniform float snowDepth;
uniform float snowNight;
uniform float snowRoad;
uniform float snowTerrain;
float snowCoat(inout vec3 albedo, vec3 lightTint) {
  if (snowDepth <= 0.) return 0.;
  // Face orientation after instancing, batching and deformation. Baked city
  // geometry has no normals. Derivatives also exclude the underside of decks.
  vec3 face = cross(dFdx(snowRelative), dFdy(snowRelative));
  float up = face.y * inversesqrt(max(dot(face,face), 1.e-24));
  vec3 world = cameraPosition + snowRelative;
  vec2 p = world.xz + world.y * vec2(.24,-.13);
  // Keep vegetation and the lower forested foothills legible on the map.
  // A wider field on the mountains avoids averaging all the snow to white.
  float foothill = snowTerrain * (1.-smoothstep(180.,1100.,world.y));
  p *= mix(1.,.022,snowTerrain);
  float drift = texture2D(snowPowder,p / vec2(444.,212.)).r;
  float tuft = texture2D(snowPowder,(p.yx + p*.35)/62.).r;
  float grain = texture2D(snowPowder,p/3.7).r;
  float patchiness = drift*.49 + tuft*.33 + grain*.18 - .5;
  float slope = mix(.56,.29,snowTree) - .26*snowDepth - patchiness*.39;
  float catchment = smoothstep(slope, slope+.4, up);
  float aerial = smoothstep(90.,1350.,cameraPosition.y);
  float cleared = snowRoad*(.27+.13*aerial) + foothill*.26;
  float depth = snowDepth + patchiness*(.94 + snowRoad*.74) - cleared;
  float cover = catchment * smoothstep(-.07,.76,depth)
    * min(snowDepth*5.,1.) * (.93-.19*snowRoad-.10*snowTree)
    * (1. - .28*foothill - .27*aerial*snowTree);
  // Winter leaves retain their deep greens under a cool, desaturated glaze.
  vec3 green = mix(albedo,vec3(.06,.115,.14) * lightTint,.39);
  albedo = mix(albedo,green,snowDepth * snowTree);
  vec3 ice = mix(vec3(.51,.65,.79),vec3(.86,.92,.99),
    clamp(.53 + patchiness*.76 + .15*(grain-.5) - cleared,0.,1.));
  ice *= vec3(.95,.98,1.) - vec3(.22,.18,.13) * aerial * (snowRoad+snowTree+foothill);
  albedo = mix(albedo,ice * lightTint,cover);
  return cover;
}
`;

/** Owned by one engine. Only outdoor roots are enrolled, including their
 * streamed children. Changing weather never walks the city or recompiles. */
export class SnowCover {
  readonly depth = { value: 0 };
  readonly night = { value: 0 };
  readonly streetLight = {
    map: { value: null as T.Texture | null },
    bounds: { value: new T.Vector4(0, 0, 0, 0) },
  };
  private field = { value: powder() };
  private materials = new WeakSet<T.Material>();
  private watched = new WeakSet<T.Object3D>();

  watch(root: T.Object3D, kind: Surface = 'outdoor') {
    if (
      this.watched.has(root) ||
      root.userData.sheltered ||
      root.name.startsWith('Public interior / ') ||
      root.userData.waterId
    )
      return;
    this.watched.add(root);
    if (root instanceof T.Mesh) {
      const profile =
        root.userData.asphaltSurface ||
        root.name === 'asphalt' ||
        root.name === 'brick-asphalt'
          ? 'road'
          : kind;
      for (const m of Array.isArray(root.material)
        ? root.material
        : [root.material])
        this.coat(m, profile);
    }
    if (root instanceof T.Group || root instanceof T.LOD) {
      // Weak tracking avoids retaining evicted districts or unloaded models.
      root.addEventListener('childadded', ({ child }) =>
        this.watch(child, kind),
      );
    }
    for (const child of root.children) this.watch(child, kind);
  }

  coat(material: T.Material, kind: Surface = 'outdoor') {
    if (
      this.materials.has(material) ||
      material.transparent ||
      !material.depthWrite ||
      material.polygonOffset ||
      !(
        material instanceof T.MeshStandardMaterial ||
        material instanceof T.MeshBasicMaterial
      )
    )
      return;
    this.materials.add(material);
    const basic = material instanceof T.MeshBasicMaterial;
    const previous = material.onBeforeCompile.bind(material);
    const key = material.customProgramCacheKey();
    material.customProgramCacheKey = () =>
      key + '|snow-cover-v1' + (kind === 'map' ? '-map' : '');
    material.onBeforeCompile = (shader: Shader, renderer) => {
      previous(shader, renderer);
      if (shader.uniforms.snowDepth) return;
      Object.assign(shader.uniforms, {
        streetGlow: this.streetLight.map,
        streetBounds: this.streetLight.bounds,
        snowDepth: this.depth,
        snowNight: this.night,
        snowPowder: this.field,
        snowRoad: { value: Number(kind === 'road') },
        snowTree: { value: Number(kind === 'forest') },
        snowTerrain: { value: Number(kind === 'terrain') },
      });
      shader.vertexShader =
        'varying vec3 snowRelative;\n' +
        shader.vertexShader.replace(
          '#include <project_vertex>',
          '#include <project_vertex>\nsnowRelative = (vec4(mvPosition.xyz,0.) * viewMatrix).xyz;',
        );
      // Preserve the opening batch's baked sun shadow and floor bands. In
      // the live renderer feed the same coat into PBR before direct lighting.
      shader.fragmentShader =
        header +
        (basic
          ? shader.fragmentShader.replace(
              '#include <color_fragment>',
              `#include <color_fragment>
          ${kind === 'map' ? 'if (atlasPos.w < .5)' : ''} snowCoat(diffuseColor.rgb, mix(vec3(.95), vec3(.09,.14,.24), snowNight));`,
            )
          : shader.fragmentShader.replace(
              '#include <lights_physical_fragment>',
              `
          float coverAmount = snowCoat(diffuseColor.rgb,vec3(1.));
          roughnessFactor = mix(roughnessFactor,.91,coverAmount);
          metalnessFactor *= 1.-coverAmount;
          #include <lights_physical_fragment>`,
            ));
      if (!basic && kind !== 'terrain')
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          'outgoingLight += seasonalLight(diffuseColor.rgb);\n#include <opaque_fragment>',
        );
    };
    material.needsUpdate = true;
  }

  dispose() {
    this.field.value.dispose();
  }
}
