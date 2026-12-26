import * as T from 'three';
import type { CityEngine } from './engine';
import type {
  StationTerrainOpening,
  StreetEntrance,
} from './skytrain-street-access';
import { stationCityOpenings } from './skytrain-world-openings';
import { OBB } from 'three/addons/math/OBB.js';
import {
  districtAt,
  nearestStreet,
  festivalIntensity,
} from './festival-districts';
import { fitBays, hashId, type Profile } from './facade-profile';
import { inPolygon } from './geo';

type Body = {
  key: string;
  polygon: number[][][];
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  minY: number;
  maxY: number;
  start: number;
};
type Entry = {
  x: number;
  z: number;
  nx: number;
  nz: number;
  half: number;
  key?: string;
};
type District = ReturnType<typeof districtAt>;
type Front = {
  x: number;
  z: number;
  nx: number;
  nz: number;
  count: number;
  pitch: number;
  height: number;
  door: number;
  jamb: number;
  sill: number;
  display: number;
  /** Metres from the centre along (nz,-nx), null when no diorama fits. */
  windowOffset: number | null;
  wreath: number;
  paneHeight: number;
  district: District;
  seed: number;
  profileSeed: number;
  vertex: number;
  ax: number;
  az: number;
  base: number;
};
const limit = 14;
const cell = 64;
const cellKey = (x: number, z: number) => x * 65536 + z;
const cellAt = (x: number, z: number) =>
  cellKey(Math.floor(x / cell), Math.floor(z / cell));

// Velvet ribbon, foil accent and LED colour. Keep each block cohesive while
// the actual decorations follow the spacing of the individual frontages.
const finishes: Record<District, readonly [number, number, number]> = {
  gastown: [0xc6192d, 0xf0ad4e, 0xffbe50],
  robson: [0xb62351, 0xffcd88, 0xffda89],
  yaletown: [0x9b1a39, 0xd9926a, 0xffc572],
  waterfront: [0x277a96, 0xeadebe, 0xb9eaff],
  chinatown: [0xf62c19, 0xffbf38, 0xffad36],
  westend: [0xa0367a, 0xe8cd94, 0xffddf8],
  granville: [0xb92352, 0x7fcadd, 0xd2e6ff],
  island: [0xd93c23, 0xffb74b, 0xffd185],
  park: [0x92382f, 0xe1b778, 0xffce70],
  downtown: [0x245c78, 0xc7dae7, 0xe0f4ff],
  residential: [0xca252d, 0xd89e48, 0xffcb6b],
};

function addCell<P>(map: Map<number, P[]>, k: number, p: P) {
  const bucket = map.get(k);
  if (bucket) bucket.push(p);
  else map.set(k, [p]);
}

