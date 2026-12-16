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

// Use the whole frustum, including cells beyond the immediate 3x3 ring. Keep
// slots for the centre, the visible foreground and one short motion forecast.
export class DistrictFocus<T extends Point> {
  private last?: Point & { time: number };
  private ahead?: T;
  private until = 0;
  constructor(private readonly cells: readonly T[]) {}
  reset() {
    this.last = this.ahead = undefined;
  }
  plan(
    primary: T,
    now: number,
    focus: Point,
    camera: Point,
    visible: (cell: T) => boolean,
    resident: readonly T[],
    limit: number,
  ) {
    const prev = this.last;
    const dt = prev && now - prev.time;
    if (prev && dt && dt > 0 && dt < 600) {
      const dx = focus.x - prev.x,
        dz = focus.z - prev.z;
      const step = Math.hypot(dx, dz);
      // Ignore jumps to presets and sub-pixel orbit damping.
      if (step > 600) this.ahead = undefined;
      else if (step > 0.35) {
        const scale = Math.min(1800 / dt, 540 / step);
        this.ahead = nearestCell(this.cells, {
          x: focus.x + dx * scale,
          z: focus.z + dz * scale,
        });
        this.until = now + 600;
      }
    }
    this.last = { x: focus.x, z: focus.z, time: now };
    const cx = camera.x - focus.x,
      cz = camera.z - focus.z;
    const ratio = Math.min(0.55, 460 / Math.max(1, Math.hypot(cx, cz)));
    const score = (c: T) =>
      Math.hypot(c.x - focus.x - cx * ratio, c.z - focus.z - cz * ratio) -
      (resident.includes(c) ? 115 : 0);
    const nearest = this.cells
      .filter((c) => c !== primary && visible(c))
      .sort((a, b) => score(a) - score(b));
    if (this.ahead && this.ahead !== primary && this.until > now) {
      const i = nearest.indexOf(this.ahead);
      if (i >= 0) nearest.splice(i, 1);
      nearest.splice(1, 0, this.ahead);
    }
    return [primary, ...nearest.slice(0, limit - 1)];
  }
}
