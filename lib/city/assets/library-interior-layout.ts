/** Metres in the Central Branch civic pivot. +X points to Georgia, +Z to Hamilton. */
export const LIBRARY_CORE = { minX: -28, maxX: 32, minZ: -23, maxZ: 11.2 };
export const LIBRARY_ROOF_VOID = { minX: -7, maxX: 7, minZ: -14, maxZ: -1.8 };
export const LIBRARY_LIFT = { x: 3.4, z: -22.25, width: 7.1, depth: 1.4 };
export const LIBRARY_STAIRS = {
  minX: -3,
  maxX: 3,
  bottomZ: -3,
  topZ: -14,
  steps: 30,
  dividerX: -1,
};
export const LIBRARY_LEVELS = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const;
export const LIBRARY_STOREY = 5;
export const libraryFloorY = (level: number) =>
  1.2 + (level - 2) * LIBRARY_STOREY;

export interface LibrarySolid {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}
export function libraryRect(
  x: number,
  z: number,
  width: number,
  depth: number,
): LibrarySolid {
  return {
    minX: x - width / 2,
    maxX: x + width / 2,
    minZ: z - depth / 2,
    maxZ: z + depth / 2,
  };
}

// Three fixed panes divide the indoor community rooms from the rooftop terrace.
export const LIBRARY_TERRACE_GLAZING = [
  [-27.9, -11],
  [-7, 7],
  [11, 31.8],
] as const;

const bridgeCentres = [-12, 12] as const;
export type LibraryArcPoint = [x: number, z: number];
type GallerySection = { inner: LibraryArcPoint; outer: LibraryArcPoint };
type GalleryRail = { a: LibraryArcPoint; b: LibraryArcPoint };
// Sample the same section lines as the built 12-bay Homer colonnade, including its angled end faces.
export const LIBRARY_GALLERY_SECTIONS: readonly GallerySection[] = Array.from(
  { length: 13 },
  (_, i) => {
    const t = ((230 + (i * 79.5) / 12) * Math.PI) / 180;
    const point = (inset: number): LibraryArcPoint => [
      1.9 + (46.4 - inset) * Math.cos(t),
      -6.85 + (34 - inset) * Math.sin(t),
    ];
    return { inner: point(7.7), outer: point(3.55) };
  },
);

function interpolateZ(a: LibraryArcPoint, b: LibraryArcPoint, x: number) {
  return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]);
}
export function libraryGalleryZ(x: number, side: 'inner' | 'outer') {
  for (let i = 1; i < LIBRARY_GALLERY_SECTIONS.length; i++) {
    const a = LIBRARY_GALLERY_SECTIONS[i - 1][side],
      b = LIBRARY_GALLERY_SECTIONS[i][side];
    if (x <= b[0]) return interpolateZ(a, b, x);
  }
  return LIBRARY_GALLERY_SECTIONS[LIBRARY_GALLERY_SECTIONS.length - 1][side][1];
}
const isReadingGalleryLevel = (level: number) => level >= 3 && level <= 6;
const readingBridges = bridgeCentres.map((x) => {
  const end =
    Math.min(
      libraryGalleryZ(x - 1.7, 'inner'),
      libraryGalleryZ(x + 1.7, 'inner'),
    ) - 0.05;
  return { minX: x - 1.7, maxX: x + 1.7, minZ: end, maxZ: -22.83 };
});
export function libraryFloorExtensions(level: number): readonly LibrarySolid[] {
  return isReadingGalleryLevel(level) ? readingBridges : [];
}

function galleryRails(): GalleryRail[] {
  const rails: GalleryRail[] = [];
  const sections = LIBRARY_GALLERY_SECTIONS;
  const first = sections[0],
    last = sections[sections.length - 1];
  rails.push(
    { a: first.outer, b: first.inner },
    { a: last.inner, b: last.outer },
  );
  for (let i = 1; i < sections.length; i++) {
    const a = sections[i - 1].inner,
      b = sections[i].inner;
    const cuts = [
      a[0],
      ...bridgeCentres
        .flatMap((x) => [x - 1.75, x + 1.75])
        .filter((x) => x > a[0] && x < b[0]),
      b[0],
    ].sort((a, b) => a - b);
    for (let j = 1; j < cuts.length; j++) {
      const u = cuts[j - 1],
        v = cuts[j],
        mid = (u + v) / 2;
      if (bridgeCentres.some((x) => Math.abs(x - mid) < 1.75)) continue;
      rails.push({
        a: [u, interpolateZ(a, b, u)],
        b: [v, interpolateZ(a, b, v)],
      });
    }
  }
  return rails;
}
export const LIBRARY_GALLERY_RAILS = galleryRails();

