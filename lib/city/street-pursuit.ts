import * as THREE from 'three';
import type { CityEngine } from './engine';
import type { StreetTrafficCar } from './traffic-vehicles';
import type { InteractionCandidate } from './proximity-interactions';
import {
  makeStreetCar,
  STREET_FLEET,
  streetCar,
  type StreetCarId,
} from './street-fleet';
import { TrafficStop } from './traffic-stop';
import {
  GARAGE_KEY,
  PursuitState,
  readGarage,
  type SavedCar,
  type ChaseResult,
} from './pursuit-state';

type Unit = {
  actor: TrafficStop;
  s: number;
  speed: number;
  walking: boolean;
  stride: number;
};
type TrailPoint = { point: THREE.Vector3; s: number };
const civilian = STREET_FLEET.filter((v) => v.id !== 'patrol');
const ids = civilian.map((v) => v.id);
export class StreetPursuit {
  private pending: StreetTrafficCar | null = null;
  private state: PursuitState | null = null;
  private units: Unit[] = [];
  private trail: TrailPoint[] = [];
  private lastPosition = new THREE.Vector3();
  private noticeTime = 0;
  private result: ChaseResult | null = null;
  private saved: SavedCar[] = [];
  private persistent = true;
  private unregister: () => void;
  private gap = 0;
  private revision = 0;
  // The HUD can skip building and serialising a collection while idle.
  get hudVersion() {
    return this.revision;
  }
  get active() {
    return !!this.pending;
  }
  constructor(private city: CityEngine) {
    try {
      this.saved = readGarage(localStorage.getItem(GARAGE_KEY), ids);
    } catch {
      this.persistent = false;
    }
    this.unregister = city.interactions!.registerProvider('street-cars', () =>
      this.candidates(),
    );
  }
  private target() {
    const e = this.city,
      n = e.navigation;
    if (
      !n ||
      this.active ||
      !e.settings.traffic ||
      e.settings.mode !== 'walk' ||
      n.mode !== 'walk' ||
      n.walkSeat ||
      n.surface !== 'ground' ||
      (n.surfaceId && n.surfaceId !== 'ground') ||
      e.busVisit?.aboard ||
      e.skyTrainTravel?.active ||
      e.placement?.mode
    )
      return null;
    const p = n.position;
    const v = e.traffic?.vehicleAssets.nearestCar(p.x, p.y, p.z, 5.5);
    if (
      !v ||
      v.id === 'patrol' ||
      Math.abs(v.y - p.y) > 2 ||
      !n.clearGround(v.x, v.z, 'drive')
    )
      return null;
    // A nearby car through a facade or over a railing is not reachable.
    for (const t of [0.25, 0.5, 0.75])
      if (!n.clearGround(p.x + (v.x - p.x) * t, p.z + (v.z - p.z) * t, 'walk'))
        return null;
    return v;
  }
  candidates(): InteractionCandidate[] {
    const v = this.target();
    if (!v) return [];
    return [
      {
        id: 'street-car:' + v.index + ':' + v.id,
        kind: 'object',
        action: 'takeCar',
        anchor: [v.x, v.y + 1.55, v.z],
        proximityPoint: [v.x, v.y, v.z],
        range: 5.5,
        priority: 30,
        execute: () => this.take(v),
      },
    ];
  }
  private take(expected: StreetTrafficCar) {
    const e = this.city,
      n = e.navigation!,
      pool = e.traffic!.vehicleAssets;
    const v = this.target();
    if (
      !v ||
      v.index !== expected.index ||
      v.id !== expected.id ||
      Math.hypot(v.x - expected.x, v.z - expected.z) > 3 ||
      !e.closeBusVisit()
    )
      return false;
    const model = makeStreetCar(v.id, v.paint);
    if (!pool.takeCar(v.index)) {
      model.dispose();
      return false;
    }
    e.applySettings({ ...e.settings, mode: 'drive', autoRotate: false });
    const y = n.roadHeight(v.x, v.z);
    n.cameraDistances.drive = 10;
    if (
      e.settings.mode !== 'drive' ||
      !n.startAt('drive', {
        x: v.x,
        y,
        z: v.z,
        yaw: v.yaw,
        surface: 'ground',
        name: v.id,
        snappedDistance: 0,
      })
    ) {
      pool.cancelTake(v.index);
      model.dispose();
      e.applySettings({ ...e.settings, mode: 'walk' });
      return false;
    }
    n.condition.repair(0);
    n.useStreetVehicle(streetCar(v.id), model);
    n.speed = Math.min(9, Math.max(0, v.speed));
    this.revision++;
    this.pending = v;
    this.result = null;
    this.state = new PursuitState();
    this.lastPosition.copy(n.position);
    this.trail = [{ point: n.position.clone(), s: 0 }];
    // The convoy follows the player's actual traversed surface, including ramps.
    for (let d = 2; d <= 24; d += 2) {
      const x = v.x - Math.sin(v.yaw) * d,
        z = v.z - Math.cos(v.yaw) * d;
      if (
        !n.clearGround(x, z, 'drive') ||
        Math.abs(n.roadHeight(x, z) - this.trail[0].point.y) > 2
      )
        break;
      this.trail.unshift({
        point: new THREE.Vector3(x, n.roadHeight(x, z), z),
        s: -d,
      });
    }
    this.gap = -this.trail[0].s;
    this.spawn();
    e.onTravelResume('drive');
    return true;
  }
  private spawn() {
    const n = this.city.navigation!;
    const s = Math.max(
      this.trail[0].s,
      this.trail.at(-1)!.s - 24 - 10 * this.units.length,
    );
    const actor = new TrafficStop(n, makeStreetCar('patrol'));
    actor.group.visible = true;
    actor.officer.group.visible = false;
    actor.car.position.copy(this.trail[0].point);
    actor.car.rotation.y = n.yaw;
    this.units.push({ actor, s, speed: 0, walking: false, stride: 0 });
  }
  mapPositions() {
    return this.units.map(({ actor, walking }) => {
      const pos = walking ? actor.officer.group.position : actor.car.position;
      return { x: pos.x, z: pos.z, walking };
    });
  }
  private movePolice(dt: number) {
    const state = this.state!,
      n = this.city.navigation!,
      target = n.position;
    const tail = this.trail.at(-1)!;
    const delta = tail.point.distanceTo(target);
    if (delta > 0.65)
      this.trail.push({ s: tail.s + delta, point: target.clone() });
    if (
      this.units.length < state.stars &&
      this.trail.at(-1)!.s - this.trail[0].s > 40
    )
      this.spawn();
    const last = this.trail.at(-1)!.s;
    let gap = 1e5,
      foot = 1e5;
    this.units.forEach((u, i) => {
      const { car, officer, lights } = u.actor;
      const headroom = Math.max(0, last - u.s - 5.4 - i * 6);
      u.speed = Math.min(
        13 + state.stars * 1.5,
        u.speed + 4.5 * dt,
        headroom * 2,
      );
      u.s += Math.min(headroom, u.speed * dt);
      const k = this.trail.findIndex((p) => p.s > u.s);
      if (k > 0) {
        const a = this.trail[k - 1],
          b = this.trail[k];
        car.position.lerpVectors(a.point, b.point, (u.s - a.s) / (b.s - a.s));
        car.rotation.y = Math.atan2(
          b.point.x - a.point.x,
          b.point.z - a.point.z,
        );
      }
      u.actor.patrol?.update(u.s, 0);
      car.visible = last - u.s > 4.8;
      lights[0].visible = Math.sin(state.elapsed * 12) > 0;
      lights[1].visible = !lights[0].visible;
      const d = car.position.distanceTo(target);
      gap = Math.min(gap, d);
      if (!u.walking && ((d < 11 && Math.abs(n.speed) < 4) || !car.visible)) {
        u.walking = true;
        officer.group.position.copy(car.position);
        officer.group.position.x += Math.cos(car.rotation.y) * 1.45;
        officer.group.position.z -= Math.sin(car.rotation.y) * 1.45;
      }
      const p = officer.group.position;
      if (u.walking && p.distanceTo(target) > 26) u.walking = false;
      officer.group.visible = u.walking;
      if (!u.walking) return;
      const yaw = Math.atan2(target.x - p.x, target.z - p.z);
      const step = Math.min(3.5 * dt, Math.max(0, p.distanceTo(target) - 1.8));
      const x = p.x + Math.sin(yaw) * step,
        z = p.z + Math.cos(yaw) * step;
      // On a raised deck interpolate along the car's recent ramp segment.
      // Sampling ground here could put the officer in the water below.
      const onDeck = n.surface === 'bridge' && Math.abs(target.y - p.y) < 3;
      const y = onDeck
        ? THREE.MathUtils.lerp(
            p.y,
            target.y,
            step / Math.max(1, p.distanceTo(target)),
          )
        : n.groundHeight(x, z) + 0.02;
      if ((onDeck || n.clearGround(x, z, 'walk')) && Math.abs(y - p.y) < 2) {
        p.set(x, y, z);
        u.stride += step;
      }
      officer.group.rotation.y = yaw;
      officer.update(u.stride, step > 0.01);
      foot = Math.min(foot, p.distanceTo(target));
    });
    // A long circular drive may leave many laps between pursuer and
    // driver. Rejoin the last lap instead of retaining an unbounded trail.
    for (const unit of this.units) {
      if (last - unit.s > 720) unit.s = last - 500;
    }
    const oldest = Math.min(...this.units.map((u) => u.s));
    while (this.trail.length > 2 && this.trail[1].s < oldest - 55)
      this.trail.shift();
    this.gap = Math.min(gap, foot);
    return { gap, foot };
  }
  update(dt: number) {
    const n = this.city.navigation;
    if (
      !n ||
      document.hidden ||
      this.city.pageSuspended ||
      this.city.contextLost
    )
      return;
    const h = Math.min(0.1, Math.max(0, dt));
    if (this.noticeTime > 0) {
      this.noticeTime = Math.max(0, this.noticeTime - h);
      if (!this.noticeTime) this.revision++;
    }
    if (!this.pending || !this.state) return;
    if (
      n.mode !== 'drive' ||
      this.city.settings.mode !== 'drive' ||
      n.streetVehicle?.profile.id !== this.pending.id ||
      this.lastPosition.distanceTo(n.position) > Math.max(6, h * 88)
    ) {
      this.abandon();
      return;
    }
    this.lastPosition.copy(n.position);
    // Match the driver's physics cap at low frame rates, so a slow device
    // never makes the convoy move twice as fast as the player's car.
    const { gap, foot } = this.movePolice(Math.min(0.05, h));
    const damage =
      Object.values(n.condition.damage.zones).reduce(
        (sum, d) => sum - Math.log(Math.max(0.01, 1 - d)),
        0,
      ) * 0.5;
    const result = this.state.tick(h, gap, foot, damage, true);
    if (result !== 'active') this.finish(result);
  }
  abandon() {
    if (this.active) this.finish('abandoned');
  }
  private finish(result: ChaseResult) {
    const car = this.pending!,
      n = this.city.navigation!;
    this.revision++;
    this.pending = null;
    this.state = null;
    this.result = result;
    this.noticeTime = 5;
    for (const u of this.units) u.actor.destroy();
    this.units = [];
    this.trail = [];
    this.city.traffic?.vehicleAssets.returnCar(car.index);
    if (result === 'escaped') {
      this.saved = [
        ...this.saved.filter((x) => x.id !== car.id),
        { id: car.id, paint: car.paint },
      ];
      try {
        localStorage.setItem(
          GARAGE_KEY,
          JSON.stringify({ v: 1, cars: this.saved }),
        );
        this.persistent = true;
      } catch {
        this.persistent = false;
      }
    } else {
      n.blur();
      n.setCarModel('roadster');
    }
  }
  select(id: string) {
    const n = this.city.navigation;
    const item = this.saved.find((x) => x.id === id);
    if (
      this.active ||
      !item ||
      !n ||
      this.city.skyTrainTravel?.active ||
      this.city.busVisit?.aboard ||
      this.city.placement?.mode
    )
      return false;
    const profile = streetCar(id as StreetCarId);
    const model = makeStreetCar(profile.id, item.paint);
    n.blur();
    n.condition.repair(0);
    n.useStreetVehicle(profile, model);
    n.update(0);
    this.revision++;
    this.noticeTime = 0;
    return true;
  }
  snapshot() {
    const s = this.state;
    return {
      active: this.active,
      stars: s?.stars ?? 0,
      heat: Math.ceil(s?.heat ?? 0),
      health: Math.ceil(s?.health ?? 100),
      durability: Math.ceil(s?.durability ?? 100),
      separated: s?.separated ?? false,
      gap: Math.round(this.gap),
      result: this.noticeTime > 0 ? this.result : null,
      persistent: this.persistent,
      selected: this.city.navigation?.streetVehicle?.profile.id ?? null,
      garage: this.saved.map((c) => ({
        ...streetCar(c.id as StreetCarId),
        paint: c.paint,
      })),
      total: civilian.length,
    };
  }
  dispose() {
    this.unregister();
    for (const u of this.units) u.actor.destroy();
    this.units = [];
  }
}
