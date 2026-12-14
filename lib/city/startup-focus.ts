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
