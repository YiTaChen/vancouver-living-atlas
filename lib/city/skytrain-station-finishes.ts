import * as THREE from 'three';
import { Finishes } from './skytrain-passage-finishes';
import type { RuntimeStationData } from './skytrain-stations';
import type { StationId } from './skytrain-network';

// Representative repeating modules derived from the station photographs in
// docs/SKYTRAIN_STATION_FINISHES.md. All measurements here are visual estimates.
const paving = {
  waterfront: [0xc8c6be, 0xc0b6a4, 0.3, 0.6],
  burrard: [0x77655e, 0x726767, 0.205, 0.205],
  granville: [0x836f63, 0xb4ada3, 0.205, 0.205],
  'stadium-chinatown': [0xa5917d, 0xb1a598, 1.2, 1.5],
  'main-street-science-world': [0xb5b5b0, 0xb4afa6, 0.3, 0.3],
  'vancouver-city-centre': [0xcac9c0, 0xc1c2bc, 0.3, 0.6],
  'yaletown-roundhouse': [0xc2c2bb, 0xbabbb7, 0.3, 0.6],
} satisfies Record<StationId, [number, number, number, number]>;

type Resources = Set<THREE.BufferGeometry | THREE.Material | THREE.Texture>;

// One mip-filtered grain field per owner, even when wall and ceiling batches
// share a material family. Only the station resource set owns the GPU texture.
const grains = new WeakMap<Resources, THREE.DataTexture>();
const cols = 64,
  rows = 512;

// Stamp soft contact shadows into the two unused channels, independently per
// deck. Only the projected footprint is visited. No per-frame obstacle loop.
function stampFootings(
  data: RuntimeStationData,
  pixels: Uint8Array,
  frame: ReturnType<typeof platformFrame>,
  level: number,
  channel: number,
) {
  const { axes, deck } = frame;
  const dx = (deck.z * 2) / cols,
    dz = (deck.w * 2) / rows;
  for (const o of data.obstacles) {
    const [sx, sy, sz] = o.size,
      [x, y, z] = o.position;
    if (
      Math.abs(y - sy / 2 - level) > 0.5 ||
      Math.max(sx, sz) > 6 ||
      !/column|bench|shaft|pedestal|support/.test(o.id)
    )
      continue;
    const u = (x - axes.x) * axes.z + (z - axes.y) * axes.w;
    const v = (z - axes.y) * axes.z - (x - axes.x) * axes.w;
    const reach = Math.hypot(sx, sz) / 2 + 0.58;
    if (Math.abs(u) > deck.z + reach || Math.abs(v) > deck.w + reach) continue;
    const right = new THREE.Vector3(1, 0, 0);
    if (o.quaternion)
      right.applyQuaternion(new THREE.Quaternion(...o.quaternion));
    else
      right.applyAxisAngle(
        new THREE.Vector3(0, 1, 0),
        THREE.MathUtils.degToRad(o.yaw),
      );
    const cos = right.x * axes.z + right.z * axes.w;
    const sin = right.z * axes.z - right.x * axes.w;
    const i0 = Math.max(0, Math.floor((u + deck.z - reach) / dx));
    const i1 = Math.min(cols, Math.ceil((u + deck.z + reach) / dx));
    const j0 = Math.max(0, Math.floor((v + deck.w - reach) / dz));
    const j1 = Math.min(rows, Math.ceil((v + deck.w + reach) / dz));
    for (let j = j0; j < j1; j++)
      for (let i = i0; i < i1; i++) {
        const a = (i + 0.5) * dx - deck.z - u,
          b = (j + 0.5) * dz - deck.w - v;
        const tx = Math.max(0, Math.abs(a * cos + b * sin) - sx / 2);
        const tz = Math.max(0, Math.abs(b * cos - a * sin) - sz / 2);
        const pixel = (j * cols + i) * 4 + channel;
        const shade = Math.max(0, 1 - Math.hypot(tx, tz) / 0.58);
        pixels[pixel] = Math.min(pixels[pixel], 255 - 172 * shade * shade);
      }
  }
}

