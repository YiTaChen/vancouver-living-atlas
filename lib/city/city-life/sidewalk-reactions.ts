import type * as THREE from 'three';
import type { WorldBusFrame } from '../bus-route-runtime';
import { hash } from '../geo';
import type { PathActor } from './actor-state';
import type { Point3 } from './population';
import { sampleSidewalkRoute, type SidewalkRoute } from './sidewalk-route';
import { hasUmbrella } from './pedestrian-umbrellas';

/** The actual admitted storefront panels, not a guessed covered building.
 * Showcase matrices are in city metres. Ignore vertical trim and fascia. */
export function underAwning(
  mesh: THREE.InstancedMesh | undefined,
  position: Point3,
) {
  if (!mesh?.visible) return null;
  const m = mesh.instanceMatrix.array;
  const [x, y, z] = position;
  for (let i = 0; i < mesh.count; i++) {
    const n = i * 16,
      dx = x - m[n + 12],
      dz = z - m[n + 14],
      h = m[n + 13] - y;
    if (h < 2 || h > 6 || Math.abs(dx) > 7 || Math.abs(dz) > 7) continue;
    const depth2 = m[n + 8] ** 2 + m[n + 10] ** 2;
    const width2 = m[n] ** 2 + m[n + 2] ** 2;
    if (depth2 < 0.25 || width2 < 0.25) continue;
    if (
      Math.abs(dx * m[n] + dz * m[n + 2]) <= width2 / 2 &&
      Math.abs(dx * m[n + 8] + dz * m[n + 10]) <= depth2 / 2
    )
      return 'awning:' + m[n + 12] + ',' + m[n + 14];
  }
  return null;
}

type Focus = { x: number; z: number };
function face(yaw: number, position: Point3, to: Focus) {
  const delta = Math.atan2(to.x - position[0], to.z - position[2]) - yaw;
  return Math.max(
    -0.73,
    Math.min(0.73, Math.atan2(Math.sin(delta), Math.cos(delta))),
  );
}

/** Reactions only affect gait, gaze or speed along an already verified
 * sidewalk. No straight-line shortcuts to a bus, tree or storefront. */
export class SidewalkReactions {
  private next = 0;
  private look = 0;
  private until = 0;
  shelterUntil = 0;
  umbrellaOpen = 0;
  lookYaw = 0;
  hurrying = false;
  private lastBus = '';
  private lastShelter = '';
  constructor(readonly seed: number) {}

  decide(
    now: number,
    actor: PathActor,
    route: SidewalkRoute,
    station: number,
    position: Point3,
    yaw: number,
    player: Focus | null,
    buses: readonly WorldBusFrame[],
    rain: number,
    coverAt: (p: Point3) => string | null,
  ) {
    if (now < this.next) return;
    this.next = now + 0.22 + hash(this.seed + 27) * 0.14;
    this.hurrying = false;
    if (player) {
      const dx = player.x - position[0],
        dz = player.z - position[2];
      if (dx * dx + dz * dz < 2.45 ** 2) {
        this.look = face(yaw, position, player);
        this.until = now + 0.8;
        if (dx * Math.sin(yaw) + dz * Math.cos(yaw) > 0)
          actor.react('pass:' + Math.floor(now / 4), 'yield', 0.8, now, route);
        return;
      }
    }
    for (const bus of buses) {
      if (bus.phase !== 'opening' && bus.phase !== 'dwell') continue;
      const dx = bus.x - position[0],
        dz = bus.z - position[2];
      if (dx * dx + dz * dz > 11 ** 2) continue;
      const event = 'bus:' + bus.vehicleId + ':' + bus.stopVisit;
      if (this.lastBus === event) continue;
      this.lastBus = event;
      this.look = face(yaw, position, bus);
      this.until = now + 1.1 + hash(this.seed) * 0.9;
      if (this.seed % 3 !== 0)
        actor.react(event, 'look', this.until - now, now, route);
      return;
    }
    if (rain > 0 && !hasUmbrella(this.seed, rain)) {
      const cover = coverAt(position);
      if (cover && cover !== this.lastShelter) {
        const hold = 2.1 + hash(this.seed + 39) * 3.4;
        if (actor.react(cover, 'wait', hold, now, route)) {
          this.lastShelter = cover;
          this.shelterUntil = now + hold;
          this.look = this.seed % 2 ? 0.56 : -0.56;
          this.until = now + 1.4;
        }
      } else if (!cover) {
        this.lastShelter = '';
        this.hurrying =
          !!coverAt(sampleSidewalkRoute(route, station + 2).position) ||
          !!coverAt(sampleSidewalkRoute(route, station + 4).position);
      }
    }
  }

  animate(now: number, elapsed: number, distance: number, rain: number) {
    const t = Math.max(0, Math.min(1, elapsed * 7));
    const close = Math.max(0, Math.min(1, (33 - distance) / 5));
    const glance = Math.sin(now * 1.2 + this.seed * 3.1) * 0.19;
    this.lookYaw +=
      ((now < this.until ? this.look : glance) * close - this.lookYaw) * t;
    const open = hasUmbrella(this.seed, rain)
      ? Math.min(1, Math.max(0, (46 - distance) / 6))
      : 0;
    this.umbrellaOpen += (open - this.umbrellaOpen) * t;
    if (this.umbrellaOpen < 0.005 && open === 0) this.umbrellaOpen = 0;
  }
}
