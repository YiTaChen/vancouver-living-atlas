import { addLibraryConcourseGlass } from './civic-library-glass';
import * as THREE from 'three';
import {
  LIBRARY_CORE,
  LIBRARY_FIXTURES,
  LIBRARY_LEVELS,
  LIBRARY_GALLERY_RAILS,
  LIBRARY_GALLERY_SECTIONS,
  LIBRARY_STAIRS,
  LIBRARY_STOREY,
  LIBRARY_ROOF_VOID,
  LIBRARY_TERRACE_GLAZING,
  libraryFloorExtensions,
  libraryFloorY,
} from './library-interior-layout';
import { LibraryMesh } from './library-interior-mesh';
import {
  libraryFinishMaterial,
  libraryFloorFinish,
} from './library-interior-finishes';
import { addLibraryFixture } from './library-interior-furniture';
import { createLibrarySigns } from './library-interior-signs';

const C = LIBRARY_CORE,
  S = LIBRARY_STAIRS;
const stone = 0xcdbfab,
  rail = 0xb0bcc0,
  charcoal = 0x424849;
const carpet = [
  0, 0x928b80, 0xb1a998, 0x8d9290, 0x899193, 0x898c85, 0x93938b, 0x99958b,
  0x9d9a91, 0xb9bab3,
];

function plate(
  m: LibraryMesh,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  y: number,
  finish: number,
) {
  const w = maxX - minX,
    d = maxZ - minZ,
    x = (minX + maxX) / 2,
    z = (minZ + maxZ) / 2;
  m.box(x, y - 0.2, z, w, 0.39, d, 0xc9c5b7);
  m.quad(
    [minX, y, minZ],
    [minX, y, maxZ],
    [maxX, y, maxZ],
    [maxX, y, minZ],
    finish,
  );
}

function stairs(m: LibraryMesh, level: number) {
  const y = libraryFloorY(level),
    wood = level === 8,
    escalator = level >= 2 && level <= 7;
  const run = S.bottomZ - S.topZ,
    dz = run / S.steps,
    rise = LIBRARY_STOREY / S.steps;
  for (let i = 0; i < S.steps; i++) {
    const z = S.bottomZ - (i + 0.5) * dz,
      step = y + (i + 1) * rise;
    m.box(
      0,
      step - rise / 2 - 0.014,
      z,
      6,
      rise + 0.028,
      dz + 0.002,
      wood ? 0xc99063 : escalator ? 0x889396 : 0xbdb5a7,
    );
    m.box(
      0,
      step + 0.006,
      z + dz * 0.5 - 0.023,
      6,
      0.024,
      0.046,
      wood ? 0x98714d : escalator ? 0xc4b485 : 0x7b776e,
    );
  }
  const rails = escalator
    ? [S.minX + 0.08, S.dividerX, S.maxX - 0.08]
    : [S.minX + 0.08, S.maxX - 0.08];
  for (const x of rails) {
    m.sloped(
      x,
      S.bottomZ,
      S.topZ,
      y + 0.11,
      y + 5.11,
      0.12,
      escalator ? 0.76 : 0.17,
      escalator ? 0x859899 : rail,
    );
    m.sloped(
      x,
      S.bottomZ,
      S.topZ,
      y + 0.87,
      y + 5.87,
      0.13,
      0.1,
      escalator ? 0x33383b : rail,
    );
    if (!escalator)
      for (let i = 0; i <= 5; i++) {
        const t = i / 5;
        m.box(
          x,
          y + t * 5 + 0.45,
          S.bottomZ - run * t,
          0.065,
          0.9,
          0.065,
          rail,
        );
      }
  }
  if (wood) {
    // The 2018 grand staircase doubles as tiered timber seating on either side.
    for (const x of [-4.35, 4.35])
      for (let i = 0; i < 8; i++) {
        const z = S.bottomZ - (run * (i + 0.5)) / 8,
          top = y + ((i + 1) * 5) / 8;
        m.box(x, top - 0.33, z, 2.7, 0.66, run / 8, 0xc88c59);
        m.box(x, top - 0.08, z + run / 16 - 0.04, 2.63, 0.12, 0.07, 0xddaa76);
      }
  }
}