function surfaceGrain(data: RuntimeStationData, resources: Resources) {
  const existing = grains.get(resources);
  if (existing) return existing;
  const pixels = new Uint8Array(cols * rows * 4);
  let state = 653;
  for (let i = 0; i < pixels.length; i += 4) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    pixels[i] = state >>> 24;
    pixels[i + 1] = (state >>> 16) & 255;
    pixels[i + 2] = 255;
    pixels[i + 3] = 255;
  }
  const frame = platformFrame(data, false);
  stampFootings(data, pixels, frame, frame.deck.x, 3);
  if (data.id === 'waterfront') {
    const expo = platformFrame(data, true);
    stampFootings(data, pixels, expo, expo.deck.x, 2);
  } else if (frame.deck.x !== frame.deck.y) {
    stampFootings(data, pixels, frame, frame.deck.y, 2);
  }
  const texture = new THREE.DataTexture(pixels, cols, rows);
  texture.name = 'SkyTrain stone aggregate and finish grain';
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.generateMipmaps = true;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.needsUpdate = true;
  resources.add(texture);
  grains.set(resources, texture);
  return texture;
}

// Coordinates for the two line frames at Waterfront, or both platform heights
// in the stacked Dunsmuir tunnel. Use the floor perimeter, never the track axis.
function platformFrame(data: RuntimeStationData, expo: boolean) {
  const platform =
    data.platforms.find((p) => p.line === (expo ? 'expo' : 'canada')) ??
    data.platforms[0];
  const right = new THREE.Vector3(1, 0, 0).applyQuaternion(
    new THREE.Quaternion(...platform.quaternion),
  );
  const bounds = new THREE.Box3();
  const floor = data.floors.find((f) => f.id === platform.surfaceId)!;
  for (const point of floor.vertices)
    bounds.expandByPoint(new THREE.Vector3(...point));
  const center = bounds.getCenter(new THREE.Vector3());
  const alternate = data.platforms.find(
    (p) => p.line === platform.line && p.surfaceId !== platform.surfaceId,
  );
  return {
    axes: new THREE.Vector4(center.x, center.z, right.x, right.z),
    deck: new THREE.Vector4(
      platform.floorHeight,
      alternate?.floorHeight ?? platform.floorHeight,
      platform.width / 2,
      platform.length / 2,
    ),
  };
}

const finishKind = {
  floor: 1,
  warmfloor: 1,
  yellow: 2,
  cream: 3,
  white: 3,
  panel: 3,
  wall: 3,
  concrete: 4,
  ballast: 4,
  acoustic: 5,
  black: 6,
  escalator: 7,
  heritageBlue: 8,
  heritageRose: 8,
  stainless: 9,
  steel: 9,
  gate: 9,
  wood: 10,
} as const;

const varyings = /* glsl */ `
varying vec3 vFinishPoint;
varying vec4 vFinishFace;
varying vec3 vFinishView;
`;

// Retain the shared unit box and every instance matrix. UVs are physical
// lengths measured along the current face, including inclined arch facets.
const projectMetres = /* glsl */ `
  // Rigid owner translation and rotation, independent of per-box scale.
  vFinishView = transpose(mat3(modelMatrix)) * (cameraPosition - modelMatrix[3].xyz);
  #ifdef USE_INSTANCING
    vFinishPoint = (instanceMatrix * vec4(position, 1.)).xyz;
    vec3 sizeM = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
    vec3 localM = position * sizeM;
    if (abs(normal.y) > .9) vFinishFace = vec4(localM.xz, sizeM.xz);
    else if (abs(normal.x) > .9) vFinishFace = vec4(localM.zy, sizeM.zy);
    else vFinishFace = vec4(localM.xy, sizeM.xy);
  #else
    vFinishPoint = position;
    vFinishFace = vec4(position.xz, 0., 0.);
  #endif
`;

