import {
  FacadeSurface,
  finishFacade,
  type Point2,
  type Point3,
} from './facade-surface';
import { CivicFacadeWall, civicRoof } from './civic-facade-wall';

// Reconciled heritage wings (OSM structure 189). The tall private-residences
// structure across the courtyard remains a separate generic city building.
const ring: Point2[] = [
  [-18.11, -21.64],
  [-0.71, -21.73],
  [-1.23, -3.48],
  [27.31, -3.56],
  [26.95, 12.79],
  [-17.95, 13.79],
];
const roofHouse: Point2[] = [
  [10.86, 3.98],
  [2.87, 4.16],
  [2.96, 5.16],
  [-8.58, 5.62],
  [-8.94, -6.37],
  [-1.15, -6.28],
  [-1.23, -3.48],
  [2.6, -3.49],
  [2.69, -2.02],
  [25.31, -1.92],
  [25.4, 7.44],
  [10.77, 7.53],
];
const masonry = 0xc1a180,
  ashlar = 0xd4c2a5,
  trim = 0xdac9a9,
  shadow = 0x826f57,
  granite = 0xaa9c85,
  bronze = 0x514438,
  brass = 0xb49a6e;
const panes = [0x586566, 0x758080, 0x657474, 0x95988c, 0x6d7776, 0x505959];

function roomWindow(
  w: CivicFacadeWall,
  u: number,
  y: number,
  width: number,
  h: number,
  seed: number,
  detail: boolean,
  stoneSurround: boolean,
) {
  const l = u - width / 2,
    r = u + width / 2;
  if (stoneSurround) {
    w.panel(l - 0.17, r + 0.17, y - 0.12, y + h + 0.185, trim, 0.034);
    w.panel(l - 0.09, r + 0.09, y - 0.04, y + h + 0.1, shadow, 0.044);
  }
  w.panel(l, r, y, y + h, 0x534e42, 0.062);
  w.panel(
    l + 0.08,
    r - 0.08,
    y + 0.07,
    y + h - 0.09,
    panes[seed % panes.length],
    0.073,
  );
  w.panel(
    l + 0.065,
    r - 0.065,
    y + h * 0.56,
    y + h * 0.56 + 0.073,
    0x4a4b42,
    0.084,
  );
  if (detail) {
    w.relief(l - 0.12, r + 0.12, y - 0.15, y - 0.025, 0.115, ashlar);
    if (seed % 6 === 2 || seed % 6 === 4)
      w.panel(l + 0.09, r - 0.09, y + h * 0.77, y + h - 0.1, 0xaca99b, 0.08);
  }
}

function stoneUrn(
  mesh: FacadeSurface,
  x: number,
  z: number,
  base: number,
  detail: boolean,
) {
  const profile = [
    [0, 0.3],
    [0.14, 0.32],
    [0.24, 0.15],
    [0.4, 0.19],
    [0.57, 0.31],
    [0.85, 0.3],
    [0.94, 0.37],
    [1.07, 0.18],
    [1.13, 0.08],
  ];
  const n = detail ? 8 : 5;
  for (let j = 1; j < profile.length; j++)
    for (let k = 0; k < n; k++) {
      const from = (2 * Math.PI * k) / n,
        to = (2 * Math.PI * (k + 1)) / n,
        p = (a: number, i: number): Point3 => [
          x + Math.cos(a) * profile[i][1],
          base + profile[i][0],
          z + Math.sin(a) * profile[i][1],
        ];
      mesh.quad(
        p(from, j - 1),
        p(to, j - 1),
        p(to, j),
        p(from, j),
        j % 3 === 0 ? 0xc6b394 : trim,
        [Math.cos((to + from) / 2), 0, Math.sin((to + from) / 2)],
      );
    }
}