function gardenAndSkylight(m: LibraryMesh) {
  const y = libraryFloorY(9),
    roof = y + 3.85;
  // Only part of this storey is open to the sky. The civic colonnade remains visible across the deck.
  for (const [l, r] of [
    [C.minX, -3.3],
    [3.3, C.maxX],
  ]) {
    m.box((l + r) / 2, roof, -12.4, r - l, 0.34, 21.2, 0xb1b6ab);
    m.box((l + r) / 2, roof + 0.22, -14.4, r - l - 1.0, 0.15, 14.2, 0x778065);
  }
  for (const z of [-22.6, -19.7, -16.8, -13.9, -11, -8.1, -5.2, -2.3]) {
    // Skylight ribs follow the barrel over the public grand stair; spaces between ribs admit real sky.
    for (let i = 0; i < 8; i++) {
      const a = (Math.PI * i) / 8,
        b = (Math.PI * (i + 1)) / 8;
      const x0 = 3.45 * Math.cos(a),
        x1 = 3.45 * Math.cos(b);
      const y0 = roof + 1.15 * Math.sin(a),
        y1 = roof + 1.15 * Math.sin(b);
      m.quad(
        [x1, y1 - 0.12, z + 0.12],
        [x0, y0 - 0.12, z + 0.12],
        [x0, y0, z + 0.12],
        [x1, y1, z + 0.12],
        rail,
      );
      m.quad(
        [x0, y0, z + 0.12],
        [x0, y0, z - 0.12],
        [x1, y1, z - 0.12],
        [x1, y1, z + 0.12],
        rail,
      );
    }
  }
  for (const x of [-3.4, -2, 0, 2, 3.4]) {
    m.box(
      x,
      roof + 1.15 * Math.sqrt(Math.max(0, 1 - (x / 3.45) ** 2)),
      -12.5,
      0.1,
      0.1,
      21.5,
      rail,
    );
  }
  // Terrace glazing stops short around the walk-through doorways.
  for (const [l, r] of LIBRARY_TERRACE_GLAZING) {
    const z = -1.7;
    m.box((l + r) / 2, roof - 0.17, z, r - l, 0.25, 0.24, rail);
    for (let x = l; x <= r; x += 3.0)
      m.box(x, y + 1.72, z, 0.1, 3.44, 0.12, rail);
    m.box((l + r) / 2, y + 0.19, z, r - l, 0.16, 0.18, rail);
  }
  // The terrace paving alternates light and dark pavers, as visible in DA's elevated view.
  for (let ix = 0; ix < 39; ix++)
    for (let iz = 0; iz < 8; iz++) {
      const l = C.minX + ix * 1.5,
        r = l + 1.5,
        n = -1.64 + iz * 1.52,
        f = n + 1.52;
      if ((ix + iz) % 2 === 0)
        m.quad(
          [l, y + 0.008, n],
          [l, y + 0.008, f],
          [r, y + 0.008, f],
          [r, y + 0.008, n],
          0x777b78,
        );
    }
  for (const fixture of LIBRARY_FIXTURES[9]) {
    if (fixture.kind === 'planter' || fixture.kind === 'garden-bench')
      addLibraryFixture(m, fixture, 9, y);
  }
}