export function libraryGalleryContains(level: number, x: number, z: number) {
  if (!isReadingGalleryLevel(level) || z > -24 || z < -38) return false;
  const sections = LIBRARY_GALLERY_SECTIONS;
  for (let i = 1; i < sections.length; i++) {
    const a = sections[i - 1],
      b = sections[i];
    if (
      x < Math.min(a.inner[0], a.outer[0]) ||
      x > Math.max(b.inner[0], b.outer[0])
    )
      continue;
    // Convex quad: all four signed edge distances have the same sign, or fall on a shared seam.
    const corners = [a.inner, b.inner, b.outer, a.outer];
    let positive = false,
      negative = false;
    for (let j = 0; j < 4; j++) {
      const p = corners[j],
        q = corners[(j + 1) % 4];
      const cross = (q[0] - p[0]) * (z - p[1]) - (q[1] - p[1]) * (x - p[0]);
      if (cross > 1e-6) positive = true;
      if (cross < -1e-6) negative = true;
      if (positive && negative) break;
    }
    if (!(positive && negative)) return true;
  }
  return false;
}

export function libraryGalleryRailBlocks(
  level: number,
  x: number,
  z: number,
  radius: number,
) {
  if (!isReadingGalleryLevel(level) || z > -24 || z < -38) return false;
  return LIBRARY_GALLERY_RAILS.some(({ a, b }) => {
    const dx = b[0] - a[0],
      dz = b[1] - a[1];
    const t = Math.max(
      0,
      Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)),
    );
    return (
      (x - a[0] - t * dx) ** 2 + (z - a[1] - t * dz) ** 2 <
      (radius + 0.055) ** 2
    );
  });
}

export const LIBRARY_LEVEL_NAMES: Readonly<Record<number, string>> = {
  1: 'Lower Level · Meeting rooms',
  2: 'Fiction & Borrowing Services',
  3: 'Inspiration Lab & Computers',
  4: 'Business, Science & Technology',
  5: 'Quiet Floor · Art & Periodicals',
  6: 'Music, History & Maps',
  7: 'Special Collections',
  8: 'Reading Room & Theatre',
  9: 'Roof Garden & Community Spaces',
};

export type LibraryFixtureKind =
  | 'shelves'
  | 'low-shelves'
  | 'carrel'
  | 'reading'
  | 'computers'
  | 'help'
  | 'self-check'
  | 'meeting'
  | 'partition'
  | 'archive'
  | 'microfilm'
  | 'map'
  | 'periodicals'
  | 'booth'
  | 'sofa'
  | 'column'
  | 'display'
  | 'planter'
  | 'patio'
  | 'garden-bench'
  | 'theatre'
  | 'screen'
  | 'bridge-rail'
  | 'stair-seat'
  | 'lift';
export interface LibraryFixture {
  kind: LibraryFixtureKind;
  x: number;
  z: number;
  width: number;
  depth: number;
}

