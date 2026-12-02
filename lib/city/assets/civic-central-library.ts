import * as THREE from 'three';
import { CivicMeshBuilder } from './civic-mesh-builder';
import {
  type Vertex,
  type Point,
  prism,
  band,
  span,
  face,
  arcPoint,
  STONE,
  EDGE,
  DARK_STONE,
  GLASS,
  METAL,
} from './civic-library-geometry';
import {
  buildPublicConcourse,
  buildStackShell,
} from './civic-library-public-shell';
import {
  libraryFloorY,
  LIBRARY_GALLERY_SECTIONS,
} from './library-interior-layout';
import { libraryConcourseY } from '../library-concourse';
import { PROMENADE } from './civic-library-glass';

function ellipse(angle: number, inset: number): Point {
  return [
    1.9 + (46.4 - inset) * Math.cos(angle),
    -6.85 + (34 - inset) * Math.sin(angle),
  ];
}

// The arcades close over the walking line at the two plaza ends. Beyond
// these bays the upper gallery projects over the sloping public approaches.
const groundBays = (from: number, bays: number): [number, number] => [
  from === 136 ? 2 : 0,
  from === -42 ? bays - 2 : bays,
];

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
  const [firstGroundBay, lastGroundBay] = groundBays(from, bays);
  if (from === 230) {
    // Clear sightlines through the Homer reading gallery. The tinted spandrels
    // remain below the sill and immediately above the balcony on each floor.
    for (let i = 0; i < bays; i++) {
      const a = back[i],
        b = back[i + 1];
      for (const level of [2, 3, 4, 5, 6, 7]) {
        const y = libraryFloorY(level);
        face(
          mesh,
          [a[0], y - 0.4, a[1]],
          [a[0], y + 0.72, a[1]],
          [b[0], y + 0.72, b[1]],
          [b[0], y - 0.4, b[1]],
          GLASS,
          true,
        );
      }
    }
  } else {
    const glassFace = arc(3),
      glassBack = arc(3.5);
    band(
      mesh,
      glassFace.slice(firstGroundBay, lastGroundBay + 1),
      glassBack.slice(firstGroundBay, lastGroundBay + 1),
      0.6,
      28.65,
      GLASS,
    );
    for (const [start, end] of [
      [0, firstGroundBay],
      [lastGroundBay, bays],
    ]) {
      if (start < end)
        band(
          mesh,
          glassFace.slice(start, end + 1),
          glassBack.slice(start, end + 1),
          5.3,
          28.65,
          GLASS,
        );
    }
  }
  band(
    mesh,
    rim.slice(firstGroundBay, lastGroundBay + 1),
    back.slice(firstGroundBay, lastGroundBay + 1),
    -2,
    0.75,
    DARK_STONE,
  );
  for (const [low, high] of [
    // The Homer reading carrels look over the dressed sill from a seated
    // position; the deeper lintels elsewhere carry no public reading decks.
    from === 230
      ? [libraryFloorY(3) - 1.25, libraryFloorY(3) + 0.76]
      : [7.45, 9.45],
    from === 230
      ? [libraryFloorY(5) - 1.55, libraryFloorY(5) + 0.8]
      : [17.6, 20.0],
    [27.8, 30.15],
    [37.9, 40.0],
  ]) {
    band(mesh, rim, back, low, high, STONE);
    // The pale dressed edge is flush against the main belt on three sides.
    const edge = arc(-0.045);
    for (let i = 0; i < bays; i++) {
      const a = edge[i],
        b = edge[i + 1];
      face(
        mesh,
        [a[0], high - 0.24, a[1]],
        [a[0], high, a[1]],
        [b[0], high, b[1]],
        [b[0], high - 0.24, b[1]],
        EDGE,
      );
    }
  }
  for (let i = 0; i <= bays; i++) {
    const p = rim[i],
      inside = back[i];
    const angle = ((from + ((to - from) * i) / bays) * Math.PI) / 180;
    const yaw = -Math.atan2(34 * Math.cos(angle), -46.4 * Math.sin(angle));
    const raised = i < firstGroundBay || i > lastGroundBay ? 5.4 : 0;
    mesh.box(
      1.25,
      38.2 - raised,
      2.1,
      STONE,
      (p[0] * 2 + inside[0]) / 3,
      19 + raised / 2,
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
    if (detail || i % 2 === 0)
      mesh.box(
        0.24,
        28.6 - raised,
        0.26,
        METAL,
        midInside[0] * 0.72 + mid[0] * 0.28,
        14.3 + raised / 2,
        midInside[1] * 0.72 + mid[1] * 0.28,
        yaw,
      );
    if (detail) {
      for (const height of [3.8, 12.3, 15.3, 23.0, 26.1]) {
        if (height < raised) continue;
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
      mesh.box(
        0.54,
        37.8 - raised,
        0.5,
        EDGE,
        p[0],
        19 + raised / 2,
        p[1],
        yaw,
      );
    }
  }
}

// Ring-shaped reading galleries frame the light wells around the rectangular
// stacks. Leave the middle open, including the public floors and central stair.
function readingGalleries(mesh: CivicMeshBuilder) {
  const lowWalk = libraryFloorY(2);
  for (const [from, to] of [
    [136, 225.5],
    [230, 309.5],
    [-42, 44],
  ]) {
    const arc = (inset: number) =>
      Array.from({ length: 13 }, (_, i) =>
        ellipse(((from + ((to - from) * i) / 12) * Math.PI) / 180, inset),
      );
    const outer =
      from === 230 ? LIBRARY_GALLERY_SECTIONS.map((s) => s.outer) : arc(3.55);
    const inner =
      from === 230 ? LIBRARY_GALLERY_SECTIONS.map((s) => s.inner) : arc(4.8);
    const [start, end] = groundBays(from, outer.length - 1);
    band(
      mesh,
      outer.slice(start, end + 1),
      inner.slice(start, end + 1),
      lowWalk - 0.24,
      lowWalk,
      DARK_STONE,
    );
    if (from === 230) {
      // Book-stack bridges at x=±12 land on the inner lip beside the carrels.
      for (const level of [3, 4, 5, 6]) {
        const y = libraryFloorY(level) - 0.028; // bridge landings finish on top
        for (let i = 0; i < outer.length - 1; i++) {
          const a = outer[i],
            b = outer[i + 1],
            c = inner[i + 1],
            d = inner[i];
          face(
            mesh,
            [a[0], y, a[1]],
            [d[0], y, d[1]],
            [c[0], y, c[1]],
            [b[0], y, b[1]],
            0xcbb69d,
            true,
          );
          face(
            mesh,
            [d[0], y - 0.25, d[1]],
            [d[0], y, d[1]],
            [c[0], y, c[1]],
            [c[0], y - 0.25, c[1]],
            EDGE,
            true,
          );
        }
      }
    }
    band(mesh, outer, inner, 27.98, 28.5, 0x8d8474);
  }
}

// Each bay has an actual reveal between its glazing line and a lit shop back.
// Keeping these separate lets the display counters, mullions and canopy return
// shift against one another as a visitor walks along the curve.
function shopfront(mesh: CivicMeshBuilder, a: Point, b: Point, bay: number) {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const nx = (b[1] - a[1]) / length,
    nz = (a[0] - b[0]) / length;
  const grade = libraryConcourseY((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
  const at = (fraction: number, y: number, depth: number): Vertex => [
    a[0] + fraction * (b[0] - a[0]) + depth * nx,
    grade + y,
    a[1] + fraction * (b[1] - a[1]) + depth * nz,
  ];
  const panel = (
    l: number,
    r: number,
    bottom: number,
    top: number,
    depth: number,
    colour: number,
  ) =>
    face(
      mesh,
      at(l, bottom, depth),
      at(l, top, depth),
      at(r, top, depth),
      at(r, bottom, depth),
      colour,
    );
  const colours = [0xcd735e, 0xd3b36d, 0x72a18a, 0x648c9c, 0xa47b94];
  const canopy = colours[bay % colours.length],
    dark = 0x586763,
    limestone = 0xd0b49b;
  const back = 0.68,
    front = 2.42;
  panel(0, 1, -0.55, 0.4, front, 0x9e9080);
  panel(0, 1, 0.4, 3.05, back, 0xecdcc5);
  // A display counter and illuminated goods or books stand behind the glazing.
  panel(0.09, 0.48, 0.41, 1.12, 1.7, 0xb98f70);
  face(
    mesh,
    at(0.09, 1.12, 1.18),
    at(0.09, 1.12, 1.7),
    at(0.48, 1.12, 1.7),
    at(0.48, 1.12, 1.18),
    0xe4d8b9,
    true,
  );
  for (let j = 0; j < 3; j++) {
    const l = 0.13 + j * 0.115,
      h = [0.38, 0.51, 0.31][(j + bay) % 3];
    panel(
      l,
      l + 0.066,
      1.13,
      1.13 + h,
      1.38,
      colours[(bay + j + 1) % colours.length],
    );
  }
  panel(0.08, 0.47, 1.91, 2.0, back + 0.16, 0xc0a383);
  for (let j = 0; j < 3; j++)
    panel(
      0.13 + j * 0.11,
      0.2 + j * 0.11,
      2,
      2.32,
      back + 0.13,
      colours[(bay + 3 + j) % colours.length],
    );
  // Set-back double entrance and flanking display window, with transom lights.
  panel(0.53, 0.9, 0.4, 2.75, 1.07, 0x7a9692);
  for (const fraction of [0.055, 0.502, 0.705, 0.914])
    panel(fraction, fraction + 0.11 / length, 0.41, 3.12, front, dark);
  panel(0.057, 0.925, 2.52, 2.65, front, 0x8a9e96);
  panel(0.057, 0.925, 2.69, 3.04, front - 0.08, 0xb1c6bb);
  panel(0.68, 0.696, 1.05, 1.56, 1.12, 0xe9d3a5);
  panel(0.71, 0.726, 1.05, 1.56, 1.12, 0xe9d3a5);
  for (const [l, r] of [
    [0, 0.053],
    [0.923, 1],
  ])
    panel(l, r, -0.5, 3.5, front + 0.03, limestone);
  // Projecting fascia with a light underside, as in the retail line in Safdie's photos.
  panel(0.04, 0.94, 3.12, 3.74, front + 0.46, canopy);
  face(
    mesh,
    at(0.04, 3.12, front - 0.09),
    at(0.04, 3.12, front + 0.46),
    at(0.94, 3.12, front + 0.46),
    at(0.94, 3.12, front - 0.09),
    0xe1cfad,
    true,
  );
  panel(0, 1, 3.75, 4.37, front, limestone);
  panel(0, 1, 4.37, 5.85, front - 0.22, 0xa5b8b0);
  for (const [l, r] of [
    [0, 0.09],
    [0.44, 0.55],
    [0.9, 1],
  ])
    panel(l, r, 4.37, 5.85, front, limestone);
  panel(0, 1, 5.85, 8.1, front, limestone);
  // Compressed row of little square lights below the taller urban-room windows.
  const y = (worldY: number) => worldY - grade;
  panel(0, 1, y(8.6), y(9.12), 1.72, STONE);
  for (const [l, r] of [
    [0, 0.16],
    [0.32, 0.65],
    [0.81, 1],
  ])
    panel(l, r, y(9.12), y(10.7), 1.72, STONE);
  panel(0, 1, y(10.7), y(12.45), 1.72, EDGE);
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
    if (i >= 2 && i <= 12) {
      span(mesh, a, b, 7.8, 0.9, 2.9, DARK_STONE);
    }
  }
  buildPublicConcourse(mesh, detail);

  for (let i = 2; i <= 13; i++)
    shopfront(mesh, PROMENADE[i], PROMENADE[i + 1], i);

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

function office(mesh: CivicMeshBuilder, detail: boolean) {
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
      // The city LOD reads the grouped three-storey openings as one light.
      // The close office façade adds the individual spandrels within each.
      const groupSize = detail ? 1 : 3;
      for (let floor = 0; floor < 19; floor += groupSize) {
        const bottom = floor * 4.05 + (floor % 3 === 0 ? 1.32 : 0.28);
        const top = Math.min(19, floor + groupSize) * 4.05 - 0.23;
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
  buildStackShell(mesh, detail);
  // Three separated curved sections follow the openings visible in the GIS
  // roof plan. The Hamilton frontage is open to the urban room below.
  readingGalleries(mesh);
  arcade(mesh, 136.0, 225.5, 12, detail);
  arcade(mesh, 230.0, 309.5, 12, detail);
  arcade(mesh, -42.0, 44.0, 12, detail);
  promenade(mesh, detail);
  robsonRetailWing(mesh);
  office(mesh, detail);
  return mesh.finish('Vancouver Public Library · Central Branch');
}
