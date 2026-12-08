import * as THREE from 'three';
import type { CityEngine } from './engine';
import { CivicMeshBuilder } from './assets/civic-mesh-builder';
import { project } from './geo';
import { prospectBluff } from './prospect-bluff';
import { parkRailObstacle } from './stanley-park-obstacles';

type XZ = [number, number];
export const PROSPECT_SITES = {
  lookout: [-123.1423404, 49.3135849], // OSM viewpoint 889757499
  light: [-123.14141667, 49.314], // Canadian Coast Guard LL 392
} as const;
const lookout = project(PROSPECT_SITES.lookout),
  beacon = project(PROSPECT_SITES.light);
// OSM way 1158086219 is a paved *area*. Its front wing overlooks First Narrows.
const terrace = [
  [-123.142251, 49.3135926],
  [-123.1423388, 49.3136423],
  [-123.1424563, 49.3135506],
  [-123.1424739, 49.3135617],
  [-123.1424827, 49.3135664],
  [-123.1424951, 49.313573],
  [-123.1427022, 49.3134278],
  [-123.1426746, 49.313418],
  [-123.1426151, 49.3133969],
  [-123.1425934, 49.313391],
  [-123.1425291, 49.3133734],
  [-123.1424901, 49.3133627],
  [-123.1424166, 49.3134171],
  [-123.1423393, 49.3134752],
  [-123.1423782, 49.3134972],
].map(project);
const workroom = [
  [-123.1414845, 49.3139906],
  [-123.1414186, 49.3139742],
  [-123.1413917, 49.3140206],
  [-123.1414583, 49.314037],
].map(project); // OSM way 1001586109

/** Clear synthetic crowns at the mapped viewing terrace, in its narrow opening
 * toward the bridge and around the Seawall light. Retain the forest framing it. */
export function prospectTreeClearance(x: number, z: number, radius: number) {
  if (
    x < lookout[0] - 48 ||
    x > beacon[0] + 35 ||
    z < beacon[1] - 25 ||
    z > lookout[1] + 50
  )
    return false;
  const east = x - lookout[0],
    north = lookout[1] - z;
  const forward = east * 0.68 + north * 0.733,
    side = east * 0.733 - north * 0.68;
  // From the upper terrace the near tower lies east-southeast; the far one
  // lies northeast. A crown may conceal the near tower even with a clear
  // axial view across the water. Leave shrubs and trees below the deck lip.
  const towardSpan =
    east > -radius &&
    east < 96 &&
    north > -east * 0.4 - 4 - radius &&
    north < east * 1.12 + radius;
  const reachesSightline =
    towardSpan && prospectBluff.height(x, z, 50) + radius / 0.3 > 64;
  return (
    reachesSightline ||
    (forward > -29 - radius &&
      forward < 49 + radius &&
      Math.abs(side) < 12 + radius * 0.7) ||
    Math.hypot(x - beacon[0], z - beacon[1]) < 10 + radius
  );
}

const mix = (a: XZ, b: XZ, t: number): XZ => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
];
// A shallow apron meets the existing approach paths. The projecting front deck
// sits above the falling contours on a continuous grade, not on individual DEM nodes.
const terraceY = (z: number) => 66.12 + (z - lookout[1]) * 0.04;

