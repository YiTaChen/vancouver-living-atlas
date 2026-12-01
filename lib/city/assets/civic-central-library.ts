import * as THREE from 'three';
import { CivicMeshBuilder } from './civic-mesh-builder';

type Point = [x: number, z: number];
type Colour = THREE.ColorRepresentation;

const STONE = 0xc19983;
const EDGE = 0xd0af99;
const DARK_STONE = 0xaa8070;
const GLASS = 0x405b63;
const PALE_GLASS = 0x65818a;
const METAL = 0x788185;

// Local +X follows the block from Robson toward W Georgia and +Z toward Hamilton.
// The library, concourse and office are parts of the same OSM structure (193).
function prism(
  mesh: CivicMeshBuilder,
  ring: Point[],
  bottom: number,
  top: number,
  colour: Colour,
) {
  const shape = new THREE.Shape(ring.map(([x, z]) => new THREE.Vector2(x, -z)));
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: top - bottom,
    bevelEnabled: false,
  });
  mesh.add(geometry.rotateX(-Math.PI / 2), colour, 0, bottom, 0);
}

function band(
  mesh: CivicMeshBuilder,
  outside: Point[],
  inside: Point[],
  bottom: number,
  top: number,
  colour: Colour,
) {
  prism(mesh, [...outside, ...inside.slice().reverse()], bottom, top, colour);
}

function span(
  mesh: CivicMeshBuilder,
  a: Point,
  b: Point,
  base: number,
  height: number,
  depth: number,
  colour: Colour,
) {
  const dx = b[0] - a[0],
    dz = b[1] - a[1];
  mesh.box(
    Math.hypot(dx, dz),
    height,
    depth,
    colour,
    (a[0] + b[0]) / 2,
    base + height / 2,
    (a[1] + b[1]) / 2,
    -Math.atan2(dz, dx),
  );
}

function ellipse(angle: number, inset: number): Point {
  return [
    1.9 + (46.4 - inset) * Math.cos(angle),
    -6.85 + (34 - inset) * Math.sin(angle),
  ];
}

function arcade(
  mesh: CivicMeshBuilder,
  from: number,
  to: number,
  bays: number,
  detail: boolean,
) {
  const arc = (inset: number) =>
    Array.from({ length: bays + 1 }, (_, i) =>
      ellipse(((from + ((to - from) * i) / bays) * Math.PI) / 180, inset),
    );
  const rim = arc(0),
    back = arc(3.6);
  // The crown is open to daylight. Three dark glazed levels below sit behind
  // the granite-coloured piers, generating actual shadows above the sidewalk.
  band(mesh, arc(3.0), arc(3.5), 0.6, 28.65, GLASS);
  band(mesh, rim, back, -2, 0.75, DARK_STONE);
  for (const [low, high] of [
    [7.45, 9.45],
    [17.6, 20.0],
    [27.8, 30.15],
    [37.9, 40.0],
  ]) {
    band(mesh, rim, back, low, high, STONE);
    band(mesh, arc(-0.13), arc(0.3), high - 0.24, high, EDGE);
  }
  for (let i = 0; i <= bays; i++) {
    const p = rim[i],
      inside = back[i];
    const angle = ((from + ((to - from) * i) / bays) * Math.PI) / 180;
    const yaw = -Math.atan2(34 * Math.cos(angle), -46.4 * Math.sin(angle));
    mesh.box(
      1.25,
      38.2,
      2.1,
      STONE,
      (p[0] * 2 + inside[0]) / 3,
      19,
      (p[1] * 2 + inside[1]) / 3,
      yaw,
    );
    if (i === bays) continue;
    const next = rim[i + 1],
      nextInside = back[i + 1];
    const mid: Point = [(p[0] + next[0]) / 2, (p[1] + next[1]) / 2];
    const midInside: Point = [
      (inside[0] + nextInside[0]) / 2,
      (inside[1] + nextInside[1]) / 2,
    ];
    mesh.box(
      0.24,
      28.6,
      0.26,
      METAL,
      midInside[0] * 0.72 + mid[0] * 0.28,
      14.3,
      midInside[1] * 0.72 + mid[1] * 0.28,
      yaw,
    );
    if (detail) {
      for (const height of [3.8, 12.3, 15.3, 23.0, 26.1]) {
        span(
          mesh,
          arcPoint(p, inside, 0.72),
          arcPoint(next, nextInside, 0.72),
          height,
          0.12,
          0.18,
          METAL,
        );
      }
      mesh.box(0.54, 37.8, 0.5, EDGE, p[0], 19.0, p[1], yaw);
    }
  }
}