function streetFacade(
  w: CivicFacadeWall,
  bays: number,
  georgia: boolean,
  detail: boolean,
) {
  w.panel(0, w.length, -3.4, 4.7, granite);
  w.panel(0, w.length, 4.7, 13.6, ashlar);
  w.panel(0, w.length, 13.6, 41.1, masonry);
  w.panel(0, w.length, 41.1, 47.25, ashlar);
  // The top parapet is a real void between rails; even the medium silhouette
  // picks up the urn pedestals and sky through the small baluster openings.
  w.relief(0, w.length, 13.17, 13.52, 0.22, trim);
  w.relief(0, w.length, 40.88, 41.08, 0.34, shadow);
  w.relief(0, w.length, 41.08, 41.43, 0.48, trim);
  w.relief(-0.05, w.length + 0.05, 46.26, 46.55, 0.27, trim);
  w.relief(0, w.length, 47.12, 47.31, 0.2, trim);
  w.relief(0, w.length, 47.86, 48.0, 0.18, trim);
  const spacing = (w.length - 0.8) / bays;
  const entry = georgia ? w.length * 0.5 : w.length * 0.58;
  // Howe climbs toward the corner. The public terrain samples are taken at
  // the shop glass; keeping a common sill would bury the Georgia-end doors.
  const pavement = (u: number) => {
    if (georgia) return 0;
    const x = w.point(u, 0)[0];
    if (x > 15) return 0.48 - (x - 15) * 0.12;
    return 0.94 - (x - 1) * 0.032;
  };
  for (let j = 0; j < bays; j++) {
    const u = 0.4 + (j + 0.5) * spacing,
      ground = pavement(u);
    w.panel(
      u - spacing * 0.39,
      u + spacing * 0.39,
      ground - 0.38,
      3.78,
      bronze,
      0.041,
    );
    w.panel(
      u - spacing * 0.36,
      u + spacing * 0.36,
      ground - 0.19,
      3.62,
      0x617271,
      0.058,
    );
    w.panel(u - 0.04, u + 0.04, ground - 0.23, 3.64, bronze, 0.073);
    w.panel(u - spacing * 0.39, u + spacing * 0.39, 2.67, 2.8, bronze, 0.08);
    // The tall windows along the restored promenade are distinct from the
    // upper hotel sash: mullions and multiple leaded lights behind a stone frame.
    const ww = spacing * 0.6;
    w.relief(u - ww / 2 - 0.16, u + ww / 2 + 0.16, 5.1, 9.7, 0.13, trim);
    w.panel(u - ww / 2, u + ww / 2, 5.27, 9.53, bronze, 0.148);
    w.panel(
      u - ww / 2 + 0.09,
      u + ww / 2 - 0.09,
      5.37,
      9.44,
      panes[(j + 3) % panes.length],
      0.16,
    );
    w.panel(u - 0.048, u + 0.048, 5.36, 9.45, bronze, 0.17);
    for (const y of [6.73, 8.15])
      w.panel(
        u - ww / 2 + 0.08,
        u + ww / 2 - 0.08,
        y,
        y + 0.065,
        bronze,
        0.171,
      );
    if (detail)
      for (const dx of [-0.24, 0.24])
        w.panel(
          u + dx * ww - 0.023,
          u + dx * ww + 0.023,
          5.36,
          9.44,
          bronze,
          0.172,
        );
    roomWindow(w, u, 10.63, 1.28, 1.9, 2 * j, detail, true);
    for (let floor = 0; floor < 8; floor++)
      roomWindow(
        w,
        u,
        14.45 + floor * 3.27,
        1.27,
        2.17,
        (floor * 3 + j * 5) % panes.length,
        detail,
        false,
      );
    roomWindow(w, u, 41.85, 1.38, 2.35, j + 2, detail, true);
    const lintel = 44.46;
    w.relief(u - 0.86, u + 0.86, lintel, lintel + 0.16, 0.24, trim);
    // Carved scrolls and key over each attic bay. The nearby view exposes
    // short flanking volutes beneath the cast-stone cap.
    w.mesh.triangle(
      w.point(u - 0.95, lintel + 0.12, 0.17),
      w.point(u, lintel + 0.65, 0.17),
      w.point(u + 0.95, lintel + 0.12, 0.17),
      0xc5b291,
      w.normal,
    );
    w.relief(u - 0.12, u + 0.12, lintel + 0.07, lintel + 0.6, 0.23, trim);
    if (detail)
      for (const side of [-1, 1])
        w.stroke(
          [u + side * 0.56, 44.75],
          [u + side * 0.78, 45.02],
          0.105,
          trim,
          0.2,
        );
    w.relief(u - 0.42, u + 0.42, 47.27, 47.88, 0.09, ashlar);
    if (j % 2 === 0) {
      for (let k = 0; k < (detail ? 5 : 3); k++) {
        const x = u + spacing * 0.48 + 0.2 * (k - (detail ? 2 : 1));
        w.panel(x - 0.049, x + 0.049, 47.28, 47.88, shadow, 0.1);
      }
    }
  }

  // On the Georgia side flags stand above the entrance marquee that faces
  // the Art Gallery. The second entrance canopy follows the Howe Street wing.
  const half = georgia ? 6.1 : 4.25,
    reach = georgia ? 3.1 : 2.75;
  w.relief(entry - half, entry + half, 3.92, 4.25, reach, 0x504b40);
  w.relief(
    entry - half - 0.08,
    entry + half + 0.08,
    4.25,
    4.4,
    reach + 0.08,
    brass,
  );
  w.text(
    georgia ? 'HOTEL GEORGIA' : 'GEORGIA',
    entry,
    4.38,
    georgia ? 0.57 : 0.4,
    brass,
    reach - 0.04,
  );
  for (const side of [-1, 1]) {
    const u = entry + side * 1.02;
    w.panel(u - 0.92, u + 0.92, pavement(u) - 0.35, 3.54, bronze, 0.1);
    w.panel(u - 0.72, u + 0.72, pavement(u) + 0.22, 3.12, 0x465752, 0.12);
    w.panel(
      u + side * 0.23 - 0.028,
      u + side * 0.23 + 0.028,
      pavement(u) + 0.88,
      pavement(u) + 1.52,
      brass,
      0.14,
    );
  }
  if (georgia) {
    for (let i = 0; i < 5; i++) {
      const u = entry + (i - 2) * 2.65,
        a = w.point(u, 5.65, 0.32),
        b = w.point(u, 8.48, 1.57);
      w.mesh.quad(
        a,
        w.point(u + 0.047, 5.65, 0.32),
        w.point(u + 0.047, 8.48, 1.57),
        b,
        bronze,
        w.normal,
      );
      w.mesh.quad(
        b,
        w.point(u + 0.9, 8.16, 1.7),
        w.point(u + 0.82, 7.2, 1.58),
        w.point(u, 7.47, 1.13),
        [0xab5b48, 0xa8b9b4, 0x8a9caa, 0xc8b689, 0x9b544b][i],
        w.normal,
      );
    }
  }
}

