import { project } from './geo';
import {
  BusRouteRuntime,
  worldBusRoutePose,
  type WorldBusRoute,
  type WorldBusFrame,
} from './bus-route-runtime';

export const MAX_RELIEF_BUSES = 3;
const ENTRY_MIN_M = 49;
const ENTRY_MAX_M = 94;
const WAIT_RADIUS_M = 26;
const REQUEST_PERIOD = 0.25;

type WaitingStop = {
  route: WorldBusRoute;
  target: number;
  id: string;
  x: number;
  z: number;
};

function forward(from: number, to: number, length: number) {
  return (to - from + length) % length;
}

/** A short, variable wait for a walker who stays at a real stop. Requests use
 * service seconds only. Walking away cancels a pending request, never a run. */
export class BusRelief {
  private readonly stops: WaitingStop[];
  private nextCheck = 0;
  private request: { stop: WaitingStop; due: number; approach: number } | null =
    null;
  private serial = 0;
  private approaching = new Map<string, string>();

  constructor(
    routes: WorldBusRoute[],
    private random: () => number = Math.random,
  ) {
    this.stops = routes.flatMap((route) =>
      route.stops.map((stop) => {
        const [x, z] = project([stop.lonLat[0], stop.lonLat[1]]);
        return {
          route,
          x,
          z,
          id: stop.id,
          target: (stop.stationM - 4.6 + route.lengthM) % route.lengthM,
        };
      }),
    );
  }

  private nearest(x: number, z: number) {
    let nearest: WaitingStop | null = null,
      distance = WAIT_RADIUS_M ** 2;
    for (const stop of this.stops) {
      const d = (stop.x - x) ** 2 + (stop.z - z) ** 2;
      if (d < distance) {
        distance = d;
        nearest = stop;
      }
    }
    return nearest;
  }

  update(
    now: number,
    walker: { x: number; z: number } | null,
    frames: readonly WorldBusFrame[],
    available: boolean,
    mayEnter: (frame: WorldBusFrame) => boolean,
  ) {
    for (const [id, target] of this.approaching) {
      const bus = frames.find((f) => f.vehicleId === id);
      if (!bus || bus.stop?.id === target) this.approaching.delete(id);
    }
    if (!walker) {
      this.request = null;
      return null;
    }
    if (now < this.nextCheck) return null;
    this.nextCheck = now + REQUEST_PERIOD;
    const stop = this.nearest(walker.x, walker.z);
    if (!stop) {
      this.request = null;
      return null;
    }
    for (const target of this.approaching.values()) {
      if (target === stop.id) return null;
    }
    const length = stop.route.lengthM;
    // Let an arriving bus do the work. Do not tail a departing bus or
    // respond to passengers changing their view during a single dwell.
    for (const bus of frames) {
      if (bus.routeId !== stop.route.id) continue;
      const gap = forward(bus.stationM, stop.target, length);
      if (gap < 145 || length - gap < 42) {
        this.request = null;
        return null;
      }
    }
    if (stop !== this.request?.stop) {
      this.request = {
        stop,
        due: now + 1.5 + this.random() * 3.5,
        approach: ENTRY_MIN_M + this.random() * (ENTRY_MAX_M - ENTRY_MIN_M),
      };
    }
    if (!available || now < this.request.due) return null;
    // Always probe the far end of the short approach before searching
    // farther upstream. All source stops have at least 100m of approach.
    for (
      let distance = this.request.approach;
      distance < 360;
      distance =
        distance < ENTRY_MAX_M
          ? Math.min(ENTRY_MAX_M, distance + 18)
          : distance + 18
    ) {
      const station = forward(distance, stop.target, length);
      const pose = worldBusRoutePose(stop.route, station);
      if ((pose.x - walker.x) ** 2 + (pose.z - walker.z) ** 2 < 32 ** 2)
        continue;
      // Keep an empty stretch behind this run and avoid inserting in front
      // of, or on top of, an existing service on intersecting routes.
      if (
        frames.some(
          (f) =>
            (f.routeId === stop.route.id &&
              forward(f.stationM, stop.target, length) < distance + 65) ||
            (pose.x - f.x) ** 2 + (pose.z - f.z) ** 2 < 18 ** 2,
        )
      )
        continue;
      const run = BusRouteRuntime.enterService(
        stop.route,
        'relief-' + (this.serial + 1),
        station,
      );
      if (!mayEnter(run.frame())) continue;
      this.serial++;
      this.approaching.set(run.vehicleId, stop.id);
      this.request = null;
      return run;
    }
    return null;
  }
}