// Index already-baked polygons, not the GeoJSON or rendered triangles.
// All podiums and party walls are blockers, even when they get no lights.
class Frontages {
  cells = new Map<number, Body[]>();
  doors = new Map<number, Entry[]>();
  constructor(private e: CityEngine) {}
  *index(parts: Body[]) {
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i],
        b = p.bounds;
      for (
        let x = Math.floor(b.minX / cell);
        x <= Math.floor(b.maxX / cell);
        x++
      )
        for (
          let z = Math.floor(b.minZ / cell);
          z <= Math.floor(b.maxZ / cell);
          z++
        )
          addCell(this.cells, cellKey(x, z), p);
      if (i % 512 === 511) yield;
    }
    // The measured Robson/Burrard bays and validated doorway approaches
    // take precedence over an ordinary facade grid. Preserve their signs.
    let n = 0;
    for (const { x, z, yaw } of this.e.data.streetFrontageApproaches ?? []) {
      addCell(this.doors, cellAt(x, z), {
        x,
        z,
        nx: Math.sin(yaw),
        nz: Math.cos(yaw),
        half: 0,
      });
      if (++n % 512 === 0) yield;
    }
    for (const bay of this.e.streetShowcase?.bays ?? []) {
      const [x, z] = bay.center;
      const fascia = bay.boxes.find((b) => b.kind === 'fascia');
      if (fascia)
        addCell(this.doors, cellAt(x, z), {
          x,
          z,
          nx: bay.normal[0],
          nz: bay.normal[1],
          half: fascia.width * 0.5,
          key: bay.sourceKey,
        });
    }
  }
  private entrance(
    x: number,
    z: number,
    nx: number,
    nz: number,
    w: number,
    key: string,
  ) {
    let best: Entry | undefined;
    let score = Infinity;
    for (
      let i = Math.floor((x - w) / cell);
      i <= Math.floor((x + w) / cell);
      i++
    )
      for (
        let j = Math.floor((z - w) / cell);
        j <= Math.floor((z + w) / cell);
        j++
      )
        for (const door of this.doors.get(cellKey(i, j)) ?? []) {
          if (door.key && door.key !== key) continue;
          const dx = door.x - x,
            dz = door.z - z;
          if (
            nx * door.nx + nz * door.nz < 0.995 ||
            Math.abs(dx * nx + dz * nz) > 0.08
          )
            continue;
          const d = Math.abs(dx * nz - dz * nx);
          if (d + (door.half || 1.69) > w - 0.21) continue;
          const priority = d - (door.key ? 1.2 : 0);
          if (priority < score) {
            best = door;
            score = priority;
          }
        }
    return best;
  }
  private occupied(x: number, z: number, y: number) {
    for (const p of this.cells.get(cellAt(x, z)) ?? []) {
      const b = p.bounds;
      if (
        y >= p.minY &&
        y <= p.maxY &&
        x >= b.minX &&
        z >= b.minZ &&
        x <= b.maxX &&
        z <= b.maxZ &&
        inPolygon([x, z], p.polygon)
      )
        return true;
    }
    return false;
  }
  nearby(at: T.Vector3, range: number) {
    const seen = new Set<Body>();
    const list: { part: Body; d: number }[] = [];
    for (
      let i = Math.floor((at.x - range) / cell);
      i <= Math.floor((at.x + range) / cell);
      i++
    )
      for (
        let j = Math.floor((at.z - range) / cell);
        j <= Math.floor((at.z + range) / cell);
        j++
      )
        for (const p of this.cells.get(cellKey(i, j)) ?? []) {
          if (seen.has(p)) continue;
          seen.add(p);
          const b = p.bounds;
          const d =
            Math.max(b.minX - at.x, 0, at.x - b.maxX) ** 2 +
            Math.max(b.minZ - at.z, 0, at.z - b.maxZ) ** 2 +
            (at.y - p.minY - 4) ** 2;
          if (d <= range ** 2) list.push({ part: p, d });
        }
    return list.sort((a, b) => a.d - b.d);
  }
  // Evaluate only newly approached buildings. A bay is visible from the
  // shopping street only when its normal, setback and intervening space agree.
  plan(p: Body) {
    const e = this.e;
    const faces: Front[] = [];
    const profile: Profile | undefined = e.data.buildingProfiles?.get(p.key);
    if (
      !profile ||
      profile.kind === 'domestic-cladding' ||
      p.key === 'osm-structure-215' ||
      Math.abs(p.minY - (e.data.buildingFoundations?.get(p.key) ?? p.minY)) >
        0.04 ||
      p.maxY - p.minY < 3.52
    )
      return faces;
    const ring = p.polygon[0];
    let vertex = p.start;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i],
        b = ring[(i + 1) % ring.length];
      const dx = b[0] - a[0],
        dz = b[1] - a[1],
        length = Math.hypot(dx, dz);
      if (length < 0.01) continue;
      const first = vertex;
      vertex += 6;
      if (length < 6 || length > 145) continue;
      // building-bodies normalizes every projected exterior to positive
      // signed area and uses (dz,-dx) for its outward wall normal.
      const nx = dz / length,
        nz = -dx / length;
      const grid = fitBays(profile, length);
      const sections = Math.ceil(grid.count / 5);
      for (let j = 0; j < sections; j++) {
        const start = Math.round((j * grid.count) / sections),
          end = Math.round(((j + 1) * grid.count) / sections);
        const count = end - start;
        if (count < 2) continue;
        const u = grid.originM + (start + end) * 0.5 * grid.pitchM;
        const x = a[0] - u * nz,
          z = a[1] + u * nx,
          w = count * grid.pitchM * 0.5;
        const road = nearestStreet(x, z);
        // The public market opens onto an angled plaza. Its north wall
        // meets Johnston Street at about 50 degrees instead of running
        // parallel to the curb. Retain the same line-of-sight checks.
        const district = districtAt(x, z);
        const facing = district === 'island' ? 0.57 : 0.79;
        if (
          !road ||
          road.distance < 4.5 ||
          road.distance > 29 ||
          (road.x - x) * nx + (road.z - z) * nz < road.distance * facing ||
          Math.abs(road.dx * nz - road.dz * nx) < facing
        )
          continue;
        const intensity = festivalIntensity(x, z);
        if (intensity < 0.18) continue;
        const anchor = this.entrance(x, z, nx, nz, w, p.key);
        const seed = hashId(
          p.key + ':' + Math.round(x * 10) + ':' + Math.round(z * 10),
        );
        if (
          intensity < 0.86 &&
          (seed % 1000) / 1000 >
            intensity * 0.89 + (anchor?.key ? 0.22 : anchor ? 0.13 : 0.04)
        )
          continue;
        let low = Infinity,
          high = -Infinity;
        for (const v of [-w + 0.26, 0, w - 0.26]) {
          const px = x + v * nz,
            pz = z - v * nx;
          const sx = px + nx * 0.6,
            sz = pz + nz * 0.6;
          const terrain = e.elevation(sx, sz);
          const grade =
            e.navigation?.groundSurface?.sample(sx, sz, terrain + 1.25) ??
            terrain;
          if (
            !Number.isFinite(grade) ||
            e.waterWorld?.solidAt(sx, sz) ||
            !inPolygon([px - nx * 0.14, pz - nz * 0.14], p.polygon) ||
            this.occupied(sx, sz, grade + 2.75) ||
            this.occupied(px + nx * 2, pz + nz * 2, grade + 2.1)
          ) {
            high = Infinity;
            break;
          }
          low = Math.min(low, grade);
          high = Math.max(high, grade);
        }
        if (!Number.isFinite(high) || high - low > 1.52) continue;
        const throat = Math.min(road.distance * 0.59, 9);
        if (this.occupied(x + nx * throat, z + nz * throat, high + 2)) continue;
        const heritage = profile.kind === 'heritage-brick';
        const door = anchor
          ? (anchor.x - x) * nz - (anchor.z - z) * nx
          : count % 2
            ? 0
            : -grid.pitchM * 0.5;
        const jamb = anchor?.half
          ? anchor.half + 0.045
          : anchor
            ? heritage
              ? 2.74
              : 1.76
            : grid.pitchM * 0.5;
        // On Robson and Johnston a single foundation may span an entire
        // compound. Measure clearance at this piece of pavement and clamp
        // to its own eaves, even on the short wings below the first sill.
        const eave = e.data.buildingRoofs?.get(p.key)?.eaveHeight;
        const top = eave ? p.minY + eave : p.maxY;
        const height = Math.min(
          top - 0.32,
          Math.max(
            Math.min(
              high + 4.41,
              p.minY + profile.groundStoreyM + (heritage ? 0.28 : 0.06),
            ),
            high + (anchor ? 3.77 : 3.42),
          ),
        );
        if (height < high + 2.63 || height < p.minY + 0.92) continue;
        const sill = Math.max(high + 0.57, p.minY + 0.17);
        const paneBottom =
          p.minY + profile.groundStoreyM + profile.storeyM * profile.pane[2];
        const paneTop =
          p.minY + profile.groundStoreyM + profile.storeyM * profile.pane[3];
        const paneHeight =
          paneTop < top - 0.18 && height + 0.28 < paneBottom
            ? paneTop - paneBottom
            : 0;
        const display = Math.min(height - 0.93 - sill, 1.94);
        const side = door < 0 ? 1 : door > 0 ? -1 : seed % 2 ? 1 : -1;
        const offset = side * (w - grid.pitchM * 0.5);
        const windowOffset =
          display >= 1.13 &&
          ((!anchor && !heritage) || Math.abs(offset - door) > jamb + 1.14)
            ? offset
            : null;
        faces.push({
          x,
          z,
          nx,
          nz,
          count,
          pitch: grid.pitchM,
          height,
          door,
          jamb,
          sill,
          display,
          windowOffset,
          wreath: (paneTop + paneBottom) * 0.5,
          paneHeight,
          district,
          seed,
          profileSeed: profile.seed,
          vertex: first,
          ax: a[0],
          az: a[1],
          base: p.minY,
        });
      }
    }
    return faces;
  }
}

