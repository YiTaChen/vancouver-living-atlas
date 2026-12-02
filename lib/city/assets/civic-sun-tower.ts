import * as THREE from 'three';
import { CivicMeshBuilder } from './civic-mesh-builder';

type PlanPoint = readonly [number, number];
type Point = readonly [number, number, number];

// Metres east and south from the mapped crown centre. Both street walls meet
// at the north corner. The original lane-side elevation has an open lightwell.
const BEATTY: PlanPoint = [-20.6, 9.78];
const CORNER: PlanPoint = [-2.33, -9.13];
const PENDER: PlanPoint = [17.91, -3.05];
const SOUTH: PlanPoint = [-3.82, 26.27];
const SHAFT: PlanPoint[] = [
  [-6.55, 6.75],
  [-8.87, -2.14],
  CORNER,
  [6.63, -6.43],
  [8.78, 2.32],
  [2.5, 8.99],
];

const buffBrick = 0xb8a48a;
const shadedBrick = 0xa5947e;
const terraCotta = 0xe0d4bd;
const stoneShadow = 0xbba98d;

const frame = 0x4c4640;
const glazing = [0x59635e, 0x475854, 0x68726c, 0x546765];
const copper = 0x83543f;
const copperSeam = 0x674635;

function mix(a: PlanPoint, b: PlanPoint, t: number): PlanPoint {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}
function scaled(ring: PlanPoint[], factor: number): PlanPoint[] {
  return ring.map(([x, z]) => [x * factor, z * factor]);
}
function wall(a: PlanPoint, b: PlanPoint) {
  const dx = b[0] - a[0],
    dz = b[1] - a[1],
    span = Math.hypot(dx, dz);
  return {
    span,
    point(u: number, h: number, out: number): Point {
      return [
        a[0] + (dx * u + dz * out) / span,
        h,
        a[1] + (dz * u - dx * out) / span,
      ];
    },
  };
}
type Wall = ReturnType<typeof wall>;

/** Assemble coplanar stone relief and window faces without an object per pane. */
class Surfaces {
  private readonly positions = new Map<number, number[]>();
  triangle(color: number, a: Point, b: Point, c: Point) {
    let vertices = this.positions.get(color);
    if (!vertices) this.positions.set(color, (vertices = []));
    vertices.push(...a, ...b, ...c);
  }
  quad(color: number, a: Point, b: Point, c: Point, d: Point) {
    this.triangle(color, a, b, c);
    this.triangle(color, a, c, d);
  }
  panel(
    face: Wall,
    color: number,
    u: number,
    width: number,
    y: number,
    height: number,
    out: number,
  ) {
    const l = u - width / 2,
      r = u + width / 2;
    this.quad(
      color,
      face.point(l, y, out),
      face.point(l, y + height, out),
      face.point(r, y + height, out),
      face.point(r, y, out),
    );
  }
  // Relief blocks have visible returns when the player walks along the wall.
  pier(
    face: Wall,
    color: number,
    u: number,
    width: number,
    y: number,
    height: number,
    depth: number,
  ) {
    const l = u - width / 2,
      r = u + width / 2,
      top = y + height;
    this.panel(face, color, u, width, y, height, depth);
    this.quad(
      color,
      face.point(l, y, 0),
      face.point(l, top, 0),
      face.point(l, top, depth),
      face.point(l, y, depth),
    );
    this.quad(
      color,
      face.point(r, y, depth),
      face.point(r, top, depth),
      face.point(r, top, 0),
      face.point(r, y, 0),
    );
    this.quad(
      color,
      face.point(l, top, depth),
      face.point(l, top, 0),
      face.point(r, top, 0),
      face.point(r, top, depth),
    );
  }
  // Sloping walls between two rings; horizontal inward steps form ledge tops.
  course(
    lower: PlanPoint[],
    y0: number,
    upper: PlanPoint[],
    y1: number,
    color: number,
  ) {
    lower.forEach(([x, z], i) => {
      const j = (i + 1) % lower.length,
        a = upper[i],
        b = upper[j],
        c = lower[j];
      this.quad(
        color,
        [x, y0, z],
        [a[0], y1, a[1]],
        [b[0], y1, b[1]],
        [c[0], y0, c[1]],
      );
    });
  }
  roof(ring: PlanPoint[], y: number, color: number) {
    const points = ring.map(([x, z]) => new THREE.Vector2(x, z));
    for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(points, [])) {
      const v = (n: number): Point => [ring[n][0], y, ring[n][1]];
      this.triangle(color, v(i), v(k), v(j));
    }
  }
  finish() {
    const builder = new CivicMeshBuilder();
    for (const [color, positions] of this.positions) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute(
        'position',
        new THREE.Float32BufferAttribute(positions, 3),
      );
      builder.add(geometry, color);
    }
    return builder.finish('Sun Tower');
  }
}

