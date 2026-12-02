// Library-local metre coordinates, from the Robson plaza to the Georgia plaza.
// Y is relative to the surveyed landmark base. Crossfall at the street ends
// follows the existing pavement. The entrance opposite Library Square is level.
export const LIBRARY_CONCOURSE_STATIONS = [
  [-56, -4, 3, -1.0, -0.05],
  [-47, 6, 13, -1.24, -0.04],
  [-40, 11.6, 18.7, -1.19, -0.025],
  [-33.6, 14.3, 21.9, -1.1, 0],
  [-28, 11, 24.8, -0.7, 0],
  [-16, 11, 28.6, 0.42, 0],
  [-8, 11, 30, 1.2, 0],
  [8, 11, 30.8, 1.2, 0],
  [20, 11, 29, 1.2, 0],
  [28, 11, 26.3, 1.15, 0],
  [35, 15.2, 23, 1.1, 0],
  [42, 11.6, 18.4, 1.37, -0.03],
  [50, 5, 12, 1.91, -0.05],
  [57, -2, 5, 2.45, -0.046],
].map(([x, minZ, maxZ, y, crossSlope]) => ({ x, minZ, maxZ, y, crossSlope }));

export const LIBRARY_OUTER_PORTALS = [
  { x: -33.6, minZ: 15.5, maxZ: 20.8 },
  { x: 35, minZ: 16.5, maxZ: 21.7 },
] as const;
export const LIBRARY_STACK_POST_X = [
  -27.7, -21, -14, -7, 7, 14, 21, 27.5, 31.7,
] as const;
export const LIBRARY_CAFE_BAYS = [
  { x: -16, z: 28.8 },
  { x: 0, z: 30.65 },
  { x: 16, z: 29.7 },
] as const;
export const LIBRARY_MAIN_DOOR = { minX: -3, maxX: 3 } as const;

type Station = (typeof LIBRARY_CONCOURSE_STATIONS)[number];

function stationY(station: Station, z: number) {
  return (
    station.y + station.crossSlope * (z - (station.minZ + station.maxZ) / 2)
  );
}

function rightStation(x: number) {
  for (let i = 1; i < LIBRARY_CONCOURSE_STATIONS.length - 1; i++)
    if (x <= LIBRARY_CONCOURSE_STATIONS[i].x) return i;
  return LIBRARY_CONCOURSE_STATIONS.length - 1;
}

export function libraryConcourseContains(x: number, z: number) {
  const stations = LIBRARY_CONCOURSE_STATIONS;
  if (x < stations[0].x || x > stations[stations.length - 1].x) return false;
  const i = rightStation(x),
    a = stations[i - 1],
    b = stations[i];
  const t = (x - a.x) / (b.x - a.x);
  return (
    z >= a.minZ + (b.minZ - a.minZ) * t && z <= a.maxZ + (b.maxZ - a.maxZ) * t
  );
}

/** Exact top triangles. The shared diagonal joins a.minZ to b.maxZ. */
export function libraryConcourseY(x: number, z?: number) {
  const i = rightStation(x),
    a = LIBRARY_CONCOURSE_STATIONS[i - 1],
    b = LIBRARY_CONCOURSE_STATIONS[i];
  const t = Math.max(0, Math.min(1, (x - a.x) / (b.x - a.x)));
  const lerp = (left: number, right: number) => left + (right - left) * t;
  const low = lerp(a.minZ, b.minZ),
    high = lerp(a.maxZ, b.maxZ);
  const at = z ?? (low + high) / 2;
  return at < lerp(a.minZ, b.maxZ)
    ? lerp(stationY(a, a.minZ), stationY(b, b.minZ)) + (at - low) * b.crossSlope
    : lerp(stationY(a, a.maxZ), stationY(b, b.maxZ)) +
        (at - high) * a.crossSlope;
}
