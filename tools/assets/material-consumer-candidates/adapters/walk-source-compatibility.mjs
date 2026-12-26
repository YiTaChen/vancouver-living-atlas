import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

const sha = (text) => createHash('sha256').update(text).digest('hex');
const walkHash =
  '4032949d3ac18f4c9a7535b7ec88f18bf5be4766d542d56437057d6e553e289a';
const priorHash =
  '307028ae84b4c8e09e3571f276f73409e80cb543c9f3abc90431a105e0a3e368';
const label = 'camera-relative street walking';

// Only for the in-memory material audit. These are the exact navigation.ts
// hunks from 64c88358 to 82a6c3a1, as [zero-based start, count, prior text].
// Require both complete files to match before applying the earlier reviews.
const edits = [
  [11, 1],
  [126, 3, "    if (typeof document !== 'undefined' && document.hidden) this.clearDrift();\n"],
  [540, 1],
  [557, 9],
  [586, 1, "    if (!this.dragging) return;\n"],
  [596, 3, "    else this.yaw -= (ev.clientX - this.last[0]) * 0.004;\n    const pitch = this.pitch + (ev.clientY - this.last[1]) * 0.003;\n    this.pitch = this.mode === 'walk' ? clampTravelPitch(pitch)\n      : THREE.MathUtils.clamp(pitch, -0.7, 0.7);\n"],
  [1063, 7],
  [1121, 1, "      const s = direction === 'backward' ? -8 : 8;\n"],
  [1208, 1, "    const maxStep = nearParkBarrier ? 0.15 : nearPublicFloor ? 0.3 : 1.5;\n"],
  [1261, 6],
  [1274, 40],
  [1363, 2, "        Number(pressed('w', 'arrowup')) -\n          Number(pressed('s', 'arrowdown')) +\n"],
  [1367, 8, "      turn = safeTouchAxis(\n        Number(pressed('a', 'arrowleft')) -\n          Number(pressed('d', 'arrowright')) -\n          (this.mode === 'walk' ? 0 : this.touchX),\n      );\n"],
  [1429, 4, "      this.yaw += turn * dt * 1.45;\n      const speed = pressed('shift') ? 12 : 4;\n      this.move(\n        (Math.sin(this.yaw) * forward - Math.cos(this.yaw) * this.touchX) *\n          speed *\n          dt,\n        (Math.cos(this.yaw) * forward + Math.sin(this.yaw) * this.touchX) *\n          speed *\n          dt,\n      );\n"],
  [1449, 7, "    this.walker.group.rotation.set(0, this.walkSeat?.yaw ?? this.yaw, 0);\n    if (this.mode === 'walk')\n"],
  [1459, 1],
];

export function projectBeforeWalkControls(path, source) {
  if (path !== 'lib/city/navigation.ts' || !source.includes('./walk-motion'))
    return { source, reviewed: [] };
  assert.equal(sha(source), walkHash, 'Protected pre-seating source drift: reviewed ' + label);
  const lines = source.match(/[^\n]*\n|[^\n]+$/g) ?? [];
  for (const [start, count, prior = ''] of edits.toReversed())
    lines.splice(start, count, prior);
  const projected = lines.join('');
  assert.equal(sha(projected), priorHash, 'Walking projection must restore the exact Stanley Park source');
  return { source: projected, reviewed: [label] };
}