function band(
  s: Surfaces,
  ring: PlanPoint[],
  y: number,
  height: number,
  scale: number,
  color: number,
) {
  const outer = scaled(ring, scale);
  s.course(ring, y, outer, y + height * 0.25, stoneShadow);
  s.course(outer, y + height * 0.25, outer, y + height, color);
  s.course(outer, y + height, ring, y + height, color);
}

function arch(
  s: Surfaces,
  face: Wall,
  u: number,
  y: number,
  width: number,
  height: number,
  color: number,
  out: number,
) {
  const radius = width / 2,
    spring = y + height - radius;
  s.panel(face, color, u, width, y, height - radius, out);
  for (let i = 0; i < 10; i++) {
    const at = (angle: number) =>
      face.point(
        u + radius * Math.cos(angle),
        spring + radius * Math.sin(angle),
        out,
      );
    s.triangle(
      color,
      face.point(u, spring, out),
      at(((i + 1) * Math.PI) / 10),
      at((i * Math.PI) / 10),
    );
  }
}

function windows(
  s: Surfaces,
  face: Wall,
  u: number,
  y: number,
  width: number,
  height: number,
  tint: number,
  close: boolean,
) {
  s.panel(face, frame, u, width, y, height, 0.075);
  const pane = (width - 0.24) / 2;
  for (const direction of [-1, 1]) {
    const mid = u + direction * (width / 4);
    s.panel(face, tint, mid, pane, y + 0.08, height - 0.18, 0.1);
  }
  s.panel(face, frame, u, width, y + height * 0.6, 0.095, 0.13);
  s.panel(face, stoneShadow, u, 0.18, y, height, 0.14);
  if (close) s.pier(face, terraCotta, u, width + 0.24, y - 0.14, 0.14, 0.21);
}

