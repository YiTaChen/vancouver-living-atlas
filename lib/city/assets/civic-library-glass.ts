import type { Point } from './civic-library-geometry';
import {
  LIBRARY_MAIN_DOOR,
  LIBRARY_OUTER_PORTALS,
  libraryConcourseY,
} from '../library-concourse';
import {
  LIBRARY_CORE as core,
  libraryFloorY,
  LIBRARY_GALLERY_SECTIONS,
} from './library-interior-layout';
// The separate, lower screen sweeps past the entry plaza and toward the
// Federal Office Tower. Its concave inner face encloses the glass-roofed hall.
export const PROMENADE: Point[] = [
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

export const libraryRoofY = (z: number) => 26.05 + (z - 11.2) * 0.107;
export const LIBRARY_ATRIUM_SECTIONS = Array.from({ length: 13 }, (_, i) => {
  const left = LIBRARY_OUTER_PORTALS[0].x,
    right = LIBRARY_OUTER_PORTALS[1].x;
  const x = left + ((right - left) * i) / 12;
  const k = PROMENADE.findIndex((p) => p[0] >= x),
    a = PROMENADE[k - 1],
    b = PROMENADE[k];
  return { x, z: a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]) - 1.35 };
});

type Pane = (a: number[], b: number[], c: number[], d: number[]) => void;
/** Clear panes align with the stone and metal grid. The physical openings
 * are the main doors, both street entrances and the Homer reading bridges. */
export function addLibraryConcourseGlass(pane: Pane) {
  const wall = (
    x1: number,
    z1: number,
    x2: number,
    z2: number,
    y0: number,
    y1: number,
  ) => pane([x1, y0, z1], [x1, y1, z1], [x2, y1, z2], [x2, y0, z2]);
  const base = libraryFloorY(2),
    roof = libraryFloorY(9),
    front = core.maxZ - 0.06;
  const door = LIBRARY_MAIN_DOOR;
  wall(core.minX, front, door.minX, front, base, roof);
  wall(door.maxX, front, core.maxX, front, base, roof);
  wall(door.minX, front, door.maxX, front, base + 3.45, roof);
  for (const x of [core.minX, core.maxX])
    wall(x, core.minZ, x, front, base, roof);
  for (let level = 2; level < 9; level++) {
    const low = libraryFloorY(level),
      high = libraryFloorY(level + 1);
    if (level >= 3 && level <= 6) {
      for (const [a, b] of [
        [core.minX, -13.7],
        [-10.3, 10.3],
        [13.7, core.maxX],
      ])
        wall(a, core.minZ, b, core.minZ, low, high);
      for (const x of [-12, 12])
        wall(x - 1.7, core.minZ, x + 1.7, core.minZ, low + 3.35, high);
    } else wall(core.minX, core.minZ, core.maxX, core.minZ, low, high);
  }
  for (let i = 1; i < LIBRARY_GALLERY_SECTIONS.length; i++) {
    const [x0, z0] = LIBRARY_GALLERY_SECTIONS[i - 1].outer,
      [x1, z1] = LIBRARY_GALLERY_SECTIONS[i].outer;
    wall(x0, z0, x1, z1, base, 28.5);
  }
  for (const gate of LIBRARY_OUTER_PORTALS) {
    const z = (gate.minZ + gate.maxZ) / 2,
      half = gate.x < 0 ? 4 : 3.75,
      y = libraryConcourseY(gate.x, z);
    wall(gate.x, z - half, gate.x, gate.minZ, y, 27.4);
    wall(gate.x, gate.maxZ, gate.x, z + half, y, 27.4);
    wall(gate.x, gate.minZ, gate.x, gate.maxZ, y + 3.55, 27.4);
  }
  const inner = 11.18;
  for (let i = 1; i < LIBRARY_ATRIUM_SECTIONS.length; i++) {
    const a = LIBRARY_ATRIUM_SECTIONS[i - 1],
      b = LIBRARY_ATRIUM_SECTIONS[i];
    pane(
      [a.x, libraryRoofY(inner) + 0.08, inner],
      [a.x, libraryRoofY(a.z) + 0.08, a.z],
      [b.x, libraryRoofY(b.z) + 0.08, b.z],
      [b.x, libraryRoofY(inner) + 0.08, inner],
    );
  }
}
