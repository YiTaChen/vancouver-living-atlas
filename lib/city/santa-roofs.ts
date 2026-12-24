import type { CityEngine } from './engine';
import { roofFrame } from './building-roof';
import {
  architectureWork,
  type ArchitecturePart,
  type ArchitectureRoofUnit,
} from './architecture-plan';
import { finishSteps } from './startup-steps';

export type RoofSite = { x: number; y: number; z: number; yaw: number };
export type RoofMap = {
  sites: RoofSite[];
  height(x: number, z: number, radius: number): number;
  intact(site: RoofSite): boolean;
};
type Bounds = { minX: number; minZ: number; maxX: number; maxZ: number };
type Volume = { bounds: Bounds; maxY: number; polygon?: number[][][] };
type Body = Volume & {
  key: string;
  minY: number;
  polygon: [number, number][][];
  start: number;
  count: number;
};
type Bridge = { matrix: number[]; min: number[]; max: number[] };

// The sleigh faces local +X. Leave room beyond both runners and the gift,
// including the streamed coping (projects up to 0.36 m in from the wall).
const halfLength = 6.6,
  halfWidth = 3.3,
  margin = 0.73;
const uLimit = halfLength + margin,
  vLimit = halfWidth + margin;
const cell = 48;
const key = (a: number, b: number) => a * 65536 + b;

// Even/odd fill treats courtyard rings independently of winding. Testing
// segments as well as the centre catches grazing a thin corner between
// samples on the flight path. No probe points or polygon copies per query.
function touches(v: Volume, x: number, z: number, r2: number) {
  const b = v.bounds;
  const dx = Math.max(b.minX - x, x - b.maxX, 0),
    dz = Math.max(b.minZ - z, z - b.maxZ, 0);
  if (dx * dx + dz * dz > r2) return false;
  if (!v.polygon) return true;
  let inside = false;
  for (const ring of v.polygon) {
    if (!ring.length) continue;
    let a = ring[ring.length - 1][0] - x,
      b = ring[ring.length - 1][1] - z;
    for (const p of ring) {
      const c = p[0] - x,
        d = p[1] - z,
        ux = c - a,
        uz = d - b;
      if (b > 0 !== d > 0 && a - (b * ux) / uz > 0) inside = !inside;
      const len = ux * ux + uz * uz;
      const t = len ? Math.max(0, Math.min(1, -(ux * a + uz * b) / len)) : 0;
      const ex = a + ux * t,
        ez = b + uz * t;
      if (ex * ex + ez * ez <= r2 + 1e-12) return true;
      a = c;
      b = d;
    }
  }
  return inside;
}