type Point = [number, number, number];
type Lamp = [number, number, number, number];
type Model =
  | 'festoon'
  | 'icicles'
  | 'wreath'
  | 'bow'
  | 'pillar'
  | 'star'
  | 'fir'
  | 'village';
const spruce = [0x174735, 0x286b4b, 0x19593f, 0x397756, 0x205038];
const white = 0xffffff;
const sides = [-1, 1];

// One small metre-scale prototype per ornament. Tags colour the velvet,
// gilded piping, glass baubles and bulbs independently on each instance.
function ornament(
  kind: Model,
  block: T.BoxGeometry,
  gem: T.OctahedronGeometry,
) {
  const points: number[] = [],
    rgb: number[] = [],
    labels: number[] = [],
    lights: Lamp[] = [];
  const pose = new T.Object3D(),
    tint = new T.Color(),
    v = new T.Vector3();
  function vertex(x: number, y: number, z: number, tag: number) {
    points.push(x, y, z);
    rgb.push(tint.r, tint.g, tint.b);
    labels.push(tag);
  }
  function part(
    shape: T.BufferGeometry,
    c: number,
    tag: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h = w,
    d = w,
    roll = 0,
    yaw = 0,
  ) {
    pose.position.set(x, y, z);
    pose.rotation.set(0, yaw, roll, 'YXZ');
    pose.scale.set(w, h, d);
    pose.updateMatrix();
    const position = shape.getAttribute('position');
    tint.setHex(c);
    for (let i = 0; i < (shape.index?.count ?? position.count); i++) {
      v.fromBufferAttribute(position, shape.index?.getX(i) ?? i).applyMatrix4(
        pose.matrix,
      );
      vertex(v.x, v.y, v.z, tag);
    }
  }
  function light(x: number, y: number, z: number, size: number) {
    lights.push([x, y, z, size]);
    const r = 0.017 * size;
    part(gem, white, 3, x, y, z, r, r * 1.42, r);
  }
  // Sprays graduate from a dark backing to short sage coloured tips.
  function sprig(x: number, y: number, z: number, a: number, i: number) {
    const t = 0.1 * Math.sin(i * 2.7);
    part(gem, spruce[i % 3], 0, x, y, z, 0.203, 0.126, 0.102, a);
    for (const s of sides) {
      const b = a + s * (0.63 + t);
      part(
        gem,
        spruce[(i + (s < 0 ? 1 : 3)) % 5],
        0,
        x + Math.cos(b) * 0.069,
        y + Math.sin(b) * 0.069,
        z + 0.067,
        0.165 + t * 0.4,
        0.049,
        0.041,
        b,
        s * 0.21,
      );
    }
    if (i % 3 === 0)
      part(gem, white, i % 2 ? 1 : 2, x, y - 0.051, z + 0.13, 0.056);
    else light(x, y + 0.038 * Math.sin(i * 1.71), z + 0.14, i % 2 ? 0.91 : 1.1);
  }
  if (kind === 'fir' || kind === 'village') {
    // A shallow shadow box at eye level. Real gaps between the painted
    // paper layers reveal the edge of each ridge as the viewer walks past.
    const dark = 0x253536,
      snow = 0xffedcc;
    part(block, dark, 0, 0, 0, 0.045, 2.13, 2.04, 0.135);
    part(
      block,
      kind === 'fir' ? 0x142e46 : 0x4e1a33,
      4,
      0,
      0,
      0.117,
      2,
      1.947,
      0.02,
    );
    for (const s of sides) {
      part(block, white, 2, s * 1.028, 0, 0.152, 0.067, 2.01, 0.154);
      part(block, white, 2, 0, s * 0.982, 0.152, 2, 0.067, 0.154);
      part(block, dark, 0, 0, s * 1.03, 0.122, 2.2, 0.051, 0.221);
    }
    function cut(
      c: number,
      z: number,
      x: number,
      y: number,
      r: number,
      h: number,
    ) {
      tint.setHex(c);
      vertex(x - r, y, z, 4);
      vertex(x + r, y, z, 4);
      vertex(x, y + h, z, 4);
    }
    for (const [x, h, w] of [
      [-0.56, 0.81, 0.43],
      [0.46, 0.95, 0.53],
      [0.07, 0.55, 0.7],
    ]) {
      cut(0x587886, 0.135, x, -0.282, w, h);
      cut(0xe9e4cf, 0.14, x, -0.282 + 0.72 * h, w * 0.28, h * 0.28);
    }
    for (let i = 0; i < 14; i++)
      light(
        (i - 6.5) * 0.136,
        0.762 + 0.118 * Math.sin(i * 2),
        0.153,
        i % 3 ? 0.53 : 1,
      );
    part(block, snow, 4, 0, -0.599, 0.144, 2, 0.695, 0.016);
    if (kind === 'fir') {
      for (const [x, h] of [
        [-0.617, 0.82],
        [0.617, 0.99],
        [0, 1.283],
      ]) {
        part(block, 0x5d3726, 4, x, -0.588, 0.161, 0.097, 0.32, 0.018);
        for (let i = 0; i < 4; i++) {
          const w = h * (0.345 - i * 0.052),
            y = -0.527 + i * 0.221 * h;
          cut(spruce[(i + 1) % 5], 0.17 + i * 0.008, x, y, w, h * 0.335);
          for (const s of sides)
            light(x + s * w * 0.593, y + 0.052, 0.213, 0.93);
        }
      }
      for (let j = 0; j < 3; j++)
        part(
          gem,
          white,
          3,
          0,
          0.768,
          0.201,
          0.046,
          0.174,
          0.019,
          (j * Math.PI) / 3,
        );
    } else {
      for (const [x, h] of [
        [-0.62, 0.37],
        [0.62, 0.46],
        [0, 0.529],
      ]) {
        part(
          block,
          x === 0 ? 0xab2434 : 0x195157,
          4,
          x,
          -0.612 + h / 2,
          0.161,
          0.486,
          h,
          0.025,
        );
        cut(0x9a492a, 0.176, x, h - 0.612, 0.255, 0.233);
        for (const s of sides) {
          part(
            block,
            snow,
            4,
            x + s * 0.143,
            h - 0.505,
            0.186,
            0.404,
            0.057,
            0.031,
            -s * 0.748,
          );
          part(
            block,
            white,
            3,
            x + s * 0.148,
            h - 0.757,
            0.181,
            0.086,
            0.107,
            0.019,
          );
        }
        part(block, 0x572338, 4, x, -0.513, 0.179, 0.096, 0.212, 0.016);
      }
    }
    for (let j = 0; j < 5; j++) {
      const x = (j - 2) * 0.297,
        y = -0.834,
        h = 0.084 + (j % 3) * 0.045;
      part(block, white, j % 2 ? 1 : 2, x, y, 0.173, 0.218, 2 * h, 0.087);
      part(block, snow, 4, x, y, 0.181, 0.036, 2 * h + 0.006, 0.088);
    }
  } else if (kind === 'festoon' || kind === 'icicles') {
    // Concealed wall brackets at both ends support a 3.2 m bay. The rail
    // reaches the masonry even when the streamed cornice is unloaded.
    for (const s of sides)
      part(block, 0x594635, 0, s * 1.535, 0, -0.215, 0.059, 0.081, 0.47);
    if (kind === 'festoon') {
      for (let i = 0; i < 27; i++) {
        const t = i / 26;
        sprig(
          3.2 * (t - 0.5),
          -1.64 * t * (1 - t),
          0,
          Math.atan((t - 0.5) * 1.025),
          i,
        );
      }
    } else {
      part(block, 0x786349, 0, 0, 0, 0, 3.22, 0.061, 0.058);
      for (let i = 0; i < 16; i++) {
        const x = (i - 7.5) * 0.2;
        const drops = [5, 2, 3, 2, 4, 2, 6, 3, 4, 2, 3, 4, 2, 5, 3, 2][i];
        const h = 0.124 * drops;
        part(block, 0x9c9b90, 0, x, -h * 0.5, 0.021, 0.009, h, 0.009);
        for (let k = 0; k < drops; k++)
          light(x, -0.124 * (k + 1), 0.033, k + 1 === drops ? 1.2 : 0.77);
        light(x, 0, 0.047, 0.95);
      }
    }
  } else if (kind === 'wreath') {
    for (let i = 0; i < 32; i++) {
      const a = (i * Math.PI) / 16;
      sprig(0.535 * Math.cos(a), 0.535 * Math.sin(a), 0, a + Math.PI * 0.5, i);
    }
    part(block, white, 1, 0, 0.841, -0.026, 0.109, 0.636, 0.039);
    part(block, 0xb88a47, 0, 0, 1.129, -0.129, 0.07, 0.069, 0.29);
  } else if (kind === 'pillar') {
    for (let i = 0; i < 19; i++) sprig(0, i * 0.129, 0, Math.PI / 2, i);
    for (const y of [0, 2.3])
      part(block, 0x604029, 0, 0, y, -0.117, 0.083, 0.06, 0.26);
  } else if (kind === 'star') {
    part(block, 0x9b7641, 0, 0, 0.78, -0.003, 0.018, 0.612, 0.023);
    part(block, 0x8b693c, 0, 0, 1.088, -0.105, 0.045, 0.049, 0.243);
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3,
        dx = Math.sin(a),
        dy = Math.cos(a);
      part(block, white, 3, 0.233 * dx, 0.233 * dy, 0, 0.037, 0.492, 0.036, -a);
      for (const s of sides)
        part(
          block,
          white,
          3,
          0.34 * dx + 0.061 * s * dy,
          0.34 * dy - 0.061 * s * dx,
          0,
          0.029,
          0.18,
          0.032,
          -a - s * 0.83,
        );
      light(0.472 * dx, 0.472 * dy, 0.018, 1.24);
    }
    part(gem, white, 2, 0, 0, 0, 0.151, 0.151, 0.084);
    light(0, 0, 0.093, 1.82);
  } else {
    // A loop is a curved, tapering ribbon, edged on both sides by narrower
    // foil strips. Each split tail bends back from the pinched knot.
    function ribbon(rows: Point[][]) {
      for (let i = 1; i < rows.length; i++)
        for (let j = 0; j < 3; j++) {
          const a = rows[i - 1],
            b = rows[i];
          tint.setScalar(0.76 + 0.18 * Math.cos(i * 1.6));
          for (const p of [a[j], a[j + 1], b[j + 1], a[j], b[j + 1], b[j]])
            vertex(p[0], p[1], p[2], j === 1 ? 1 : 2);
        }
    }
    const edges = [-1, -0.865, 0.865, 1];
    for (const s of sides) {
      ribbon(
        Array.from({ length: 17 }, (_, i) => {
          const t = i / 16,
            a = t * Math.PI * 2;
          const f = Math.sin(Math.PI * t);
          return edges.map(
            (q) =>
              [
                s * (0.022 + 0.317 * f + 0.021 * q * f),
                0.07 * f + 0.048 * Math.sin(a) + (0.048 + 0.088 * f) * q,
                0.1 * Math.sin(a) + 0.055 * f + 0.018 * q,
              ] as Point,
          );
        }),
      );
      for (const side of sides)
        ribbon(
          Array.from({ length: 8 }, (_, i) => {
            const t = i / 7;
            return edges.map((edge) => {
              const q = (side * (edge + 1)) / 2;
              return [
                s *
                  (0.035 + 0.136 * t + 0.07 * t * t + q * (0.052 + 0.028 * t)),
                -0.392 * t - 0.084 * Math.abs(q) * t ** 8,
                -0.02 + 0.048 * Math.sin(t * 7) + q * 0.017,
              ] as Point;
            });
          }),
        );
    }
    part(block, 0x694726, 0, 0, 0, -0.071, 0.047, 0.047, 0.265);
    part(gem, white, 1, 0, 0, 0.103, 0.102, 0.119, 0.086);
    part(gem, white, 2, 0, 0, 0.182, 0.056, 0.062, 0.04);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(points, 3));
  geometry.setAttribute('color', new T.Float32BufferAttribute(rgb, 3));
  geometry.setAttribute('finish', new T.Float32BufferAttribute(labels, 1));
  geometry.computeVertexNormals();
  return { geometry, lights };
}