export function createHotelGeorgia(detail: boolean) {
  const mesh = new FacadeSurface();
  for (let i = 0; i < ring.length; i++) {
    const w = new CivicFacadeWall(mesh, ring[i], ring[(i + 1) % ring.length]);
    if (i === 5 || i === 4) {
      streetFacade(w, i === 5 ? 10 : 13, i === 5, detail);
      continue;
    }
    w.panel(0, w.length, -3.4, 47.8, 0xb89d80);
    w.relief(0, w.length, 47.76, 48, 0.15, shadow);
    const bays = Math.max(2, Math.floor(w.length / 3.65));
    for (let floor = 0; floor < 11; floor++)
      for (let j = 0; j < bays; j++)
        roomWindow(
          w,
          ((j + 0.5) * w.length) / bays,
          4.8 + floor * 3.78,
          1.23,
          1.92,
          floor + 2 * j,
          false,
          false,
        );
  }
  civicRoof(mesh, ring, 47.02, 0x807f74);
  for (let i = 0; i < roofHouse.length; i++) {
    const w = new CivicFacadeWall(
      mesh,
      roofHouse[i],
      roofHouse[(i + 1) % roofHouse.length],
    );
    w.panel(0, w.length, 47, 51.85, 0x9e9382);
    w.relief(0, w.length, 51.72, 52, 0.1, 0xa49d8e);
  }
  civicRoof(mesh, roofHouse, 52, 0x85837a);
  for (const [x, z] of [ring[0], ring[5], ring[4]])
    stoneUrn(mesh, x, z, 47.87, detail);

  // The corner blade is a slender upright element perpendicular to Howe,
  // faced toward both directions of travel. Its lettering reads downwards.
  const x = -17.48,
    sideA = new CivicFacadeWall(mesh, [x, 15.05], [x, 13.69]);
  const sideB = new CivicFacadeWall(mesh, [x, 13.69], [x, 15.05]);
  for (const w of [sideA, sideB]) {
    w.relief(0.04, w.length - 0.04, 11.7, 28.55, 0.075, 0x594c3b);
    w.panel(0.1, w.length - 0.1, 12, 28.31, 0x393b34, 0.084);
    w.panel(0.09, 0.15, 12.08, 28.3, brass, 0.091);
    w.panel(w.length - 0.15, w.length - 0.09, 12.08, 28.3, brass, 0.091);
    for (const [i, letter] of [...'GEORGIA'].entries())
      w.text(letter, w.length / 2, 25.82 - 1.91 * i, 1.46, 0xd2bc90, 0.094);
  }
  return finishFacade('Rosewood Hotel Georgia', detail, [
    {
      surface: mesh,
      role: 'historic Georgia and Howe wings',
      roughness: 0.84,
      metalness: 0.06,
    },
  ]);
}