const surface = /* glsl */ `
uniform sampler2D uFinishGrain;
uniform vec4 uFinishStyle;
uniform vec4 uFinishAxes;
uniform vec4 uFinishDeck;
uniform vec3 uFinishHall;

// Filter joints at oblique angles. Long unbroken surfaces consequently keep
// their true module size without shimmering in train or overhead views.
float finishJoint(vec2 metres, vec2 span, float width, vec2 footprint) {
  vec2 delta = abs(fract(metres / span + .5) - .5) * span;
  vec2 aa = max(footprint, vec2(.0001));
  vec2 joint = (1. - smoothstep(vec2(0.), aa + width, delta)) * width / (aa + width);
  return max(joint.x, joint.y);
}
vec2 finishToTrack(vec2 local) {
  vec2 point = local - uFinishAxes.xy;
  return vec2(dot(point, uFinishAxes.zw), dot(point, vec2(-uFinishAxes.w, uFinishAxes.z)));
}

vec3 stationFinish(inout float polish, out float shine) {
  float kind = uFinishStyle.x;
  float scheme = uFinishStyle.w;
  vec2 face = vFinishFace.xy, span = vFinishFace.zw;
  vec2 edge = span * .5 - abs(face);
  vec2 platform = finishToTrack(vFinishPoint.xz);
  float h = min(abs(vFinishPoint.y - uFinishDeck.x), abs(vFinishPoint.y - uFinishDeck.y));
  bool deck = h < .04 && abs(platform.x) < uFinishDeck.z + .01 && abs(platform.y) < uFinishDeck.w + .01;
  vec2 m = kind == 1. ? (deck ? platform : vFinishPoint.xz) : face;
  vec2 footprint = fwidth(m);
  vec2 grain = texture2D(uFinishGrain, m * vec2(3.2,.4)).rg - .5;
  float mottle = texture2D(uFinishGrain, m * vec2(.11,.014)).g - .5;
  float mottling = grain.x * .18 + mottle * .10;
  vec3 tint = vec3(1.);
  float level = 1.;
  shine = 0.;
  if (kind == 1.) {
    vec2 pitch = deck ? uFinishStyle.yz : vec2(.305);
    vec2 tile = floor(m / pitch);
    float variation = texture2D(uFinishGrain, (tile + .5) / vec2(64.,512.)).r - .5;
    float joint = finishJoint(m, pitch, .006, footprint);
    float fleck = max(abs(grain.y) - .28, 0.) * sign(grain.y);
    level = 1. + mottling + fleck * 1.2 + variation * .13 - joint * .63;
    polish += joint * .28 + mottle * .08;
    if (!deck) {
      tint = uFinishHall;
      // Granville's original ticket hall retains the small, warm square
      // modules. Its newer Dunsmuir concourse is pale aggregate.
      if (scheme == 2. && abs(vFinishPoint.y + 3.) < .02)
        tint = vec3(1.,1.05,1.1);
    }
    if (deck) {
      // The Canada Line island has parallel dark guide courses. Keep the
      // Dunsmuir side platforms clear and shade their wall-side perimeter.
      float inset = uFinishDeck.z - abs(m.x);
      vec2 uv = clamp(.5 + .5 * platform / uFinishDeck.zw,vec2(.01,.002),vec2(.99,.998));
      vec2 shade = texture2D(uFinishGrain,uv).ba;
      bool lower = abs(vFinishPoint.y-uFinishDeck.y) < abs(vFinishPoint.y-uFinishDeck.x);
      level *= scheme == 3. || lower ? shade.x : shade.y;
      if ((scheme == 1. || scheme == 4.) && abs(inset - 1.35) < .15) {
        level *= .42;
        tint *= vec3(.86,.96,1.);
      }
      float wall = scheme == 2. ? uFinishDeck.z + m.x : inset;
      level *= .58 + .42 * smoothstep(0.,.50,wall);
      // Broad reflection of the linear luminaires on the slightly polished
      // floor. Reflect in the local floor plane so it follows the viewer.
      vec2 eye = finishToTrack(vFinishView.xz);
      float lightY = scheme == 2. ? 2.30 : 3.2;
      float ray = lightY / max(.35, vFinishView.y - vFinishPoint.y);
      vec2 ceiling = m + (m - eye) * ray;
      float stripX = scheme == 2. ? ceiling.x : abs(ceiling.x);
      float blur = abs(stripX - (uFinishDeck.z - .2));
      shine = .087 * (1. - smoothstep(.02,1.18,blur)) * (1. - joint)
        * (1. - smoothstep(uFinishDeck.w - .5,uFinishDeck.w + .8,abs(ceiling.y)));
    }
  } else if (kind == 2.) {
    if (min(span.x,span.y) > .24 && max(span.x,span.y) > 5.) {
      vec2 disk = fract(m / .054 + .5) - .5;
      float radius = length(disk);
      float mask = 1. - smoothstep(.006, .046, max(footprint.x,footprint.y));
      float rim = smoothstep(.18,.22,radius) * (1. - smoothstep(.22,.29,radius));
      level += mask * ((.14 - disk.x - disk.y * 1.3) * (1. - smoothstep(.19,.23,radius)) - .43 * rim);
      level -= .48 * finishJoint(m,vec2(.76),.006,footprint);
      level *= .58 + .42 * smoothstep(0.,.015,min(edge.x,edge.y));
    }
  } else if (kind == 3.) {
    // Enamel wall panels, modular suspended ceilings and a moisture-darkened
    // toe. Small white truss members and station reliefs remain solid paint.
    if (min(span.x,span.y) > .42) {
      vec2 grid = uFinishStyle.yz;
      float seam = finishJoint(m + span * .5, grid,.012,footprint);
      level += mottling * .29 - seam * .71;
      float bottom = face.y + span.y * .5;
      level *= .75 + .25 * smoothstep(0.,.30,min(edge.x,edge.y));
      if (scheme == 2. && abs(span.y - 3.) < .03) {
        level *= .69 + .51 * smoothstep(.0,2.45,bottom);
        level *= 1. - .26 * (1. - smoothstep(.0,.09,abs(bottom - .83)));
        if (bottom < .10) level *= .23;
      }
      if (scheme == 1. && span.x > 35. && span.y < 4. && span.y > 2.) level *= .055;
    }
  } else if (kind == 4.) {
    bool bed = abs(span.x - 2.9) < .01 && span.y > 28.;
    level += mottling * 1.25 + grain.y * .19;
    if (bed) {
      float distanceToRail = abs(abs(face.x) - .7175);
      level *= (.12 + .12 * smoothstep(.0,.23,distanceToRail));
      float pad = abs(fract(m.y / .68) - .5);
      if (pad < .18 && distanceToRail < .21) level *= .49;
    } else if (min(span.x,span.y) > 1.) {
      level -= .45 * finishJoint(m, vec2(2.4,1.2),.008,footprint);
      level *= .62 + .38 * smoothstep(0.,.45,min(edge.x,edge.y));
    }
  } else if (kind == 5.) {
    float holes = length(fract(m / .027 + .5) - .5);
    float detail = 1. - smoothstep(.006,.025,max(footprint.x,footprint.y));
    level += .52 * mottling + detail * (.14 - .67 * (1. - smoothstep(.19,.32,holes)));
    level -= .48 * finishJoint(m, vec2(.62,2.38),.009,footprint);
    level *= .66 + .34 * smoothstep(0.,.055,min(edge.x,edge.y));
    if (scheme == 2. && span.y > 80.) {
      // The panel backs hide the original steel rib ends. Expose the same
      // four-metre arch spacing as a raised metal face on the inside.
      float rib = abs(fract((m.y + span.y*.5) / 4. + .5) - .5) * 4.;
      float aa = max(.002,footprint.y * .65);
      float lit = 1. - smoothstep(.036,.039+aa,rib);
      level *= 1. - .55 * (1. - smoothstep(.045,.135+aa,rib));
      level = mix(level,2.65 + .56 * (1. - smoothstep(.0,.024,rib)),lit * .09/(.09+aa));
    }
  } else if (kind == 6. && min(span.x,span.y) > 2.) {
    level += mottling - .6 * finishJoint(m,vec2(2.4,1.25),.016,footprint);
    level *= .51 + .49 * smoothstep(.0,.85,min(edge.x,edge.y));
  } else if (kind == 7.) {
    level += .45 * mottling - .55 * finishJoint(m,vec2(.016,1.2),.006,footprint);
  } else if (kind == 8.) {
    float lip = min(edge.x,edge.y);
    if (lip < .065) tint = vec3(1.48,1.05,.63);
    level *= .43 + .57 * smoothstep(.0,.19,lip);
    if (span.y > 2. && span.x > 2.) {
      vec2 coffers = abs(fract((m / span + .5)*2.)-.5) * span * .5;
      vec2 margin = span * .25 - coffers;
      float bevel = min(margin.x,margin.y);
      if (bevel < .127) tint = vec3(2.5,2.,1.46);
      level *= .65 + .33 * smoothstep(.127,.33,bevel)
        + .58 * (1. - smoothstep(.04,.095,bevel));
    }
  } else if (kind == 9.) {
    float brush = texture2D(uFinishGrain,m * vec2(.017,1.75)).r - .5;
    level += .16 * brush + .025 * grain.x;
    level *= .75 + .30 * smoothstep(0.,.022,min(edge.x,edge.y));
  } else if (kind == 10.) {
    level += .35 * (texture2D(uFinishGrain,m * vec2(.47,.023)).r - .5) + .36 * mottling;
    level -= .53 * finishJoint(m,vec2(.125,2.44),.005,footprint);
  }
  return tint * max(.03,level);
}
`;