function podiumStreet(
  s: Surfaces,
  face: Wall,
  bayGrades: readonly number[],
  detailed: boolean,
) {
  const count = bayGrades.length,
    pitch = face.span / count;
  for (let bay = 0; bay < count; bay++) {
    const u = pitch * (bay + 0.5),
      w = pitch * 0.77;
    // Sills step with the grade. Keep the masonry arch heads and cornice level.
    const grade = bayGrades[bay];
    arch(s, face, u, grade + 0.18, w + 0.45, 4.9 - grade, terraCotta, 0.09);
    arch(s, face, u, grade + 0.22, w, 4.53 - grade, frame, 0.15);
    arch(
      s,
      face,
      u,
      grade + 0.59,
      w - 0.27,
      4.03 - grade,
      glazing[bay % 4],
      0.18,
    );
    s.panel(face, frame, u, 0.13, grade + 0.6, 3.89 - grade, 0.205);
    s.panel(face, frame, u, w, 3.0, 0.14, 0.205);
    for (let floor = 0; floor < 4; floor++) {
      windows(
        s,
        face,
        u,
        6.35 + floor * 3.48,
        w,
        2.35,
        glazing[(bay + floor) % 4],
        detailed,
      );
    }
    // Tall arcades group the two storeys above the rusticated shaft.
    arch(s, face, u, 20.7, w + 0.26, 6.85, terraCotta, 0.09);
    arch(s, face, u, 21, w - 0.16, 6.23, glazing[bay % 4], 0.15);
    s.panel(face, buffBrick, u, w, 23.43, 0.78, 0.19);
    s.panel(face, frame, u, 0.12, 21, 5.92, 0.205);
    windows(
      s,
      face,
      u,
      28.37,
      w * 0.85,
      1.63,
      glazing[(bay + 1) % 4],
      detailed,
    );
    const pilaster = bay * pitch + 0.28;
    s.pier(face, stoneShadow, pilaster, 0.45, grade - 0.12, 0.78, 0.32);
    s.pier(face, terraCotta, pilaster, 0.32, grade + 0.64, 3.38 - grade, 0.24);
    s.pier(face, terraCotta, pilaster, 0.6, 3.95, 0.26, 0.36);
    s.pier(face, stoneShadow, pilaster, 0.42, 20.56, 8.65, 0.24);
    s.pier(face, terraCotta, pilaster, 0.65, 29.12, 1.45, 0.37);
    if (detailed) s.pier(face, terraCotta, u, 0.34, 4.42, 0.55, 0.26);
  }
  if (detailed) {
    for (let line = 0; line < 15; line++) {
      s.panel(
        face,
        stoneShadow,
        face.span / 2,
        face.span,
        6.0 + line * 0.94,
        0.065,
        0.045,
      );
    }
  }
}

function createPodium(s: Surfaces, detailed: boolean) {
  const westDoor = mix(CORNER, BEATTY, 0.055),
    eastDoor = mix(CORNER, PENDER, 0.069);
  const low = [BEATTY, westDoor, eastDoor, PENDER, SOUTH];
  const rearA = mix(PENDER, SOUTH, 0.27),
    rearB = mix(PENDER, SOUTH, 0.59);
  const lane = wall(PENDER, SOUTH);
  const inner = (f: number): PlanPoint => {
    const [x, , z] = lane.point(f * lane.span, 0, -5.1);
    return [x, z];
  };
  const upper = [
    BEATTY,
    westDoor,
    eastDoor,
    PENDER,
    rearA,
    inner(0.27),
    inner(0.59),
    rearB,
    SOUTH,
  ];
  s.course(low, -5.5, low, -2.7, shadedBrick);
  s.course(low, -2.7, low, 5.6, terraCotta);
  s.roof(low, 5.6, 0x5b5550);
  s.course(upper, 5.6, upper, 32, buffBrick);
  s.roof(upper, 32, 0x615b53);
  band(s, low, 5.26, 0.34, 1.014, terraCotta);
  band(s, upper, 19.9, 0.34, 1.015, terraCotta);
  band(s, upper, 30.5, 1.34, 1.021, terraCotta);

  // Relative to the corner entry, sampled on the playable sidewalk 0.65 m
  // outside each face. Pender drops onto the lower apron beyond its first bay.
  podiumStreet(
    s,
    wall(BEATTY, westDoor),
    [0.78, 0.64, 0.48, 0.34, 0.19, 0.06],
    detailed,
  );
  podiumStreet(
    s,
    wall(eastDoor, PENDER),
    [-0.11, -1.51, -1.88, -2.24, -2.45],
    detailed,
  );
  const door = wall(westDoor, eastDoor);
  arch(s, door, door.span / 2, 0.05, door.span * 0.93, 4.85, frame, 0.1);
  s.panel(door, 0x7b6853, door.span / 2, door.span * 0.84, 0.04, 3.13, 0.13);
  for (const side of [-1, 1]) {
    const doorCentre = door.span * (0.5 + side * 0.207);
    s.panel(door, 0x506361, doorCentre, door.span * 0.34, 0.61, 2.08, 0.16);
    s.panel(door, 0x574233, doorCentre, door.span * 0.34, 1.76, 0.07, 0.18);
    s.pier(
      door,
      0xb39a64,
      door.span * (0.5 + side * 0.06),
      0.055,
      0.96,
      0.4,
      0.26,
    );
  }
  s.pier(door, terraCotta, door.span / 2, door.span * 0.87, 0.01, 0.12, 0.32);

  // Plain brick party and lane walls, with punched single windows.
  for (let i = 3; i < upper.length; i++) {
    const f = wall(upper[i], upper[(i + 1) % upper.length]);
    const count = Math.max(1, Math.round(f.span / 3.8));
    for (let bay = 0; bay < count; bay++) {
      for (let floor = 0; floor < 7; floor++) {
        s.panel(
          f,
          glazing[(floor + bay) % 4],
          ((bay + 0.5) * f.span) / count,
          Math.min(1.55, f.span * 0.66),
          6.85 + floor * 3.46,
          2.06,
          0.11,
        );
      }
    }
  }
}

