import {
  LIBRARY_ATRIUM_SECTIONS,
  libraryRoofY as heightAt,
} from './civic-library-glass';
import * as THREE from 'three';
import type { CivicMeshBuilder } from './civic-mesh-builder';
import {
  type Vertex,
  face,
  glazingBar,
  EDGE,
  STONE,
  GLASS,
  DARK_STONE,
} from './civic-library-geometry';
import {
  LIBRARY_CONCOURSE_STATIONS,
  LIBRARY_CAFE_BAYS,
  LIBRARY_OUTER_PORTALS,
  LIBRARY_STACK_POST_X,
  libraryConcourseY,
} from '../library-concourse';
import { libraryFloorY } from './library-interior-layout';

function portal(
  mesh: CivicMeshBuilder,
  x: number,
  z: number,
  doorWidth: number,
  outerWidth: number,
) {
  const base = libraryConcourseY(x, z),
    half = outerWidth / 2,
    inside = doorWidth / 2;
  const teal = 0x667f79;
  for (const side of [-1, 1]) {
    mesh.box(
      0.39,
      27.4 - base,
      0.45,
      teal,
      x,
      (27.4 + base) / 2,
      z + side * half,
    );
    mesh.box(0.25, 3.55, 0.18, 0x516764, x, base + 1.775, z + side * inside);
    const width = half - inside;
    mesh.box(
      0.12,
      2.5,
      width,
      0x719191,
      x,
      base + 1.28,
      z + side * (inside + width / 2),
    );
    mesh.box(
      0.21,
      0.1,
      width,
      EDGE,
      x,
      base + 1.05,
      z + side * (inside + width / 2),
    );
  }
  mesh.box(0.52, 0.85, 7.45, 0x354b48, x, base + 4.08, z);
  mesh.box(0.12, 0.88, 7, 0x354b48, x + Math.sign(x) * 1.99, base + 3.9, z);
  for (const y of [7.8, 12.2, 16.6, 21, 25.4])
    mesh.box(0.24, 0.18, outerWidth, teal, x, y, z);
  for (const dz of [-half / 2, 0, half / 2])
    mesh.box(
      0.16,
      27.45 - base - 4.51,
      0.16,
      teal,
      x,
      (27.45 + base + 4.51) / 2,
      z + dz,
    );
  mesh.box(
    2.4,
    0.18,
    doorWidth + 1.35,
    0x8caaa5,
    x + (x < 0 ? -0.8 : 0.8),
    base + 3.56,
    z,
  );
}

// Safdie's urban room is roofed in glass. Clear lights are framed by rafters
// and narrow longitudinal glazing caps so daylight and sky remain visible
// between them, including when the camera looks up from the concourse floor.
function concourseRoof(mesh: CivicMeshBuilder, detail: boolean) {
  const innerZ = 11.18;
  for (let i = 0; i < LIBRARY_ATRIUM_SECTIONS.length; i++) {
    const { x, z: outerZ } = LIBRARY_ATRIUM_SECTIONS[i];
    glazingBar(
      mesh,
      [x, heightAt(innerZ), innerZ],
      [x, heightAt(outerZ), outerZ],
      0.25,
      0.45,
      0x688884,
    );
    if (i === LIBRARY_ATRIUM_SECTIONS.length - 1) break;
    const { x: nextX, z: nextOuter } = LIBRARY_ATRIUM_SECTIONS[i + 1];
    for (let j = 1; j <= (detail ? 7 : 4); j++) {
      const fraction = j / (detail ? 7 : 4),
        z = innerZ + (outerZ - innerZ) * fraction,
        nextZ = innerZ + (nextOuter - innerZ) * fraction;
      // A glazing cap is seen from above or below against the sky; its 9 cm
      // footprint reads at street level without hidden end faces per light.
      face(
        mesh,
        [x, heightAt(z) + 0.1, z - 0.05],
        [x, heightAt(z) + 0.1, z + 0.05],
        [nextX, heightAt(nextZ) + 0.1, nextZ + 0.05],
        [nextX, heightAt(nextZ) + 0.1, nextZ - 0.05],
        0x95a8a2,
        true,
      );
    }
  }
}

