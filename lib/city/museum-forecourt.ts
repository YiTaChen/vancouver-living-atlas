import { CIVIC_LANDMARK_SITES } from './civic-landmark-sites';
import { project } from './geo';

/** All dimensions are in metres relative to the museum's placement datum. */
export const MUSEUM_FORECOURT = {
  lobbyFloor: 1.66,
  glassRadius: 12.05,
  landingRadius: 14.5,
  deckInner: 12.6,
  deckOuter: 25.8,
  deckHalfWidth: 1.325,
  railOffset: 1.25,
  deckY: 2,
  poolInner: 14.12,
  poolOuter: 25.2,
  poolStart: 0.59,
  poolEnd: 2.8,
  bridges: [
    { angle: 1.21, approachEnd: 38, approachY: 1.02 },
    { angle: 2.44, approachEnd: 33, approachY: 1.56 },
  ],
} as const;
type MuseumPath = (typeof MUSEUM_FORECOURT.bridges)[number];
const site = CIVIC_LANDMARK_SITES['museum-of-vancouver'].placement;
const [cx, cz] = project([site.lon, site.lat]),
  cosine = Math.cos(site.yaw),
  sine = Math.sin(site.yaw);
const layout = MUSEUM_FORECOURT;
const directions = layout.bridges.map((path) => ({
  ...path,
  dx: Math.cos(path.angle),
  dz: Math.sin(path.angle),
}));
const body = 0.3;
const columns = Array.from({ length: 10 }, (_, i) => {
  const a = ((i + 0.5) * 2 * Math.PI) / 10;
  return [13.48 * Math.cos(a), 13.48 * Math.sin(a)] as const;
});

export function museumDeckLocalY(along: number, path: MuseumPath) {
  if (along < layout.landingRadius) {
    const t = Math.max(
      0,
      (along - layout.deckInner) / (layout.landingRadius - layout.deckInner),
    );
    return layout.lobbyFloor + (layout.deckY - layout.lobbyFloor) * t;
  }
  if (along <= layout.deckOuter) return layout.deckY;
  return (
    layout.deckY +
    ((path.approachY - layout.deckY) * (along - layout.deckOuter)) /
      (path.approachEnd - layout.deckOuter)
  );
}

/** An actual floor height, null for a forecourt obstacle, or undefined for ordinary city terrain. */
export function museumForecourtFoot(
  x: number,
  z: number,
): number | null | undefined {
  const wx = x - cx,
    wz = z - cz;
  if (Math.abs(wx) > 40 || Math.abs(wz) > 40) return undefined;
  const lx = cosine * wx - sine * wz,
    lz = sine * wx + cosine * wz;
  for (const path of directions) {
    const along = lx * path.dx + lz * path.dz,
      across = -lx * path.dz + lz * path.dx;
    if (
      along < layout.deckInner ||
      along > path.approachEnd ||
      Math.abs(across) > layout.deckHalfWidth
    )
      continue;
    const width =
      along <= layout.deckOuter
        ? layout.railOffset - 0.095 / 2 - body
        : layout.deckHalfWidth;
    if (Math.abs(across) > width) return null;
    return site.baseY + museumDeckLocalY(along, path);
  }
  const radius = Math.hypot(lx, lz);
  if (radius < layout.glassRadius + body) return null;
  const angle = Math.atan2(lz, lx);
  if (
    angle < layout.poolStart ||
    angle > layout.poolEnd ||
    radius > layout.poolOuter + body
  )
    return undefined;
  if (radius >= layout.poolInner - body) return null;
  if (columns.some(([px, pz]) => Math.hypot(lx - px, lz - pz) < 1.17 + body))
    return null;
  return site.baseY + layout.lobbyFloor;
}

/** Top triangles of the paths and pool for normal screen-to-world picking.
 * The visual LOD is a single mesh that also contains the solid dome and pool. */
export function museumForecourtPickPositions(): number[] {
  const positions: number[] = [];
  for (const path of directions) {
    const p = (along: number, across: number) => {
      const x = path.dx * along - path.dz * across,
        z = path.dz * along + path.dx * across;
      return [
        cx + cosine * x + sine * z,
        site.baseY + museumDeckLocalY(along, path),
        cz - sine * x + cosine * z,
      ];
    };
    const boundaries = [
      layout.deckInner,
      layout.landingRadius,
      layout.deckOuter,
      path.approachEnd,
    ];
    for (let i = 1; i < boundaries.length; i++) {
      const h = layout.deckHalfWidth,
        a = p(boundaries[i - 1], -h),
        b = p(boundaries[i - 1], h),
        c = p(boundaries[i], h),
        d = p(boundaries[i], -h);
      positions.push(...a, ...b, ...d, ...b, ...c, ...d);
    }
  }
  // Reject the point on the water that was actually clicked; an oblique ray
  // hitting the lower city terrain instead could land on the opposite bank.
  const point = (r: number, theta: number, y: number) => {
    const x = r * Math.cos(theta),
      z = r * Math.sin(theta);
    return [
      cx + cosine * x + sine * z,
      site.baseY + y,
      cz - sine * x + cosine * z,
    ];
  };
  for (let i = 0; i < 38; i++) {
    const a = layout.poolStart + ((layout.poolEnd - layout.poolStart) * i) / 38,
      b =
        layout.poolStart + ((layout.poolEnd - layout.poolStart) * (i + 1)) / 38;
    for (const [inner, outer, h] of [
      [layout.poolInner, 24.8, layout.lobbyFloor - 0.03],
      [24.76, layout.poolOuter, layout.lobbyFloor + 0.08],
    ]) {
      const one = point(inner, a, h),
        two = point(inner, b, h),
        three = point(outer, a, h),
        four = point(outer, b, h);
      positions.push(...one, ...two, ...three, ...two, ...four, ...three);
    }
  }
  return positions;
}