function satin(night: { value: number }) {
  const m = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.73,
    side: T.DoubleSide,
  });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.shopNight = night;
    shader.vertexShader =
      'attribute float finish; attribute vec3 ribbon, foil, led; varying float live;\n' +
      shader.vertexShader.replace(
        '#include <color_vertex>',
        `
        #include <color_vertex>
        live=finish>3.5?.17:step(2.5,finish);
        if(finish>.5&&finish<3.5) vColor.rgb*=finish<1.5?ribbon:(finish<2.5?foil:led);
       `,
      );
    shader.fragmentShader =
      'uniform float shopNight; varying float live;\n' +
      shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `
        #include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb*((.06+.49*shopNight)*vec3(1.,.81,.57)+live*(1.+shopNight));
       `,
      );
  };
  return m;
}

// A single point buffer holds the optical halos of all six prototypes. The
// actual glass bulbs are opaque 3D geometry and remain visible in daylight.
function lanterns(e: CityEngine) {
  const cap = limit * 5 * 98;
  const g = new T.BufferGeometry();
  const xyz = new T.BufferAttribute(new Float32Array(cap * 3), 3).setUsage(
    T.DynamicDrawUsage,
  );
  const colour = new T.BufferAttribute(new Float32Array(cap * 4), 4).setUsage(
    T.DynamicDrawUsage,
  );
  g.setAttribute('position', xyz);
  g.setAttribute('light', colour);
  g.setDrawRange(0, 0);
  const screen = { value: 1 },
    seconds = { value: 0 };
  const m = new T.ShaderMaterial({
    uniforms: { screen, seconds, night: e.snowCover.night },
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    blending: T.AdditiveBlending,
    vertexShader: `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      attribute vec4 light;
      uniform float seconds,screen,night;
      varying vec4 lamp;
      void main(){
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        float width=screen*projectionMatrix[1][1]*light.a*.163/max(gl_Position.w,.8);
        gl_PointSize=clamp(width,2.6,52.);
        float pulse=sin(.92*seconds+dot(position,vec3(4.2,2.6,6.7)));
        lamp=vec4(light.rgb,min(1.,width/2.6)*(.36+.58*night+.06*pulse));
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      varying vec4 lamp;
      void main(){
        #include <logdepthbuf_fragment>
        vec2 q=gl_PointCoord*2.-1.;
        float d=dot(q,q);
        gl_FragColor=vec4(lamp.rgb,lamp.a*(1.4*exp(-33.*d)+.25*exp(-5.4*d)));
        #include <colorspace_fragment>
      }`,
  });
  const points = new T.Points(g, m);
  points.frustumCulled = false;
  points.renderOrder = 4;
  points.userData.excludeFromSSAO = true;
  points.raycast = () => {};
  const point = new T.Vector3();
  let count = 0;
  return {
    points,
    time() {
      screen.value = e.renderer.domElement.height;
      seconds.value = performance.now() * 0.001;
    },
    start() {
      count = 0;
    },
    add(lights: Lamp[], mat: T.Matrix4, tint: T.Color) {
      for (const [x, y, z, r] of lights) {
        if (count === cap) break;
        point.set(x, y, z).applyMatrix4(mat);
        xyz.setXYZ(count, point.x, point.y, point.z);
        colour.setXYZW(count++, tint.r, tint.g, tint.b, r);
      }
    },
    finish() {
      g.setDrawRange(0, count);
      xyz.clearUpdateRanges();
      colour.clearUpdateRanges();
      if (count) {
        xyz.addUpdateRange(0, count * 3);
        colour.addUpdateRange(0, count * 4);
        xyz.needsUpdate = colour.needsUpdate = true;
      }
    },
    dispose() {
      m.dispose();
      g.dispose();
    },
  };
}

