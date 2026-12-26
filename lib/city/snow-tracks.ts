import * as THREE from 'three';
import type { CityEngine } from './engine';
import type { SurfaceHit } from './surface-reachability';
import { LIBRARY_WALK_ID, libraryOpenPlaza } from './library-navigation';
import { SnowTrackBuffer, type Edge } from './snow-tracks-renderer';

type Floor = (x: number, z: number, expected: number) => number | undefined;

// Keep each strip on the same physical surface as its traveller. Sample both
// edges to follow camber as well as hills. Never drape a bridge onto land below.
function section(
  center: THREE.Vector3,
  across: THREE.Vector3,
  floor: Floor,
): Edge | null {
  if (!Number.isFinite(center.x + center.y + center.z)) return null;
  const a = center.clone().sub(across);
  const b = center.clone().add(across);
  const ya = floor(a.x, a.z, center.y);
  const yb = floor(b.x, b.z, center.y);
  if (
    ya === undefined ||
    yb === undefined ||
    !Number.isFinite(ya + yb) ||
    Math.abs(ya - yb) > 0.16 ||
    // Off asphalt, the ordinary car's datum can be 1.05 m above terrain.
    Math.abs((ya + yb) / 2 - center.y) > 1.4
  )
    return null;
  a.y = ya;
  b.y = yb;
  return { a, b };
}

class Tyre {
  private readonly center = new THREE.Vector3();
  private previous: Edge | null = null;
  private metres = 0;

  roll(
    buffer: SnowTrackBuffer,
    next: THREE.Vector3,
    side: THREE.Vector3,
    floor: Floor,
  ) {
    if (!Number.isFinite(next.x + next.y + next.z)) {
      this.previous = null;
      return;
    }
    const length = this.center.distanceTo(next);
    if (this.previous && length < 0.32) return;
    // Interpolate between accepted poses, including reversing, skids and slow
    // frames. Teleports and roads without support cut the ribbon immediately.
    if (!this.previous || length > 5) {
      this.previous = section(next, side, floor);
    } else {
      const steps = Math.ceil(length / 0.8);
      const point = new THREE.Vector3();
      for (let i = 1; i <= steps; i++) {
        point.lerpVectors(this.center, next, i / steps);
        const edge = section(point, side, floor);
        if (
          edge &&
          this.previous &&
          Math.abs(edge.a.y - this.previous.a.y) < 0.42
        ) {
          const end = this.metres + length / steps;
          buffer.stamp(this.previous, edge, this.metres, end);
          this.metres = end;
        }
        this.previous = edge;
      }
    }
    this.center.copy(next);
  }
}

class Axle {
  readonly tyres = [new Tyre(), new Tyre()];
  private readonly across = new THREE.Vector3();
  private readonly wheel = new THREE.Vector3();

  roll(
    buffer: SnowTrackBuffer,
    origin: THREE.Vector3,
    rotation: THREE.Quaternion,
    contact: readonly number[],
    floor: Floor,
    width = 0.18,
  ) {
    this.across.set(width, 0, 0).applyQuaternion(rotation);
    for (let i = 0; i < 2; i++) {
      this.wheel
        .set(i ? contact[0] : -contact[0], contact[1], contact[2])
        .applyQuaternion(rotation)
        .add(origin);
      this.tyres[i].roll(buffer, this.wheel, this.across, floor);
    }
  }
}

class Footsteps {
  private readonly last = new THREE.Vector3();
  private remaining = 0;
  private side = 1;

  walk(
    buffer: SnowTrackBuffer,
    position: THREE.Vector3,
    yaw: number,
    stride: number,
    floor: Floor,
  ) {
    const distance = Math.hypot(
      position.x - this.last.x,
      position.z - this.last.z,
    );
    if (!Number.isFinite(distance) || !this.remaining || distance > 1.5) {
      this.remaining = stride * 0.25;
    } else {
      while (distance >= this.remaining) {
        // Distance along the actual path determines footfalls. Keep toes facing
        // the avatar's heading on a sidestep or when backing away.
        const center = new THREE.Vector3().lerpVectors(
          this.last,
          position,
          this.remaining / distance,
        );
        center.x += this.side * 0.11 * Math.cos(yaw);
        center.z -= this.side * 0.11 * Math.sin(yaw);
        const angle = yaw + this.side * 0.09;
        const along = new THREE.Vector3(
          Math.sin(angle),
          0,
          Math.cos(angle),
        ).multiplyScalar(0.19);
        const across = new THREE.Vector3(
          Math.cos(angle),
          0,
          -Math.sin(angle),
        ).multiplyScalar(0.112);
        const heel = section(center.clone().sub(along), across, floor);
        const toe = section(center.add(along), across, floor);
        if (heel && toe && Math.abs(toe.a.y - heel.a.y) < 0.18)
          buffer.stamp(heel, toe, 0, 1, this.side);
        this.side *= -1;
        this.remaining += stride / 2;
      }
      this.remaining -= distance;
    }
    this.last.copy(position);
  }
}

