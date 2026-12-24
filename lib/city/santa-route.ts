import type { RoofMap, RoofSite } from './santa-roofs';

// World metres, Y up. A site sits under the centre of the whole team.
// Positive X in the model points towards the leading pair of caribou.
type Point = { x: number; z: number };
export type FlightPose = RoofSite & {
  pitch: number;
  bank: number;
  flight: number;
};
type Waypoint = RoofSite & { air?: boolean; source?: RoofSite };
export type Leg = {
  start: Waypoint;
  end: Waypoint;
  duration: number;
  at: (u: number) => FlightPose;
};
export const stopSeconds = 5.2;
export const tossStart = 1.15;
export const releaseAt = tossStart + 1;
export const clamp = (v: number) => Math.max(0, Math.min(1, v));
export function ease(v: number) {
  const x = clamp(v);
  return x * x * (3 - 2 * x);
}
export function offset(p: RoofSite, x: number, y: number, z: number) {
  const c = Math.cos(p.yaw),
    s = Math.sin(p.yaw);
  return { x: p.x + x * c + z * s, y: p.y + y, z: p.z - x * s + z * c };
}
const distance = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.z - a.z);

// A pair of tangents makes the hooves line up with the long axis of each roof.
// The team rises on a rounded ramp and levels off above the intervening skyline.
function course(
  start: Waypoint,
  end: Waypoint,
  map: RoofMap,
  random: () => number,
): Leg | undefined {
  const length = distance(start, end);
  const a = offset(start, length / 3, 0, 0),
    b = offset(end, -length / 3, 0, 0);
  const curve = (v: number) => {
    const q = 1 - v,
      u = q * q * q,
      k = 3 * q * q * v,
      m = 3 * q * v * v,
      n = v * v * v;
    return {
      x: u * start.x + k * a.x + m * b.x + n * end.x,
      z: u * start.z + k * a.z + m * b.z + n * end.z,
      yaw: Math.atan2(
        q * q * (start.z - a.z) +
          2 * q * v * (a.z - b.z) +
          v * v * (b.z - end.z),
        q * q * (a.x - start.x) +
          2 * q * v * (b.x - a.x) +
          v * v * (end.x - b.x),
      ),
    };
  };
  let high = Math.max(start.y, end.y) + 18 + random() * 17;
  const climb = (d: number) => (0.97 * d * d) / (d + 7);
  // Screen the swept width of the entire team. Reject sharp climbs rather
  // than letting the deer punch through the next building on approach.
  const steps = Math.ceil(length / 3.4);
  for (let i = 0; i <= steps; i++) {
    const v = i / steps,
      p = curve(v),
      roof = map.height(p.x, p.z, 8);
    const clearance = roof + 10.5;
    const d1 = v * length,
      d2 = (1 - v) * length;
    if (
      (!start.air &&
        clearance > start.y + climb(d1) &&
        (d1 > 16 || roof > start.y + 0.15)) ||
      (!end.air &&
        clearance > end.y + climb(d2) &&
        (d2 > 16 || roof > end.y + 0.15))
    )
      return;
    high = Math.max(high, clearance);
  }
  const ramp = (waypoint: Waypoint, d: number) => {
    if (waypoint.air) return high;
    const rise = climb(d);
    // Smooth the last stretch of the climb without cutting into the
    // safety envelope used for route selection.
    const diff = waypoint.y + rise - high;
    return (
      high + Math.min(0, diff) - Math.max(0, 1 - Math.abs(diff) / 14) ** 2 * 3.5
    );
  };
  function height(v: number) {
    const left = ramp(start, length * v),
      right = ramp(end, length * (1 - v));
    const near = Math.abs(left - right);
    const rounded =
      Math.min(left, right) - Math.max(0, 1 - near / 10) ** 2 * 2.5;
    return rounded;
  }
  const duration =
    length / (28 + random() * 6) + (start.air ? 0 : 1.7) + (end.air ? 0 : 2.5);
  return {
    start,
    end,
    duration,
    at(u) {
      u = clamp(u);
      // Hermite timing, zero velocity at a stop and cruise speed in the air.
      const v =
        u * u * (3 - 2 * u) +
        (start.air ? u * (1 - u) ** 2 : 0) -
        (end.air ? u * u * (1 - u) : 0);
      const p = curve(v);
      const y = height(v),
        l = clamp(v - 1.6 / length),
        r = clamp(v + 1.6 / length);
      const dy = (height(r) - height(l)) / ((r - l) * length);
      const turn = Math.sin(curve(r).yaw - curve(l).yaw);
      // Measure each ramp relative to its own deck. On a stepped skyline
      // the team can be airborne well below the other roof's elevation.
      const clearance = Math.min(
        start.air ? 99 : climb(length * v),
        end.air ? 99 : climb(length * (1 - v)),
      );
      const flight = ease(clearance / 3.5);
      const pitch = Math.max(-0.31, Math.min(0.31, Math.atan(dy) * 0.57));
      return {
        ...p,
        y,
        flight,
        pitch: pitch * flight,
        bank: flight * Math.max(-0.16, Math.min(0.16, -turn * 3.2)),
      };
    },
  };
}