class RoofIndex {
  cells = new Map<number, Volume[]>();
  minI = Infinity;
  maxI = -Infinity;
  minJ = Infinity;
  maxJ = -Infinity;
  add(v: Volume) {
    const b = v.bounds;
    const i0 = Math.floor(b.minX / cell),
      i1 = Math.floor(b.maxX / cell);
    const j0 = Math.floor(b.minZ / cell),
      j1 = Math.floor(b.maxZ / cell);
    this.minI = Math.min(this.minI, i0);
    this.maxI = Math.max(this.maxI, i1);
    this.minJ = Math.min(this.minJ, j0);
    this.maxJ = Math.max(this.maxJ, j1);
    for (let i = i0; i <= i1; i++)
      for (let j = j0; j <= j1; j++) {
        const k = key(i, j),
          bucket = this.cells.get(k);
        if (bucket) bucket.push(v);
        else this.cells.set(k, [v]);
      }
  }
  // Long bridge decks are oblique. Their world AABB alone would falsely
  // mask several blocks of the island. Only the small, tilted truss pieces
  // need the conservative envelope of all eight corners.
  bridge({ matrix: m, min, max }: Bridge) {
    const b: Bounds = {
      minX: Infinity,
      maxX: -Infinity,
      minZ: Infinity,
      maxZ: -Infinity,
    };
    const ring: number[][] = [];
    let maxY = -Infinity;
    for (const y of [min[1], max[1]]) {
      for (const [u, v] of [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ]) {
        const x = u ? max[0] : min[0],
          z = v ? max[2] : min[2];
        const px = m[0] * x + m[4] * y + m[8] * z + m[12],
          pz = m[2] * x + m[6] * y + m[10] * z + m[14];
        b.minX = Math.min(b.minX, px);
        b.maxX = Math.max(b.maxX, px);
        b.minZ = Math.min(b.minZ, pz);
        b.maxZ = Math.max(b.maxZ, pz);
        maxY = Math.max(maxY, m[1] * x + m[5] * y + m[9] * z + m[13]);
        if (ring.length < 4) ring.push([px, pz]);
      }
    }
    this.add({
      bounds: b,
      maxY,
      polygon: Math.abs(m[4]) + Math.abs(m[6]) < 1e-7 ? [ring] : undefined,
    });
  }
  height(x: number, z: number, radius: number) {
    if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(radius))
      return 0;
    const r = Math.max(0, radius);
    const i0 = Math.max(this.minI, Math.floor((x - r) / cell)),
      i1 = Math.min(this.maxI, Math.floor((x + r) / cell)),
      j0 = Math.max(this.minJ, Math.floor((z - r) / cell)),
      j1 = Math.min(this.maxJ, Math.floor((z + r) / cell));
    let highest = 0;
    for (let i = i0; i <= i1; i++)
      for (let j = j0; j <= j1; j++) {
        const bucket = this.cells.get(key(i, j));
        if (!bucket) continue;
        for (const v of bucket)
          if (v.maxY > highest && touches(v, x, z, r * r)) highest = v.maxY;
      }
    return highest;
  }
  exposed(p: Body, x: number, z: number) {
    // Reject a taller wall near takeoff even if it misses the narrow side
    // of the rectangle. Same-level neighbours may carry independent plant.
    const radius = 9;
    for (
      let i = Math.floor((x - radius) / cell);
      i <= Math.floor((x + radius) / cell);
      i++
    )
      for (
        let j = Math.floor((z - radius) / cell);
        j <= Math.floor((z + radius) / cell);
        j++
      ) {
        const bucket = this.cells.get(key(i, j));
        if (!bucket) continue;
        for (const v of bucket) {
          if (v === p || v.maxY < p.maxY - 3.2) continue;
          if (touches(v, x, z, v.maxY > p.maxY ? radius * radius : 56.25))
            return false;
        }
      }
    return true;
  }
}

// Rectangle/segment separating axes in the roof frame: the two rectangle
// axes and the normal to the segment. With the centre inside, rejecting all
// boundary crossings is sufficient, including a hole entirely under a runner.
function fits(poly: number[][][], x: number, z: number, c: number, s: number) {
  let inside = false;
  for (const ring of poly) {
    if (!ring.length) continue;
    const a = ring[ring.length - 1];
    let u = (a[0] - x) * c + (a[1] - z) * s,
      v = (a[1] - z) * c - (a[0] - x) * s;
    for (const b of ring) {
      const px = b[0] - x,
        pz = b[1] - z;
      const m = px * c + pz * s,
        n = pz * c - px * s;
      if (
        !(
          (u > uLimit && m > uLimit) ||
          (u < -uLimit && m < -uLimit) ||
          (v > vLimit && n > vLimit) ||
          (v < -vLimit && n < -vLimit)
        ) &&
        Math.abs(u * n - v * m) <=
          Math.abs(n - v) * uLimit + Math.abs(m - u) * vLimit + 1e-8
      )
        return false;
      if (v > 0 !== n > 0 && u - (v * (m - u)) / (n - v) > 0) inside = !inside;
      u = m;
      v = n;
    }
  }
  return inside;
}

