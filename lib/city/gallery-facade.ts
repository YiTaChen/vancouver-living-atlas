import * as T from 'three';
import facade from './gallery-facade.json';
import { finishSteps } from './startup-steps';
import { festivalNormals } from './festival-steps';

// Finish order matches the packed placements in tools/season/gallery.py.
const finishes = [
  ['Haddington stone', 0.9, 0.01],
  ['Wrought iron', 0.43, 0.34],
  ['Gallery windows', 0.23, 0.23],
  ['Patinated copper', 0.61, 0.4],
  ['Bronze', 0.46, 0.33],
] as const;

const surface = /* glsl */ `
varying vec3 galleryPoint;
varying vec3 galleryNormal;
varying vec3 galleryView;
uniform float galleryNight;

float galleryHash(vec2 c) {
  vec3 p = fract(vec3(c.xyx)*vec3(.1031,.11369,.13787));
  p += dot(p,p.yzx+19.19);
  return fract((p.x+p.y)*p.z);
}
float galleryNoise(vec2 p) {
  vec2 cell = floor(p), f = fract(p);
  f = f*f*(3.-2.*f);
  return mix(mix(galleryHash(cell),galleryHash(cell+vec2(1.,0.)),f.x),
             mix(galleryHash(cell+vec2(0.,1.)),galleryHash(cell+vec2(1.)),f.x),f.y);
}
float gallerySeams(vec2 uv) {
  vec2 width = max(vec2(.007), fwidth(uv));
  vec2 d = abs(fract(uv+.5)-.5);
  vec2 joint = (1.-smoothstep(vec2(0.),width,d))*min(vec2(1.),vec2(.02,.037)/width);
  return max(joint.x,joint.y);
}
`;

const weathering = /* glsl */ `
vec3 g = galleryPoint;
vec3 gn = normalize(galleryNormal);
float gx = abs(gn.x) > .8 ? g.z : g.x;
vec2 masonry = vec2(gx, g.y+g.z*.025);
#if GALLERY_FINISH == 0
  float grit = galleryNoise(masonry*34.)-.5;
  float cloud = galleryNoise(masonry*.84)-.5;
  float stain = galleryNoise(masonry*vec2(2.7,.22))-.5;
  diffuseColor.rgb *= 1.+grit*.18+cloud*.10+stain*.10;
  // The upper storeys use long, staggered courses and finer joints.
  if(g.z<1.54 && abs(gn.y)<.1 && g.y<16.39 && (abs(g.x)>12. || g.z<-.31)){
    vec2 uv = (masonry-vec2(0.,.14)) / vec2(1.44,.55);
    uv.x += mod(floor(uv.y),2.)*.5;
    diffuseColor.rgb *= .92+.13*galleryHash(floor(uv))-.38*gallerySeams(uv);
  }
  float shelf = min(abs(g.y-4.18),min(abs(g.y-16.29),abs(g.y-18.12)));
  float shade = exp(-shelf*4.)*step(g.z,2.1);
  diffuseColor.rgb *= 1.-.24*shade;
  diffuseColor.rgb *= .72+.28*smoothstep(-.36,.62,g.y);
  if(abs(g.x)<12.17 && g.y>4.21 && g.y<16.35 && g.z<5.3) {
    // Occlusion under the portico and around the base of each column.
    float depth = 1.-smoothstep(0.,4.05,g.z);
    float ledge = exp(-min(g.y-4.2,16.35-g.y)*1.15);
    diffuseColor.rgb *= 1.-.29*depth-.22*ledge;
  }
#elif GALLERY_FINISH == 3
  vec2 oxid = vec2(g.x+g.z*.486,g.y);
  float patina = galleryNoise(oxid*vec2(4.2,.61))*.5+galleryNoise(oxid*1.6)*.5;
  diffuseColor.rgb *= .68+.58*patina;
  diffuseColor.rgb *= 1.-.16*gallerySeams(vec2(oxid.x/1.25,g.y/.91));
#elif GALLERY_FINISH == 2
  // Shifting skyline and vertical glazing reflections on the window panes.
  if(vColor.r<.95) {
    vec3 reflected = reflect(-normalize(galleryView),gn);
    float tower = gx + (abs(gn.x)>.8 ? reflected.z : reflected.x)*42.;
    float rooftop = 4.+24.*galleryHash(vec2(floor(tower/10.),27.));
    float sky = smoothstep(-.3,.3,g.y+reflected.y*57.-rooftop);
    float rib = .8+.2*galleryHash(vec2(floor(tower*2.),13.));
    diffuseColor.rgb *= (.38+.21*smoothstep(3.,16.,g.y))*rib;
    diffuseColor.rgb += vec3(.064,.105,.129)*sky*(1.-galleryNight);
  }
#endif
`;