function workshop(e: CityEngine, group: T.Group) {
  const finish = satin(e.snowCover.night),
    halo = lanterns(e);
  const cloth = new T.Color(),
    foil = new T.Color(),
    led = new T.Color(),
    matrix = new T.Matrix4();
  const patterns = new Map<Model, { mesh: T.InstancedMesh; lights: Lamp[] }>();
  const block = new T.BoxGeometry(),
    gem = new T.OctahedronGeometry(1);
  const templates: Model[] = [
    'fir',
    'village',
    'festoon',
    'icicles',
    'pillar',
    'bow',
    'wreath',
    'star',
  ];
  function prepare() {
    const kind = templates.pop();
    if (!kind) return true;
    const { geometry, lights } = ornament(kind, block, gem);
    const cap =
      limit *
      (kind === 'bow'
        ? 7
        : kind === 'pillar' || kind === 'star'
          ? 2
          : kind === 'wreath' || kind === 'fir' || kind === 'village'
            ? 1
            : 5);
    for (const tag of ['ribbon', 'foil', 'led'])
      geometry.setAttribute(
        tag,
        new T.InstancedBufferAttribute(new Float32Array(cap * 3), 3).setUsage(
          T.DynamicDrawUsage,
        ),
      );
    const mesh = new T.InstancedMesh(geometry, finish, cap);
    mesh.name = 'Shop fronts • ' + kind;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.count = 0;
    mesh.raycast = () => {};
    group.add(mesh);
    patterns.set(kind, { mesh, lights });
    return templates.length === 0;
  }
  group.add(halo.points);
  const pins = new Set<string>();
  function decorate(f: Front) {
    const [r, g, b] = finishes[f.district];
    cloth.setHex(r);
    foil.setHex(g);
    led.setHex(b);
    const { nx, nz, pitch, count, height, door, jamb, seed } = f;
    function stamp(kind: Model, u: number, y: number, d: number, w = 1, h = 1) {
      const { mesh, lights } = patterns.get(kind)!;
      const k = mesh.count++;
      matrix.set(
        nz * w,
        0,
        nx,
        f.x + u * nz + d * nx,
        0,
        h,
        0,
        y,
        -nx * w,
        0,
        nz,
        f.z - u * nx + d * nz,
        0,
        0,
        0,
        1,
      );
      mesh.setMatrixAt(k, matrix);
      mesh.geometry.getAttribute('ribbon').setXYZ(k, cloth.r, cloth.g, cloth.b);
      mesh.geometry.getAttribute('foil').setXYZ(k, foil.r, foil.g, foil.b);
      mesh.geometry.getAttribute('led').setXYZ(k, led.r, led.g, led.b);
      halo.add(lights, matrix, led);
    }
    const half = pitch * count * 0.5;
    const cool =
      f.district === 'waterfront' ||
      f.district === 'downtown' ||
      f.district === 'granville';
    const fringe = (seed >>> 7) % 5 < (cool ? 3 : 1);
    for (let i = 0; i < count; i++) {
      const u = (i + 0.5) * pitch - half;
      stamp(fringe ? 'icicles' : 'festoon', u, height, 0.407, pitch / 3.2);
    }
    for (let i = 0; i <= count; i++) {
      if (fringe && i !== 0 && i !== count) continue;
      const u = i * pitch - half;
      const pin =
        Math.round((f.x + u * nz) * 5) +
        ':' +
        Math.round((f.z - u * nx) * 5) +
        ':' +
        Math.round(height * 6);
      if (!pins.has(pin)) stamp('bow', u, height + 0.01, 0.587, 0.87, 0.92);
      pins.add(pin);
    }
    if (f.windowOffset !== null) {
      stamp(
        (seed >>> 13) % 2 ? 'fir' : 'village',
        f.windowOffset,
        f.sill + f.display * 0.5,
        0,
        Math.min(1.09, pitch * 0.337),
        f.display * 0.47,
      );
    }
    // Shallow jamb sprays sit outside the actual opening. Stay below any
    // projecting hood so the fascia and existing window displays stay clear.
    if (jamb + Math.abs(door) < half - 0.15) {
      const h = Math.min(2.02, height - f.sill - 1.29);
      if (h > 1.28)
        for (const s of sides)
          stamp('pillar', door + s * jamb, f.sill, 0.246, 0.91, h / 2.322);
    }
    if (!f.paneHeight) return;
    const bay = T.MathUtils.clamp(
      Math.round((door + half) / pitch - 0.5),
      0,
      count - 1,
    );
    const centre = (bay + 0.5) * pitch - half;
    stamp('wreath', centre, f.wreath, 0.24, 1, f.paneHeight / 2.22);
    stamp(
      'bow',
      centre,
      f.wreath + (0.473 * f.paneHeight) / 2.22,
      0.435,
      1.07,
      1.01,
    );
    if (fringe || (seed >>> 12) % 3 === 0)
      for (const s of sides) {
        if (Math.abs(centre + s * pitch) > half) continue;
        stamp(
          'star',
          centre + s * pitch,
          f.wreath,
          0.195,
          1,
          f.paneHeight / 2.13,
        );
      }
  }
  return {
    prepare,
    time: () => halo.time(),
    set(faces: Front[]) {
      pins.clear();
      for (const { mesh } of patterns.values()) mesh.count = 0;
      halo.start();
      for (const f of faces) decorate(f);
      for (const { mesh } of patterns.values()) {
        mesh.visible = mesh.count > 0;
        if (!mesh.visible) continue;
        mesh.instanceMatrix.needsUpdate = true;
        for (const tag of ['ribbon', 'foil', 'led'])
          mesh.geometry.getAttribute(tag).needsUpdate = true;
      }
      halo.finish();
    },
    dispose() {
      block.dispose();
      gem.dispose();
      for (const { mesh } of patterns.values()) {
        mesh.dispose();
        mesh.geometry.dispose();
      }
      finish.dispose();
      halo.dispose();
    },
  };
}