// Reuse the city's actual placement routine. Check even the units that a
// current LOD budget may have skipped, so a later detail load remains safe.
function equipment(part: ArchitecturePart) {
  const units: ArchitectureRoofUnit[] = [];
  for (const box of architectureWork([part], 'roof')) {
    const unit = box?.roofUnit;
    if (unit && units[units.length - 1] !== unit) units.push(unit);
  }
  return units;
}
function nearUnit(
  units: ArchitectureRoofUnit[],
  x: number,
  z: number,
  c: number,
  s: number,
) {
  for (const u of units) {
    const dx = u.x - x,
      dz = u.z - z;
    // Keep the bank of plant out of the first few metres of the climb,
    // in both directions. The route may reverse its approach by 180°.
    const du = Math.max(0, Math.abs(dx * c + dz * s) - halfLength - 6.25);
    const dv = Math.max(0, Math.abs(dz * c - dx * s) - halfWidth - 0.32);
    // Enclose platform, louvres and rear duct in a disc independent of
    // equipment orientation, including its detailed Blender replacement.
    const r2 = (u.width / 2 + 0.2) ** 2 + (u.depth / 2 + 0.54) ** 2;
    if (du * du + dv * dv < r2 + 0.5) return true;
  }
  return false;
}

// Special shells may be hidden or replaced as the camera approaches.
const reserved = new Set([
  'osm-structure-215', // Courthouse • Christmas facade
  'osm-structure-303',
  '133436', // Main Street station and its guideway
  'osm-structure-75',
  'osm-structure-76',
  'osm-structure-77',
  'osm-structure-507',
  'osm-structure-74',
  '153074',
  '152520',
  '152616', // Harbour towers
]);

function landing(
  p: Body,
  index: RoofIndex,
  getEquipment: () => ArchitectureRoofUnit[],
): RoofSite | undefined {
  const ring = p.polygon[0];
  if (ring.length < 3 || ring.length > 144) return;
  const { axis } = roofFrame(ring);
  let c = axis[0],
    s = axis[1];
  let l = Infinity,
    r = -Infinity,
    b = Infinity,
    t = -Infinity;
  for (const a of ring) {
    const u = c * a[0] + s * a[1],
      v = c * a[1] - s * a[0];
    l = Math.min(l, u);
    r = Math.max(r, u);
    b = Math.min(b, v);
    t = Math.max(t, v);
  }
  let units: ArchitectureRoofUnit[] | undefined;
  // Search inward from both long edges, then rotate 90° for a stepped
  // podium with a tower or a bank of plant across its longer axis.
  for (let pass = 0; pass < 2; pass++) {
    const span = r - l - 2 * uLimit - 0.28,
      depth = t - b - 2 * vLimit - 0.28;
    if (span >= 0 && depth >= 0) {
      for (const row of [0, 1, 0.5])
        for (const col of [0.5, 0, 1, 0.25, 0.75]) {
          const u = l + uLimit + 0.14 + span * col,
            v = b + vLimit + 0.14 + depth * row;
          const x = u * c - v * s,
            z = u * s + v * c;
          if (!fits(p.polygon, x, z, c, s)) continue;
          if (!index.exposed(p, x, z)) continue;
          units ??= getEquipment();
          if (nearUnit(units, x, z, c, s)) continue;
          return { x, y: p.maxY, z, yaw: -Math.atan2(s, c) };
        }
    }
    [c, s] = [-s, c];
    [l, r, b, t] = [b, t, -r, -l];
  }
}