function surface(vertices: readonly THREE.Vector3[]) {
  const pos = new Float32Array(vertices.length * 3);
  vertices.forEach((v, i) => v.toArray(pos, i * 3));
  const g = new THREE.BufferGeometry().setAttribute(
    'position',
    new THREE.BufferAttribute(pos, 3),
  );
  g.computeVertexNormals();
  return g;
}
const up = (p: XZ, y: number) => new THREE.Vector3(p[0], y, p[1]);
function deckFace(
  builder: CivicMeshBuilder,
  ring: XZ[],
  color: number,
  offset = 0,
) {
  const triangles = THREE.ShapeUtils.triangulateShape(
    ring.map((p) => new THREE.Vector2(...p)),
    [],
  );
  builder.add(
    surface(
      triangles.flatMap(([a, b, c]) =>
        [a, c, b].map((i) => up(ring[i], terraceY(ring[i][1]) + offset)),
      ),
    ),
    color,
  );
}
function beam(
  b: CivicMeshBuilder,
  a: THREE.Vector3,
  c: THREE.Vector3,
  r: number,
  color: number,
) {
  const delta = c.clone().sub(a),
    center = a.clone().lerp(c, 0.5);
  const g = new THREE.CylinderGeometry(r, r, delta.length(), 6);
  g.applyQuaternion(
    new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      delta.normalize(),
    ),
  );
  b.add(g, color, ...center.toArray());
}
function lookoutDeck(e: CityEngine) {
  const floor = new CivicMeshBuilder(),
    detail = new CivicMeshBuilder();
  // The apron and front planks are a single non-overlapping walkable mesh.
  deckFace(floor, terrace.slice(2), 0xacaba0);
  const [right, left, backLeft] = terrace,
    backRight = terrace.at(-1)!;
  const woods = [0xa39178, 0x9f8f77, 0xa7977e, 0xab9a81, 0xa2937e];
  const boards = 56;
  for (let j = 0; j < boards; j++) {
    const t = j / boards,
      u = (j + 1) / boards;
    deckFace(
      floor,
      [
        mix(backLeft, left, t),
        mix(backLeft, left, u),
        mix(backRight, right, u),
        mix(backRight, right, t),
      ],
      woods[j % woods.length],
    );
  }
  const deck = floor.finish('Prospect Point · Lowden’s Lookout terrace');
  deck.children[0].userData.walkSurface = true;
  e.terrain.add(deck);
  // Source fence way 361265984 skirts the sea-facing rim. Leave the southwest
  // approach and access to the separate stairs open.
  const rim = [2, 1, 0, 14, 13, 12].map((i) => terrace[i]);
  const obstacles = (e.data.stanleyParkObstacles ??= []);
  const rail = 0x343b3a;
  for (let i = 1; i < rim.length; i++) {
    const a = rim[i - 1],
      b = rim[i],
      n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 1.85);
    const ya = terraceY(a[1]),
      yb = terraceY(b[1]);
    for (const [h, r] of [
      [1.08, 0.052],
      [0.15, 0.031],
    ])
      beam(detail, up(a, ya + h), up(b, yb + h), r, rail);
    for (let j = 0; j <= n * 5; j++) {
      if (i > 1 && j === 0) continue;
      const p = mix(a, b, j / (n * 5)),
        y = terraceY(p[1]),
        post = j % 5 === 0;
      detail.box(
        post ? 0.079 : 0.029,
        post ? 1.08 : 0.89,
        post ? 0.079 : 0.029,
        rail,
        p[0],
        y + (post ? 0.54 : 0.61),
        p[1],
      );
    }
    const toBase = (p: XZ) =>
      Math.min(terraceY(p[1]) - 0.25, e.elevation(...p) - 0.5);
    const topA = up(a, ya),
      topB = up(b, yb),
      lowA = up(a, toBase(a)),
      lowB = up(b, toBase(b));
    detail.add(
      surface([
        topA,
        topB,
        lowB,
        topA,
        lowB,
        lowA,
        lowB,
        topB,
        topA,
        lowA,
        lowB,
        topA,
      ]),
      0x716d61,
    );
    obstacles.push(
      parkRailObstacle(
        a,
        b,
        0.17,
        Math.min(ya, yb) - 0.45,
        Math.max(ya, yb) + 1.08,
      ),
    );
  }
  // The map records the pole beside the approach. A small folded red/white flag
  // and an angled interpretation stand give pedestrian-scale foreground cues.
  const pole = project([-123.1424422, 49.3134975]),
    py = terraceY(pole[1]);
  detail.add(
    new THREE.CylinderGeometry(0.045, 0.085, 7.5, 8),
    0xa3a9a7,
    pole[0],
    py + 3.75,
    pole[1],
  );
  const folds = [0, 0.25, 0.73, 1].map(
    (t) => [pole[0] + 1.85 * t, pole[1] + Math.sin(t * 6) * 0.13] as XZ,
  );
  for (let i = 1; i < folds.length; i++) {
    const a = folds[i - 1],
      b = folds[i],
      y = py + 7.33;
    const f = [
      up(a, y),
      up(b, y - 0.04 * i),
      up(b, y - 0.84 - 0.04 * i),
      up(a, y - 0.84),
    ];
    detail.add(
      surface([
        f[0],
        f[1],
        f[2],
        f[0],
        f[2],
        f[3],
        f[2],
        f[1],
        f[0],
        f[3],
        f[2],
        f[0],
      ]),
      i === 2 ? 0xf0eeea : 0xa74942,
    );
  }
  // The leaf sits on both sides of the sloped central field.
  const halfLeaf = [
    [0, 0.39],
    [0.085, 0.23],
    [0.15, 0.27],
    [0.125, 0.075],
    [0.26, 0.16],
    [0.255, 0.072],
    [0.35, 0.09],
    [0.3, 0.012],
    [0.335, -0.024],
    [0.115, -0.18],
    [0.14, -0.245],
    [0.021, -0.21],
    [0.023, -0.33],
  ];
  const outline = [
    ...halfLeaf,
    ...halfLeaf
      .slice(1)
      .reverse()
      .map(([u, v]) => [-u, v]),
  ];
  const leafFaces = THREE.ShapeUtils.triangulateShape(
    outline.map(([u, v]) => new THREE.Vector2(u, v)),
    [],
  );
  for (const side of [-1, 1]) {
    const vertices = outline.map(([u, v]) => {
      const t = 0.5 + u / (1.85 * 0.48),
        p = mix(folds[1], folds[2], t);
      return new THREE.Vector3(
        p[0],
        py + 6.91 - 0.08 * t + v,
        p[1] + side * 0.007,
      );
    });
    detail.add(
      surface(
        leafFaces.flatMap(([a, b, c]) =>
          (side > 0 ? [a, b, c] : [c, b, a]).map((k) => vertices[k]),
        ),
      ),
      0xa74942,
    );
  }
  const panel = project([-123.1424809, 49.3135449]),
    h = terraceY(panel[1]);
  detail.box(0.1, 0.91, 0.1, rail, panel[0], h + 0.45, panel[1]);
  const sign = new THREE.BoxGeometry(0.91, 0.075, 0.53).rotateX(-0.39);
  detail.add(sign, 0x706e55, panel[0], h + 0.98, panel[1], -0.67);
  e.terrain.add(
    detail.finish('Prospect Point · overlook railing and interpretation'),
  );
}

