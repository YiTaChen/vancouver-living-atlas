import type { CityEngine } from './engine';
import type { HolidayKit, HolidaySite, V3 } from './holiday-kit';

// Robson’s illuminated wire globes, the old-town wreaths on Water Street and
// crystalline Yaletown motifs use the live city's lamps rather than a second
// set of poles. These corridors select the decorated curb, excluding lanes.
const corridors = [
  ['robson', -145, -229, 612, 520, 14],
  ['burrard', 189, 478, 629, 31, 20],
  ['water', 1413, 187, 1673, 259, 10],
  ['hamilton', 388, 1218, 796, 805, 20],
  ['mainland', 428, 1258, 754, 927, 20],
] as const;
type Block = (typeof corridors)[number][0];
type Fixture = { id: number; x: number; z: number; yaw: number; y: number };
type Support = { id: number; x: number; z: number; y: number };
type Local = (across: number, up: number, along?: number) => V3;
const brass = 0xb37c38,
  wire = 0x383d38,
  amber = 0xffb53e,
  champagne = 0xffe3a5,
  ice = 0x98e8ff;
const tau = 2 * Math.PI;

// A shaped crimson velvet bow, with folded loops and forked ends.
function bow(k: HolidayKit, at: Local) {
  for (const side of [-1, 1]) {
    const p = (x: number, y: number, depth = 0): V3 =>
      at(0.91 + x * side, 5.12 + y, depth);
    for (const face of [-1, 1]) {
      const l = p(0.028, 0.05, face * 0.174),
        r = p(0.03, -0.03, face * 0.174);
      const a = p(0.235, 0.152, face * 0.215);
      const b = p(0.24, -0.057, face * 0.215);
      k.quad(l, a, b, r, 0xb3192c, true);
      k.quad(a, p(0.316, 0.132), p(0.32, -0.035), b, 0x801020, true);
      k.tri(a, l, p(0.316, 0.132), 0xff4551);
    }
    const tip = p(0.19, -0.34);
    k.quad(
      p(0, 0),
      p(0.13, 0),
      p(0.235, -0.205),
      p(0.081, -0.234),
      0x7a1324,
      true,
    );
    k.quad(
      p(0.081, -0.234),
      p(0.235, -0.205),
      p(0.31, -0.336),
      tip,
      0xa21632,
      true,
    );
    k.tri(p(0.081, -0.234), tip, p(0.143, -0.45), 0xac1924, true);
  }
  for (const side of [-1, 1]) {
    k.ball(at(0.91, 5.124, side * 0.155), 0.085, 0xc68b2d, true);
    k.light(at(0.91, 5.124, side * 0.243), champagne, 0.27, 0.17);
  }
}

function wreath(k: HolidayKit, at: Local) {
  const p = (i: number, r: number, d = 0): V3 =>
    at(
      0.91 + r * Math.sin((i * tau) / 36),
      5.77 + r * Math.cos((i * tau) / 36),
      d,
    );
  for (let i = 0; i < 36; i++) {
    for (const side of [-1, 1]) {
      const needles = i % 2 ? 0x104d3a : 0x195435;
      k.quad(
        p(i, 0.46),
        p(i + 1, 0.46),
        p(i + 1, 0.61, side * 0.137),
        p(i, 0.61, side * 0.137),
        needles,
      );
      k.quad(
        p(i, 0.61, side * 0.137),
        p(i + 1, 0.61, side * 0.137),
        p(i + 1, 0.739),
        p(i, 0.739),
        i % 2 ? 0x1e6545 : 0x2a5434,
      );
      k.tri(
        p(i, 0.52, side * 0.105),
        p(i + 1, 0.72, side * 0.095),
        p(i + 2.3, 0.71 + (i % 3) * 0.044, side * 0.14),
        i % 2 ? 0x187449 : 0x2b8550,
      );
      k.light(p(i, 0.61, side * 0.148), i % 6 ? champagne : amber, 0.265, 0.21);
      if (i % 4 === 0)
        k.light(
          p(i, 0.767, side * 0.075),
          i % 8 ? 0xff2631 : amber,
          0.32,
          0.23,
        );
    }
    if (i % 4 === 0)
      k.ball(p(i, 0.736), 0.067, i % 8 ? 0x971832 : 0xab7729, true);
  }
  bow(k, at);
}