// Compare only the selected body against its source, never raycast through
// neighboring walls. Rocket effects can move the top edge and cap separately.
function supported(
  e: CityEngine,
  parts: Body[],
  sites: RoofSite[],
  owners: WeakMap<RoofSite, Body>,
) {
  const originalMesh = e.data.rocketBuildingMesh?.uuid;
  return (site: RoofSite) => {
    if (
      e.settings?.buildings === false ||
      e.buildings?.visible === false ||
      e.data.rocketBuildingParts !== parts ||
      e.data.rocketBuildingMesh?.uuid !== originalMesh
    )
      return false;
    // The route planner can reverse a landing by returning a fresh object
    // with yaw + π. Accept the same deck in either direction.
    let p = owners.get(site);
    if (!p) {
      const original = sites.find(
        (s) =>
          s.x === site.x &&
          s.z === site.z &&
          s.y === site.y &&
          Math.abs(Math.sin(site.yaw - s.yaw)) < 1e-6,
      );
      if (original) p = owners.get(original);
      if (p) owners.set(site, p);
    }
    if (!p) return false;
    const mesh = e.data.rocketBuildingMesh;
    if (!mesh) return true;
    if (mesh.visible === false) return false;
    const pos = mesh.geometry.getAttribute('position');
    if (!pos || p.start + p.count > pos.count) return false;
    if (pos.version === 0) return true;
    // Six non-indexed wall vertices per valid edge precede all roof
    // triangles in the body bake. Their second vertex is the upper B.
    let i = p.start;
    for (const ring of p.polygon) {
      for (let j = 0; j < ring.length; j++) {
        const a = ring[j],
          b = ring[(j + 1) % ring.length];
        if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.01) continue;
        if (
          Math.abs(pos.getX(i + 1) - b[0]) > 0.025 ||
          Math.abs(pos.getZ(i + 1) - b[1]) > 0.025 ||
          Math.abs(pos.getY(i + 1) - site.y) > 0.025
        )
          return false;
        i += 6;
      }
    }
    if (i >= p.start + p.count) return false;
    for (; i < p.start + p.count; i++)
      if (Math.abs(pos.getY(i) - site.y) > 0.025) return false;
    return true;
  };
}

export function* roofMapSteps(e: CityEngine): Generator<void, RoofMap> {
  const parts: Body[] = e.data.rocketBuildingParts ?? [];
  const index = new RoofIndex();
  const byKey = new Map<string, Body[]>();
  const sites: RoofSite[] = [];
  const owners = new WeakMap<RoofSite, Body>();
  let end = performance.now() + 1.8;
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    index.add(p);
    const group = byKey.get(p.key);
    if (group) group.push(p);
    else byKey.set(p.key, [p]);
    if (i % 128 === 127 && performance.now() > end) {
      yield;
      end = performance.now() + 1.8;
    }
  }
  // These shells are custom geometry instead of city extrusions. Their
  // existing medium-LOD world bounds also protect streamed replacements.
  for (const detail of e.landmarkDetails ?? []) {
    const { min, max } = detail.bounds;
    if (!detail.bounds.isEmpty())
      index.add({
        bounds: { minX: min.x, maxX: max.x, minZ: min.z, maxZ: max.z },
        maxY: max.y,
      });
  }
  for (const bridge of e.data.flightBridgeVolumes ?? []) index.bridge(bridge);
  for (let i = 0; i < parts.length; i++) {
    if (i % 4 === 0 && performance.now() > end) {
      yield;
      end = performance.now() + 1.8;
    }
    const p = parts[i],
      bounds = p.bounds;
    const ground = e.data.buildingFoundations?.get(p.key) ?? p.minY;
    const h = p.maxY - ground;
    if (
      h < 7.5 ||
      h > 185 ||
      p.maxY - p.minY < 3 ||
      bounds.maxX - bounds.minX < 2 * vLimit ||
      bounds.maxZ - bounds.minZ < 2 * vLimit ||
      reserved.has(p.key) ||
      e.data.buildingRoofs?.has(p.key)
    )
      continue;
    const site = landing(p, index, () => {
      const profile = e.data.buildingProfiles?.get(p.key);
      if (!profile) return [];
      const others = byKey.get(p.key)!;
      return equipment({
        key: p.key,
        polygon: p.polygon,
        profile,
        ground,
        height: h,
        minHeight: p.minY - ground,
        roof: true,
        roofExclusions: others
          .filter((q) => q.maxY > p.maxY + 0.05)
          .map((q) => q.polygon),
      });
    });
    if (site && (!e.elevation || site.y - e.elevation(site.x, site.z) > 5.5)) {
      sites.push(site);
      owners.set(site, p);
    }
  }
  sites.sort((a, b) => a.x - b.x || a.z - b.z || a.y - b.y);
  return {
    sites,
    height: index.height.bind(index),
    intact: supported(e, parts, sites, owners),
  };
}

export function makeRoofMap(e: CityEngine) {
  return finishSteps(roofMapSteps(e));
}
