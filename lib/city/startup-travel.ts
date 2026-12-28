import * as T from 'three';
import type { CityEngine } from './engine';
import { GroundSurfaceIndex } from './ground-surface';
import { StreamingStreetNavigation } from './navigation-ground';
import { MapPlacement } from './placement';
import { FlightController } from './flight-controller';
import { runSteps } from './startup-steps';
import { WaterWorld } from './water-world';
import { project, rings, unproject } from './geo';
import landmarkFootprints from './landmark-footprints.json';
import {
  streets,
  type Departure,
  type TripPhase,
} from './startup-destinations';
import type { StartupInputs } from './startup-inputs';
import type { StartupQueue } from './startup-queue';

type Inputs = Awaited<ReturnType<StartupInputs['prepare']>>;
type Point = [number, number];
type Gesture = { id: number; x: number; y: number; figure: boolean };
type PreviewMeshes = {
  land: T.Mesh;
  buildings: T.Group;
  landmarks: T.Group;
  sea: T.Mesh;
};

// The overview draws all landmarks in one batch. Give collision queries
// small spatial batches instead, so a harbour runway search does not scan
// every landmark in town hundreds of times.
function nearbyLandmarks(landmarks: T.Group) {
  const group = new T.Group(),
    cells = new Map<string, number[]>();
  for (const mesh of landmarks.children) {
    if (!(mesh instanceof T.Mesh)) continue;
    const p = mesh.geometry.attributes.position.array;
    for (let i = 0; i < p.length; i += 9) {
      const key = Math.floor(p[i] / 40) + ',' + Math.floor(p[i + 2] / 40);
      let cell = cells.get(key);
      if (!cell) cells.set(key, (cell = []));
      for (let k = 0; k < 9; k++) cell.push(p[i + k]);
    }
    for (const vertices of cells.values()) {
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
      group.add(new T.Mesh(g, mesh.material));
    }
    cells.clear();
  }
  return group;
}

/** One transient simulation per engine. It shares controls and geographic
 * coordinates, but its camera and actor resources belong to the overview.
 * The real controllers do the picking, steering and collision tests. */