// A station can carve a doorway through a street facade after the frontage
// index is ready. Reserve the whole access width through the shop window and
// its pavement visitors, including the maximum step forward onto level ground.
function crossesStationDoor(face: Front, door: StreetEntrance) {
  const [x, y, z] = door.threshold;
  const dx = x - face.x,
    dz = z - face.z;
  const radius = Math.max(3.5, (door.apronWidth ?? 3.8) / 2 + 0.8);
  const depth = dx * face.nx + dz * face.nz;
  return (
    Math.abs(y - face.sill) < 5 &&
    depth >= -radius &&
    depth <= radius + 4.1 &&
    Math.abs(dx * face.nz - dz * face.nx) <=
      (face.pitch * face.count) / 2 + radius
  );
}

// Use the same oriented apertures as the building cutaway. Some underground
// passages cross a sloping street at window height far from any public door.
function passengerRoom({
  polygon: [a, b, c, d],
  minY,
  maxY,
}: StationTerrainOpening) {
  const dx = d[0] - a[0],
    dz = d[2] - a[2];
  const w = Math.hypot(dx, dz),
    l = Math.hypot(b[0] - a[0], b[2] - a[2]);
  if (w < 0.01 || l < 0.01) return [];
  return [
    new OBB(
      new T.Vector3((a[0] + c[0]) / 2, (minY + maxY) / 2, (a[2] + c[2]) / 2),
      new T.Vector3(w / 2, (maxY - minY) / 2, l / 2),
      new T.Matrix3().set(dx / w, 0, -dz / w, 0, 1, 0, dz / w, 0, dx / w),
    ),
  ];
}

