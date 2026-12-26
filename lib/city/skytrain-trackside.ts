import * as THREE from 'three';
import type { RuntimeStationData, StationPart } from './skytrain-stations';
type Quad = (
  corners: THREE.Vector3[],
  shade: number,
  region?: readonly number[],
) => void;

// The same station name repeats across the tracks between groups of posters.
// Reuse the lower margin of the passenger atlas, with a reserved white chip
// for the retaining wall returns, cable runs and unlit metalwork.
export function trackside(
  data: RuntimeStationData,
  generated: readonly StationPart[],
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  quad: Quad,
) {
  const expo = data.id === 'granville' || data.id === 'burrard';
  const vcc = data.id === 'vancouver-city-centre',
    stadium = data.id === 'stadium-chinatown';
  if (!expo && !vcc && !stadium) return;
  const name = data.name.replace(/ Station$/, '');
  const y = h - 124;
  const width = Math.min(w - 150, 650);
  ctx.fillStyle = expo ? '#efeee4' : '#073c5e';
  ctx.fillRect(6, y, width, 82);
  ctx.fillStyle = expo ? '#224583' : '#1bb9ca';
  ctx.fillRect(6, y + 73, width, 9);
  ctx.fillStyle = expo ? '#18222b' : '#fffcee';
  ctx.font = 'bold 57px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(name, 6 + width / 2, y + 56, width - 30);
  const sign = [7 / w, 43 / h, (5 + width) / w, 124 / h];
  const warnX = w - 118;
  ctx.fillStyle = '#ffb923';
  ctx.fillRect(warnX, y, 110, 84);
  ctx.fillStyle = '#211d1a';
  ctx.font = 'bold 16px Arial, sans-serif';
  ctx.fillText('CAUTION', warnX + 55, y + 21, 104);
  ctx.font = 'bold 36px Arial, sans-serif';
  ctx.fillText('⚡', warnX + 55, y + 55);
  ctx.font = 'bold 12px Arial, sans-serif';
  ctx.fillText('HIGH VOLTAGE', warnX + 55, y + 75, 102);
  const caution = [warnX / w, 40 / h, (warnX + 110) / w, 124 / h];
  const surfaces = vcc ? generated : data.parts;
  for (const p of surfaces) {
    const target = expo
      ? p.id.endsWith('-opposite-track-wall')
      : vcc
        ? p.id.startsWith('platform-enclosure-')
        : p.id.startsWith('stadium-retaining-wall-');
    if (!target) continue;
    const [cx, cy, cz] = p.position,
      [sx, sy, sz] = p.size;
    const side = expo
      ? -1
      : vcc
        ? p.id.endsWith('left')
          ? 1
          : -1
        : p.id.endsWith('--1')
          ? 1
          : -1;
    const front = cx + side * (sx * 0.5 + 0.006);
    const floor = cy - (expo ? 0.9 : vcc ? 1.6 : 1.55);
    const length = Math.min(sz, expo ? 74 : stadium ? 80 : 47);
    const at = (s: number, t: number, d = 0) =>
      new THREE.Vector3(front + side * d, floor + t, cz - side * s);
    function rect(
      mid: number,
      bottom: number,
      span: number,
      height: number,
      depth: number,
      tint: number,
      uv?: readonly number[],
    ) {
      const a = mid - span / 2,
        b = mid + span / 2,
        top = bottom + height;
      quad(
        [
          at(a, bottom, depth),
          at(b, bottom, depth),
          at(b, top, depth),
          at(a, top, depth),
        ],
        tint,
        uv,
      );
    }
    if (expo) {
      rect(0, 1.957, length, 0.399, 0.01, 0.028);
      rect(0, 2.356, length, 0.033, 0.018, 0.18);
      for (let s = -30; s <= 30; s += 12)
        rect(s, 1.985, 2.72, 0.32, 0.023, 0.95, sign);
    } else {
      const mids = vcc ? [-13.5, -4.5, 4.5, 13.5] : [-22, -11, 0, 11, 22];
      for (const s of mids) rect(s, 1.56, 2.92, 0.38, 0.018, 0.9, sign);
    }
    for (const s of vcc ? [-13.5, -4.5, 4.5, 13.5] : [-30, -12, 12, 30])
      rect(s, 0.59, 0.42, 0.29, 0.026, 0.85, caution);
    // The older station shells end above the ballast. Close only the strip
    // *behind* the rails, well below both the vehicles and the walking floor.
    const reach = stadium ? (side === 1 ? 8.5 : 1.0) : vcc ? 0.85 : 0.37;
    const depth = vcc ? -1.24 : -1.09;
    rect(0, depth, length, heightBelowWall(), -0.001, 0.032);
    const a = -length / 2,
      b = length / 2;
    quad(
      [at(a, depth, reach), at(b, depth, reach), at(b, depth), at(a, depth)],
      0.063,
    );
    for (const height of [-0.69, -0.53, -0.33]) {
      rect(0, height, length, 0.066, 0.04, 0.009);
      rect(0, height + 0.031, length, 0.021, 0.057, 0.16);
    }
    if (vcc)
      rect(0, -0.26, length, 0.087, 0.065, 0.83, [
        (warnX + 6) / w,
        117 / h,
        (warnX + 6) / w,
        117 / h,
      ]);
    for (let s = a + 0.45; s < b; s += 1.5) {
      rect(s, -0.78, 0.046, 0.59, 0.07, 0.075);
      rect(s, -0.76, 0.01, 0.54, 0.08, 0.2);
    }
    function heightBelowWall() {
      return Math.max(0.06, cy - sy * 0.5 - floor - depth + 0.018);
    }
  }
}