function endInSky(site: RoofSite, sign: number, random: () => number) {
  const reach = sign * (185 + random() * 115),
    swing = (random() - 0.5) * 1.18;
  const p = offset(site, reach, 0, reach * swing);
  return {
    ...p,
    y: Math.max(68, site.y + 21),
    yaw: site.yaw - 1.4 * Math.atan(swing),
    air: true,
  };
}
export function flyPast(focus: Point, map: RoofMap, random: () => number) {
  const yaw = random() * 2 * Math.PI;
  const c = { ...focus, y: 80, yaw };
  const start = { ...offset(c, -310, 0, 0), yaw: yaw + 0.41, air: true };
  const end = { ...offset(c, 310, 0, 0), yaw: yaw - 0.41, air: true };
  return [course(start, end, map, random)!];
}

function facing(s: RoofSite, angle: number): Waypoint {
  return Math.cos(s.yaw - angle) < 0
    ? { ...s, source: s, yaw: s.yaw + Math.PI }
    : s;
}

// Try a small set of roofs near the current view. The city-wide fallback
// also works over Stanley Park and open water. Yield between costly probes.
export function* deliveryRoute(
  map: RoofMap,
  focus: Point,
  visited: Point[],
  random: () => number = Math.random,
  follow = false,
): Generator<void, Leg[]> {
  const candidates = map.sites.filter((s) =>
    visited.every((g) => distance(s, g) > 19),
  );
  const local = candidates.filter(
    (site) => distance(site, focus) < (follow ? 520 : 310),
  );
  const pool = local.length > 3 ? local : candidates;
  const max = follow ? 75 : 30;
  for (let i = 0; pool.length && i < max; i++) {
    if (i % 3 === 0) yield;
    const j = Math.floor(random() * pool.length);
    const s = pool[j];
    pool[j] = pool[pool.length - 1];
    pool.pop();
    if (!map.intact(s)) continue;
    const site = facing(s, random() * Math.PI * 2);
    // Room for the side camera and an unbroken view of the landing.
    if (map.height(site.x, site.z, follow ? 18 : 11) > site.y + 0.1) continue;
    const inbound = course(endInSky(site, -1, random), site, map, random);
    if (!inbound) continue;
    // On some rides, join two roofs with one continuous curved hop.
    if (random() < 0.44) {
      const next = map.sites.filter((p) => {
        const d = distance(site, p);
        if (d < 156 || d > 346 || visited.some((g) => distance(g, p) < 19))
          return false;
        const yaw = Math.atan2(site.z - p.z, p.x - site.x);
        return (
          Math.cos(yaw - site.yaw) > 0.78 &&
          Math.abs(Math.cos(yaw - p.yaw)) > 0.73
        );
      });
      for (let k = 0; k < Math.min(5, next.length); k++) {
        const target = facing(
          next[Math.floor(random() * next.length)],
          site.yaw,
        );
        if (
          !map.intact(target.source ?? target) ||
          Math.cos(
            target.yaw - Math.atan2(site.z - target.z, target.x - site.x),
          ) < 0.7
        )
          continue;
        const hop = course(site, target, map, random);
        if (!hop) continue;
        const leave = course(target, endInSky(target, 1, random), map, random);
        if (leave) return [inbound, hop, leave];
      }
    }
    const outbound = course(site, endInSky(site, 1, random), map, random);
    if (outbound) return [inbound, outbound];
  }
  return flyPast(focus, map, random);
}

export function journey(legs: Leg[], elapsed: number) {
  let time = Math.max(0, elapsed);
  for (let i = 0; i < legs.length; i++) {
    const leg = legs[i];
    if (time < leg.duration) {
      return { pose: leg.at(time / leg.duration), leg: i, stop: -1 };
    }
    time -= leg.duration;
    if (!leg.end.air) {
      if (time < stopSeconds) return { pose: leg.at(1), leg: i, stop: time };
      time -= stopSeconds;
    }
  }
}