function floorFixtures(level: number): LibraryFixture[] {
  const result: LibraryFixture[] = [];
  function add(
    kind: LibraryFixtureKind,
    x: number,
    z: number,
    width: number,
    depth: number,
  ) {
    result.push({ kind, x, z, width, depth });
  }
  // Set columns on the facade grids and leave the straight route between the public doors and escalators clear.
  for (const x of [-26, -10, 15, 30]) {
    for (const z of [-21, 8.9]) {
      if (level < 9 || z < 0) add('column', x, z, 0.88, 0.88);
    }
  }
  if (level !== 9) {
    for (const x of [-26, 30]) add('column', x, -8.4, 0.88, 0.88);
  }
  add(
    'lift',
    LIBRARY_LIFT.x,
    LIBRARY_LIFT.z,
    LIBRARY_LIFT.width,
    LIBRARY_LIFT.depth,
  );

  if (level === 1) {
    // The public lower-level conference precinct. The separate children's wing is signed at its closed door.
    for (const x of [-15.8, 17.6]) {
      add('partition', x, -10.4, 17.5, 0.35);
      add('partition', x - 8.6, -3.2, 0.3, 14.1);
      add('partition', x + 8.6, -4.9, 0.3, 10.7);
      add('meeting', x, -5, 7, 2.8);
      add('display', x, -9.8, 3.4, 0.3);
    }
    add('partition', -21, 6.4, 12.8, 0.35);
    add('meeting', 19, 5.5, 5.4, 2.6);
  }
  if (level >= 2 && level <= 6) {
    for (const x of [-23.2, -19.5, -15.8, 17.7, 21.4, 25.1]) {
      if (level === 3 && x > 0) continue;
      if (level === 5 && x < -19) continue;
      add(
        level === 2 && x < -20 ? 'low-shelves' : 'shelves',
        x,
        -0.7,
        1.08,
        6.4,
      );
    }
    for (const x of [-20.0, 21.9]) {
      add('reading', x, -16.9, 4.6, 2.7);
    }
    if (level >= 3) {
      for (const x of bridgeCentres)
        for (const side of [-1, 1]) {
          const edge = x + side * 1.62;
          const end = libraryGalleryZ(edge, 'inner');
          add('bridge-rail', edge, (-23 + end) / 2, 0.12, -23 - end);
        }
      // Individual carrels face the city. Their actual footprints leave the entire interior curve walkable.
      for (const x of [-16, -6.5, 2.8, 13.6, 20])
        add('carrel', x, libraryGalleryZ(x, 'outer') + 1.22, 2.15, 1.42);
    }
  }
  if (level === 9) {
    const v = LIBRARY_ROOF_VOID;
    for (const x of [v.minX, v.maxX])
      add('bridge-rail', x, (v.minZ + v.maxZ) / 2, 0.1, v.maxZ - v.minZ);
    for (const direction of [-1, 1])
      add('bridge-rail', direction * 5, v.minZ, 4, 0.1);
    add('bridge-rail', 0, v.maxZ, v.maxX - v.minX, 0.1);
  }
  switch (level) {
    case 2:
      add('help', -8.4, 4.2, 6, 1.2);
      add('self-check', 8, 5.2, 4, 1.1);
      add('display', -21.4, 5.3, 5.1, 1.0);
      add('low-shelves', -17.9, -8.4, 6.8, 1.2);
      add('reading', 20.8, 5.8, 4.8, 2.8);
      break;
    case 3:
      add('booth', -19.1, -8.6, 6.4, 3);
      for (const z of [-8.5, -0.8, 5.5]) add('computers', 20.4, z, 11.2, 3.3);
      add('help', 9.9, 5, 3.2, 1.1);
      break;
    case 4:
      add('help', 8.6, 4.8, 3.7, 1.3);
      add('meeting', -18.4, 5.5, 5.4, 2.8);
      add('computers', 21.3, -8.5, 8.1, 2.7);
      break;
    case 5:
      add('periodicals', -22.4, -0.3, 2.2, 7);
      add('periodicals', -23.7, 6.2, 5.4, 1.1);
      add('sofa', -16.3, 5.9, 3.2, 1.3);
      add('reading', 20.1, 6.2, 5, 2.7);
      break;
    case 6:
      add('map', -18.6, 5.2, 6.2, 2.5);
      add('low-shelves', 21.5, -8.6, 8, 1.0);
      add('help', 9.9, 5, 3.2, 1.1);
      break;
    case 7:
      // This part of the floor is staff-only. Its envelope doubles as the collision volume.
      add('archive', -18.8, -7.2, 18.4, 31.6);
      add('help', 12.4, 3.9, 5.8, 1.3);
      add('microfilm', 22.5, -10.6, 7.2, 2.8);
      add('reading', 17.9, -17.1, 6.8, 3.0);
      add('display', 25.5, -0.2, 4.5, 1.7);
      add('shelves', 18.2, -3.6, 1.2, 6.1);
      break;
    case 8:
      for (const x of [-14.8, -20.6]) {
        add('reading', x, -11.5, 4.3, 2.8);
        add('sofa', x, 3.7, 3.6, 1.4);
      }
      add('screen', 22, -18.1, 11.2, 0.42);
      for (const z of [-12, -9.2, -6.4, -3.6]) add('theatre', 22, z, 10.8, 1.4);
      add('partition', 14.45, -10, 0.4, 19.8);
      add('partition', 22.9, 1.8, 13.3, 0.4);
      for (const x of [-4.35, 4.35]) add('stair-seat', x, -8.5, 2.7, 11);
      break;
    case 9:
      for (const x of [-19.5, 0, 20.0]) {
        add('planter', x, 5.4, 11.7, 3.2);
        add('garden-bench', x - 1.8, 2.95, 4.3, 0.95);
      }
      for (const x of [-10, 10]) add('patio', x, 8.15, 3.0, 2);
      add('meeting', 19.8, -11.9, 8.3, 3.2);
      add('sofa', -19.8, -13.0, 3.5, 1.3);
      break;
  }
  return result;
}

export const LIBRARY_FIXTURES: Readonly<
  Record<number, readonly LibraryFixture[]>
> = Object.fromEntries(
  LIBRARY_LEVELS.map((level) => [level, floorFixtures(level)]),
);

const floorSolids: Readonly<Record<number, readonly LibrarySolid[]>> =
  Object.fromEntries(
    LIBRARY_LEVELS.map((level) => {
      const solids = LIBRARY_FIXTURES[level].map((f) =>
        libraryRect(f.x, f.z, f.width, f.depth),
      );
      solids.push(libraryRect(6, 2.02, 3.98, 0.16));
      if (level === 8) solids.push(libraryRect(5.5, -2.79, 0.1, 0.1));
      if (level === 9) solids.push(libraryRect(5.15, -14.65, 0.1, 0.1));
      if (level === 9)
        for (const [left, right] of LIBRARY_TERRACE_GLAZING) {
          solids.push(
            libraryRect((left + right) / 2, -1.7, right - left, 0.16),
          );
        }
      return [level, solids];
    }),
  );
export function libraryFloorSolids(level: number): readonly LibrarySolid[] {
  return floorSolids[level] ?? [];
}