function concoursePaving(mesh: CivicMeshBuilder) {
  for (let i = 0; i < LIBRARY_CONCOURSE_STATIONS.length - 1; i++) {
    const left = LIBRARY_CONCOURSE_STATIONS[i],
      right = LIBRARY_CONCOURSE_STATIONS[i + 1];
    const v = (x: number, z: number, lift = 0): Vertex => [
      x,
      libraryConcourseY(x, z) + lift,
      z,
    ];
    const a = v(left.x, left.minZ),
      b = v(left.x, left.maxZ),
      c = v(right.x, right.maxZ),
      d = v(right.x, right.minZ);
    face(mesh, a, b, c, d, 0xc1b6a6);
    for (const fraction of [0.1, 0.84]) {
      const l = left.minZ + (left.maxZ - left.minZ) * fraction;
      const r = right.minZ + (right.maxZ - right.minZ) * fraction;
      face(
        mesh,
        v(left.x, l, 0.012),
        v(left.x, l + 0.14, 0.012),
        v(right.x, r + 0.14, 0.012),
        v(right.x, r, 0.012),
        0x95867b,
      );
    }
    const count = Math.ceil((right.x - left.x) / 3.35);
    for (let j = 0; j < count; j++) {
      const t = (j + 0.35) / count,
        x = left.x + (right.x - left.x) * t;
      const lo = left.minZ + (right.minZ - left.minZ) * t,
        hi = left.maxZ + (right.maxZ - left.maxZ) * t;
      face(
        mesh,
        v(x, lo + 0.12, 0.014),
        v(x, hi - 0.12, 0.014),
        v(x + 0.05, hi - 0.12, 0.014),
        v(x + 0.05, lo + 0.12, 0.014),
        0xb09f90,
      );
    }
    // Low stone edging meets the cut ground around the paved approaches.
    face(
      mesh,
      [a[0], a[1] - 1.25, a[2]],
      a,
      d,
      [d[0], d[1] - 1.25, d[2]],
      DARK_STONE,
      true,
    );
    face(
      mesh,
      [c[0], c[1] - 1.25, c[2]],
      c,
      b,
      [b[0], b[1] - 1.25, b[2]],
      DARK_STONE,
      true,
    );
  }
}

function cafeSeating(mesh: CivicMeshBuilder) {
  const bronze = 0x665d50,
    seat = 0x5f7b75;
  for (const { x, z } of LIBRARY_CAFE_BAYS) {
    const y = libraryConcourseY(x, z);
    // Shallow pavement bays carry the tables beyond the edge of the main aisle.
    mesh.box(2.75, 0.13, 1.6, 0xb9ad98, x, y - 0.04, z);
    mesh.add(
      new THREE.CylinderGeometry(0.41, 0.41, 0.055, 8),
      0xc1a37f,
      x,
      y + 0.76,
      z,
    );
    mesh.box(0.12, 0.72, 0.12, bronze, x, y + 0.38, z);
    for (const side of [-1, 1]) {
      const cx = x + side * 0.79,
        back = cx + side * 0.21,
        front = cx - side * 0.2;
      face(
        mesh,
        [back, y + 0.45, z - 0.21],
        [back, y + 0.45, z + 0.21],
        [front, y + 0.45, z + 0.21],
        [front, y + 0.45, z - 0.21],
        seat,
        true,
      );
      face(
        mesh,
        [back, y + 0.46, z - 0.21],
        [back + side * 0.07, y + 0.82, z - 0.21],
        [back + side * 0.07, y + 0.82, z + 0.21],
        [back, y + 0.46, z + 0.21],
        seat,
        true,
      );
      for (const leg of [-0.175, 0.175]) {
        face(
          mesh,
          [back, y + 0.04, z + leg],
          [back, y + 0.45, z + leg],
          [back - side * 0.045, y + 0.45, z + leg],
          [back - side * 0.045, y + 0.04, z + leg],
          bronze,
          true,
        );
        face(
          mesh,
          [front, y + 0.04, z + leg],
          [front, y + 0.45, z + leg],
          [front + side * 0.045, y + 0.45, z + leg],
          [front + side * 0.045, y + 0.04, z + leg],
          bronze,
          true,
        );
      }
    }
  }
}

export function buildPublicConcourse(mesh: CivicMeshBuilder, detail: boolean) {
  for (const door of LIBRARY_OUTER_PORTALS)
    portal(
      mesh,
      door.x,
      (door.maxZ + door.minZ) / 2,
      door.maxZ - door.minZ,
      door.x < 0 ? 8 : 7.5,
    );
  concourseRoof(mesh, detail);
  concoursePaving(mesh);
  cafeSeating(mesh);
}