function createShaft(s: Surfaces, detailed: boolean) {
  s.course(SHAFT, 31.8, SHAFT, 65.1, buffBrick);
  band(s, SHAFT, 51.6, 0.53, 1.024, stoneShadow);
  band(s, SHAFT, 63.55, 1.55, 1.07, terraCotta);
  SHAFT.forEach((a, side) => {
    const f = wall(a, SHAFT[(side + 1) % SHAFT.length]);
    for (let bay = 0; bay < 2; bay++) {
      const u = f.span * (0.25 + bay * 0.5),
        w = f.span * 0.3;
      for (let floor = 0; floor < 7; floor++) {
        windows(
          s,
          f,
          u,
          33 + floor * 3.48,
          w,
          2.22,
          glazing[(side + floor + bay) % 4],
          detailed,
        );
      }
      arch(s, f, u, 57.3, w + 0.45, 4.1, terraCotta, 0.09);
      arch(s, f, u, 57.5, w - 0.08, 3.63, glazing[side % 4], 0.15);
      s.panel(f, frame, u, 0.12, 57.5, 3.5, 0.19);
      s.panel(f, frame, u, w, 59.34, 0.12, 0.19);
      windows(s, f, u, 62.1, w, 1.13, glazing[(side + 2) % 4], detailed);
    }
    s.panel(f, terraCotta, 0.36, 0.42, 56.9, 6.5, 0.105);
    s.panel(f, terraCotta, f.span - 0.36, 0.42, 56.9, 6.5, 0.105);
  });
}