// Six prismatic arms with two forks each, legible on either approach.
function crystal(k: HolidayKit, at: Local) {
  for (let arm = 0; arm < 6; arm++) {
    const a = (tau * arm) / 6;
    const p = (r: number, w = 0): V3 =>
      at(
        0.91 + r * Math.sin(a) + w * Math.cos(a),
        5.8 + r * Math.cos(a) - w * Math.sin(a),
      );
    k.rod(p(0), p(0.796), 0.029, ice, true, 4);
    for (let i = 1; i <= 6; i++)
      k.light(p(0.131 * i), i % 2 ? 0xfafaff : ice, 0.37, 0.24);
    for (const side of [-1, 1]) {
      for (const r of [0.37, 0.54]) {
        k.rod(p(r), p(r + 0.134, side * 0.18), 0.022, 0xd9f7ff, true, 4);
        k.light(p(r + 0.134, side * 0.18), ice, 0.29, 0.26);
      }
      k.rod(p(0.305), p(0.215, 0.124 * side), 0.022, champagne, true, 4);
    }
  }
  k.ball(at(0.91, 5.8), 0.08, champagne, true);
  k.light(at(0.91, 5.8), champagne, 1, 0.4);
}

// Open ribs with pin lights rather than filled balls. The thinner circles
// converge at two brass caps and have a band of diamonds at the equator.
function lantern(k: HolidayKit, at: Local, odd: boolean) {
  const shade = odd ? champagne : amber;
  const p = (i: number, j: number, edge = 0): V3 => {
    const a = (tau * i) / 10,
      b = (Math.PI * j) / 10;
    return at(
      0.91 + 0.69 * Math.sin(b) * Math.cos(a) - edge * Math.sin(a),
      5.8 + 0.75 * Math.cos(b),
      0.69 * Math.sin(b) * Math.sin(a) + edge * Math.cos(a),
    );
  };
  for (let i = 0; i < 10; i++) {
    for (let j = 0; j < 10; j++) {
      k.quad(
        p(i, j, -0.014),
        p(i, j + 1, -0.014),
        p(i, j + 1, 0.014),
        p(i, j, 0.014),
        brass,
      );
      if (j) k.light(p(i, j, 0.019), j === 5 ? 0xfffcdd : shade, 0.29, 0.22);
    }
    for (const j of [4.1, 5.9])
      k.rod(p(i, j), p(i + 1, 10 - j), 0.017, champagne, true, 3);
    k.light(p(i, 5.9), shade, 0.32, 0.2);
  }
  for (const j of [0, 10]) k.ball(p(0, j), 0.093, brass);
  k.light(at(0.91, 5.8), shade, 1.24, 0.33);
}

function dressPost(k: HolidayKit, block: Block, at: Local, id: number) {
  const cold = block === 'mainland' || block === 'hamilton';
  // Bracket below the 7.9 m street light, outside the cap and traffic lane.
  k.rod(at(0, 7.17), at(1.11, 7.17), 0.048, wire);
  k.rod(at(0, 6.49), at(0.66, 7.17), 0.038, wire);
  k.rod(at(0.91, 7.17), at(0.91, 6.47), 0.017, brass);
  k.ball(at(1.11, 7.17), 0.073, brass);
  if (cold) crystal(k, at);
  else if (block === 'water' || block === 'burrard') wreath(k, at);
  else lantern(k, at, id % 2 === 0);
  // The lamp tapers from 13 to 7 cm. Keep the helix slightly proud of it.
  const loop = (i: number, offset = 0): V3 => {
    const a = (i * tau) / 9,
      y = 1.35 + i * 0.069,
      r = 0.15 - y * 0.0075;
    return at(r * Math.cos(a), y + offset, r * Math.sin(a));
  };
  for (let i = 0; i < 72; i++) {
    k.quad(
      loop(i, -0.011),
      loop(i + 1, -0.011),
      loop(i + 1, 0.011),
      loop(i, 0.011),
      wire,
    );
    k.light(
      loop(i, 0.018),
      i % 5 ? champagne : cold ? ice : amber,
      0.235,
      0.18,
    );
  }
}