// The long transparent wall reveals the public floors from the concourse.
// Recessed spandrels, projecting floor noses and the green structural grid
// distinguish the glazing from the much heavier precast colonnade outside.
export function buildStackShell(mesh: CivicMeshBuilder, detail: boolean) {
  const z = 11.2,
    x0 = -28,
    x1 = 32;
  const y2 = libraryFloorY(2),
    y9 = libraryFloorY(9);
  const tint = 0x739391,
    cream = 0xc8c2ad,
    steel = 0x546f6b;
  // Slim setbacks leave all internal landings, roof stair and reading bridges clear.
  for (let level = 2; level <= 9; level++) {
    const y = libraryFloorY(level);
    if (level !== 2) {
      mesh.box(x1 - x0, 0.32, 0.55, cream, 2, y - 0.17, z);
      face(
        mesh,
        [x0, y - 0.88, z - 0.12],
        [x0, y - 0.34, z - 0.12],
        [x1, y - 0.34, z - 0.12],
        [x1, y - 0.88, z - 0.12],
        tint,
        true,
      );
    }
    for (const x of [x0, x1]) {
      mesh.box(0.29, 0.38, 34.2, STONE, x, y - 0.19, -5.9);
      if (level < 9) {
        face(
          mesh,
          [x, y + 0.1, -23],
          [x, y + 1.4, -23],
          [x, y + 1.4, z],
          [x, y + 0.1, z],
          GLASS,
          true,
        );
        face(
          mesh,
          [x, y + 3.6, -23],
          [x, y + 4.65, -23],
          [x, y + 4.65, z],
          [x, y + 3.6, z],
          0x648489,
          true,
        );
      }
    }
    if (level >= 3 && level <= 6) {
      for (const [a, b] of [
        [x0, -13.88],
        [-10.12, 10.12],
        [13.88, x1],
      ])
        mesh.box(b - a, 0.76, 0.22, 0x71827d, (a + b) / 2, y + 0.35, -23.05);
    } else mesh.box(60, 0.72, 0.27, tint, 2, y + 0.32, -23.05);
  }
  for (const x of LIBRARY_STACK_POST_X) {
    mesh.box(0.5, y9 - y2, 0.56, 0x87a199, x, (y9 + y2) / 2, z - 0.25);
    mesh.box(0.22, y9 - y2, 0.35, steel, x, (y9 + y2) / 2, -23.05);
  }
  for (const x of [x0, x1]) {
    for (const dz of [-22.8, -15, -6.5, 2, 10.9])
      mesh.box(0.32, y9 - y2, 0.32, steel, x, (y9 + y2) / 2, dz);
    // Side windows are set in the short sandstone returns of the core.
    for (const [a, b] of [
      [-22.95, -21.8],
      [9.9, 11.15],
    ])
      mesh.box(0.35, y9 - y2, b - a, STONE, x, (y9 + y2) / 2, (a + b) / 2);
  }
  for (const [a, b] of [
    [x0, -3.2],
    [3.2, x1],
  ]) {
    mesh.box(b - a, 0.52, 0.24, tint, (a + b) / 2, y2 + 0.26, z);
    if (detail) mesh.box(b - a, 0.07, 0.37, steel, (a + b) / 2, y2 + 1.12, z);
  }
  mesh.box(8.2, 0.64, 0.42, 0x354b48, 0, y2 + 3.76, z);
  for (const x of [-3.22, 3.22])
    mesh.box(0.24, 3.45, 0.36, steel, x, y2 + 1.725, z);
  // Same footprint at city scale, but never cap the grand public roof stair.
  for (const [x, width] of [
    [-17.75, 20.5],
    [19.75, 24.5],
  ]) {
    mesh.box(width, 0.14, 33.8, 0x9c9d87, x, y9 - 0.44, -5.9);
  }
  mesh.box(15, 0.14, 7.0, 0x9c9d87, 0, y9 - 0.44, -19.5);
  mesh.box(15, 0.14, 12.2, 0x9c9d87, 0, y9 - 0.44, 4.7);
  // Garden beds remain legible in the overview before the visitor furnishings
  // stream in. They sit below the public roof deck and clear the stair cut-out.
  for (const [x0, x1, z0, z1, green] of [
    [-24, -9, 5.4, 9.4, 0x758963],
    [-6, 8, 6.2, 9.4, 0x82936b],
    [11, 26, 5.4, 9.4, 0x657a59],
  ]) {
    const y = y9 - 0.355;
    face(mesh, [x0, y, z0], [x0, y, z1], [x1, y, z1], [x1, y, z0], green);
  }
  // Low parapets below the rooftop garden sightline.
  mesh.box(60.2, 0.8, 0.3, EDGE, 2, y9 + 0.32, 11.13);
  mesh.box(60.2, 0.8, 0.3, EDGE, 2, y9 + 0.32, -22.95);
}
