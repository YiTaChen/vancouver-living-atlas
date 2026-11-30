import type { StationFloor } from './skytrain-stations';

export function triangleHeight(
  x: number,
  z: number,
  floor: StationFloor,
): number | null {
  for (let i = 0; i < floor.indices.length; i += 3) {
    const a = floor.vertices[floor.indices[i]],
      b = floor.vertices[floor.indices[i + 1]],
      c = floor.vertices[floor.indices[i + 2]];
    const den = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
    if (Math.abs(den) < 1e-9) continue;
    const u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / den;
    const v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / den;
    // Authored decimal stair exports can separate consecutive tread edges by
    // one micrometre. This triangle-local tolerance closes only that seam.
    if (u >= -1e-5 && v >= -1e-5 && u + v <= 1 + 1e-5)
      return u * a[1] + v * b[1] + (1 - u - v) * c[1];
  }
  return null;
}
