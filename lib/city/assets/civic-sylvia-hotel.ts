import { Color } from 'three';
import {
  FacadeSurface,
  finishFacade,
  type Point2,
  type Point3,
} from './facade-surface';
import { CivicFacadeWall, civicRoof } from './civic-facade-wall';

// The survey resolves the 1912 hotel and lift head separately from the modern
// Sylvia Tower to its southeast. First edge is Gilford, last overlooks the bay.
const ring: Point2[] = [
  [-20.26, -9.27],
  [20.12, -8.96],
  [19.98, 9.2],
  [-20.4, 9.13],
];
const liftHead: Point2[] = [
  [-0.38, -2.97],
  [5.97, -3],
  [6.01, 3.78],
  [-0.35, 3.81],
];
const brick = 0x88745f,
  trim = 0xd2c5a8,
  stone = 0xb2a996,
  shadow = 0x504b3f;
const glass = [0x536163, 0x74817e, 0x526467, 0x939c90, 0x8b8e7c];
const leafLight = new Color(0x70814b),
  leafShade = new Color(0x36492c);
function variation(a: number, b: number) {
  const v = Math.sin(a * 42.71 + b * 29.39) * 14791.57;
  return v - Math.floor(v);
}

// Non-periodic sheets of Boston ivy on Gilford; only a few fingers of growth
// turn the corner onto the Beach elevation. Negative space around the sash is
// kept by drawing the metal window frame proud of the leaf clusters.
function creeper(wall: CivicFacadeWall, gilford: boolean, detail: boolean) {
  const mesh = wall.mesh,
    rows = detail ? 38 : 22,
    cols = Math.ceil(wall.length / (detail ? 0.94 : 1.45));
  const step = wall.length / cols,
    tier = 27.25 / rows;
  const first = mesh.positions.length / 3;
  const color = new Color();
  const exposure = (u: number, y: number) =>
    0.43 +
    0.18 * Math.sin(0.74 * u + 0.23 * y) +
    0.15 * Math.sin(y * 1.09 - u * 0.38) +
    0.12 * Math.cos(1.98 * u + y * 1.17);
  for (let j = 0; j <= rows; j++)
    for (let i = 0; i <= cols; i++) {
      const u =
        (i + (i === 0 || i === cols ? 0 : 0.47 * (variation(i, j) - 0.5))) *
        step;
      const y =
        0.02 +
        (j + (j === 0 || j === rows ? 0 : 0.5 * (variation(j, i + 2) - 0.5))) *
          tier;
      const amount = Math.max(
        0,
        Math.min(1, exposure(u, y) + 0.18 * (variation(i + 5, j) - 0.5)),
      );
      const point = wall.point(u, y, 0.026 + 0.074 * amount);
      color.copy(leafShade).lerp(leafLight, amount);
      mesh.positions.push(...point);
      mesh.normals.push(...wall.normal);
      mesh.uvs.push(u, y);
      mesh.colors.push(color.r, color.g, color.b);
    }
  const covered = (u: number, y: number) => {
    if (
      !gilford &&
      u < wall.length - 5.5 - 2.1 * Math.sin(y * 0.6) - 1.1 * Math.sin(y * 1.38)
    )
      return false;
    // Small islands of exposed hotel brick follow the branching growth.
    return (
      Math.sin(u * 0.68 + y * 0.42) + 0.81 * Math.cos(y * 0.93 - u * 0.57) >
      -1.24
    );
  };
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const u = (i + 0.5) * step,
        y = 0.02 + (j + 0.5) * tier;
      const a = first + j * (cols + 1) + i,
        b = a + 1,
        c = a + cols + 1,
        d = c + 1;
      if (covered(u - step * 0.17, y - tier * 0.17)) mesh.indices.push(a, c, b);
      if (covered(u + step * 0.17, y + tier * 0.17)) mesh.indices.push(b, c, d);
      if (!detail || !covered(u, y)) continue;
      // Small, pointed leaves cluster downwards along the light-facing shoots.
      // The shared shaded sheet underneath keeps their form continuous at a distance.
      const count = y < 6 ? 4 : 1;
      for (let k = 0; k < count; k++) {
        const x = (i + variation(i * 3 + k, j)) * step,
          h = 0.04 + (j + variation(j, i + k * 2)) * tier;
        const lean = (variation(i - k, j + 4) - 0.5) * 0.17;
        const size = 0.08 + 0.09 * variation(i + k, j + 22);
        const at = (dx: number, dy: number) =>
          wall.point(x + dx, h + dy, 0.104);
        const tip = at(lean, -1.2 * size),
          head = at(0, size * 0.82),
          left = at(-size * 0.68, size * 0.26),
          right = at(size * 0.67, size * 0.31);
        const light = exposure(x, h) + 0.12 * (variation(k + i, j) - 0.5);
        color
          .copy(leafShade)
          .lerp(leafLight, Math.max(0, Math.min(1, light + 0.42)));
        mesh.triangle(head, left, tip, color.getHex(), wall.normal);
        color
          .copy(leafShade)
          .lerp(leafLight, Math.max(0, Math.min(1, light - 0.22)));
        mesh.triangle(head, right, tip, color.getHex(), wall.normal);
      }
    }
  // Woody climbing stems are most apparent at the foot of the dappled ivy.
  if (gilford)
    for (const start of [1.8, 8.0, 16.3, 23.1, 33.8]) {
      let u = start,
        y = 0.0;
      for (let n = 0; n < 6; n++) {
        const next = u + 0.38 * Math.sin(start + n * 1.16),
          up = y + 0.59 + n * 0.095;
        wall.stroke([u, y], [next, up], 0.095 - n * 0.012, 0x584d35, 0.108);
        if (n % 2 === 1)
          wall.stroke(
            [next, up],
            [next + Math.sin(start + n) * 0.77, up + 0.31],
            0.039,
            0x594c36,
            0.109,
          );
        u = next;
        y = up;
      }
    }
}