function createDome(s: Surfaces, detailed: boolean) {
  const profile = [
    [65.05, 1.045],
    [66.7, 1.032],
    [69.55, 0.96],
    [72.6, 0.8],
    [75.3, 0.57],
    [76.0, 0.43],
  ];
  for (let i = 1; i < profile.length; i++) {
    const [bottom, r0] = profile[i - 1],
      [top, r1] = profile[i];
    s.course(scaled(SHAFT, r0), bottom, scaled(SHAFT, r1), top, copper);
    // The distant model retains the broader rings of the dome.
    for (const t of detailed ? [0.25, 0.5, 0.75, 1] : [1]) {
      const r = r0 + (r1 - r0) * t + 0.004,
        h = bottom + (top - bottom) * t;
      s.course(scaled(SHAFT, r), h - 0.054, scaled(SHAFT, r), h, copperSeam);
    }
  }
  s.roof(scaled(SHAFT, 0.43), 76, stoneShadow);
  // Alternating gabled and ocular dormers, with projecting terra cotta surrounds.
  SHAFT.forEach((a, side) => {
    const f = wall(a, SHAFT[(side + 1) % SHAFT.length]),
      u = f.span / 2;
    const feature = (n: number, h: number, depth = 0.43) =>
      f.point(u + n, h, depth);
    if (side % 2) {
      s.panel(f, terraCotta, u, 4.3, 65.75, 3.12, 0.41);
      s.triangle(
        terraCotta,
        feature(-2.7, 68.75),
        feature(0, 70.56),
        feature(2.7, 68.75),
      );
      // Roof and jamb returns meet the sloping copper plane behind the dormer.
      for (const side of [-1, 1]) {
        const edge = side * 2.7,
          shoulder = side * 2.15;
        const cheek = [
          feature(shoulder, 65.75),
          feature(shoulder, 68.75),
          feature(shoulder, 68.75, -1.6),
          feature(shoulder, 65.75, -1.6),
        ];
        const roof = [
          feature(0, 70.56),
          feature(0, 70.56, -1.6),
          feature(edge, 68.75, -1.6),
          feature(edge, 68.75),
        ];
        if (side < 0) {
          cheek.reverse();
          roof.reverse();
        }
        s.quad(stoneShadow, cheek[0], cheek[1], cheek[2], cheek[3]);
        s.quad(copper, roof[0], roof[1], roof[2], roof[3]);
      }
      arch(s, f, u, 66.05, 3.13, 2.95, glazing[1], 0.49);
      s.panel(f, frame, u, 0.12, 66.06, 2.8, 0.52);
    } else {
      const disc = (radius: number, out: number, color: number) => {
        for (let i = 0; i < 16; i++) {
          const polar = (k: number) =>
            f.point(
              u + radius * Math.cos((k * Math.PI) / 8),
              68.55 + radius * Math.sin((k * Math.PI) / 8),
              out,
            );
          s.triangle(color, f.point(u, 68.55, out), polar(i + 1), polar(i));
        }
      };
      for (let i = 0; i < 16; i++) {
        const point = (k: number, d: number) =>
          feature(
            2.02 * Math.cos((k * Math.PI) / 8),
            68.55 + 2.02 * Math.sin((k * Math.PI) / 8),
            d,
          );
        s.quad(
          stoneShadow,
          point(i, 0.46),
          point(i + 1, 0.46),
          point(i + 1, -1.35),
          point(i, -1.35),
        );
      }
      disc(2.02, 0.46, terraCotta);
      disc(1.47, 0.5, stoneShadow);
      disc(1.23, 0.53, glazing[1]);
    }
  });

  // Four open sides of the lantern: daylight is visible through opposing arches.
  const lantern: PlanPoint[] = [
    [-2.28, -2.5],
    [2.5, -2.28],
    [2.28, 2.5],
    [-2.5, 2.28],
  ];
  band(s, lantern, 75.76, 0.64, 1.12, terraCotta);
  lantern.forEach((a, i) => {
    const f = wall(a, lantern[(i + 1) % 4]),
      u = f.span / 2,
      r = 1.49;
    const gapSide = u - r;
    for (const offset of [gapSide / 2, f.span - gapSide / 2]) {
      s.panel(f, terraCotta, offset, gapSide, 76.32, 3.23, 0);
    }
    for (let j = 0; j < 10; j++) {
      const point = (k: number, top: boolean) => {
        const angle = (Math.PI * k) / 10;
        return f.point(
          u - r * Math.cos(angle),
          top ? 79.96 : 77.96 + r * Math.sin(angle),
          0,
        );
      };
      s.quad(
        terraCotta,
        point(j, false),
        point(j, true),
        point(j + 1, true),
        point(j + 1, false),
      );
    }
    s.panel(f, terraCotta, gapSide / 2, gapSide, 79.53, 0.43, 0);
    s.panel(f, terraCotta, f.span - gapSide / 2, gapSide, 79.53, 0.43, 0);
  });
  const rim = scaled(lantern, 1.1),
    tip = scaled(lantern, 0.25);
  s.course(lantern, 79.96, rim, 80.16, stoneShadow);
  s.course(rim, 80.16, scaled(lantern, 0.87), 81.18, copper);
  s.course(scaled(lantern, 0.87), 81.18, tip, 81.97, copper);
  s.roof(tip, 81.97, copper);
}

/** 128 West Pender Street. Placement and city collision stay in the runtime. */
export function createSunTower(detail: boolean): THREE.Group {
  const surfaces = new Surfaces();
  createPodium(surfaces, detail);
  createShaft(surfaces, detail);
  createDome(surfaces, detail);
  return surfaces.finish();
}