function lightTower(e: CityEngine) {
  const m = new CivicMeshBuilder();
  const center = mix(workroom[0], workroom[2], 0.5);
  const sx = Math.hypot(
      workroom[1][0] - workroom[0][0],
      workroom[1][1] - workroom[0][1],
    ),
    sz = Math.hypot(
      workroom[2][0] - workroom[1][0],
      workroom[2][1] - workroom[1][1],
    );
  const yaw = -Math.atan2(
    workroom[1][1] - workroom[0][1],
    workroom[1][0] - workroom[0][0],
  );
  const cream = 0xe9e5d9,
    red = 0xa22f30,
    metal = 0x484f4f;
  // Keep the workroom corners grounded on the sloping bank. The flat gallery
  // carries the small exposed optic; the larger lantern belongs to Brockton.
  m.box(sx, 4.52, sz, cream, 0, 3.25, 0);
  m.box(sx + 0.12, 0.13, sz + 0.12, 0xc5c1b5, 0, 5.48, 0);
  const bands = [
    [5.53, 1.0],
    [5.76, 0.85],
    [6.13, 0.7],
    [6.55, 0.6],
    [7.48, 0.52],
    [8.49, 0.45],
    [10.14, 0.36],
    [10.39, 0.51],
  ];
  function corner(h: number, s: number, i: number) {
    return new THREE.Vector3(
      ((i === 0 || i === 3 ? -1 : 1) * sx * s) / 2,
      h,
      ((i < 2 ? -1 : 1) * sz * s) / 2,
    );
  }
  for (let k = 1; k < bands.length; k++) {
    const [y0, s0] = bands[k - 1],
      [y1, s1] = bands[k];
    const p: THREE.Vector3[] = [];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4,
        a = corner(y0, s0, i),
        b = corner(y0, s0, j),
        c = corner(y1, s1, j),
        d = corner(y1, s1, i);
      p.push(a, c, b, a, d, c);
    }
    m.add(surface(p), k === 5 ? red : cream);
  }
  m.box(sx * 0.53, 0.12, sz * 0.53, 0xbbb8ab, 0, 10.44, 0);
  for (let i = 0; i < 4; i++) {
    const a = corner(10.95, 0.49, i),
      b = corner(10.95, 0.49, (i + 1) % 4);
    beam(m, a, b, 0.035, metal);
    for (let j = 0; j < 3; j++) {
      const q = a.clone().lerp(b, j / 3);
      m.box(0.045, 0.48, 0.045, metal, q.x, 10.7, q.z);
    }
  }
  // Service access, antennae and the paired foghorns visible on the seaward face.
  m.box(0.83, 1.72, 0.06, 0x777c70, -0.9, 4.35, sz / 2 + 0.035);
  for (const x of [-0.7, -0.37])
    m.box(0.042, 2.85, 0.08, metal, x, 6.69, sz * 0.408);
  for (let j = 0; j < 9; j++)
    m.box(0.37, 0.031, 0.08, metal, -0.535, 5.51 + j * 0.31, sz * 0.408);
  m.add(
    new THREE.CylinderGeometry(0.026, 0.043, 1.91, 6),
    metal,
    0.82,
    11.45,
    -0.35,
  );
  for (const x of [-0.51, 0.51])
    m.add(
      new THREE.ConeGeometry(0.17, 0.48, 8).rotateX(Math.PI / 2),
      metal,
      x,
      9.49,
      -1.14,
    );
  m.add(new THREE.CylinderGeometry(0.14, 0.2, 0.4, 8), metal, 0, 10.71, 0);
  m.add(new THREE.CylinderGeometry(0.15, 0.15, 0.35, 10), red, 0, 11.08, 0);
  const group = m.finish('Prospect Point Light · LL 392');
  group.rotation.y = yaw;
  group.position.set(center[0], 0, center[1]);
  // Use the scene time uniform for the real 2-second isophase signal. The
  // optic is geometry, so no dynamic lights or postprocessing are needed.
  const lens = new THREE.MeshBasicMaterial({ color: 0xff3330 });
  lens.onBeforeCompile = (s) => {
    s.uniforms.uLightTime = e.uniforms.time;
    s.fragmentShader =
      'uniform float uLightTime;\n' +
      s.fragmentShader.replace(
        '#include <color_fragment>',
        '#include <color_fragment>\n diffuseColor.rgb *= mix(0.085, 1.0, step(fract(uLightTime * 0.5),0.5));',
      );
  };
  const optic = new THREE.Mesh(new THREE.SphereGeometry(0.145, 8, 6), lens);
  optic.position.set(0, 11.5, 0);
  group.add(optic);
  e.terrain.add(group);
  (e.data.stanleyParkObstacles ??= []).push({
    ring: workroom,
    minY: 0,
    maxY: 10.5,
  });
}

export function addProspectLookout(engine: CityEngine) {
  lookoutDeck(engine);
  lightTower(engine);
}
