import * as THREE from 'three';

/** Fictional trades and menus. These are small, non-enterable exhibition
 * windows, not business listings or additional doors through GIS footprints. */
export const TRADES = {
  coffee: [
    'TIDELINE',
    'COFFEE  ·  GASTOWN',
    'House roast',
    'Espresso   /   Oat latte',
    0x315749,
  ],
  vinyl: [
    'CANOPY',
    'WATER ST  ·  RECORDS',
    'Acoustic set',
    'Strings   /   Side B',
    0x774638,
  ],
  shop: [
    'FOLD',
    'ROBSON  ·  STUDIO',
    'Winter layers',
    'Wool   /   Merino',
    0x395471,
  ],
  noodles: [
    'BROTH',
    'NOODLE BAR',
    'Tonight’s bowl',
    'Miso   /   Scallions',
    0x953b35,
  ],
  patio: [
    'KILN',
    'YALETOWN  ·  KITCHEN',
    'Patio menu',
    'Squash   /   Rye',
    0x995b37,
  ],
  supper: [
    'AFTER FIVE',
    'SUPPER CLUB',
    'Late seating',
    'Citrus   /   Juniper',
    0x49385c,
  ],
  sail: [
    'LEEWARD',
    'COAL HARBOUR  ·  SAIL',
    'Marina desk',
    'Slip A   /   Sail loft',
    0x264867,
  ],
  flights: [
    'INLET',
    'HARBOUR AIR TOURS',
    'Harbour loop',
    'Floatplane   /   Scenic',
    0x176260,
  ],
} as const;
export type Trade = keyof typeof TRADES;
export type Range = 'street' | 'display' | 'close';
const black = 0x202e32,
  ivory = 0xf3e4c4,
  wood = 0x986745,
  copper = 0xb58049,
  green = 0x395e41,
  steel = 0x7b959e;
const block = new THREE.BoxGeometry(),
  post = new THREE.CylinderGeometry(0.5, 0.5, 1, 8),
  round = new THREE.SphereGeometry(0.5, 8, 5);
const colour = new THREE.Color(),
  v = new THREE.Vector3(),
  normal = new THREE.Vector3(),
  object = new THREE.Object3D();
/** Batch static pieces into one indexed draw. Emission is a vertex property
 * rather than an extra draw or an actual light per window. */
class Joinery {
  positions: number[] = [];
  normals: number[] = [];
  colors: number[] = [];
  indices: number[] = [];
  lights: number[] = [];
  piece(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    tint: number,
    lit = 0,
    geo: THREE.BufferGeometry = block,
    roll = 0,
    yaw = 0,
  ) {
    object.position.set(x, y, z);
    object.scale.set(w, h, d);
    object.rotation.set(0, yaw, roll);
    object.updateMatrix();
    colour.setHex(tint);
    const start = this.positions.length / 3;
    const { position, normal: n } = geo.attributes;
    for (let i = 0; i < position.count; i++) {
      v.fromBufferAttribute(position, i).applyMatrix4(object.matrix);
      normal
        .fromBufferAttribute(n, i)
        .divide(object.scale)
        .applyQuaternion(object.quaternion)
        .normalize();
      this.positions.push(v.x, v.y, v.z);
      this.normals.push(normal.x, normal.y, normal.z);
      this.colors.push(colour.r, colour.g, colour.b);
      this.lights.push(lit);
    }
    for (const i of geo.index!.array) this.indices.push(start + i);
  }
  finish() {
    const g = new THREE.BufferGeometry();
    g.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(this.positions, 3),
    );
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    g.setAttribute(
      'localLamp',
      new THREE.Float32BufferAttribute(this.lights, 1),
    );
    g.setIndex(this.indices);
    g.computeBoundingSphere();
    return g;
  }
}