function awning(
  wall: CivicFacadeWall,
  u: number,
  width: number,
  reach: number,
  base: number,
  detail: boolean,
) {
  const half = width / 2,
    spring = base + 0.37,
    rise = 0.56,
    blue = 0x214277;
  let previous: Point2 = [u - half, spring];
  const cap = (a: Point2, b: Point2) =>
    wall.mesh.triangle(
      wall.point(u, base, reach),
      wall.point(a[0], a[1], reach),
      wall.point(b[0], b[1], reach),
      blue,
      wall.normal,
    );
  for (let k = 1; k <= 10; k++) {
    const a = Math.PI - (Math.PI * k) / 10,
      now: Point2 = [u + half * Math.cos(a), spring + rise * Math.sin(a)];
    wall.mesh.quad(
      wall.point(previous[0], previous[1]),
      wall.point(now[0], now[1]),
      wall.point(now[0], now[1], reach),
      wall.point(previous[0], previous[1], reach),
      k % 3 === 0 ? 0x315891 : blue,
      [0, 1, 0],
    );
    cap(previous, now);
    previous = now;
  }
  wall.panel(u - half, u + half, base, spring, blue, reach);
  wall.text('S', u, base + 0.09, 0.6, 0xf1e7d6, reach + 0.015);
  wall.mesh.quad(
    wall.point(u - half, base),
    wall.point(u + half, base),
    wall.point(u + half, base, reach),
    wall.point(u - half, base, reach),
    0x263650,
    [0, -1, 0],
  );
  for (const x of [u - half, u + half]) {
    const outward: Point3 =
      x === u - half
        ? [wall.normal[2], 0, -wall.normal[0]]
        : [-wall.normal[2], 0, wall.normal[0]];
    wall.mesh.quad(
      wall.point(x, base),
      wall.point(x, spring),
      wall.point(x, spring, reach),
      wall.point(x, base, reach),
      blue,
      outward,
    );
    wall.relief(x - 0.034, x + 0.034, -0.3, base, 0.068, 0xa98c54, 0);
    if (detail)
      wall.relief(
        x - 0.033,
        x + 0.033,
        -0.3,
        base,
        reach,
        0xb09b6b,
        reach - 0.065,
      );
  }
}

