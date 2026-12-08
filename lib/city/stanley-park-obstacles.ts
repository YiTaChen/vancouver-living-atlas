import { inside } from './geo';

export interface StanleyParkObstacle {
  /** World coordinates in metres. */
  ring: [number, number][];
  minY?: number;
  maxY?: number;
}

/** A short railing segment with a rectangular physical footprint. */
export function parkRailObstacle(
  a: readonly [number, number],
  b: readonly [number, number],
  halfWidth: number,
  minY: number,
  maxY: number,
): StanleyParkObstacle {
  const dx = b[0] - a[0],
    dz = b[1] - a[1],
    length = Math.hypot(dx, dz) || 1;
  const nx = (-dz / length) * halfWidth,
    nz = (dx / length) * halfWidth;
  return {
    ring: [
      [a[0] + nx, a[1] + nz],
      [b[0] + nx, b[1] + nz],
      [b[0] - nx, b[1] - nz],
      [a[0] - nx, a[1] - nz],
    ],
    minY,
    maxY,
  };
}

/** Register once after terrain is built. The lower Seawall and upper lookout can
 * share an XZ column, so the pedestrian or vehicle body must overlap in height. */
export class StanleyParkObstacleIndex {
  private readonly cells = new Map<string, StanleyParkObstacle[]>();
  private minX = Infinity;
  private minZ = Infinity;
  private maxX = -Infinity;
  private maxZ = -Infinity;
  constructor(obstacles: readonly StanleyParkObstacle[]) {
    for (const item of obstacles) {
      if (item.ring.length < 3) continue;
      const xs = item.ring.map((p) => p[0]),
        zs = item.ring.map((p) => p[1]);
      this.minX = Math.min(this.minX, ...xs);
      this.minZ = Math.min(this.minZ, ...zs);
      this.maxX = Math.max(this.maxX, ...xs);
      this.maxZ = Math.max(this.maxZ, ...zs);
      for (
        let x = Math.floor(Math.min(...xs) / 80);
        x <= Math.floor(Math.max(...xs) / 80);
        x++
      )
        for (
          let z = Math.floor(Math.min(...zs) / 80);
          z <= Math.floor(Math.max(...zs) / 80);
          z++
        ) {
          const key = x + ',' + z;
          if (!this.cells.has(key)) this.cells.set(key, []);
          this.cells.get(key)!.push(item);
        }
    }
  }
  private candidates(x: number, z: number) {
    if (
      x < this.minX - 2 ||
      x > this.maxX + 2 ||
      z < this.minZ - 2 ||
      z > this.maxZ + 2
    )
      return undefined;
    return this.cells.get(Math.floor(x / 80) + ',' + Math.floor(z / 80));
  }
  near(x: number, z: number) {
    return Boolean(this.candidates(x, z));
  }
  blocked(x: number, z: number, footY: () => number, body: number) {
    const candidates = this.candidates(x, z);
    if (!candidates) return false;
    let foot: number | undefined;
    for (const item of candidates) {
      if (!inside([x, z], item.ring)) continue;
      if (item.minY === undefined && item.maxY === undefined) return true;
      foot ??= footY();
      if (
        foot + body > (item.minY ?? -Infinity) &&
        foot + 0.02 < (item.maxY ?? Infinity)
      )
        return true;
    }
    return false;
  }
}