export function neighbourhoodFinish(night: { value: number }) {
  const m = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.56,
    metalness: 0.13,
  });
  m.name = 'District joinery and lamps';
  m.onBeforeCompile = (shader) => {
    shader.uniforms.streetNight = night;
    shader.vertexShader =
      'attribute float localLamp; varying float vLocalLamp;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvLocalLamp=localLamp;',
      );
    shader.fragmentShader =
      'uniform float streetNight; varying float vLocalLamp;\n' +
      shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=vLocalLamp * (.11+streetNight*1.25) * diffuseColor.rgb;',
      );
  };
  m.customProgramCacheKey = () => 'atlas-district-joinery-1';
  return m;
}

function windowFrame(p: Joinery, kind: Trade) {
  const vintage = kind === 'coffee' || kind === 'vinyl';
  const marina = kind === 'sail' || kind === 'flights';
  const warehouse = kind === 'patio' || kind === 'supper';
  const tint = TRADES[kind][4];
  p.piece(0, 1.36, 0.268, 4.57, 2.8, 0.346, black);
  p.piece(0, 1.38, 0.48, 4.32, 2.51, 0.08, marina ? 0x446d7a : 0x342d29, 0.057);
  p.piece(0, 2.92, 0.47, 4.7, 0.53, 0.45, tint);
  // Hang the illuminated sign from two metal outriggers.
  p.piece(0, 2.759, 1.707, 2.846, 0.813, 0.102, tint);
  for (const side of [-1, 1])
    p.piece(side * 1.065, 3.091, 1.151, 0.051, 0.058, 1.19, black);
  p.piece(0, 0.19, 0.52, 4.56, 0.39, 0.224, marina ? steel : wood);
  for (const x of [-2.217, 0.88, 2.217]) {
    p.piece(x, 1.38, 0.551, 0.112, 2.71, 0.183, marina ? steel : black);
  }
  p.piece(0, 2.28, 0.542, 4.45, 0.066, 0.145, black);
  p.piece(0, 2.226, 0.553, 4.28, 0.037, 0.113, 0xffc688, 1);
  for (let i = 0; i < 7; i++)
    p.piece(-1.87 + i * 0.62, 2.456, 0.535, 0.057, 0.328, 0.125, tint);
  if (marina) {
    for (const y of [3.4, 6.25]) {
      p.piece(0, y + 1.3, 0.13, 4.4, 2.68, 0.135, 0x456e81, 0.085);
      for (const x of [-2.06, 0, 2.06])
        p.piece(x, y + 1.3, 0.23, 0.084, 2.77, 0.136, steel);
      p.piece(0, y, 0.697, 4.77, 0.181, 1.5, ivory);
      p.piece(0, y + 0.566, 1.395, 4.414, 0.87, 0.033, 0x5b8294);
      p.piece(0, y + 1.01, 1.395, 4.59, 0.055, 0.07, steel);
      for (const sign of [-1, 1])
        p.piece(sign * 2.2, y + 0.555, 1.4, 0.064, 1.06, 0.063, steel);
    }
  } else {
    const shade = warehouse ? 1.56 : 1.31;
    p.piece(0, 3.206, shade / 2 + 0.21, 4.83, 0.149, shade, tint);
    p.piece(
      0,
      3.133,
      shade + 0.18,
      4.83,
      0.149,
      0.064,
      vintage ? copper : ivory,
      0.436,
    );
    for (const side of [-1, 1]) {
      if (vintage || warehouse) {
        // Reclaimed brick returns and vintage wall lanterns.
        p.piece(2.352 * side, 1.83, 0.278, 0.398, 3.674, 0.37, 0xc1a289);
        for (let i = 0; i < 20; i++)
          p.piece(
            2.352 * side,
            0.094 + i * 0.18,
            0.475,
            0.395,
            0.161,
            0.066,
            [0x8e503e, 0x9e6349, 0x773d36][i % 3],
          );
        p.piece(2.35 * side, 2.676, 0.78, 0.062, 0.082, 0.64, black);
        p.piece(
          2.35 * side,
          2.43,
          1.053,
          0.221,
          0.408,
          0.221,
          0xffc16d,
          1.25,
          post,
        );
        for (const y of [2.191, 2.66])
          p.piece(2.35 * side, y, 1.053, 0.298, 0.077, 0.298, black, 0, post);
      } else {
        p.piece(2.31 * side, 1.546, 0.474, 0.102, 3.07, 0.231, steel);
        p.piece(2.31 * side, 1.567, 0.598, 0.052, 2.91, 0.039, 0xffebc6, 1.18);
      }
      if (warehouse) {
        p.piece(2.3 * side, 4.852, 0.307, 0.092, 2.64, 0.35, black);
        p.piece(
          1.153 * side,
          4.854,
          0.367,
          3.211,
          0.106,
          0.188,
          black,
          0,
          block,
          0.722 * side,
        );
      }
    }
    if (warehouse)
      for (let i = -6; i <= 6; i++) {
        // Suspended bulbs stay above the patio.
        p.piece(i * 0.346, 3.037, 0.968, 0.04, 0.332, 0.04, black);
        p.piece(
          i * 0.346,
          2.842,
          0.968,
          0.107,
          0.145,
          0.107,
          0xffb161,
          1.68,
          round,
        );
      }
  }
}