/** Geographically stable shop decorations. Index in slices, plan the nearby
 * facades once, then refresh only when crossing a camera-distance threshold.
 * No new building meshes, navigation surfaces or lights are added to the city. */
export function makeShopfronts(e: CityEngine) {
  const group = new T.Group();
  group.name = 'Christmas • street frontages';
  group.userData.sheltered = true;
  group.visible = false;
  const grid = new Frontages(e);
  const previous = new T.Vector3(Infinity, Infinity, Infinity);
  const forward = new T.Vector3(),
    heading = new T.Vector3();
  const replacement = new T.Vector4(-1, 0, 0, 0);
  const cache = new Map<Body, Front[]>();
  let batch: ReturnType<typeof workshop> | undefined;
  let source: Body[] | undefined;
  let indexing: Generator<void> | undefined;
  let pending: Body[] = [];
  let next = 0;
  let chosen: Front[] = [];
  let stationCount = -1;
  let entrances: StreetEntrance[] = [];
  const shopBox = new OBB();
  const roomCache = new WeakMap<object, OBB[]>();
  let rooms: OBB[] = [];
  let conflicts = new WeakMap<Front, boolean>();

  function overlapsStation(face: Front) {
    const known = conflicts.get(face);
    if (known !== undefined) return known;
    const { x, z, nx, nz, sill, height } = face;
    // Include the projecting hood and shoppers on the street side. Test each
    // candidate once per set of published stations, never per rendered frame.
    const base = sill - 1;
    shopBox.center.set(x + 2 * nx, (base + height) / 2, z + 2 * nz);
    shopBox.halfSize.set(
      (face.pitch * face.count) / 2 + 0.4,
      (height - base) / 2,
      2.15,
    );
    shopBox.rotation.set(nz, 0, nx, 0, 1, 0, -nx, 0, nz);
    const blocked =
      entrances.some((door) => crossesStationDoor(face, door)) ||
      rooms.some(
        (room) =>
          Math.abs(shopBox.center.y - room.center.y) <=
            shopBox.halfSize.y + room.halfSize.y && room.intersectsOBB(shopBox),
      );
    conflicts.set(face, blocked);
    return blocked;
  }
  let version = -1,
    range = 0;
  let disposed = false;
  let ready = false,
    dirty = false;

  function choose(at: T.Vector3) {
    const position = e.data.rocketBuildingMesh?.geometry.getAttribute(
      'position',
    ) as T.BufferAttribute | undefined;
    const station = e.uniforms?.skyTrainReplacement?.value;
    const candidates: { face: Front; dist: number }[] = [];
    for (const faces of cache.values()) {
      for (const face of faces) {
        const dx = at.x - face.x,
          dz = at.z - face.z;
        if (dx * face.nx + dz * face.nz < -0.75) continue;
        const dist = dx * dx + dz * dz + (at.y - face.height) ** 2;
        if (dist > range * range) continue;
        if (overlapsStation(face)) continue;
        // Omit any face removed with the station shell, or shifted away
        // from its source vertices by reversible launch effects.
        if (
          station &&
          station.w > 0 &&
          face.profileSeed === station.x &&
          (face.x - station.y) ** 2 + (face.z - station.z) ** 2 < station.w ** 2
        )
          continue;
        if (
          position &&
          (Math.abs(position.getX(face.vertex) - face.ax) > 0.075 ||
            Math.abs(position.getZ(face.vertex) - face.az) > 0.075 ||
            Math.abs(position.getY(face.vertex) - face.base) > 0.075)
        )
          continue;
        // Give the direction of travel a little more range at the cap,
        // without dropping the nearest window when the visitor turns.
        const behind = Math.max(0, dx * heading.x + dz * heading.z - 9);
        candidates.push({ face, dist: dist + behind * behind * 3 });
      }
    }
    candidates.sort((a, b) => a.dist - b.dist || a.face.seed - b.face.seed);
    const selected: Front[] = [];
    for (const { face } of candidates) {
      if (
        selected.some(
          (f) =>
            face.nx * f.nx + face.nz * f.nz > 0.983 &&
            Math.abs((face.x - f.x) * f.nx + (face.z - f.z) * f.nz) < 1.1 &&
            Math.abs((face.x - f.x) * f.nz - (face.z - f.z) * f.nx) <
              (face.pitch * face.count + f.pitch * f.count) * 0.5 - 0.1,
        )
      )
        continue;
      selected.push(face);
      if (selected.length >= (range > 100 ? limit : 9)) break;
    }
    if (
      selected.length === chosen.length &&
      selected.every((f) => chosen.includes(f))
    )
      return;
    chosen = selected;
    dirty = true;
  }

  return {
    group,
    get selected() {
      return chosen;
    },
    update(camera: T.Camera) {
      const parts: Body[] | undefined = e.data.rocketBuildingParts;
      const at = camera.position;
      if (disposed || !e.settings.buildings || !parts?.length || at.y > 185) {
        group.visible = false;
        return;
      }
      if (parts !== source) {
        source = parts;
        grid.cells.clear();
        grid.doors.clear();
        cache.clear();
        previous.set(Infinity, Infinity, Infinity);
        indexing = grid.index(parts);
        group.visible = false;
      }
      if (indexing) {
        // Interleave one reusable template with each index slice.
        batch ??= workshop(e, group);
        if (!ready) ready = batch.prepare();
        if (!indexing.next().done) return;
        indexing = undefined;
      }
      const radius =
        e.compatibleGraphics || e.settings.quality === 'balanced' ? 88 : 118;
      const revision =
        e.data.rocketBuildingMesh?.geometry.getAttribute('position')?.version ??
        0;
      const changed =
        radius !== range || previous.distanceToSquared(at) > 7.5 ** 2;
      forward.set(0, 0, -1).applyQuaternion(camera.quaternion);
      const station = e.uniforms?.skyTrainReplacement?.value;
      const stations = e.skyTrainTravel?.stations;
      const published = stations?.ownerCount ?? 0;
      const newEntrances = published !== stationCount;
      if (newEntrances) {
        const owners = stations?.owners ?? [];
        entrances = owners.flatMap((owner) => owner.streetEntrances());
        rooms = owners.flatMap((owner) => {
          const cached = roomCache.get(owner);
          if (cached) return cached;
          const bounds = stationCityOpenings(owner).flatMap(passengerRoom);
          roomCache.set(owner, bounds);
          return bounds;
        });
        conflicts = new WeakMap();
        stationCount = published;
      }
      const reselect =
        newEntrances ||
        changed ||
        version !== revision ||
        heading.dot(forward) < 0.85 ||
        (station && !replacement.equals(station));
      if (reselect) {
        heading.copy(forward);
        if (station) replacement.copy(station);
        version = revision;
      }
      if (changed) {
        range = radius;
        previous.copy(at);
        const active = grid.nearby(at, range + 12).slice(0, 132);
        const keep = new Set(active.map(({ part }) => part));
        for (const part of cache.keys())
          if (!keep.has(part)) cache.delete(part);
        pending = active
          .filter(({ part }) => !cache.has(part))
          .map(({ part }) => part);
        next = 0;
      }
      // Limit a teleport to short slices. In steady walking most nearby
      // faces are cached and a selection changes only every several metres.
      const from = next;
      if (next < pending.length) {
        const stop = performance.now() + 1.15;
        do {
          const p = pending[next++];
          cache.set(p, grid.plan(p));
        } while (
          next < pending.length &&
          next - from < 16 &&
          performance.now() < stop
        );
      }
      if (reselect || from !== next) choose(at);
      if (batch && !ready) ready = batch.prepare();
      if (batch && dirty && ready) {
        batch.set(chosen);
        dirty = false;
      }
      group.visible = ready && chosen.length > 0;
      if (group.visible) batch?.time();
    },
    dispose() {
      disposed = true;
      group.removeFromParent();
      batch?.dispose();
      group.clear();
      group.visible = false;
      grid.cells.clear();
      grid.doors.clear();
      cache.clear();
      chosen = [];
      pending = [];
      source = undefined;
      indexing = undefined;
    },
  };
}
