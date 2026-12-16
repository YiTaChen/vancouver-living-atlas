import * as THREE from 'three';
import { project } from './geo';
import type { RuntimeStationData, StationPart } from './skytrain-stations';
import type { LineId, SkyTrainDirection, StationId } from './skytrain-network';

export interface StationRailEnvelope {
  stationId: StationId;
  supportPartIds: readonly string[];
  /** Null means no rendered station rail structure supports this exact point.
   * Infinity is a supported open-air track; finite values are actual roof gaps. */
  roofClearance(rail: THREE.Vector3, roof: THREE.Vector3): number | null;
}

/** Derive a bounded rail envelope from the exact boxes used by the authored
 * renderer. A nearby concourse, spare track or raised DEM cannot authorize it. */
export function stationRailEnvelope(
  data: RuntimeStationData,
  line: LineId,
  direction: SkyTrainDirection,
  heightAt: (x: number, z: number) => number,
): StationRailEnvelope | null {
  if (!data.authoredInterior) return null;
  const platform = data.platforms.find(
    (p) => p.line === line && p.direction === direction,
  );
  if (!platform) return null;
  const [x, z] = project(data.lonlat),
    station = new THREE.Matrix4().compose(
      new THREE.Vector3(x, heightAt(x, z), z),
      new THREE.Quaternion(...data.quaternion),
      new THREE.Vector3(1, 1, 1),
    ),
    unit = new THREE.Box3(
      new THREE.Vector3(-0.5, -0.5, -0.5),
      new THREE.Vector3(0.5, 0.5, 0.5),
    ),
    world = new THREE.Vector3(),
    localRay = new THREE.Ray(),
    box = (part: StationPart) => {
      const q = part.quaternion
          ? new THREE.Quaternion(...part.quaternion)
          : new THREE.Quaternion().setFromAxisAngle(
              new THREE.Vector3(0, 1, 0),
              (part.yaw * Math.PI) / 180,
            ),
        matrix = new THREE.Matrix4().compose(
          new THREE.Vector3(...part.position),
          q,
          new THREE.Vector3(...part.size),
        );
      matrix.premultiply(station);
      const inverse = matrix.clone().invert();
      return {
        part,
        matrix,
        inverse,
        // Clearance always casts vertically against the same static slab.
        // Transform and normalize the direction once for all car samples.
        down: new THREE.Vector3(0, -1, 0).transformDirection(inverse),
        up: new THREE.Vector3(0, 1, 0).transformDirection(inverse),
        bounds: unit.clone().applyMatrix4(matrix),
      };
    },
    supports = data.parts
      .filter(
        (p) =>
          p.id === `trackbed-${platform.id}` ||
          (p.id.startsWith(`${platform.id}-portal-base-`) &&
            p.role === 'floor' &&
            p.material === 'ballast') ||
          (p.id.startsWith(`${platform.id}-approach-trackbed-`) &&
            p.role === 'trackbed' &&
            p.material === 'concrete'),
      )
      .map(box),
    roofs = data.parts
      .filter(
        (p) =>
          // A concourse slab above the track is just as solid as a part named
          // ceiling. It can restrict clearance, but cannot authorize rail
          // support: only the selected platform's real trackbed does that.
          /(?:roof|ceiling|soffit|^floor$)/i.test(p.role) &&
          p.material !== 'light',
      )
      .map(box),
    height = (
      b: ReturnType<typeof box>,
      point: THREE.Vector3,
      above: boolean,
    ) => {
      if (
        point.x < b.bounds.min.x ||
        point.x > b.bounds.max.x ||
        point.z < b.bounds.min.z ||
        point.z > b.bounds.max.z
      )
        return null;
      localRay.origin
        .set(point.x, point.y + (above ? 1000 : -1000), point.z)
        .applyMatrix4(b.inverse);
      localRay.direction.copy(above ? b.down : b.up);
      const hit = localRay.intersectBox(unit, world);
      return hit ? hit.applyMatrix4(b.matrix).y : null;
    };
  if (!supports.length) return null;
  // Most samples lie far from this station. Test its enclosing footprint
  // once, then query the exact authored parts in the local XZ bin.
  const extent = new THREE.Box3();
  const buckets = (boxes: typeof supports) => {
    const map = new Map<number, typeof boxes>();
    for (const b of boxes) {
      for (
        let x = Math.floor(b.bounds.min.x / 12);
        x <= Math.floor(b.bounds.max.x / 12);
        x++
      )
        for (
          let z = Math.floor(b.bounds.min.z / 12);
          z <= Math.floor(b.bounds.max.z / 12);
          z++
        ) {
          const key = x * 65536 + z;
          const list = map.get(key);
          if (list) list.push(b);
          else map.set(key, [b]);
        }
    }
    const empty: typeof boxes = [];
    return (p: THREE.Vector3) =>
      map.get(Math.floor(p.x / 12) * 65536 + Math.floor(p.z / 12)) ?? empty;
  };
  for (const b of supports) extent.union(b.bounds);
  const floorsAt = buckets(supports),
    roofsAt = buckets(roofs);
  return {
    stationId: data.id,
    supportPartIds: supports.map((b) => b.part.id),
    roofClearance(rail, roof) {
      if (
        rail.x < extent.min.x ||
        rail.x > extent.max.x ||
        rail.z < extent.min.z ||
        rail.z > extent.max.z
      )
        return null;
      let supported = false;
      for (const b of floorsAt(rail)) {
        const top = height(b, rail, true);
        if (top !== null && rail.y - top >= -0.2 && rail.y - top <= 0.9) {
          supported = true;
          break;
        }
      }
      if (!supported) return null;
      let clearance = Infinity;
      for (const b of roofsAt(roof)) {
        if (b.bounds.max.y <= rail.y + 1.2) continue;
        const underside = height(b, roof, false);
        if (underside !== null)
          clearance = Math.min(clearance, underside - roof.y);
      }
      return clearance;
    },
  };
}