function displayWindow(p: Joinery, kind: Trade) {
  const garment = kind === 'shop';
  const marine = kind === 'sail' || kind === 'flights';
  const lower = garment || marine ? 0.56 : 0.83;
  p.piece(-0.653, lower, 0.621, 2.87, 0.089, 0.289, wood);
  if (garment) {
    for (const [i, col] of [0xc88c63, ivory, 0x728da3].entries()) {
      const x = -1.64 + i * 0.97;
      p.piece(x, 1.097, 0.645, 0.046, 1.01, 0.044, steel);
      p.piece(x, 1.485, 0.614, 0.473, 0.649, 0.188, col);
      for (const sign of [-1, 1])
        p.piece(
          x + sign * 0.277,
          1.487,
          0.62,
          0.126,
          0.587,
          0.172,
          col,
          0,
          block,
          0.217 * sign,
        );
      p.piece(x, 1.805, 0.613, 0.218, 0.153, 0.153, col, 0, post);
      p.piece(x, 1.935, 0.618, 0.194, 0.117, 0.183, ivory, 0, round);
    }
  } else if (marine) {
    // Miniature sloop or floatplane behind the shop transom.
    if (kind === 'sail') {
      p.piece(-0.67, 0.79, 0.656, 2.004, 0.291, 0.255, ivory, 0, round);
      p.piece(-0.67, 1.442, 0.646, 0.052, 1.24, 0.056, steel);
      for (let i = 0; i < 8; i++) {
        const span = 0.627 - i * 0.074;
        p.piece(
          -0.74 - span * 0.5,
          1.003 + i * 0.13,
          0.641,
          span,
          0.132,
          0.07,
          ivory,
        );
        if (i < 6)
          p.piece(
            -0.594 + span * 0.469,
            1.003 + i * 0.13,
            0.637,
            span * 0.926,
            0.132,
            0.058,
            0xdc8353,
          );
      }
    } else {
      p.piece(-0.73, 1.36, 0.64, 1.96, 0.414, 0.304, ivory, 0, round);
      p.piece(-0.75, 1.372, 0.766, 1.351, 0.094, 0.065, 0xdb6437);
      p.piece(
        -1.531,
        1.592,
        0.636,
        0.313,
        0.401,
        0.08,
        0xc6442e,
        0,
        block,
        0.372,
      );
      p.piece(-0.41, 1.577, 0.604, 0.387, 0.043, 0.699, 0xdc6536);
      p.piece(-0.674, 1.015, 0.699, 1.39, 0.091, 0.174, steel, 0, round);
      for (const x of [-1.17, -0.338])
        p.piece(x, 1.152, 0.667, 0.045, 0.257, 0.04, black);
      p.piece(0.272, 1.362, 0.645, 0.056, 0.628, 0.061, black, 0, block, 0.53);
    }
  } else {
    p.piece(-0.657, 1.561, 0.618, 2.861, 0.068, 0.269, wood);
    for (let i = 0; i < 6; i++) {
      const x = -1.843 + i * 0.48,
        tint = [0xd9905a, ivory, 0x65928c][i % 3];
      if (kind === 'vinyl') {
        p.piece(x, 1.792, 0.627, 0.383, 0.384, 0.064, tint);
        p.piece(x, 1.799, 0.677, 0.303, 0.303, 0.07, black, 0, verticalDisk);
        p.piece(x, 1.799, 0.728, 0.097, 0.097, 0.044, tint, 0, verticalDisk);
      } else {
        p.piece(
          x,
          1.758,
          0.62,
          0.17,
          0.301,
          0.17,
          kind === 'coffee' ? copper : green,
          0,
          post,
        );
        p.piece(x, 1.933, 0.62, 0.099, 0.098, 0.099, tint, 0, post);
      }
      p.piece(x, 0.971, 0.638, 0.234, 0.177, 0.228, tint, 0, post);
    }
  }
  for (let i = 0; i < 3; i++) {
    p.piece(-1.668 + i * 1.013, 2.035, 0.691, 0.021, 0.354, 0.021, black);
    p.piece(
      -1.668 + i * 1.013,
      1.97,
      0.688,
      0.213,
      0.136,
      0.21,
      0xffd895,
      0.631,
      post,
    );
  }
}
const verticalDisk = new THREE.CylinderGeometry(0.5, 0.5, 1, 12).rotateX(
  Math.PI / 2,
);

