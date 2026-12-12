import * as THREE from 'three';
import type { CityEngine } from './engine';
import type { CityBusAssets } from './bus-assets';
import type { SurfaceHit } from './surface-reachability';
import type { BusCabinVisit } from './bus-visit';
import { BusRelief, MAX_RELIEF_BUSES } from './bus-relief';
import { createBuses } from './city-buses';
import { streetUser } from './traffic-flow';
import {
  BusRouteRuntime,
  validateWorldBusPacket,
  type WorldBusFrame,
  type WorldBusPacket,
} from './bus-route-runtime';

const VISIBLE_ENTRY_M = 70;
const FADE_SECONDS = 1.4;

/** Four scheduled buses and bounded relief runs on two real 5/6 GTFS circuits.
 * Proxy and cabin share the simulation pose, including in orbit.
 * Detail allocation never moves the player or changes a vehicle's route clock. */
export class BusWorldService {
  ready = false;
  loading = false;
  private error: string | null = null;
  private packet: WorldBusPacket | null = null;
  private runtimes: BusRouteRuntime[] = [];
  private proxies: ReturnType<typeof createBuses> | null = null;
  private readonly fading = new Map<
    string,
    THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
  >();
  private selected: string | null = null;
  private disposed = false;
  private abort: AbortController | null = null;
  private pending: Promise<boolean> | null = null;
  private transform = new THREE.Object3D();
  private blocked = new Set<string>();
  private detailRetryAt = 0;
  private elapsed = 0;
  private relief: BusRelief | null = null;
  private readonly dispatchedAt = new Map<string, number>();
  private readonly frustum = new THREE.Frustum();
  private readonly viewProjection = new THREE.Matrix4();
  private readonly envelope = new THREE.Sphere(new THREE.Vector3(), 7.5);
  private sampledFrustum = -1;
  constructor(
    private city: CityEngine,
    private assets: CityBusAssets,
    private cabin: BusCabinVisit,
    private random: () => number = Math.random,
  ) {}
  load(url = '/data/transit/bus-world-routes.json'): Promise<boolean> {
    if (this.disposed) return Promise.resolve(false);
    if (this.ready) return Promise.resolve(true);
    if (this.pending) return this.pending;
    this.loading = true;
    this.abort = new AbortController();
    const run = async () => {
      try {
        const response = await fetch(url, { signal: this.abort!.signal });
        if (!response.ok) throw Error('Bus route packet unavailable');
        const packet = validateWorldBusPacket(await response.json());
        if (this.disposed) return false;
        this.packet = packet;
        this.runtimes = packet.routes.flatMap((route, index) => [
          new BusRouteRuntime(route, `world-bus-${index}-0`, 0),
          new BusRouteRuntime(
            route,
            `world-bus-${index}-1`,
            Math.floor(route.stops.length / 2),
          ),
        ]);
        this.relief = new BusRelief(packet.routes, this.random);
        this.proxies = createBuses(this.runtimes.length + MAX_RELIEF_BUSES);
        this.proxies.name = 'Autonomous source-backed route buses';
        this.city.scene.add(this.proxies);
        this.ready = true;
        this.error = null;
        this.render();
        return true;
      } catch (error) {
        if (!this.disposed)
          this.error =
            error instanceof Error ? error.message : 'Bus service load failed';
        return false;
      } finally {
        this.loading = false;
        this.pending = null;
        this.abort = null;
      }
    };
    this.pending = run();
    return this.pending;
  }
  get frames(): readonly WorldBusFrame[] {
    return this.runtimes.map((runtime) => runtime.frame());
  }
  snapshot() {
    return {
      ready: this.ready,
      loading: this.loading,
      error: this.error,
      source: this.packet?.source ?? null,
      sourcePacketSha256: this.packet?.sourcePacketSha256 ?? null,
      legend: this.packet?.legend ?? null,
      simulation: this.packet?.simulation ?? null,
      reliefVehicleIds: [...this.dispatchedAt.keys()],
      detailVehicleId: this.cabin.serviceVehicleId,
      blockedVehicleIds: [...this.blocked],
      vehicles: this.frames,
    };
  }
  private hidden() {
    return document.hidden || this.city.pageSuspended || this.city.contextLost;
  }
  update(dt: number) {
    if (!this.ready || this.disposed || this.hidden()) return;
    // Explicit hidden-tab freeze, with no elapsed-time catch-up on resume.
    const h = Number.isFinite(dt) ? Math.max(0, Math.min(0.05, dt)) : 0;
    this.elapsed += h;
    this.blocked.clear();
    const nav = this.city.navigation;
    const flow = this.city.settings.traffic ? this.city.traffic?.flow : null;
    const driver = flow && nav?.mode === 'drive' ? streetUser(this.city) : null;
    const previous = this.dispatchedAt.size ? this.frames : [];
    for (const runtime of this.runtimes) {
      const attached = runtime.vehicleId === this.cabin.serviceVehicleId;
      const pose = flow ? runtime.frame() : null;
      runtime.update(
        h,
        (frame) => {
          // A relief bus and a regular one on the same lane cannot
          // overtake each other when a door or ramp holds a departure.
          const clear =
            !previous.some(
              (other) =>
                other.vehicleId !== frame.vehicleId &&
                other.routeId === frame.routeId &&
                (other.stationM - frame.stationM + runtime.route.lengthM) %
                  runtime.route.lengthM <
                  16,
            ) && this.clearPose(frame);
          if (!clear) this.blocked.add(frame.vehicleId);
          return clear;
        },
        !attached || this.cabin.serviceDepartureReady(),
        flow && pose
          ? flow.busClearance(pose.x, pose.z, pose.yaw, driver)
          : Infinity,
      );
    }
    const walking = nav?.mode === 'walk' && this.city.settings.traffic;
    const waiting =
      walking &&
      !this.cabin.aboard &&
      !this.city.skyTrainTravel?.active &&
      nav.surface === 'ground' &&
      (nav.surfaceId ?? 'ground') === 'ground' &&
      (nav.surfaceLayer ?? 0) === 0 &&
      !this.city.placement?.mode &&
      this.city.interiors?.height(nav.position.x, nav.position.z) === undefined;
    const location = walking ? nav.position : this.city.controls.target;
    let frames = this.frames;
    if (this.dispatchedAt.size) {
      for (let i = frames.length - 1; i >= 0; i--) {
        const bus = frames[i],
          start = this.dispatchedAt.get(bus.vehicleId);
        if (
          start === undefined ||
          this.elapsed - start < 25 ||
          bus.vehicleId === this.cabin.serviceVehicleId ||
          bus.vehicleId === this.selected ||
          Math.hypot(bus.x - location.x, bus.z - location.z) < 165 ||
          !this.outOfSight(bus)
        )
          continue;
        this.dispatchedAt.delete(bus.vehicleId);
        this.runtimes.splice(i, 1);
        frames = this.frames;
      }
    }
    const extra = this.relief?.update(
      this.elapsed,
      waiting ? nav.position : null,
      frames,
      this.dispatchedAt.size < MAX_RELIEF_BUSES,
      (frame) => {
        const camera = this.city.camera?.position;
        if (!camera) return false;
        // A player staring up a straight street may see the entire approach.
        // Never wait for a camera turn, or introduce a bus beside the walker.
        if (
          !this.outOfSight(frame) &&
          (Math.hypot(frame.x - camera.x, frame.z - camera.z) <
            VISIBLE_ENTRY_M ||
            Math.hypot(frame.x - location.x, frame.z - location.z) <
              VISIBLE_ENTRY_M)
        )
          return false;
        return (
          (!flow || flow.busEntryClear(frame.x, frame.z, frame.yaw)) &&
          this.clearPose(frame)
        );
      },
    );
    if (extra) {
      this.runtimes.push(extra);
      this.dispatchedAt.set(extra.vehicleId, this.elapsed);
      if (this.proxies && !this.outOfSight(extra.frame())) {
        // Share geometry and keep the ordinary opaque instances untouched.
        // Only the entering vehicle costs one extra draw during the fade.
        const material = this.proxies.material.clone();
        material.transparent = true;
        material.depthWrite = false;
        const body = new THREE.Mesh(this.proxies.geometry, material);
        body.name = 'Distant approaching bus';
        this.fading.set(extra.vehicleId, body);
        this.city.scene.add(body);
      }
      frames = this.frames;
    }
    for (const [id, body] of this.fading) {
      const age = this.elapsed - this.dispatchedAt.get(id)!;
      if (age < FADE_SECONDS) {
        body.material.opacity = THREE.MathUtils.smoothstep(
          age,
          0,
          FADE_SECONDS,
        );
      } else {
        body.removeFromParent();
        body.material.dispose();
        this.fading.delete(id);
      }
    }
    const current =
      this.cabin.serviceVehicleId === this.selected
        ? frames.find((f) => f.vehicleId === this.selected)
        : undefined;
    const distance = (f: WorldBusFrame) =>
      Math.hypot(f.x - location.x, f.z - location.z);
    const closest = frames
      .filter((f) => !this.fading.has(f.vehicleId))
      .sort((a, b) => distance(a) - distance(b))[0];
    const nearerStop =
      current &&
      closest &&
      current !== closest &&
      closest.stop &&
      distance(closest) < 18 &&
      distance(current) > distance(closest) + 8;
    if (
      !this.cabin.aboard &&
      (!walking || !current || distance(current) > 110 || nearerStop)
    ) {
      this.cabin.releaseService();
      this.selected = null;
      if (nearerStop) this.detailRetryAt = this.elapsed;
    }
    if (
      walking &&
      !this.selected &&
      closest &&
      distance(closest) <= 80 &&
      this.elapsed >= this.detailRetryAt
    ) {
      this.selected = closest.vehicleId;
      this.detailRetryAt = this.elapsed + 5;
      void this.cabin
        .prepareService(closest, {
          quality: this.city.settings.quality,
          compatible: this.city.compatibleGraphics,
          detail: this.city.busVisitDetail,
        })
        .then((ok) => {
          if (!ok && !this.disposed && this.selected === closest.vehicleId)
            this.selected = null;
        });
    }
    const selected = frames.find((f) => f.vehicleId === this.selected);
    if (selected) this.cabin.applyServiceFrame(selected);
    this.render();
  }
  /** Only retire offscreen and fade in distant visible arrivals. Test the whole bus, including
   * the roof, and cache the camera planes across this dispatch attempt. */
  private outOfSight(frame: WorldBusFrame) {
    const camera = this.city.camera;
    if (!camera) return false;
    if (this.sampledFrustum !== this.elapsed) {
      camera.updateWorldMatrix(true, false);
      this.viewProjection.multiplyMatrices(
        camera.projectionMatrix,
        camera.matrixWorldInverse,
      );
      this.frustum.setFromProjectionMatrix(this.viewProjection);
      this.sampledFrustum = this.elapsed;
    }
    const y = this.city.navigation?.groundHeight(frame.x, frame.z);
    if (!Number.isFinite(y)) return false;
    this.envelope.center.set(frame.x, y! + 1.7, frame.z);
    return !this.frustum.intersectsSphere(this.envelope);
  }
  /** Ground identity and complete body envelope, including the front corners.
   * An obstructed source route holds in place; it never crosses a building,
   * invents a connector or teleports to the other end of the map. */
  private clearPose(frame: WorldBusFrame) {
    const nav = this.city.navigation;
    if (!nav) return false;
    const c = Math.cos(frame.yaw),
      s = Math.sin(frame.yaw);
    for (const along of [-6.3, -4.8, -3.3, -1.8, -0.3, 1.2, 2.7, 4.2, 6.1])
      for (const side of [-1.5, 0, 1.5]) {
        const x = frame.x + c * side + s * along;
        const z = frame.z - s * side + c * along;
        if (
          !nav.clearGround(x, z, 'drive', true, true) ||
          this.city.interiors?.height(x, z) !== undefined ||
          this.city.data.travelSurfaces
            ?.lookup(x, z)
            .some((hit: SurfaceHit) => hit.surfaceId !== 'ground')
        )
          return false;
      }
    return true;
  }
  /** The traffic light collector uses the same global poses as the body pool. */
  forEachVehiclePose(visit: (matrix: THREE.Matrix4) => void) {
    for (const frame of this.frames) {
      if (this.fading.has(frame.vehicleId)) continue;
      this.poseTransform(frame);
      visit(this.transform.matrix);
    }
  }
  private poseTransform(frame: WorldBusFrame) {
    const nav = this.city.navigation;
    const y = nav?.groundHeight(frame.x, frame.z) ?? 0;
    const dx = Math.sin(frame.yaw) * 3.1,
      dz = Math.cos(frame.yaw) * 3.1;
    const slope = nav
      ? Math.atan2(
          nav.groundHeight(frame.x + dx, frame.z + dz) -
            nav.groundHeight(frame.x - dx, frame.z - dz),
          6.2,
        )
      : 0;
    this.transform.position.set(frame.x, y, frame.z);
    this.transform.rotation.set(-slope, frame.yaw, 0, 'YXZ');
    this.transform.updateMatrix();
  }
  private render() {
    if (!this.proxies) return;
    // Visibility is independent of the route clocks. Occupied cabins retain
    // their owner and door interactions when ambient traffic is hidden.
    this.proxies.visible = this.city.settings.traffic;
    let count = 0;
    for (const frame of this.frames) {
      if (
        this.cabin.serviceDetailReady &&
        frame.vehicleId === this.cabin.serviceVehicleId
      )
        continue;
      this.poseTransform(frame);
      const entering = this.fading.get(frame.vehicleId);
      if (entering) {
        entering.visible = this.proxies.visible;
        entering.position.copy(this.transform.position);
        entering.quaternion.copy(this.transform.quaternion);
        continue;
      }
      this.proxies.setMatrixAt(count++, this.transform.matrix);
    }
    this.proxies.count = count;
    this.proxies.instanceMatrix.needsUpdate = true;
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.ready = false;
    this.abort?.abort();
    this.cabin.releaseService();
    for (const body of this.fading.values()) {
      body.removeFromParent();
      body.material.dispose();
    }
    this.fading.clear();
    if (this.proxies) {
      this.proxies.removeFromParent();
      this.proxies.geometry.dispose();
      const materials = Array.isArray(this.proxies.material)
        ? this.proxies.material
        : [this.proxies.material];
      materials.forEach((material) => material.dispose());
      this.proxies = null;
    }
    this.runtimes = [];
    this.relief = null;
    this.dispatchedAt.clear();
    // Keep the constructor's asset ownership explicit; only cabin loaders own
    // loaded boardable assets, and those are released by releaseService().
    void this.assets;
  }
}