function sash(
  wall: CivicFacadeWall,
  u: number,
  y: number,
  width: number,
  h: number,
  seed: number,
  detail: boolean,
) {
  const l = u - width / 2,
    r = u + width / 2;
  wall.panel(l - 0.085, r + 0.085, y - 0.075, y + h + 0.09, shadow, 0.12);
  wall.panel(l, r, y, y + h, glass[seed % glass.length], 0.135);
  wall.panel(l, r, y + h * 0.48, y + h * 0.48 + 0.065, 0x4e5448, 0.153);
  if (detail) {
    wall.panel(l - 0.11, r + 0.11, y - 0.085, y + 0.014, trim, 0.177);
    if (seed % 5 === 0)
      wall.panel(
        l + 0.03,
        r - 0.03,
        y + h * 0.76,
        y + h - 0.03,
        0xbab4a0,
        0.15,
      );
  }
}

export function createSylviaHotel(detail: boolean) {
  const mesh = new FacadeSurface();
  const walls = ring.map(
    (p, i) => new CivicFacadeWall(mesh, p, ring[(i + 1) % ring.length]),
  );
  for (const [i, w] of walls.entries()) {
    const publicFront = i === 0 || i === 3;
    w.panel(0, w.length, -2.4, 6.58, stone);
    w.panel(0, w.length, 6.58, 24.47, brick);
    w.panel(0, w.length, 24.47, 27.71, 0xc4b696);
    if (publicFront) {
      creeper(w, i === 0, detail);
    }
    // Recessed double-hung sash in the five brown-brick floors and the pale attic.
    const count = i % 2 === 0 ? 14 : 6;
    const spacing = (w.length - 1.0) / count;
    for (let floor = 0; floor < 6; floor++) {
      for (let j = 0; j < count; j++) {
        const u =
          0.5 +
          (j + 0.5) * spacing +
          (j % 4 === 0 ? 0.16 : j % 4 === 3 ? -0.16 : 0);
        sash(
          w,
          u,
          7.37 + floor * 3.27,
          1.15,
          1.79,
          floor * 3 + j * 7 + i,
          detail,
        );
      }
    }
    w.relief(0, w.length, 6.47, 6.69, 0.25, trim);
    w.relief(0, w.length, 24.38, 24.57, 0.13, trim);
    w.relief(-0.16, w.length + 0.16, 27.42, 27.71, 0.45, 0xab987d);
    w.relief(-0.23, w.length + 0.23, 27.72, 28.0, 0.6, trim);
    for (let u = 0.5; u < w.length - 0.3; u += detail ? 0.72 : 1.55)
      w.relief(u - 0.09, u + 0.09, 27.19, 27.44, 0.32, 0xab9b82);
    const groundBays = i % 2 === 0 ? 11 : 5,
      step = w.length / groundBays;
    for (let j = 0; j < groundBays; j++) {
      const u = step * (j + 0.5);
      sash(w, u, 4.22, 1.45, 1.58, i + j, detail);
      if (i === 0 && Math.abs(u - w.length * 0.52) < 2.4) continue;
      if (i === 3 || (i === 0 && j < 3)) {
        w.panel(u - step * 0.38, u + step * 0.38, 0.37, 3.22, shadow, 0.13);
        w.panel(u - step * 0.36, u + step * 0.36, 0.48, 3.12, 0x536f70, 0.145);
        w.panel(u - 0.037, u + 0.037, 0.47, 3.12, 0x333d37, 0.155);
      } else sash(w, u, 1.02, 1.5, 1.78, j + i, detail);
    }
  }
  civicRoof(mesh, ring, 27.74, 0x77756a);
  for (let i = 0; i < liftHead.length; i++) {
    const w = new CivicFacadeWall(
      mesh,
      liftHead[i],
      liftHead[(i + 1) % liftHead.length],
    );
    w.panel(0, w.length, 27.74, 31, 0xa09078);
  }
  civicRoof(mesh, liftHead, 31, 0x8a877a);

  const gilford = walls[0],
    entry = gilford.length * 0.52;
  gilford.panel(entry - 1.37, entry + 1.37, -0.4, 3.7, 0x968c76, 0.16);
  gilford.panel(entry - 1.02, entry + 1.02, 0.12, 3.48, 0x3b3024, 0.175);
  gilford.panel(entry - 0.86, entry + 0.86, 0.33, 2.58, 0x68523a, 0.19);
  for (const dx of [-0.41, 0.41])
    gilford.panel(
      entry + dx - 0.32,
      entry + dx + 0.32,
      1.02,
      2.5,
      0x495650,
      0.205,
    );
  for (const dx of [-2.04, 2.04]) {
    gilford.panel(
      entry + dx - 0.43,
      entry + dx + 0.43,
      1.4,
      1.92,
      0x27374a,
      0.16,
    );
    if (detail) gilford.text('SYLVIA', entry + dx, 1.66, 0.15, trim, 0.17);
  }
  // The brass-framed transom and short entry steps sit between the two potted shrubs.
  gilford.panel(entry - 0.82, entry + 0.82, 2.66, 3.22, 0x957246, 0.2);
  for (const off of [-0.5, -0.25, 0, 0.25, 0.5]) {
    gilford.stroke(
      [entry + off * 0.3, 2.68],
      [entry + off, 3.2],
      0.033,
      0x4b3b34,
      0.217,
    );
  }
  for (let k = 0; k < 3; k++)
    gilford.relief(
      entry - 1.03,
      entry + 1.03,
      k * 0.098 - 0.06,
      k * 0.098 + 0.035,
      0.83 - k * 0.21,
      0xb3ada0,
      0.19,
    );
  for (const dir of [-1, 1]) {
    const u = entry + dir * 1.77;
    const tiers = [
      [0.0, 0.2],
      [0.48, 0.265],
      [0.53, 0.28],
      [0.6, 0.26],
      [0.78, 0.41],
      [0.97, 0.38],
      [1.15, 0.13],
      [1.18, 0.015],
    ];
    for (let j = 1; j < tiers.length; j++)
      for (let i = 0; i < 7; i++) {
        const point = (k: number, n: number) =>
          gilford.point(
            u + Math.cos((n * 2 * Math.PI) / 7) * tiers[k][1],
            tiers[k][0],
            0.36 + Math.sin((n * 2 * Math.PI) / 7) * tiers[k][1],
          );
        const p = point(j, i),
          next = point(j, i + 1),
          below = point(j - 1, i);
        const center = gilford.point(u, tiers[j][0], 0.36),
          outward: Point3 = [
            p[0] - center[0],
            j > 4 ? 0.16 : 0,
            p[2] - center[2],
          ];
        mesh.quad(
          below,
          point(j - 1, i + 1),
          next,
          p,
          j < 4 ? 0x413c34 : i % 3 === 0 ? 0x657142 : 0x485c37,
          outward,
        );
      }
  }
  awning(gilford, entry, 3.1, 2.38, 2.92, detail);

  const beach = walls[3],
    bar = beach.length * 0.4;
  awning(beach, bar, 2.5, 1.08, 2.93, detail);
  beach.panel(
    beach.length * 0.57,
    beach.length * 0.98,
    2.92,
    3.52,
    0x41382e,
    0.19,
  );
  beach.text('SYLVIA HOTEL', beach.length * 0.775, 3.02, 0.34, 0xe8c5a1, 0.214);
  // Double-faced shield over the bar, visible when approaching the bay.
  const shieldAxis = beach.length - 1.05,
    tip = beach.point(shieldAxis, 0, 1.32),
    root = beach.point(shieldAxis, 0, 0.25);
  const sign = new CivicFacadeWall(mesh, [root[0], root[2]], [tip[0], tip[2]]);
  for (const side of [-1, 1]) {
    const d = side * 0.055,
      normal: Point3 = [sign.normal[0] * side, 0, sign.normal[2] * side];
    const pt = (x: number, y: number) => sign.point(x, y, d);
    mesh.quad(
      pt(0, 3.02),
      pt(1.05, 3.02),
      pt(1.05, 4.04),
      pt(0, 4.04),
      0x292e25,
      normal,
    );
    mesh.triangle(
      pt(0, 3.02),
      pt(0.52, 2.78),
      pt(1.05, 3.02),
      0x292e25,
      normal,
    );
    // Both faces carry the same reading orientation from their respective side.
    const opposite =
      side < 0
        ? new CivicFacadeWall(mesh, [tip[0], tip[2]], [root[0], root[2]])
        : sign;
    opposite.text('S', 0.53, 3.03, 0.77, 0xb94f43, 0.07);
  }
  return finishFacade('Sylvia Hotel', detail, [
    {
      surface: mesh,
      role: 'brick, creeper and street entrances',
      roughness: 0.86,
      metalness: 0.04,
    },
  ]);
}