function fineDetails(p: Joinery, kind: Trade) {
  const finish = kind === 'sail' || kind === 'flights' ? steel : copper;
  for (const y of [0.961, 1.461])
    p.piece(1.132, y, 0.632, 0.043, 0.039, 0.211, finish);
  p.piece(1.132, 1.21, 0.73, 0.042, 0.568, 0.042, finish, 0, post);
  p.piece(1.44, 1.285, 0.54, 0.176, 0.304, 0.073, black);
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++)
      p.piece(
        1.39 + 0.052 * i,
        1.227 + 0.049 * j,
        0.586,
        0.027,
        0.029,
        0.014,
        ivory,
        0.52,
      );
  for (let i = 0; i < 5; i++)
    p.piece(-1.81 + i * 0.603, 0.29, 0.636, 0.498, 0.088, 0.011, 0x694128);
  if (kind === 'coffee' || kind === 'noodles') {
    for (let i = 0; i < 6; i++) {
      const x = -1.843 + i * 0.48;
      p.piece(x, 1.063, 0.638, 0.198, 0.013, 0.195, 0x6c3923, 0, post);
      p.piece(x, 0.871, 0.638, 0.321, 0.017, 0.31, ivory, 0, post);
      if (kind === 'coffee')
        p.piece(x + 0.123, 0.975, 0.64, 0.093, 0.081, 0.041, ivory, 0, round);
      else
        for (let n = 0; n < 2; n++)
          p.piece(
            x + 0.038 * n,
            1.154,
            0.631,
            0.016,
            0.281,
            0.017,
            wood,
            0,
            block,
            -0.4,
          );
    }
  }
}

export function frontageGeometry(kind: Trade, range: Range) {
  const p = new Joinery();
  if (range === 'street') windowFrame(p, kind);
  if (range === 'display') displayWindow(p, kind);
  if (range === 'close') fineDetails(p, kind);
  return p.finish();
}

/** Two chairs and a bistro table. The caller reserves the entire footprint. */
export function terraceGeometry() {
  const p = new Joinery();
  p.piece(0, 0.812, 0, 0.761, 0.061, 0.761, wood, 0, post);
  p.piece(0, 0.411, 0, 0.081, 0.787, 0.081, black, 0, post);
  p.piece(0, 0.042, 0, 0.536, 0.078, 0.536, black, 0, post);
  p.piece(0, 0.952, 0, 0.092, 0.216, 0.092, 0xffce8a, 1.2, post);
  for (const side of [-1, 1]) {
    const x = 0.646 * side;
    p.piece(x, 0.471, 0, 0.405, 0.066, 0.489, wood);
    p.piece(x + 0.186 * side, 0.685, 0, 0.054, 0.435, 0.465, wood);
    for (const u of [-1, 1])
      for (const v of [-1, 1])
        p.piece(x + u * 0.163, 0.233, v * 0.174, 0.045, 0.47, 0.048, black);
    p.piece(0.218 * side, 0.851, 0, 0.223, 0.016, 0.222, ivory, 0, post);
  }
  return p.finish();
}

