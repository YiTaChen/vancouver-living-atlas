import type { Box3, Matrix4 } from 'three';
import type { AutoQualityMode } from './auto-quality';

// Coordinates in the same projected metres as OrbitControls and navigation.
type Point = { x: number; z: number };
export function nearestCell<T extends Point>(
  cells: readonly T[],
  target: Point,
) {
  let selected: T | undefined,
    best = 850 ** 2;
  for (const cell of cells) {
    const d = (cell.x - target.x) ** 2 + (cell.z - target.z) ** 2;
    if (d < best) {
      best = d;
      selected = cell;
    }
  }
  return selected;
}

// A high, centred panorama has no single local subject. Moving the centre
// (even before zooming) is a real destination choice. Follow wheel zoom as
// well as pan, without a trailing debounce that never fires during a drag.
export function localView(distance: number, target: Point, home: Point) {
  return (
    distance <= 4200 ||
    (target.x - home.x) ** 2 + (target.z - home.z) ** 2 >= 300 ** 2
  );
}

// Prefer visible neighbours at the edge of the current cell, including the
// foreground between the camera and target at a grazing viewing angle.
export function nearbyCells<T extends Point>(
  cells: readonly T[],
  primary: T,
  focus: Point,
  camera: Point,
  visible: (cell: T) => boolean,
) {
  const dx = camera.x - focus.x,
    dz = camera.z - focus.z;
  const k = Math.min(0.45, 210 / Math.max(1, Math.hypot(dx, dz)));
  const score = (c: T) =>
    (c.x - focus.x - dx * k) ** 2 + (c.z - focus.z - dz * k) ** 2;
  return cells
    .filter(
      (c) =>
        c !== primary &&
        Math.abs(c.x - primary.x) <= 600 &&
        Math.abs(c.z - primary.z) <= 600 &&
        visible(c),
    )
    .sort((a, b) => score(a) - score(b))
    .slice(0, 2);
}

// Conservative fraction of the screen covered by a frustum-visible district.
// Clamp depth before dividing so a corner behind the camera cannot mirror
// onto the opposite side of the screen during street-level travel.
export function screenShare({ min, max }: Box3, projection: Matrix4) {
  const e = projection.elements;
  let left = 1,
    right = -1,
    bottom = 1,
    top = -1;
  for (let i = 0; i < 8; i++) {
    const x = i & 1 ? min.x : max.x,
      y = i & 2 ? min.y : max.y,
      z = i & 4 ? min.z : max.z;
    const w = Math.max(0.001, x * e[3] + y * e[7] + z * e[11] + e[15]);
    const u = (x * e[0] + y * e[4] + z * e[8] + e[12]) / w,
      v = (x * e[1] + y * e[5] + z * e[9] + e[13]) / w;
    left = Math.min(left, u);
    right = Math.max(right, u);
    bottom = Math.min(bottom, v);
    top = Math.max(top, v);
  }
  const width = Math.min(1, right) - Math.max(-1, left);
  const height = Math.min(1, top) - Math.max(-1, bottom);
  return Math.max(0, width) * Math.max(0, height) * 0.25;
}

// Metres. Allow for both the next few frames of motion and a measured
// download + decode. Both aircraft share the same flight envelope.
const ranges: Record<AutoQualityMode, [number, number]> = {
  orbit: [0, 540],
  walk: [100, 200],
  drive: [300, 600],
  boat: [400, 800],
  flight: [1000, 2000],
};

// Visible coverage and speculative work are separate. A prediction must
// never replace a visible cell or delay the "view ready" signal.
export class DistrictFocus<T extends Point> {
  private last?: Point & { time: number; mode: AutoQualityMode };
  private ahead: T[] = [];
  prefetch: T[] = [];
  private until = 0;
  constructor(private readonly cells: readonly T[]) {}
  reset() {
    this.last = undefined;
    this.ahead = [];
    this.prefetch = [];
  }
  plan(
    primary: T,
    now: number,
    focus: Point,
    camera: Point,
    visible: (cell: T) => boolean | number,
    resident: readonly T[],
    limit: number,
    mode: AutoQualityMode = 'orbit',
    latencyMs = 0,
  ) {
    const prev = this.last;
    const dt = prev ? now - prev.time : 0;
    if (this.until <= now || prev?.mode !== mode) this.ahead = [];
    if (prev?.mode === mode && dt > 0 && dt < 600) {
      const dx = focus.x - prev.x,
        dz = focus.z - prev.z;
      const step = Math.hypot(dx, dz);
      // Ignore jumps to presets and sub-pixel orbit damping.
      if (step > 600) this.ahead = [];
      else if (step > (mode === 'orbit' ? 0.35 : 0.01)) {
        const [min, max] = ranges[mode];
        const lead = Math.min(max, min + (step / dt) * (1800 + latencyMs));
        this.ahead = [];
        // Sample half-cell intervals as well as the endpoint. A fast flight
        // can cross several cells before the furthest packet is needed.
        for (let d = 0; d < lead; d += 300) {
          const scale = Math.min(d + 300, lead) / step;
          const cell = nearestCell(this.cells, {
            x: focus.x + dx * scale,
            z: focus.z + dz * scale,
          });
          if (cell && cell !== primary && !this.ahead.includes(cell))
            this.ahead.push(cell);
        }
        this.until = now + 600;
      }
    }
    this.last = { x: focus.x, z: focus.z, time: now, mode };
    const cx = camera.x - focus.x,
      cz = camera.z - focus.z;
    const ratio = Math.min(0.55, 460 / Math.max(1, Math.hypot(cx, cz)));
    const ranked = [];
    for (const cell of this.cells) {
      if (cell === primary) continue;
      const area = visible(cell);
      if (area === false) continue;
      const score =
        Math.hypot(
          cell.x - focus.x - cx * ratio,
          cell.z - focus.z - cz * ratio,
        ) -
        (resident.includes(cell) ? 115 : 0) -
        (cell === this.ahead[0] ? 180 : 0) -
        (area === true ? 0 : 600 * Math.sqrt(area));
      ranked.push({ cell, score });
    }
    ranked.sort((a, b) => a.score - b.score);
    const wanted = [primary, ...ranked.slice(0, limit - 1).map((r) => r.cell)];
    this.prefetch = this.ahead.filter((cell) => !wanted.includes(cell));
    return wanted;
  }
}