function streetFloor(
  e: CityEngine,
  id: string,
  layer: number | undefined,
  walk: boolean,
): Floor {
  const nav = e.navigation!;
  if (id === 'deck') return (x, z) => nav.reachableDeck(x, z);
  if (id !== 'ground' && id !== LIBRARY_WALK_ID) {
    return (x, z) =>
      e.data.travelSurfaces
        ?.lookup(x, z)
        .find(
          (hit: SurfaceHit) =>
            hit.surfaceId === id &&
            (layer === undefined || hit.layer === layer) &&
            hit.allowedModes.includes(walk ? 'walk' : 'drive'),
        )?.y;
  }
  return (x, z, expected) => {
    if (e.interiors?.height(x, z) !== undefined) return;
    if (walk) {
      if (id !== LIBRARY_WALK_ID && !nav.clearGround(x, z, 'walk', false, true))
        return;
      return nav.groundHeight(x, z);
    }
    const road = e.data.roadSurface?.sample(x, z, expected);
    if (road !== undefined) return road;
    // Ordinary cars can leave asphalt. Check the two wheels independently
    // against the land/water and obstacle rules used for the car centre.
    if (!nav.clearGround(x, z, 'drive', false, true)) return;
    return nav.groundSurface?.sample(x, z, expected) ?? e.elevation(x, z);
  };
}

/** One renderer shared by the streaming preview and full simulation. Switching
 * views breaks the live stroke, but leaves its old, world-space marks in place. */
export class SnowTracks {
  private readonly buffer: SnowTrackBuffer;
  private readonly origin = new THREE.Vector3();
  private readonly rotation = new THREE.Quaternion();
  private identity = '';
  private axle = new Axle();
  private feet = new Footsteps();
  private trafficTimer = 0;
  private nearby = new Map<string, Axle>();
  private disposed = false;
  private readonly page?: Document;
  private restart = false;
  private readonly interrupt = () => {
    this.restart = true;
  };

  constructor(private readonly engine: CityEngine) {
    this.buffer = new SnowTrackBuffer(engine.snowCover.night);
    engine.scene.add(this.mesh);
    // RAF normally stops while hidden. Listen at the source so even a
    // short gap with no intervening update breaks an in-progress stroke.
    this.page = engine.renderer?.domElement?.ownerDocument;
    this.page?.addEventListener('visibilitychange', this.interrupt);
    this.page?.defaultView?.addEventListener('pagehide', this.interrupt);
  }

  get mesh() {
    return this.buffer.mesh;
  }

  private follow(identity: string) {
    if (this.identity === identity) return;
    this.identity = identity;
    this.axle = new Axle();
    this.feet = new Footsteps();
  }

  private player(e: CityEngine) {
    const mode = e.settings.mode;
    const nav = e.navigation;
    if (!nav || e.busVisit?.aboard || e.skyTrainTravel?.active)
      return this.follow('');
    if (mode === 'tesla') {
      const tesla = e.tesla;
      const s = tesla?.state;
      if (
        !tesla?.active ||
        !s ||
        s.mode !== 'ground' ||
        s.contact?.kind !== 'ground' ||
        s.contact.normal[1] <= 0.92 ||
        s.attachment ||
        s.vortex ||
        s.groundDeparture
      )
        return this.follow('');
      const surface = tesla.world?.identity(s.contact);
      const rear = tesla.shape.groundSupport?.wheelContacts.find(
        (w) => w[2] < 0 && w[0] > 0,
      );
      if (!surface || !rear) return this.follow('');
      this.follow(`tesla:${surface.surfaceId}:${surface.layer}`);
      this.axle.roll(
        this.buffer,
        this.origin.fromArray(s.position),
        this.rotation.fromArray(s.quaternion),
        rear,
        streetFloor(e, surface.surfaceId, surface.layer, false),
      );
      return;
    }
    if (
      (mode !== 'walk' && mode !== 'drive') ||
      nav.mode !== mode ||
      nav.walkSeat ||
      nav.surface === 'water' ||
      (nav.surfaceId === LIBRARY_WALK_ID &&
        !libraryOpenPlaza(nav.position.x, nav.position.z))
    )
      return this.follow('');
    const walk = mode === 'walk';
    const id = nav.surfaceId ?? (nav.surface === 'bridge' ? 'deck' : 'ground');
    this.follow(
      `${walk ? 'walk' : nav.carModel}:${id}:${nav.surfaceLayer ?? 0}`,
    );
    const floor = streetFloor(e, id, nav.surfaceLayer, walk);
    if (walk) {
      const stride = nav.walker.group.userData.strideMetres;
      const metres =
        typeof stride === 'number'
          ? stride
          : ((nav.keys.has('shift') ? stride?.run : stride?.walk) ?? 1.35);
      this.feet.walk(
        this.buffer,
        nav.walker.group.position,
        nav.walker.group.rotation.y,
        THREE.MathUtils.clamp(metres, 0.8, 2),
        floor,
      );
    } else {
      this.origin.copy(nav.position);
      if (id === 'ground') this.origin.y -= 0.2;
      this.axle.roll(
        this.buffer,
        this.origin,
        nav.car.quaternion,
        [nav.carModel === 'classic' ? 1.02 : 0.94, 0, -1.4],
        floor,
      );
    }
  }

