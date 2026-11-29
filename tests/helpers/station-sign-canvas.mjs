/** Canvas fixture for station mesh tests that exercise the sign drawing path. */
export function createStationSignCanvas() {
  const context = {
    fillRect() {},
    fillText() {},
    save() {},
    translate() {},
    rotate() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    stroke() {},
    restore() {},
  };
  return { getContext: () => context };
}