function arcPoint(a: Point, b: Point, t: number): Point {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

// The separate, lower screen sweeps past the entry plaza and toward the
// Federal Office Tower. Its concave inner face encloses the glass-roofed hall.
const PROMENADE: Point[] = [
  [-65.8, -6.1],
  [-60.4, 3.0],
  [-53.9, 11.5],
  [-46.1, 18.8],
  [-36.6, 22.9],
  [-27.0, 27.1],
  [-16.5, 30.8],
  [-8.0, 32.2],
  [2, 33.3],
  [13.0, 32.6],
  [23.9, 30.4],
  [31.2, 27.9],
  [39.1, 23.6],
  [47.2, 18.8],
  [54.6, 12.65],
  [60.9, 4.1],
  [67.2, -7.2],
];

// Rather than extend all the upper galleries across the plaza, stop the
// closed lower volume at the main horizontal glass concourse frontage.
function readingGalleries(mesh: CivicMeshBuilder) {
  const start = (136 * Math.PI) / 180,
    sweep = (268 * Math.PI) / 180;
  const perimeter = Array.from({ length: 35 }, (_, i) =>
    ellipse(start + (sweep * i) / 34, 3.65),
  );
  prism(mesh, perimeter, -2, 0.8, DARK_STONE);
  prism(mesh, perimeter, 27.98, 28.5, 0x8d8474);
}

function promenade(mesh: CivicMeshBuilder, detail: boolean) {
  const inside = PROMENADE.map(([x, z]): Point => [x * 0.963, z - 1.6]);
  for (const [low, high] of [
    [18.5, 20],
    [24.0, 25.1],
    [28.25, 30],
  ]) {
    band(mesh, PROMENADE, inside, low, high, STONE);
  }
  for (let i = 0; i < PROMENADE.length - 1; i++) {
    const a = PROMENADE[i],
      b = PROMENADE[i + 1];
    const yaw = -Math.atan2(b[1] - a[1], b[0] - a[0]);
    // Full-height supports are interrupted by two tiers of rectangular openings.
    for (const fraction of [0, 0.5]) {
      const p = arcPoint(a, b, fraction),
        q = arcPoint(inside[i], inside[i + 1], fraction);
      const mid = arcPoint(p, q, 0.5);
      mesh.box(1.1, 30, 1.65, STONE, mid[0], 15, mid[1], yaw);
    }
    if (i >= 4 && i < 12) {
      const inA: Point = [a[0], 14.0],
        inB: Point = [b[0], 14.0];
      prism(
        mesh,
        [inA, inB, inside[i + 1], inside[i]],
        27.45,
        27.85,
        PALE_GLASS,
      );
      span(mesh, inA, inside[i], 27.85, 0.35, 0.36, METAL);
      if (detail)
        span(
          mesh,
          arcPoint(inA, inB, 0.5),
          arcPoint(inside[i], inside[i + 1], 0.5),
          27.85,
          0.16,
          0.17,
          METAL,
        );
    }
    if (i >= 2 && i <= 12) {
      // Dark storefront glazing faces Hamilton behind the projecting colonnade.
      span(mesh, [a[0], a[1] - 1.9], [b[0], b[1] - 1.9], 0, 8, 0.42, GLASS);
      span(mesh, a, b, 7.8, 0.9, 2.9, DARK_STONE);
    }
  }
  // The entrance to the glazed promenade is set back behind the two projecting
  // wings on the Robson end. The upper curtain is separated by a stone lintel.
  const doorLeft: Point = [-32.8, 14.2],
    doorRight: Point = [-34.4, 21.9];
  span(mesh, doorLeft, doorRight, -0.25, 27.15, 0.35, PALE_GLASS);
  span(mesh, doorLeft, doorRight, 4.4, 0.64, 1.1, DARK_STONE);
  for (let row = 1; row < 6; row++)
    span(mesh, doorLeft, doorRight, 4.6 + row * 3.6, 0.18, 0.46, METAL);
  for (let i = 0; i <= 4; i++) {
    const p = arcPoint(doorLeft, doorRight, i / 4);
    mesh.box(0.5, 27, 0.25, METAL, p[0], 13.5, p[1]);
  }
  span(mesh, [-34.7, 14.5], [-36.0, 21.1], 4.06, 0.3, 3.3, PALE_GLASS);

  // The east-side retail terraces step down toward Hamilton. The pointed
  // stone cheeks between shops support the projecting edge of the arcade.
  for (let i = 4; i < 12; i++) {
    const p = PROMENADE[i],
      q = PROMENADE[i + 1];
    const dx = q[0] - p[0],
      dz = q[1] - p[1],
      length = Math.hypot(dx, dz);
    const outward: Point = [-dz / length, dx / length];
    const forward = (point: Point, depth: number): Point => [
      point[0] + depth * outward[0],
      point[1] + depth * outward[1],
    ];
    const shopA = forward(p, 2.4),
      shopB = forward(q, 2.4);
    const roofA = forward(p, 1.1),
      roofB = forward(q, 1.1);
    prism(mesh, [p, q, shopB, shopA], -1.5, 7.4, DARK_STONE);
    span(mesh, shopA, shopB, 1.0, 5.6, 0.18, GLASS);
    prism(mesh, [p, q, roofB, roofA], 7.4, 12.1, STONE);
    span(mesh, roofA, roofB, 8.3, 2.9, 0.18, GLASS);
    const section = new THREE.Shape();
    section.moveTo(-0.8, 0);
    section.lineTo(3.0, 0);
    section.lineTo(3.0, 6.8);
    section.lineTo(1.15, 12.0);
    section.lineTo(0.18, 18.5);
    section.lineTo(-0.8, 18.5);
    section.closePath();
    mesh.add(
      new THREE.ExtrudeGeometry(section, { depth: 0.68, bevelEnabled: false }),
      STONE,
      p[0],
      0,
      p[1],
      -Math.atan2(outward[1], outward[0]),
    );
  }
  band(mesh, PROMENADE, inside, -2, 0.45, DARK_STONE);
}

// Four adjoining measured Vancouver roof parts (building 144133) make the
// terraced retail wing at Robson and Hamilton. Their radial shop bays end
// beside the taller curved screen; the Robson entrance plaza stays open.
function robsonRetailWing(mesh: CivicMeshBuilder) {
  const back: Point[] = [
    [-61.7, 4.6],
    [-58.1, 10],
    [-53.5, 15.4],
    [-48.3, 20.3],
    [-42.7, 24.5],
    [-36.5, 28.1],
    [-30, 30.9],
    [-26.3, 32.2],
  ];
  const highFront: Point[] = [
    [-66.2, 8.5],
    [-61.7, 13.7],
    [-55.4, 20.3],
    [-49, 25.8],
    [-42.1, 30.7],
    [-34.9, 34.8],
    [-30.3, 38.0],
  ];
  const midFront: Point[] = [
    [-65.1, 16.7],
    [-61.9, 20.4],
    [-56.9, 25],
    [-52.1, 28.9],
    [-42.3, 35.6],
    [-37.6, 38.9],
  ];
  const shops = [
    { back, front: highFront, top: 15.23 },
    { back: highFront.slice(1, -1), front: midFront, top: 11.63 },
    {
      back: [midFront[1], midFront[2]],
      front: [
        [-66.8, 24.7],
        [-62.1, 29.6],
      ] as Point[],
      top: 5.85,
    },
    {
      back: [midFront[3], midFront[4]],
      front: [
        [-55.5, 33.7],
        [-45.7, 40.5],
      ] as Point[],
      top: 6.19,
    },
  ];
  for (const { back: rear, front, top } of shops) {
    const footprint = [...rear, ...front.slice().reverse()];
    prism(mesh, footprint, -2.7, top, STONE);
    prism(mesh, footprint, top, top + 0.08, 0x858b83);
    for (let i = 0; i < front.length - 1; i++) {
      const a = front[i],
        b = front[i + 1],
        start = arcPoint(a, b, 0.09),
        end = arcPoint(a, b, 0.91);
      // Tall transom glazing just under each projecting roof. Full-height
      // glazing on the two lowest storefronts faces the plaza.
      const sill = top < 8 ? -0.65 : top - 3.2;
      span(mesh, start, end, sill, top - 0.9 - sill, 0.28, GLASS);
      span(mesh, a, b, top - 0.46, 0.48, 0.65, EDGE);
      const pier = arcPoint(a, b, 0.48);
      mesh.box(
        0.3,
        top - 0.8 - sill,
        0.3,
        METAL,
        pier[0],
        (top - 0.8 + sill) / 2,
        pier[1],
        -Math.atan2(b[1] - a[1], b[0] - a[0]),
      );
    }
  }
  // Tapered side walls at the shop partitions slope down from the upper
  // walkway to the lower roof, visible in the southeast aerial view.
  for (let i = 1; i < highFront.length - 1; i++) {
    const inner = highFront[i],
      outer = midFront[i - 1];
    const dx = outer[0] - inner[0],
      dz = outer[1] - inner[1],
      depth = Math.hypot(dx, dz);
    const cheek = new THREE.Shape();
    cheek.moveTo(0, 11.6);
    cheek.lineTo(depth, 11.6);
    cheek.lineTo(depth, 12.25);
    cheek.lineTo(0, 15.85);
    cheek.closePath();
    mesh.add(
      new THREE.ExtrudeGeometry(cheek, { depth: 0.35, bevelEnabled: false }),
      STONE,
      inner[0],
      0,
      inner[1],
      -Math.atan2(dz, dx),
    );
  }
}

const OFFICE_EDGE: Point[] = [
  [38.4, 37.4],
  [38.4, 26.7],
  [46.0, 21.2],
  [53.8, 13.8],
  [61.0, 4.2],
  [67.0, -7.5],
  [72, -5.4],
  [80.7, -5.2],
  [81.0, 37.4],
];

function office(mesh: CivicMeshBuilder) {
  // A stone envelope with recessed-looking paired and triple-height glass
  // lights. Each pane is a single exposed quad, not a six-sided window box.
  prism(mesh, OFFICE_EDGE, -2, 80, STONE);
  const vertices: number[] = [],
    indices: number[] = [];
  for (let i = 0; i < OFFICE_EDGE.length; i++) {
    const a = OFFICE_EDGE[i],
      b = OFFICE_EDGE[(i + 1) % OFFICE_EDGE.length];
    const dx = b[0] - a[0],
      dz = b[1] - a[1],
      width = Math.hypot(dx, dz);
    const bays = Math.max(1, Math.round(width / 3.8));
    const nx = (dz / width) * 0.09,
      nz = (-dx / width) * 0.09;
    for (let k = 0; k < bays; k++) {
      const start = arcPoint(a, b, (k + 0.23) / bays);
      const end = arcPoint(a, b, (k + 0.77) / bays);
      for (let floor = 0; floor < 19; floor++) {
        const bottom = floor * 4.05 + (floor % 3 === 0 ? 1.32 : 0.28);
        const top = (floor + 1) * 4.05 - 0.23;
        const n = vertices.length / 3;
        vertices.push(
          start[0] + nx,
          bottom,
          start[1] + nz,
          start[0] + nx,
          top,
          start[1] + nz,
          end[0] + nx,
          top,
          end[1] + nz,
          end[0] + nx,
          bottom,
          end[1] + nz,
        );
        indices.push(n, n + 1, n + 2, n, n + 2, n + 3);
      }
    }
  }
  const panes = new THREE.BufferGeometry();
  panes.setIndex(indices);
  panes.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  mesh.add(panes, GLASS);
  // Crown shelves measured from the uppermost source-building parts.
  prism(
    mesh,
    [
      [38.4, 37.4],
      [38.4, 28.4],
      [50.7, 28.4],
      [50.7, 37.4],
    ],
    78,
    86,
    STONE,
  );
  prism(
    mesh,
    [
      [52.8, 37.4],
      [52.8, 17.7],
      [60.8, 17.7],
      [60.8, 10.1],
      [80.8, 10.1],
      [80.8, 22.5],
      [74.6, 22.5],
      [65.9, 31.5],
      [65.9, 37.4],
    ],
    78,
    86,
    STONE,
  );
  prism(
    mesh,
    [
      [71.4, -5.4],
      [80.7, -5.2],
      [80.7, 7.3],
      [71.4, 7.3],
    ],
    78,
    86,
    STONE,
  );
}

export function createCentralLibrary(detail: boolean): THREE.Group {
  const mesh = new CivicMeshBuilder();
  // Rectilinear stacks inside the curved reading galleries. The roof garden
  // is visible inside the open loggia from the city overview.
  mesh.box(60.2, 37.6, 34.3, GLASS, 2.1, 17.5, -5.9);
  mesh.box(60.5, 1.15, 34.6, EDGE, 2.1, 36.6, -5.9);
  mesh.box(59.1, 0.42, 33.3, 0x767b68, 2.1, 37.33, -5.9);
  mesh.box(46.5, 0.35, 11.8, 0x657650, 2.8, 37.69, -13.6);
  mesh.box(24, 0.37, 6.4, 0x81905e, -13.9, 37.69, 0.65);
  mesh.box(16.1, 2.35, 7.5, PALE_GLASS, 11.1, 38.55, 0.0);
  for (const y of [4.6, 8.85, 13.0, 17.05, 21.25, 25.55, 29.8, 34.2]) {
    mesh.box(60.5, 0.55, 34.7, STONE, 2.1, y, -5.9);
  }
  // Three separated curved sections follow the openings visible in the GIS
  // roof plan. The Hamilton frontage is open to the urban room below.
  readingGalleries(mesh);
  arcade(mesh, 136.0, 225.5, 12, detail);
  arcade(mesh, 230.0, 309.5, 12, detail);
  arcade(mesh, -42.0, 44.0, 12, detail);
  promenade(mesh, detail);
  robsonRetailWing(mesh);
  office(mesh);
  return mesh.finish('Vancouver Public Library · Central Branch');
}