/** Adds finish detail to existing batches. No geometry, lights or floor
 * queries are added at runtime. Every family shares the same shader program. */
export function applyStationFinish(
  data: RuntimeStationData,
  name: string,
  material: THREE.MeshBasicMaterial | THREE.MeshStandardMaterial,
  resources: Resources,
) {
  const tunnel = data.id === 'granville' || data.id === 'burrard';
  if (material instanceof THREE.MeshBasicMaterial) {
    if (name === 'light') {
      material.color.set(tunnel ? 0xfff6df : 0xf9fbff).multiplyScalar(1.5);
    }
    return;
  }
  if (!Object.hasOwn(finishKind, name) || material.map) return;
  const kind = finishKind[name as keyof typeof finishKind];
  const expo = data.id === 'waterfront' && name === 'warmfloor';
  const frame = platformFrame(data, expo);
  const canada = !expo && data.platforms.some((p) => p.line === 'canada');
  const [base, hall, x, z] = paving[data.id];
  const style = new THREE.Vector4(
    kind,
    0.6,
    0.6,
    tunnel
      ? 2
      : canada
        ? 1
        : expo
          ? 3
          : data.id === 'main-street-science-world'
            ? 4
            : 0,
  );
  let tint = material.color.getHex();
  if (kind === 1) {
    tint = expo ? 0x89766c : base;
    style.y = expo ? 0.2 : x;
    style.z = expo ? 0.2 : z;
    material.roughness = 0.58;
  } else if (kind === 2) {
    tint = 0xffbe0c;
    material.roughness = 0.64;
  } else if (kind === 3) {
    style.y = tunnel && name === 'cream' ? 1.2 : 0.6;
    style.z = tunnel && name === 'cream' ? 1.5 : 0.6;
    material.roughness = 0.62;
  } else if (kind === 5) {
    tint = tunnel ? 0x918470 : 0x605c55;
  } else if (kind === 6) {
    tint = 0x373839;
  } else if (kind === 9) {
    tint = name === 'steel' && tunnel ? 0xb6b2a2 : 0x9ea3a4;
    material.roughness = 0.36;
    material.metalness = 0.36;
  }
  material.color.set(tint);
  material.emissive.copy(material.color);
  material.emissiveIntensity = kind === 2 ? 0.48 : kind === 1 ? 0.27 : 0.22;

  const grain = surfaceGrain(data, resources);
  const ratio = new THREE.Vector3(1, 1, 1);
  if (kind === 1) {
    const floor = material.color,
      lobby = new THREE.Color(hall);
    ratio.set(lobby.r / floor.r, lobby.g / floor.g, lobby.b / floor.b);
  }
  const previous = material.onBeforeCompile.bind(material);
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = function (shader, renderer) {
    previous(shader, renderer);
    shader.uniforms.uFinishStyle = { value: style };
    shader.uniforms.uFinishDeck = { value: frame.deck };
    shader.uniforms.uFinishAxes = { value: frame.axes };
    shader.uniforms.uFinishGrain = { value: grain };
    shader.uniforms.uFinishHall = { value: ratio };
    shader.vertexShader =
      varyings +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n' + projectMetres,
      );
    shader.fragmentShader =
      varyings +
      surface +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
        float finishPolish = 0.;
        float finishShine;
        vec3 finishScale = stationFinish(finishPolish, finishShine);
        diffuseColor.rgb *= finishScale;`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor + finishPolish,.05,1.);`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
        totalEmissiveRadiance *= finishScale;
        totalEmissiveRadiance += vec3(finishShine);`,
        );
  };
  material.customProgramCacheKey = () => key + '|station-finish-v1';
}

// These two stations have parallel island edges, with the escalator well
// occupying the middle of Yaletown. Keep every suspended fitting over the
// existing edge soffits. The track void is dark, above even the car envelope.
export function buildCanadaPlatformLighting(
  data: RuntimeStationData,
  plane: THREE.Plane,
) {
  const downtown = data.id === 'vancouver-city-centre';
  if (!downtown && data.id !== 'yaletown-roundhouse') return null;
  const platform = data.platforms[0];
  const y = platform.floorHeight,
    half = platform.width / 2,
    length = platform.length;
  const boxes = new Finishes();
  const wall = downtown
    ? half + 4
    : Math.abs(
        data.parts.find((p) => p.id === 'yaletown-charcoal-track-wall-1')
          ?.position[0] ?? 6.6,
      );
  const deck = y + (downtown ? 3.39 : 3.27);

  // Suspended grid lands on the existing column tops at City Centre.
  // Yaletown already has a split ceiling around its live passenger shafts.
  if (downtown) {
    boxes.box(0, deck + 0.09, 0, half * 2, 0.16, length, 0x3f4547);
    const width = half / 4;
    for (let i = 0; i < 8; i++) {
      const x = -half + width * (i + 0.5);
      for (let j = 0; j < 22; j++) {
        const z = -length / 2 + ((j + 0.5) * length) / 22;
        boxes.under(
          x,
          deck,
          z,
          width - 0.012,
          length / 22 - 0.014,
          i === 0 || i === 7
            ? 0xd6d7d0
            : [0xbabbba, 0xc3c3bc, 0xcacac3][(j * 5 + i) % 3],
        );
      }
    }
  }
  for (const side of [-1, 1]) {
    const railWidth = wall - half;
    const x = side * (half - 0.145);
    // Close the sightline above the opposite wall without reducing the running
    // clearance or adding a walkable surface. Everything clips with the station.
    boxes.box(
      (side * (wall + half)) / 2,
      y + 4.88,
      0,
      railWidth + 0.02,
      0.12,
      length,
      0x202428,
    );
    if (downtown)
      boxes.box(side * wall, y + 4.02, 0, 0.2, 1.68, length, 0x282a2b);
    boxes.box(
      side * (half - 0.018),
      deck + 0.02,
      0,
      0.062,
      0.28,
      length,
      0x535960,
    );
    boxes.box(
      side * (half + 0.01),
      (deck + y + 4.88) / 2,
      0,
      0.026,
      y + 4.88 - deck,
      length,
      0x2e3236,
    );
    // The fluorescent lenses are inset in dark housings with staggered gap
    // covers. At Yaletown add a diffuser just below the existing tube.
    const underside = downtown ? deck - 0.105 : deck - 0.048;
    if (downtown) boxes.box(x, deck - 0.05, 0, 0.21, 0.1, length, 0x33393d);
    else
      boxes.box(
        x - side * 0.067,
        deck - 0.034,
        0,
        0.056,
        0.068,
        length,
        0x3c444a,
      );
    for (let i = 0; i < 18; i++) {
      const z = -length / 2 + ((i + 0.5) * length) / 18;
      if (downtown)
        boxes.under(x, underside, z, 0.145, length / 18 - 0.038, 0xfffef3);
      else {
        boxes.under(
          x + side * 0.034,
          underside - 0.059,
          z,
          0.113,
          length / 18 - 0.044,
          0xfffef3,
        );
        boxes.box(
          x + side * 0.035,
          underside - 0.031,
          z,
          0.135,
          0.047,
          0.042,
          0x676b70,
        );
      }
      // Services over the track stop short of the plane above the trackside
      // advertisements and of the ends where the service tunnel starts.
      if (i % 3 === 1) {
        boxes.box(
          (side * (wall + half)) / 2,
          y + 4.65,
          z,
          railWidth,
          0.35,
          0.23,
          0x515459,
        );
        boxes.box(
          (side * (wall + half)) / 2,
          y + 4.46,
          z,
          railWidth,
          0.055,
          0.32,
          0x696b6a,
        );
      }
    }
    // Short anodised returns and slotted air grilles above the clear lane.
    const vent = side * (half - 0.65);
    for (let i = 0; i < 6; i++) {
      const z = -length / 2 + ((i + 0.5) * length) / 6;
      boxes.box(vent, deck - 0.018, z, 0.215, 0.038, 1.33, 0x808383);
      for (let k = -2; k <= 2; k++)
        boxes.under(vent + k * 0.034, deck - 0.041, z, 0.019, 1.28, 0x303335);
      boxes.under(
        vent + side * 0.24,
        deck - 0.023,
        z + 1.77,
        0.19,
        1.37,
        0xfbfaf1,
      );
    }
  }
  const mesh = boxes.mesh(plane);
  if (mesh) mesh.name = 'station-canada-platform-fittings';
  return mesh;
}