  // A few nearby traffic actors add life at street level. Use the same route
  // clock as updateTraffic and the actual service frames, never camera motion.
  private traffic(e: CityEngine, dt: number) {
    if (!e.traffic || !e.settings.traffic || e.compatibleGraphics) {
      this.nearby.clear();
      return;
    }
    this.trafficTimer -= dt;
    if (this.trafficTimer > 0) return;
    this.trafficTimer = 0.12;
    const camera = e.camera.position;
    if (camera.y - e.elevation(camera.x, camera.z) > 60) {
      this.nearby.clear();
      return;
    }
    const next = new Map<string, Axle>();
    const floor: Floor = (x, z, y) => e.data.roadSurface?.sample(x, z, y);
    const nearby = (x: number, z: number) =>
      (x - camera.x) ** 2 + (z - camera.z) ** 2 < 42 ** 2;
    const add = (
      id: string,
      x: number,
      z: number,
      yaw: number,
      bus: boolean,
    ) => {
      const axle = this.nearby.get(id) ?? new Axle();
      next.set(id, axle);
      this.rotation.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, yaw);
      this.origin.set(x, e.elevation(x, z) + 1.05, z);
      axle.roll(
        this.buffer,
        this.origin,
        this.rotation,
        bus ? [1.02, 0, -3.1] : [0.8, 0, -1.35],
        floor,
        bus ? 0.245 : 0.16,
      );
    };
    for (const bus of e.busWorldService?.frames ?? [])
      if (nearby(bus.x, bus.z)) add(bus.vehicleId, bus.x, bus.z, bus.yaw, true);
    const time = e.uniforms.time.value;
    const routes = e.traffic.routes;
    for (let i = 0; i < routes.length && next.size < 2; i++) {
      const { a, b, phase, speed, length } = routes[i];
      const t = (phase + (time * speed) / length) % 1;
      const x = THREE.MathUtils.lerp(a[0], b[0], t);
      const z = THREE.MathUtils.lerp(a[1], b[1], t);
      if (nearby(x, z))
        add('car:' + i, x, z, Math.atan2(b[0] - a[0], b[1] - a[1]), false);
    }
    this.nearby = next;
  }

  update(dt: number, enabled: boolean, actorWorld = this.engine) {
    if (this.disposed) return;
    const { snowfall, accumulation } = this.engine.season;
    if (!enabled || accumulation <= 0) {
      this.follow('');
      this.nearby.clear();
      this.buffer.clear();
      return;
    }
    if (!Number.isFinite(dt) || dt < 0) return;
    if (
      this.page?.hidden ||
      this.engine.pageSuspended ||
      this.engine.cabinDisplayActive
    ) {
      this.restart = true;
      return;
    }
    if (this.restart) {
      // The first returned frame's wall-clock delta includes the entire
      // suspension. Preserve prior prints and seed the new contact poses.
      this.restart = false;
      dt = 0;
      this.follow('');
      this.nearby.clear();
      this.trafficTimer = 0;
    }
    this.buffer.update(dt, snowfall, accumulation);
    // Controllers cap their simulation steps. A slow GPU or a scenery upload
    // can stretch one display frame well past the simulated movement interval.
    // Use the accepted distances above for normal cuts, including at low FPS.
    if (dt > 5) {
      this.follow('');
      this.nearby.clear();
    }
    this.player(actorWorld);
    this.traffic(actorWorld, dt);
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.page?.removeEventListener('visibilitychange', this.interrupt);
    this.page?.defaultView?.removeEventListener('pagehide', this.interrupt);
    this.nearby.clear();
    this.buffer.dispose();
  }
}
