import * as T from 'three';
import {
  districtAt,
  festivalIntensity,
  type District,
} from './festival-districts';
import type { CityEngine } from './engine';

const size = 160;
type Tree = { x: number; y: number; z: number };
const tones: Record<District, number> = {
  gastown: 0xff953d,
  robson: 0xffce87,
  granville: 0xff6986,
  yaletown: 0xff934e,
  westend: 0xcd80ff,
  chinatown: 0xff4927,
  waterfront: 0x79dfff,
  island: 0xff9e30,
  residential: 0xffbb65,
  park: 0xffb341,
  downtown: 0xffbc6a,
};

// World-aligned local irradiance field. Floor height is packed into alpha
// so the glow falls off along walls and cannot light the roof above a shop.
export function makeSpill(e: CityEngine) {
  const bytes = new Uint8Array(size * size * 4);
  const map = new T.DataTexture(bytes, size, size);
  map.minFilter = map.magFilter = T.LinearFilter;
  const field = e.snowCover.streetLight;
  const uv = field.bounds.value;
  field.map.value = map;
  const c = new T.Color();
  // The tree layer reuses its array across quality and near-pool changes.
  // Keep the last bounded selection, independent of camera movement.
  const selected = new Set<Tree>();
  let revision = -1,
    poleCount = -1,
    trees = false,
    roads = false,
    buildings = false;
  let left = Infinity,
    top = Infinity;
  function glow(
    x: number,
    y: number,
    z: number,
    width: number,
    strength: number,
    colour: number,
  ) {
    const ix = x - left - 0.5,
      iz = z - top - 0.5;
    c.setHex(colour);
    for (
      let v = Math.max(0, Math.ceil(iz - width));
      v <= Math.min(size - 1, iz + width);
      v++
    ) {
      for (
        let u = Math.max(0, Math.ceil(ix - width));
        u <= Math.min(size - 1, ix + width);
        u++
      ) {
        const w = 1 - ((u - ix) ** 2 + (v - iz) ** 2) / (width * width);
        if (w <= 0) continue;
        const offset = (u + v * size) * 4;
        const amount = w * w * strength;
        const prior = bytes[offset] + bytes[offset + 1] + bytes[offset + 2];
        const delta = amount * (c.r + c.g + c.b);
        bytes[offset + 3] = Math.round(
          (bytes[offset + 3] * prior + (y + 6) * 2 * delta) / (prior + delta),
        );
        bytes[offset] = Math.min(255, bytes[offset] + amount * c.r);
        bytes[offset + 1] = Math.min(255, bytes[offset + 1] + amount * c.g);
        bytes[offset + 2] = Math.min(255, bytes[offset + 2] + amount * c.b);
      }
    }
  }
  function update(camera: T.Camera, active: boolean, lit: readonly Tree[]) {
    const pos = camera.position;
    uv.w = active ? e.snowCover.night.value : 0;
    if (!uv.w) return;
    const poles = e.traffic!.lampPoles;
    const version =
      poles.instanceMatrix.version + 100000 * (e.vehicleImpacts?.revision ?? 0);
    const hasTrees = e.settings.trees && e.vegetation.visible;
    const count = e.roads.visible && poles.visible ? poles.count : 0;
    if (
      revision === version &&
      poleCount === count &&
      trees === hasTrees &&
      roads === e.roads.visible &&
      buildings === e.settings.buildings &&
      Math.abs(pos.x - left - size / 2) < 9 &&
      Math.abs(pos.z - top - size / 2) < 9 &&
      (!hasTrees ||
        (selected.size === lit.length && lit.every((t) => selected.has(t))))
    )
      return;
    trees = hasTrees;
    roads = e.roads.visible;
    poleCount = count;
    buildings = e.settings.buildings;
    revision = version;
    left = Math.floor(pos.x) - size / 2;
    top = Math.floor(pos.z) - size / 2;
    uv.set(left, top, 1 / size, uv.w);
    bytes.fill(0);
    if (count) {
      const a = poles.instanceMatrix.array;
      for (let i = 0; i < count * 16; i += 16) {
        const x = a[i + 12],
          z = a[i + 14];
        if (!a[i + 5] || Math.abs(x - pos.x) > 94 || Math.abs(z - pos.z) > 94)
          continue;
        const intensity = festivalIntensity(x, z);
        if (intensity < 0.36) continue;
        glow(x, a[i + 13], z, 11, 142 * intensity, tones[districtAt(x, z)]);
      }
    }
    selected.clear();
    if (trees)
      for (const t of lit) {
        selected.add(t);
        glow(t.x, t.y, t.z, 7, 136, tones[districtAt(t.x, t.z)]);
      }
    if (buildings) {
      for (const { x, z } of e.data.streetFrontageApproaches ?? []) {
        if (Math.abs(pos.x - x) > 89 || Math.abs(pos.z - z) > 89) continue;
        const s = festivalIntensity(x, z);
        if (s > 0.58) glow(x, e.elevation(x, z) + 1.18, z, 6, 67 * s, 0xffb451);
      }
      glow(1405, 6.8, 174.77, 7, 133, 0xffad50);
    }
    // Johnston Street arches belong to the roads layer. Granville Island's
    // municipal lamp survey stops at the approach.
    if (roads && Math.abs(pos.x + 505) < 235 && Math.abs(pos.z - 1570) < 230)
      for (let k = -48; k < 188; k += 12)
        glow(-556 + 0.637 * k, 3.6, 1506 + 0.771 * k, 10, 133, 0xffb544);
    map.needsUpdate = true;
  }
  return {
    update,
    dispose() {
      if (field.map.value === map) {
        field.map.value = null;
        uv.w = 0;
      }
      map.dispose();
    },
  };
}