export class StartupTravel {
  mode: Departure | null = null;
  phase: TripPhase = 'map';
  private inputs?: StartupInputs;
  private local?: CityEngine;
  private ready = false;
  failed = false;
  private sequence = 0;
  private drag?: Gesture;
  private pending?: { point: Point; camera: T.PerspectiveCamera } | 'suggested';
  private mapTarget = new T.Vector3();
  private last = 0;
  private firstFrame = false;
  private hint?: ReturnType<typeof setTimeout>;
  private lastArea = '';
  private held = new Set<string>();
  private startPosition?: T.Vector3;
  private moved = false;
  private nextSample = 0;
  private started = 0;
  private closed = false;
  private readonly canvas: HTMLCanvasElement;
  constructor(
    private city: CityEngine,
    private scene: T.Scene,
    private meshes: PreviewMeshes,
    private queue: StartupQueue,
    private invalidate: () => void,
    private district: (mode: string, x: number, z: number) => void,
  ) {
    this.canvas = city.renderer.domElement;
    window.addEventListener('pointerdown', this.down, true);
    window.addEventListener('pointermove', this.move, true);
    window.addEventListener('pointerup', this.up, true);
    window.addEventListener('pointercancel', this.cancelDrag, true);
    window.addEventListener('blur', this.cancelDrag);
  }
  get active() {
    return this.phase === 'moving';
  }
  get choosing() {
    return !!this.mode && !this.active;
  }
  get activeWorld() {
    return this.active ? this.local : undefined;
  }
  get camera() {
    return this.activeWorld?.camera;
  }
  get minimapTarget() {
    if (!this.active || !this.local) return;
    return this.local.flight?.state ?? this.local.navigation?.position;
  }
  get interacting() {
    const nav = this.local?.navigation,
      flight = this.local?.flight;
    return (
      this.active &&
      (performance.now() - this.started < 900 ||
        this.held.size > 0 ||
        !!nav?.keys.size ||
        !!flight?.keys.size)
    );
  }
  connect(inputs: StartupInputs) {
    this.inputs = inputs;
    if (this.mode) this.prepare(this.mode);
  }
  // Run in a quiet overview or at an idle geometry checkpoint. Do not create a queue
  // dependency on the flight packet, and never block an actual selection.
  warm(quiet: () => boolean = () => true) {
    // Once the permanent controller exists, speculative preview programs
    // could still be linking when the preview is disposed at handoff.
    // A real selection continues to prepare its own actors below.
    const available = () =>
      !this.mode && !this.local && !this.closed && !this.city.navigation;
    if (!this.inputs || !available()) return;
    void this.inputs
      .prepare(false, false, false)
      .then(async (data) => {
        if (!quiet() || !available() || !this.city.data.elevation) return;
        const waterWorld = await this.prepareWater(data);
        if (!quiet() || !available() || !waterWorld) return;
        const local = this.world(data, waterWorld);
        this.compileActor(local, 'drive');
        performance.mark('atlas.travel-warm');
      })
      .catch(() => {
        /* A direct selection retries the optional packet. */
      });
  }
  private compileActor(local: CityEngine, mode: Departure) {
    const nav = local.navigation!;
    const actor =
      mode === 'drive'
        ? nav.car
        : mode === 'boat'
          ? nav.boat.model
          : mode === 'walk'
            ? nav.walker.group
            : null;
    if (actor) local.renderer.compile(actor, local.camera, this.scene);
  }
  private status(phase: TripPhase) {
    if (this.phase === phase) return;
    this.phase = phase;
    if (!this.closed) this.city.onOpeningState(phase);
    this.invalidate();
  }
  select(mode: Departure | null, event?: PointerEvent) {
    this.cancel();
    this.failed = false;
    if (!mode) return;
    this.mode = mode;
    this.mapTarget.copy(this.city.controls.target);
    if (event)
      this.drag = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        figure: true,
      };
    this.status('aim');
    this.city.controls.autoRotate = false;
    performance.mark('atlas.arm.' + mode);
    if (this.inputs) this.prepare(mode);
  }
  private prepare(mode: Departure) {
    const seq = ++this.sequence;
    const flying = mode === 'helicopter' || mode === 'seaplane';
    void this.queue
      .prioritize(async (signal) => {
        try {
          const data = await this.inputs!.prepare(flying, mode === 'boat');
          if (this.closed || signal.aborted || seq !== this.sequence) return;
          if (
            !data.collision &&
            (!this.city.data.elevation || !this.city.data.buildings)
          )
            throw Error('No travel terrain');
          const waterWorld = await this.prepareWater(data);
          if (
            this.closed ||
            signal.aborted ||
            seq !== this.sequence ||
            !waterWorld
          )
            return;
          const local = this.world(data, waterWorld);
          this.syncCamera();
          if (flying) {
            if (!local.flight) {
              local.flight = new FlightController(local);
              local.flight.onChange = (s) => {
                if (this.ready && this.choosing && s.preview)
                  this.preview(s.preview.valid, [
                    local.flight!.placementPosition.x,
                    local.flight!.placementPosition.z,
                  ]);
              };
            }
            local.flight.placementKind = mode;
            local.flight.beginPlacement();
          } else if (this.pending !== 'suggested') local.placement!.begin(mode);
          if (this.pending !== 'suggested') this.compileActor(local, mode);
          this.ready = true;
          this.invalidate();
          performance.mark('atlas.armed.' + mode);
        } catch (error) {
          if (seq !== this.sequence || signal.aborted) return;
          this.failed = true;
          performance.mark('atlas.quick-fallback.' + mode);
          console.warn('Using full placement for this trip', error);
          this.status('aim');
        }
      })
      .then(() => {
        if (!this.ready || this.closed || seq !== this.sequence) return;
        const point = this.pending;
        this.pending = undefined;
        if (point === 'suggested') this.suggest();
        else if (point) {
          this.local!.camera.copy(point.camera, false);
          this.pick(point.point, true, false);
        }
      });
  }
  private waterTask?: Promise<WaterWorld | undefined>;
  private prepareWater({ water, collision }: Inputs) {
    return (this.waterTask ??= runSteps(
      WaterWorld.createSteps(
        water.land,
        water.regional,
        water.lakes,
        collision?.buildings ?? this.city.data.buildings,
        landmarkFootprints,
        water.extra,
      ),
      async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
        return !this.closed;
      },
    ));
  }
  private world(
    { water, roads, air, collision }: Inputs,
    waterWorld: WaterWorld,
  ) {
    if (!this.local) {
      const { city, meshes } = this;
      const local: CityEngine = Object.assign(
        Object.create(Object.getPrototypeOf(city)),
        {
          camera: new T.PerspectiveCamera().copy(city.camera, false),
          controls: city.controls,
          renderer: city.renderer,
          settings: { ...city.settings, mode: 'orbit', autoRotate: false },
          compatibleGraphics: true,
          scene: new T.Scene(),
          landPolys: water.land,
          landmarks: meshes.landmarks,
          buildings: meshes.buildings,
          landmarkDetails: [],
          water: meshes.sea,
          uniforms: city.uniforms,
          data: {
            buildings: collision?.buildings ?? city.data.buildings,
            elevation: collision?.elevation ?? city.data.elevation,
            waterPolys: water.lakes.map((s: { polygon: unknown }) => s.polygon),
            roads: { features: [] },
            roadGraph: { nodes: [], edges: [] },
            bridgeSurfaces: [],
          },
          onFlightMode: () => {},
          completeLocalMapTransition: () => {},
          onLocalOrbit: () => {
            if (this.active) this.city.prioritizeTrip(null);
          },
          leaveTravelAtLocation: () => this.city.prioritizeTrip(null),
        },
      );
      if (collision) performance.mark('atlas.travel-collision');
      Object.defineProperty(local, 'christmas', { get: () => city.christmas });
      local.waterWorld = waterWorld;
      // Lake hits use horizontal proxies solely for ray picking.
      local.data.waterMeshes = local.waterWorld.surfaces.flatMap((surface) => {
        if (!surface.polygon) return [];
        const shape = new T.Shape(
          surface.polygon[0].map((p) => new T.Vector2(p[0], -p[1])),
        );
        const mesh = new T.Mesh(
          new T.ShapeGeometry(shape)
            .rotateX(-Math.PI / 2)
            .translate(0, surface.level, 0),
          new T.MeshBasicMaterial({ side: T.DoubleSide }),
        );
        mesh.userData.waterId = surface.id;
        mesh.visible = false;
        local.scene.add(mesh);
        return [mesh];
      });
      // The shared sky and lights also illuminate preview actors. Attaching
      // fill lights here would brighten the whole coast after idle warmup.
      local.navigation = new StreamingStreetNavigation(local);
      this.scene.add(local.scene);
      this.local = local;
    }
    const local = this.local;
    if (roads && !local.data.roadGraph.nodes.length) {
      local.data.roadGraph = roads;
      local.data.bridgeSurfaces = roads.bridges;
      local.data.roads = { features: roads.suggestions };
      local.placement?.destroy();
      local.placement = null;
    }
    if (!local.placement) {
      local.placement = new MapPlacement(local);
      local.placement.groundMeshes = [this.meshes.land];
      local.placement.onCommit = () => this.beginMotion();
      local.placement.onPreview = (p) => {
        if (!this.ready || !this.choosing || !p) return;
        this.preview(p.result.valid, project(p.coordinate));
      };
    }
    if (air && !local.data.flightBuildingVolumes) {
      const polygons = local.data.buildings.features.flatMap(
        (f: Parameters<typeof rings>[0]) =>
          rings(f).map((r) => r.map((q) => q.slice(0, -1).map(project))),
      );
      local.data.flightBuildingVolumes = air.volumes.map(
        ([p, minY, maxY]: [number | number[][][], number, number]) => ({
          polygon: typeof p === 'number' ? polygons[p] : p,
          minY,
          maxY,
        }),
      );
      local.data.flightBridgeVolumes = air.bridges;
      const holder = nearbyLandmarks(this.meshes.landmarks);
      local.landmarkDetails = [
        { holder, medium: holder },
      ] as unknown as CityEngine['landmarkDetails'];
    }
    return local;
  }
  private groundVersion = 0;
  private ground: T.Mesh[] = [];
  // Include the forward and side cells at boundaries. Build into private
  // buffers in slices and swap only a complete index into the controller.
  surface(meshes: T.Mesh[] = []) {
    const local = this.local;
    const navigation = local?.navigation;
    if (
      !local ||
      !navigation ||
      (this.ground.length === meshes.length &&
        meshes.every((m, i) => m === this.ground[i]))
    )
      return;
    const version = ++this.groundVersion;
    this.ground = meshes;
    const publish = (index: GroundSurfaceIndex | null) => {
      navigation.groundSurface = index;
      local.data.roadSurface = index;
      if (local.placement)
        local.placement.groundMeshes = [this.meshes.land, ...meshes];
      if (index)
        performance.mark('atlas.travel-ground', {
          detail: { cells: meshes.length },
        });
    };
    if (!meshes.length) {
      publish(null);
      return;
    }
    const steps = GroundSurfaceIndex.createSteps(meshes);
    const advance = () => {
      if (this.closed || version !== this.groundVersion) {
        steps.return(undefined as never);
        return;
      }
      const start = performance.now();
      do {
        const next = steps.next();
        if (next.done) {
          publish(next.value);
          return;
        }
      } while (performance.now() - start < 4);
      setTimeout(advance, 0);
    };
    advance();
  }
  private preview(valid: boolean, point?: Point) {
    this.status(valid ? 'valid' : 'invalid');
    this.invalidate();
    if (!point || !valid) {
      clearTimeout(this.hint);
      this.lastArea = '';
      return;
    }
    const [x, z] = point;
    const key = Math.round(x / 600) + ',' + Math.round(z / 600);
    if (key === this.lastArea) return;
    this.lastArea = key;
    clearTimeout(this.hint);
    this.hint = setTimeout(() => {
      if (this.choosing && this.ready) this.district('cursor', x, z);
    }, 100);
  }
  private syncCamera() {
    const c = this.local?.camera;
    if (!c) return;
    if (!this.active) {
      c.copy(this.city.camera, false);
      c.updateMatrixWorld();
    } else if (c.aspect !== this.city.camera.aspect) {
      c.aspect = this.city.camera.aspect;
      c.updateProjectionMatrix();
    }
  }
  private down = (ev: PointerEvent) => {
    if (!ev.isPrimary) {
      this.drag = undefined;
      return;
    }
    if (
      !this.choosing ||
      this.ready ||
      ev.target !== this.canvas ||
      ev.button !== 0
    )
      return;
    this.drag = {
      id: ev.pointerId,
      x: ev.clientX,
      y: ev.clientY,
      figure: false,
    };
  };
  private move = (ev: PointerEvent) => {
    if (!this.choosing || !this.drag || this.drag.id !== ev.pointerId) return;
    if (!this.drag.figure) {
      if (Math.hypot(ev.clientX - this.drag.x, ev.clientY - this.drag.y) > 6)
        this.drag = undefined;
      return;
    }
    if (
      ev.target !== this.canvas &&
      this.ready &&
      document.elementFromPoint(ev.clientX, ev.clientY) === this.canvas &&
      this.local?.flight?.placing
    )
      this.local.flight.pick(ev.clientX, ev.clientY);
  };
  private up = (ev: PointerEvent) => {
    if (!this.choosing || this.drag?.id !== ev.pointerId) return;
    const drag = this.drag;
    this.drag = undefined;
    if (document.elementFromPoint(ev.clientX, ev.clientY) !== this.canvas)
      return;
    if (drag.figure && Math.hypot(ev.clientX - drag.x, ev.clientY - drag.y) < 6)
      return;
    const point: Point = [ev.clientX, ev.clientY];
    if (!this.ready) {
      // Preserve the ray even if the user moves the camera while waiting.
      this.pending = {
        point,
        camera: new T.PerspectiveCamera().copy(this.city.camera, false),
      };
      this.status('pending');
    } else this.pick(point, true);
  };
  private cancelDrag = () => {
    this.drag = undefined;
    this.held.clear();
  };
  private pick(point: Point, commit: boolean, sync = true) {
    const local = this.local!;
    if (sync) this.syncCamera();
    if (local.flight?.placing) local.flight.pick(...point, commit);
    else if (local.placement?.mode) {
      local.placement.pointer = point;
      local.placement.pick(true);
      if (commit && !local.placement.commit()) this.status('invalid');
    }
    this.invalidate();
  }
  suggest() {
    const mode = this.mode;
    if (!mode || this.active) return;
    performance.mark('atlas.suggest.' + mode);
    if (!this.ready) {
      this.pending = 'suggested';
      this.status('pending');
      return;
    }
    const local = this.local!;
    if (mode === 'seaplane' || mode === 'helicopter') local.flight!.quick(mode);
    else {
      if (local.placement?.mode) local.placement.finish();
      local.navigation!.setMode(mode, streets[mode]);
      if (local.navigation!.mode === mode) {
        local.settings.mode = mode;
        this.beginMotion();
      } else {
        local.placement?.begin(mode);
        this.status('invalid');
      }
    }
  }
  private beginMotion() {
    if (!this.mode || this.active) return;
    clearTimeout(this.hint);
    if (this.local?.flight?.attached) this.local.flight.finishApproach();
    this.status('moving');
    this.lastArea = '';
    this.started = this.last = performance.now();
    this.moved = false;
    this.firstFrame = true;
    this.canvas.focus({ preventScroll: true });
    performance.mark('atlas.control.' + this.mode);
  }
  control(key: string, down: boolean) {
    if (!this.active) return;
    if (down) this.held.add(key);
    else this.held.delete(key);
    if (this.local?.flight?.attached) this.local.flight.setButtonKey(key, down);
    else if (this.local?.navigation) {
      if (down) this.local.navigation.keys.add(key);
      else this.local.navigation.keys.delete(key);
    }
  }
  update() {
    const local = this.local;
    if (!local || !this.mode || !this.ready) return;
    this.syncCamera();
    if (!this.active && local.flight?.attached) this.beginMotion();
    const now = performance.now(),
      dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    if (local.flight?.placing || local.flight?.attached)
      local.flight.update(dt);
    else if (this.active) local.navigation!.update(dt);
    if (!this.active) return;
    const pos = local.flight?.state ?? local.navigation!.position;
    const { x, y, z } = pos;
    if (this.firstFrame) this.startPosition = new T.Vector3(x, y, z);
    else if (
      !this.moved &&
      this.startPosition &&
      Math.hypot(
        x - this.startPosition.x,
        y - this.startPosition.y,
        z - this.startPosition.z,
      ) > 0.25
    ) {
      this.moved = true;
      performance.mark('atlas.moved.' + this.mode);
    }
    const key = Math.round(x / 600) + ',' + Math.round(z / 600);
    if (key !== this.lastArea) {
      this.lastArea = key;
      this.district(this.mode, x, z);
    }
    if (now > this.nextSample || this.firstFrame) {
      this.nextSample = now + 100;
      const [lon, lat] = unproject(x, z);
      this.canvas.dataset.tripPosition = [
        lat.toFixed(6),
        lon.toFixed(6),
        y.toFixed(2),
      ].join(',');
      this.canvas.dataset.tripPower = String(local.flight?.state?.power ?? 0);
    }
    this.invalidate();
  }
  submitted() {
    if (!this.firstFrame) return;
    this.firstFrame = false;
    performance.mark('atlas.playable.' + this.mode);
  }
  handoff() {
    const local = this.local,
      city = this.city;
    if (!city.navigation || !city.flight) return false;
    if (
      this.failed &&
      this.pending &&
      this.pending !== 'suggested' &&
      this.mode &&
      city.placement
    ) {
      const previous = new T.PerspectiveCamera().copy(city.camera, false);
      const { point, camera } = this.pending;
      const mode = this.mode;
      const flying = mode === 'seaplane' || mode === 'helicopter';
      if (flying) city.flight.beginPlacement();
      else city.placement.begin(mode);
      city.camera.copy(camera, false);
      city.camera.updateMatrixWorld();
      if (flying) {
        city.flight.placementKind = mode;
        try {
          city.flight.pick(...point, true);
        } finally {
          city.flight.placementKind = undefined;
        }
        if (city.flight.attached) return true;
        city.flight.cancelPlacement();
      } else {
        city.placement.pointer = point;
        city.placement.pick(true);
        if (city.placement.commit()) return true;
        city.placement.cancel();
      }
      city.camera.copy(previous, false);
      return false;
    }
    if (!this.active || !local) return false;
    const flight = local.flight,
      nav = local.navigation!;
    city.camera.copy(local.camera, false);
    if (flight?.state && flight.attached) {
      const state = flight.state;
      city.flight.start(state.kind, state.x, state.y, state.z, state.yaw);
      Object.assign(city.flight.state!, state);
      city.flight.finishApproach();
      city.flight.distance = flight.distance;
      city.flight.renderedDistance = flight.renderedDistance;
      city.flight.lookYaw = flight.lookYaw;
      city.flight.lookPitch = flight.lookPitch;
      for (const k of flight.keys) city.flight.keys.add(k);
      city.settings.mode = 'flight';
    } else {
      const saved = nav.snapshotTravel();
      if (!saved || !city.navigation.restoreFromMap(saved)) return false;
      if (saved.mode === 'boat')
        Object.assign(city.navigation.boat.state, nav.boat.state);
      else city.navigation.rehomeStreetSurface(saved.mode);
      city.navigation.speed = nav.speed;
      for (const key of nav.keys) city.navigation.keys.add(key);
      city.settings.mode = saved.mode;
    }
    city.settings.autoRotate = false;
    performance.mark('atlas.handoff.' + this.mode);
    return true;
  }
  cancel() {
    this.sequence++;
    clearTimeout(this.hint);
    this.pending = undefined;
    this.drag = undefined;
    this.lastArea = '';
    this.ready = false;
    this.firstFrame = false;
    this.held.clear();
    const local = this.local;
    if (local && this.mode) {
      local.placement?.cancel();
      local.flight?.clear();
      local.navigation?.setMode('orbit');
      if (this.active) this.city.controls.target.copy(this.mapTarget);
      this.city.controls.enabled = true;
      this.city.controls.update();
    }
    this.mode = null;
    this.status('map');
    delete this.canvas.dataset.tripPosition;
    delete this.canvas.dataset.tripPower;
  }
  dispose() {
    this.closed = true;
    this.sequence++;
    clearTimeout(this.hint);
    window.removeEventListener('pointerdown', this.down, true);
    window.removeEventListener('pointermove', this.move, true);
    window.removeEventListener('pointerup', this.up, true);
    window.removeEventListener('pointercancel', this.cancelDrag, true);
    window.removeEventListener('blur', this.cancelDrag);
    delete this.canvas.dataset.tripPosition;
    delete this.canvas.dataset.tripPower;
    const local = this.local;
    if (!local) return;
    for (const d of local.landmarkDetails)
      d.holder.traverse((m) => {
        if (m instanceof T.Mesh) m.geometry.dispose();
      });
    local.placement?.destroy();
    local.navigation?.destroy();
    local.flight?.destroy();
    // Physical materials and text resources are unique to the opening actors.
    const materials = new Set<T.Material>(),
      textures = new Set<T.Texture>();
    local.scene.traverse((m) => {
      if (!(m instanceof T.Mesh)) return;
      m.geometry.dispose();
      for (const material of Array.isArray(m.material)
        ? m.material
        : [m.material]) {
        materials.add(material);
        for (const v of Object.values(material))
          if (v instanceof T.Texture) textures.add(v);
      }
    });
    materials.forEach((m) => m.dispose());
    textures.forEach((t) => t.dispose());
    local.scene.removeFromParent();
    if (this.city.openingHandoff) this.city.controls.enabled = false;
  }
}