function festoon(
  city: CityEngine,
  k: HolidayKit,
  post: Fixture,
  at: Local,
  width: number,
  trees: readonly Support[],
) {
  if (!city.settings.trees) return;
  // A single run to a sufficiently tall, opposite tree. Skip unsupported
  // spans, junctions and roads where a crest would reduce the clearance.
  const u = Math.cos(post.yaw),
    v = Math.sin(post.yaw);
  let target: V3 | undefined,
    best = Infinity;
  for (const tree of trees) {
    const dx = tree.x - post.x,
      dz = tree.z - post.z;
    if (Math.abs(dx) > 26 || Math.abs(dz) > 26) continue;
    const across = dz * v - dx * u,
      along = dx * v + dz * u;
    if (Math.abs(across - width) > 2.1 || Math.abs(along) > 11.5) continue;
    const rank = Math.abs(along) + Math.abs(across - width) * 2;
    if (rank >= best || city.vehicleImpacts?.isBroken('tree:' + tree.id))
      continue;
    best = rank;
    target = [across, tree.y + 8.85 - post.y, along];
  }
  if (!target) return;
  const [across, height, along] = target,
    n = Math.ceil(Math.hypot(across, along) / 0.34);
  const sag = (t: number) => 7.77 * (1 - t) + height * t - 3.5 * t * (1 - t);
  const line = (t: number): V3 => at(across * t, sag(t), along * t);
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      x = post.x + (along * v - across * u) * t,
      z = post.z + (along * u + across * v) * t;
    const floor = (city.data.roadRelief?.(x, z) ?? city.elevation(x, z)) + 1.18;
    if (post.y + sag(t) - floor < 6.58) return;
  }
  for (let i = 0; i < n; i++) {
    const a = line(i / n),
      b = line((i + 1) / n);
    k.rod(a, b, 0.014, wire, false, 3);
    const end: V3 = [a[0], a[1] - (i % 4 ? 0.08 : 0.224), a[2]];
    k.rod(a, end, 0.012, wire, false, 3);
    k.light(end, i % 4 ? champagne : amber, i % 4 ? 0.46 : 0.67, 0.36);
  }
}

export function streetScenes(city: CityEngine): HolidaySite[] {
  const sites: HolidaySite[] = [];
  const lamps: readonly number[][] = city.data.streetLampPoints ?? [];
  for (const [block, ax, az, bx, bz, width] of corridors) {
    const len = Math.hypot(bx - ax, bz - az),
      vx = (bx - ax) / len,
      vz = (bz - az) / len;
    const tiles = new Map<number, Fixture[]>();
    for (const [id, [x, z, yaw]] of lamps.entries()) {
      const station = (x - ax) * vx + (z - az) * vz;
      if (
        station < -6 ||
        station > len + 6 ||
        Math.abs((z - az) * vx - (x - ax) * vz) > 4.6 ||
        Math.sin(yaw) * vx + Math.cos(yaw) * vz < 0.99
      )
        continue;
      const tile = Math.floor((station + 6) / 250);
      const row = tiles.get(tile) ?? [];
      row.push({ x, z, yaw, y: city.elevation(x, z) + 1, id });
      tiles.set(tile, row);
    }
    for (const [tile, row] of tiles) {
      const x = row.reduce((sum, p) => sum + p.x, 0) / row.length;
      const z = row.reduce((sum, p) => sum + p.z, 0) / row.length;
      const y = city.elevation(x, z) + 1;
      // On first approach cache only the possible cable supports. Impact
      // revisions invalidate the mesh, not the fixed tree positions.
      let supports: Support[] | undefined;
      sites.push({
        id: 'street-' + block + '-' + tile,
        x,
        y,
        z,
        range: 235,
        build(k) {
          if (!supports && city.detailedTrees) {
            const trees = city.detailedTrees.trees;
            supports = [];
            for (let id = 0; id < trees.length; id++) {
              const tree = trees[id];
              if (
                tree.h >= 10 &&
                Math.abs(tree.x - x) < 235 &&
                Math.abs(tree.z - z) < 235
              )
                supports.push({ id, x: tree.x, y: tree.y, z: tree.z });
            }
          }
          for (const post of row) {
            if (city.vehicleImpacts?.isBroken('lamp:' + post.id)) continue;
            const c = Math.cos(post.yaw),
              s = Math.sin(post.yaw);
            const at: Local = (u, h, t = 0) => [
              post.x - x - c * u + s * t,
              post.y - y + h,
              post.z - z + s * u + c * t,
            ];
            dressPost(k, block, at, post.id);
            festoon(city, k, post, at, width, supports ?? []);
          }
        },
      });
    }
  }
  return sites;
}