const illumination = /* glsl */ `
#if GALLERY_FINISH == 0
  float height = max(g.y-4.2,0.);
  float column = abs(mod(g.x,4.4)-2.2);
  float flank = abs(mod(abs(g.x)-12.3,4.32)-2.16);
  float reach = abs(g.x)<12. ? column : flank;
  float beam = reach/(.65+.092*height);
  float spill = exp(-beam*beam) * (.27+.77*exp(-height*.088));
  float face = max(0.,dot(gn,normalize(vec3(-.18,-.87,.57))));
  // The portico, lettering and side pavilions have separate light pools.
  float wash = .049+.16*face + (.29+face*.57)*spill;
  if (g.y>16.2) wash = wash*.69+.103+.075*face;
  if (g.z<1.8 && abs(g.x)<12.) wash *= .6;
  if (g.z>5.71 && g.y<4.63 && abs(g.x)<10.06) {
    // The stairs get spill from the two bronze lanterns instead of uplights.
    vec3 toLamp = vec3(abs(g.x)-9.49,g.y-2.59,g.z-13.39);
    wash = .084+.6/(1.+dot(toLamp,toLamp)*.47);
  }
  totalEmissiveRadiance += galleryNight*diffuseColor.rgb*vec3(1.25,.74,.39)*wash;
#elif GALLERY_FINISH == 2
  float furnace = clamp((vColor.r-.1)*3.8,.19,1.);
  float lamp = .36+.76*pow(abs(cos(g.y*.583)),3.);
  if(vColor.r>.95) {
    totalEmissiveRadiance += vec3(2.92,1.74,.71)*(.22+galleryNight);
  } else {
    float stripe = .86+.14*cos(.8*g.x+1.41*g.z);
    totalEmissiveRadiance += galleryNight*vec3(1.28,.735,.351)*lamp*furnace*stripe;
  }
#elif GALLERY_FINISH == 3
  totalEmissiveRadiance += galleryNight*diffuseColor.rgb*vec3(.39,.46,.52)
                          * (.39+.61*abs(gn.z));
#elif GALLERY_FINISH == 4
  totalEmissiveRadiance += galleryNight*diffuseColor.rgb*.23*vec3(1.,.74,.5);
#endif
`;

function materialFor(finish: number, night: { value: number }) {
  const [name, roughness, metalness] = finishes[finish];
  const material = new T.MeshStandardMaterial({
    name,
    vertexColors: true,
    side: T.DoubleSide,
    roughness,
    metalness,
  });
  material.customProgramCacheKey = () => 'gallery-v1-' + finish;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.galleryNight = night;
    shader.vertexShader =
      'varying vec3 galleryPoint; varying vec3 galleryNormal; varying vec3 galleryView;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\ngalleryPoint = position; galleryNormal = normal; galleryView = (vec4(cameraPosition - (modelMatrix*vec4(position,1.)).xyz,0.)*modelMatrix).xyz;',
      );
    shader.fragmentShader =
      '#define GALLERY_FINISH ' +
      finish +
      '\n' +
      surface +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          '#include <color_fragment>\n' + weathering,
        )
        .replace(
          '#include <emissivemap_fragment>',
          '#include <emissivemap_fragment>\n' + illumination,
        );
  };
  return material;
}

/** Georgia Street portico, centred at the foot of the north wall, +Z out. */
export function makeFacade(): T.Group {
  return finishSteps(facadeSteps());
}

export function* facadeSteps(): Generator<void, T.Group> {
  const group = new T.Group();
  group.name = 'Vancouver Art Gallery';
  const night = { value: 0 };
  group.userData.updateNight = (amount: number) => {
    night.value = amount;
  };
  const matrix = new T.Object3D();
  const point = new T.Vector3();
  const tint = new T.Color();
  const { parts, geometry } = facade;
  // Expand the reusable Blender masters once and batch by finish.
  // Placements use millimetres and milliradians; XYZ Euler in Blender
  // corresponds to ZYX in Three.
  let complete = false;
  try {
    for (let finish = 0; finish < finishes.length; finish++) {
      let size = 0,
        count = 0;
      for (let i = 0; i < parts.length; i += 12) {
        if (parts[i + 1] !== finish) continue;
        const [xyz, triangles] = geometry[parts[i]];
        size += xyz.length;
        count += triangles.length;
      }
      const positions = new Float32Array(size);
      const colors = new Float32Array(size);
      const indices =
        size / 3 > 65535 ? new Uint32Array(count) : new Uint16Array(count);
      let p = 0,
        t = 0,
        next = 12288;
      for (let i = 0; i < parts.length; i += 12) {
        if (parts[i + 1] !== finish) continue;
        const [xyz, triangles] = geometry[parts[i]];
        tint.setHex(parts[i + 2]);
        matrix.position.fromArray(parts, i + 3).multiplyScalar(0.001);
        matrix.scale.fromArray(parts, i + 6).multiplyScalar(0.000001);
        matrix.rotation.set(
          parts[i + 9] * 0.001,
          parts[i + 10] * 0.001,
          parts[i + 11] * 0.001,
          'ZYX',
        );
        matrix.updateMatrix();
        const start = p / 3;
        for (let j = 0; j < xyz.length; j += 3) {
          point.fromArray(xyz, j).applyMatrix4(matrix.matrix);
          point.toArray(positions, p);
          tint.toArray(colors, p);
          p += 3;
        }
        for (const k of triangles) indices[t++] = start + k;
        if (p >= next) {
          yield;
          next = p + 12288;
        }
      }
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.BufferAttribute(positions, 3));
      g.setAttribute('color', new T.BufferAttribute(colors, 3));
      g.setIndex(new T.BufferAttribute(indices, 1));
      yield* festivalNormals(g);
      const mesh = new T.Mesh(g, materialFor(finish, night));
      mesh.name = finishes[finish][0];
      mesh.receiveShadow = true;
      mesh.castShadow = finish === 0 || finish === 3;
      group.add(mesh);
      yield;
      g.computeBoundingSphere();
      yield;
    }
    complete = true;
    return group;
  } finally {
    if (!complete) {
      for (const mesh of group.children) {
        if (!(mesh instanceof T.Mesh)) continue;
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
      group.clear();
    }
  }
}