export function buskerGeometry(arm: boolean) {
  const p = new Joinery();
  const skin = 0xb77a50,
    coat = 0x3c6462;
  if (arm) {
    p.piece(0.1, -0.117, 0.024, 0.133, 0.328, 0.139, coat, 0, round, 0.83);
    p.piece(0.22, -0.219, 0.047, 0.094, 0.134, 0.098, skin, 0, round, 0.59);
  } else {
    for (const s of [-1, 1]) {
      p.piece(
        s * 0.158,
        0.482,
        0,
        0.179,
        0.878,
        0.21,
        black,
        0,
        post,
        0.073 * s,
      );
      p.piece(s * 0.185, 0.068, 0.041, 0.215, 0.136, 0.341, wood, 0, round);
    }
    p.piece(0, 1.116, 0, 0.512, 0.655, 0.326, coat, 0, post);
    p.piece(0, 1.567, 0.049, 0.317, 0.39, 0.337, skin, 0, round);
    p.piece(0, 1.717, 0.018, 0.383, 0.248, 0.395, 0xb45938, 0, round);
    p.piece(0, 1.67, 0.036, 0.406, 0.084, 0.411, 0x923921, 0, post);
    for (const x of [-0.068, 0.068])
      p.piece(x, 1.567, 0.207, 0.025, 0.031, 0.017, black);
    p.piece(-0.286, 1.32, 0.067, 0.169, 0.343, 0.195, coat, 0, round, -0.254);
    p.piece(0.301, 1.262, 0.112, 0.172, 0.397, 0.24, coat, 0, round, 0.252);
    // Spruce soundboard, neck, sound hole and fretted strings.
    p.piece(-0.158, 1.02, 0.218, 0.462, 0.487, 0.157, wood, 0, round);
    p.piece(0.059, 1.071, 0.231, 0.34, 0.341, 0.148, wood, 0, round);
    p.piece(
      0.307,
      1.143,
      0.258,
      0.739,
      0.083,
      0.076,
      0x553420,
      0,
      block,
      0.235,
    );
    p.piece(-0.04, 1.052, 0.304, 0.119, 0.119, 0.024, black, 0, verticalDisk);
    for (const y of [1.012, 1.031, 1.05])
      p.piece(
        0.196,
        y + 0.065,
        0.325,
        0.883,
        0.004,
        0.005,
        ivory,
        0,
        block,
        0.235,
      );
    p.piece(0.385, 1.153, 0.31, 0.102, 0.132, 0.083, skin, 0, round);
    p.piece(0, 0.044, 0.537, 0.746, 0.078, 0.325, black, 0, round);
  }
  return p.finish();
}
export function mallardGeometry() {
  const p = new Joinery();
  p.piece(0, 0.071, -0.045, 0.263, 0.216, 0.564, 0x826746, 0, round);
  p.piece(0, 0.148, 0.109, 0.194, 0.177, 0.17, 0xb76836, 0, round);
  p.piece(0, 0.217, 0.122, 0.132, 0.069, 0.133, ivory, 0, post);
  p.piece(0, 0.284, 0.163, 0.157, 0.188, 0.175, 0x17594d, 0, round);
  p.piece(0, 0.272, 0.271, 0.103, 0.038, 0.137, goldBeak, 0, round);
  for (const side of [-1, 1]) {
    p.piece(side * 0.069, 0.307, 0.2, 0.018, 0.024, 0.016, black);
    p.piece(
      side * 0.095,
      0.124,
      -0.084,
      0.089,
      0.099,
      0.374,
      0x767b76,
      0,
      round,
    );
    p.piece(side * 0.124, 0.117, -0.087, 0.029, 0.05, 0.17, 0x375597, 0, round);
  }
  return p.finish();
}
const goldBeak = 0xdca63c;