function visitorGlazing() {
  const y = libraryFloorY(9),
    vertices: number[] = [],
    indices: number[] = [];
  function pane(a: number[], b: number[], c: number[], d: number[]) {
    const k = vertices.length / 3;
    vertices.push(...a, ...b, ...c, ...d);
    indices.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  addLibraryConcourseGlass(pane);
  for (const [left, right] of LIBRARY_TERRACE_GLAZING) {
    pane(
      [left, y + 0.2, -1.7],
      [right, y + 0.2, -1.7],
      [right, y + 3.6, -1.7],
      [left, y + 3.6, -1.7],
    );
  }
  const v = LIBRARY_ROOF_VOID;
  for (const x of [v.minX, v.maxX])
    pane(
      [x, y + 0.14, v.minZ],
      [x, y + 0.14, v.maxZ],
      [x, y + 0.94, v.maxZ],
      [x, y + 0.94, v.minZ],
    );
  for (const [left, right, z] of [
    [v.minX, v.maxX, v.maxZ],
    [v.minX, S.minX, v.minZ],
    [S.maxX, v.maxX, v.minZ],
  ]) {
    pane(
      [left, y + 0.14, z],
      [right, y + 0.14, z],
      [right, y + 0.94, z],
      [left, y + 0.94, z],
    );
  }
  for (let i = 0; i < 8; i++) {
    const a = (Math.PI * i) / 8,
      b = (Math.PI * (i + 1)) / 8;
    const x0 = 3.45 * Math.cos(a),
      x1 = 3.45 * Math.cos(b);
    const y0 = y + 3.85 + 1.15 * Math.sin(a),
      y1 = y + 3.85 + 1.15 * Math.sin(b);
    pane([x0, y0, -22.66], [x0, y0, -2.14], [x1, y1, -2.14], [x1, y1, -22.66]);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshBasicMaterial({
      color: 0xb7dade,
      opacity: 0.15,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  mesh.name = 'Central Library curtain glass, concourse roof and roof terrace';
  mesh.userData.cameraCollision = true;
  // Both faces of these thin glazing sheets can share a single transparent pass.
  mesh.material.forceSinglePass = true;
  return mesh;
}

function readingArcade(m: LibraryMesh, y: number) {
  // The shell supplies the floor's thickness; this walking finish follows the same surveyed elliptical bays.
  for (let i = 1; i < LIBRARY_GALLERY_SECTIONS.length; i++) {
    const a = LIBRARY_GALLERY_SECTIONS[i - 1],
      b = LIBRARY_GALLERY_SECTIONS[i];
    const p = (v: [number, number]) => [v[0], y, v[1]];
    m.quad(
      p(a.outer),
      p(a.inner),
      p(b.inner),
      p(b.outer),
      i % 2 ? 0xb8a996 : 0xb5a794,
    );
  }
  for (const { a, b } of LIBRARY_GALLERY_RAILS) {
    const dx = b[0] - a[0],
      dz = b[1] - a[1],
      len = Math.hypot(dx, dz);
    const nx = (-dz * 0.052) / len,
      nz = (dx * 0.052) / len;
    const point = (p: [number, number], s: number, height: number) => [
      p[0] + s * nx,
      y + height,
      p[1] + s * nz,
    ];
    for (const height of [0.25, 1.0]) {
      const low = height - 0.055,
        high = height + 0.04;
      m.quad(
        point(a, 1, high),
        point(b, 1, high),
        point(b, -1, high),
        point(a, -1, high),
        rail,
      );
      m.quad(
        point(a, -1, low),
        point(b, -1, low),
        point(b, 1, low),
        point(a, 1, low),
        rail,
      );
      m.quad(
        point(a, 1, low),
        point(b, 1, low),
        point(b, 1, high),
        point(a, 1, high),
        rail,
      );
      m.quad(
        point(b, -1, low),
        point(a, -1, low),
        point(a, -1, high),
        point(b, -1, high),
        rail,
      );
    }
    const count = Math.max(1, Math.ceil(len / 2.2));
    for (let i = 0; i <= count; i++) {
      const t = i / count;
      m.box(
        a[0] + t * dx,
        y + 0.52,
        a[1] + t * dz,
        0.075,
        1.04,
        0.075,
        0x8c9b97,
      );
    }
  }
}

function publicArchitecture() {
  const m = new LibraryMesh();
  for (const level of LIBRARY_LEVELS) {
    const y = libraryFloorY(level);
    if (level === 1) plate(m, C.minX, C.maxX, C.minZ, C.maxZ, y, carpet[level]);
    else {
      const { minX, maxX, minZ, maxZ } =
        level === 9
          ? LIBRARY_ROOF_VOID
          : { minX: S.minX, maxX: S.maxX, minZ: S.topZ, maxZ: S.bottomZ };
      plate(m, C.minX, minX, C.minZ, C.maxZ, y, carpet[level]);
      plate(m, maxX, C.maxX, C.minZ, C.maxZ, y, carpet[level]);
      plate(m, minX, maxX, C.minZ, minZ, y, carpet[level]);
      plate(m, minX, maxX, maxZ, C.maxZ, y, carpet[level]);
    }
    // Structural columns, stair geometry and deck are retained when nearby even in orbit.
    for (const f of LIBRARY_FIXTURES[level])
      if (f.kind === 'column') addLibraryFixture(m, f, level, y);
    if (level < 9) stairs(m, level);
    if (level === 9)
      for (const f of LIBRARY_FIXTURES[9])
        if (f.kind === 'bridge-rail') addLibraryFixture(m, f, 9, y);
    if (level >= 3 && level <= 6) {
      readingArcade(m, y);
      for (const r of libraryFloorExtensions(level))
        plate(m, r.minX, r.maxX, r.minZ, r.maxZ, y, 0xa8a79b);
      for (const f of LIBRARY_FIXTURES[level])
        if (f.kind === 'bridge-rail') addLibraryFixture(m, f, level, y);
    }
  }
  // Lower Level is below the sloping city mesh. Its basement walls enclose the terrain aperture.
  const ll = libraryFloorY(1);
  m.box(C.minX + 0.08, ll + 2.4, -5.9, 0.16, 4.8, 34.2, stone);
  m.box(C.maxX - 0.08, ll + 2.4, -5.9, 0.16, 4.8, 34.2, stone);
  for (const z of [C.minZ + 0.08, C.maxZ - 0.08])
    m.box(2, ll + 2.4, z, 60, 4.8, 0.16, stone);
  gardenAndSkylight(m);
  return m.finish('Library public floors, bridges, escalators and roof garden');
}

function addCeiling(m: LibraryMesh, level: number, y: number) {
  if (level >= 9) return;
  const underside = y + LIBRARY_STOREY - 0.41;
  if (level >= 2 && level <= 7) {
    // The original core's service floors have a continuous sequence of shallow barrel soffits.
    // Leave the central circulation shaft open and align the long light fittings with their springing lines.
    for (const [left, right] of [
      [-27.8, -5.3],
      [6.1, 31.8],
    ]) {
      const bay = (right - left) / 4;
      for (let j = 0; j < 4; j++) {
        const begin = left + j * bay;
        for (let slice = 0; slice < 6; slice++) {
          const p = slice / 6,
            q = (slice + 1) / 6;
          const a = begin + p * bay,
            b = begin + q * bay;
          const bottom = y + 4.08;
          const ya = bottom + 0.45 * Math.sin(p * Math.PI),
            yb = bottom + 0.45 * Math.sin(q * Math.PI);
          m.quad(
            [a, ya, -22.8],
            [b, yb, -22.8],
            [b, yb, 10.8],
            [a, ya, 10.8],
            0xece6d7,
          );
        }
        for (const z of [-18, -10, -2, 6]) {
          m.box(begin + 0.09, y + 4.035, z, 0.22, 0.065, 5.4, 0x94998e);
          m.box(begin + 0.09, y + 3.99, z, 0.135, 0.035, 5.2, 0xfff5dc);
        }
      }
    }
  } else
    for (const x of [-21, -12, 11, 22]) {
      m.box(x, underside - 0.08, -5.9, 0.24, 0.15, 32.5, 0xa69f93);
      for (const z of [-17, -7, 3]) {
        m.box(x, underside - 0.16, z, 1.32, 0.13, 3.2, 0x8f9088);
        m.box(x, underside - 0.235, z, 1.14, 0.026, 3, 0xfff4d8);
      }
    }
  if (level === 2) {
    // Suspended entry wayfinding bridges the public passage without intruding into headroom.
    for (const x of [-2.06, 2.06])
      m.box(x, y + 3.95, -3.55, 0.03, 1.18, 0.03, charcoal);
  }
}

function levelDetail(level: number) {
  const m = new LibraryMesh(),
    y = libraryFloorY(level);
  addCeiling(m, level, y);
  for (const f of LIBRARY_FIXTURES[level]) {
    if (
      [
        'column',
        'bridge-rail',
        'stair-seat',
        'planter',
        'garden-bench',
      ].includes(f.kind)
    )
      continue;
    addLibraryFixture(m, f, level, y);
  }
  // Double-faced VPL wayfinding plinth and unobstructed overhead flight signs.
  m.box(6, y + 1.19, 2.02, 3.98, 1.82, 0.16, 0xdad6c8);
  m.box(6, y + 0.18, 2.02, 2.6, 0.36, 0.17, 0x877d70);
  if (level < 8) m.box(0, y + 3.12, -3.62, 4.56, 0.89, 0.12, 0x2e4144);
  if (level === 8) {
    m.box(5.5, y + 2.35, -2.79, 4.56, 0.89, 0.12, 0x2e4144);
    m.box(5.5, y + 1.14, -2.79, 0.095, 2.28, 0.095, rail);
  }
  if (level >= 2 && level < 9)
    m.box(0, y + 3.18, -14.65, 4.56, 0.89, 0.12, 0x2e4144);
  if (level === 9) {
    m.box(5.15, y + 2.35, -14.65, 4.56, 0.89, 0.12, 0x2e4144);
    m.box(5.15, y + 1.14, -14.65, 0.095, 2.28, 0.095, rail);
  }
  return m.finish('Library furnishings · ' + level);
}

interface LibraryFurnishings {
  select(active: number | null, deferAdjacent: boolean): number;
  advance(): number;
  visible(level: number): boolean;
}

// Keep the floor cache and queue bound to the model. They do not survive scene
// disposal or get serialized into mesh userData, and own no animation callbacks.
const furnishings = new WeakMap<THREE.Group, LibraryFurnishings>();

export function createLibraryInterior(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'Vancouver Central Library · public interior';
  root.add(publicArchitecture(), visitorGlazing());
  const signs = createLibrarySigns(),
    entrance = signs(null);
  if (entrance) root.add(entrance);
  const details = new Map<number, THREE.Group>();
  let finishMaterial: THREE.MeshLambertMaterial | undefined;
  const pending: number[] = [];

  function build(level: number) {
    const detail = new THREE.Group();
    detail.name = 'Central Library Level ' + level;
    finishMaterial ??= libraryFinishMaterial();
    detail.add(
      levelDetail(level),
      libraryFloorFinish(level, libraryFloorY(level), finishMaterial),
    );
    const plaques = signs(level);
    if (plaques) detail.add(plaques);
    details.set(level, detail);
    root.add(detail);
    detail.updateMatrixWorld(true);
  }

  furnishings.set(root, {
    select(active, deferAdjacent) {
      pending.length = 0;
      for (const level of LIBRARY_LEVELS) {
        const near = active !== null && Math.abs(active - level) <= 1;
        const detail = details.get(level);
        if (detail) detail.visible = near;
        else if (near) {
          if (deferAdjacent && level !== active) pending.push(level);
          else build(level);
        }
      }
      return pending.length;
    },
    advance() {
      const level = pending.shift();
      if (level !== undefined) build(level);
      return pending.length;
    },
    visible(level) {
      return details.get(level)?.visible === true;
    },
  });
  return root;
}

/** Offline geometry consumers request the whole three-floor window. During
 * travel the destination must be present immediately, but its neighbours can
 * wait for spare frame time. A new selection replaces pending work. */
export function setLibraryInteriorLevel(
  root: THREE.Group,
  level: number | null,
  deferAdjacent = false,
) {
  return furnishings.get(root)!.select(level, deferAdjacent);
}

export function advanceLibraryFurnishings(root: THREE.Group) {
  return furnishings.get(root)!.advance();
}

export function libraryFloorVisible(root: THREE.Group, level: number) {
  return furnishings.get(root)?.visible(level) === true;
}
