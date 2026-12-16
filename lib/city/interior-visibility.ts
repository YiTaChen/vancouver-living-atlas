import { inPolygon } from './geo';

type XZ = [number, number];
type Position = { x: number; y: number; z: number };
export type InteriorFootprint = {
  origin: Position;
  yaw: number;
  floor: number;
  polys: XZ[][];
};

function segmentDistance(p: XZ, a: XZ, b: XZ) {
  const dx = b[0] - a[0],
    dz = b[1] - a[1],
    t = Math.max(
      0,
      Math.min(
        1,
        ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz),
      ),
    );
  return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dz * t);
}

function interiorLocal(site: InteriorFootprint, x: number, z: number): XZ {
  const c = Math.cos(site.yaw),
    s = Math.sin(site.yaw),
    dx = x - site.origin.x,
    dz = z - site.origin.z;
  return [c * dx - s * dz, s * dx + c * dz];
}

// Mirror PublicInteriors.update without building its navigation and exhibits.
// The walkway and terminal are part of the same footprint as the station.
// Testing the origin alone would close the roof over an adjacent corridor.
export function interiorVisibility(
  site: InteriorFootprint,
  camera: Position,
  allowCutaway: boolean,
) {
  const local = interiorLocal(site, camera.x, camera.z);
  const near = site.polys.some(
    (poly) =>
      inPolygon(local, [poly]) ||
      poly.some(
        (p, i) => segmentDistance(local, p, poly[(i + 1) % poly.length]) < 210,
      ),
  );
  const cut =
    allowCutaway &&
    near &&
    camera.y > site.origin.y + site.floor + 10 &&
    camera.y < site.origin.y + 240;
  return { near, cut, plane: cut ? site.origin.y + site.floor + 3.3 : 1e7 };
}
