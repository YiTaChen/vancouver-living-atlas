import * as T from 'three';
import type { CityEngine } from './engine';
import { project } from './geo';
import { screenShare } from './startup-focus';
import {
  interiorVisibility,
  type InteriorFootprint,
} from './interior-visibility';
import { LandmarkGpuWarmup } from './gpu-landmark-warmup';
import { cityLandmark, findLandmark, LandmarkDetail } from './landmark-detail';
import { LandmarkLoadState } from './landmark-load-state';
import { districtLighting } from './startup-street-lighting';
import {
  assertResolvedPlan,
  type ResolvedGroundPlanBase,
} from './landmark-worker-protocol';
import {
  createLandmarkWorkerService,
  disposeDetachedLandmark,
} from './landmark-worker-service';

type Cell = { x: number; z: number };
export type LandmarkInterior = InteriorFootprint & {
  id: 'science' | 'canada';
};
type Site = {
  plan: ResolvedGroundPlanBase;
  bounds: T.Box3;
  index: number;
  score: number;
  primary: boolean;
  medium: LandmarkLoadState<T.Group>;
  model?: T.Group;
  view?: T.Group;
  lights: T.Points[];
  receivers: Map<T.MeshStandardMaterial, T.MeshStandardMaterial>;
  plane?: T.Plane;
  hall?: { site: LandmarkInterior; group: T.Group; owner: T.Group };
};

// Match PublicInteriors for both LODs. Its installation pass can run while
// the overview is active, so use the city's plane as soon as it exists.
function bindPlane(root: T.Group, plane: T.Plane) {
  root.traverse((o) => {
    if (!(o instanceof T.Mesh)) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (m.clippingPlanes?.[0] === plane) continue;
      m.side = T.DoubleSide;
      m.clippingPlanes = [plane];
      m.clipShadows = true;
      m.needsUpdate = true;
    }
  });
}

// Retain the city's geometry, textures and glow map. City navigation adds
// cutaway shaders to its receivers during startup. Keep those changes out
// of the preview so a draw cannot block on a partially linked city shader.
function borrow(
  source: T.Object3D,
  site: Site,
  lighting: ReturnType<typeof districtLighting>,
): T.Object3D {
  const view = source instanceof T.Group ? new T.Group() : source.clone(false);
  if (view instanceof T.Points) site.lights.push(view);
  if (lighting && view instanceof T.Mesh) {
    const material = (source: T.Material) => {
      if (!(source instanceof T.MeshStandardMaterial)) return source;
      const cached = site.receivers.get(source);
      if (cached) return cached;
      const copy = lighting.previewReceiver(source);
      if (!copy) return source;
      site.receivers.set(source, copy);
      return copy;
    };
    view.material = Array.isArray(view.material)
      ? view.material.map(material)
      : material(view.material);
  }
  if (source instanceof T.Group) {
    view.name = source.name;
    view.position.copy(source.position);
    view.quaternion.copy(source.quaternion);
    view.scale.copy(source.scale);
    view.visible = source.visible;
    view.renderOrder = source.renderOrder;
    view.layers.mask = source.layers.mask;
  }
  for (const child of source.children) view.add(borrow(child, site, lighting));
  return view;
}

function releaseReceivers(site: Site) {
  for (const copy of site.receivers.values()) copy.dispose();
  site.receivers.clear();
}

function intersects({ min, max }: T.Box3, cell: Cell) {
  return (
    max.x >= cell.x - 300 &&
    min.x < cell.x + 300 &&
    max.z >= cell.z - 300 &&
    min.z < cell.z + 300
  );
}

export class StartupLandmarks {
  readonly mask = new Float32Array(8);
  ready = true;
  allReady = true;
  private root = new T.Group();
  private sites: Site[] = [];
  private cells: readonly Cell[] = [];
  private frustum = new T.Frustum();
  private projection = new T.Matrix4();

  constructor(
    private city: CityEngine,
    private invalidate: () => void,
  ) {}

  configure(entries: unknown) {
    if (entries === undefined) return;
    if (!Array.isArray(entries) || entries.length > this.mask.length)
      throw Error('Invalid regional landmark index');
    const kinds = new Set<string>();
    this.sites = entries.map(({ plan, min, max }, index) => {
      assertResolvedPlan(plan, plan?.kind);
      if (
        kinds.has(plan.kind) ||
        ![min, max].every(
          (p) => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite),
        )
      )
        throw Error('Invalid regional landmark');
      kinds.add(plan.kind);
      const bounds = new T.Box3(
        new T.Vector3().fromArray(min),
        new T.Vector3().fromArray(max),
      );
      if (bounds.isEmpty()) throw Error('Empty landmark bounds');
      const city = this.city;
      const site: Site = {
        plan,
        bounds,
        index,
        lights: [],
        receivers: new Map(),
        score: Infinity,
        primary: false,
        plane:
          plan.kind === 'science' || plan.kind === 'canada'
            ? new T.Plane(new T.Vector3(0, -1, 0), 1e7)
            : undefined,
        medium: new LandmarkLoadState<T.Group>({
          load: () => {
            const client = (city.landmarkWorker ??=
              createLandmarkWorkerService());
            return client.request(plan.kind, plan, site.score, false);
          },
          prepare: (group, signal) => {
            const { lon, lat, yaw, baseY } = plan.placement;
            const [x, z] = project([lon, lat]);
            const holder = new T.Group();
            holder.position.set(x, baseY, z);
            holder.rotation.y = yaw;
            LandmarkDetail.prepareNightGeometry(city, group);
            city.prepareNightReceivers?.(group);
            if (site.plane) {
              city.renderer.localClippingEnabled = true;
              bindPlane(group, site.plane);
            }
            return city.landmarkWarmup?.prepare(group, signal, holder);
          },
          attach: (group) => {
            cityLandmark(city, plan, () => group);
          },
          release: disposeDetachedLandmark,
          error: () => performance.mark('atlas.landmark-fallback.' + plan.kind),
        }),
      };
      return site;
    });
  }

  // Keep the complete room with the native shell even when its source
  // district leaves the visible set. Eviction closes the shell immediately.
  installInterior(site: LandmarkInterior, group: T.Group, owner: T.Group) {
    const entry = this.sites.find((s) => s.plan.kind === site.id);
    if (!entry?.plane) throw Error('Unregistered public interior');
    if (entry.hall) this.releaseInterior(entry.hall.owner);
    entry.hall = { site, group, owner };
    group.visible = false;
    bindPlane(group, entry.plane);
    this.root.add(group);
  }

  releaseInterior(owner: T.Group) {
    for (const entry of this.sites) {
      if (entry.hall?.owner !== owner) continue;
      const { group } = entry.hall;
      entry.hall = undefined;
      group.removeFromParent();
      for (const child of group.children)
        if (child instanceof T.Mesh) child.geometry.dispose();
      if (entry.plane) entry.plane.constant = 1e7;
      this.changed();
    }
  }

  private updateInterior(entry: Site, camera: T.Camera) {
    if (!entry.plane) return;
    const { city } = this;
    city.renderer.localClippingEnabled = true;
    const shared = city.interiors?.sites?.find(
      (s) => s.id === entry.plan.kind,
    )?.plane;
    if (shared && entry.plane !== shared) {
      entry.plane = shared;
      if (entry.view) bindPlane(entry.view, shared);
      if (entry.hall) bindPlane(entry.hall.group, shared);
    }
    if (!entry.hall) {
      entry.plane.constant = 1e7;
      return;
    }
    const { site, group } = entry.hall;
    const enabled =
      city.data.interiorCutaway ?? city.interiors?.cutawayEnabled ?? true;
    const view = interiorVisibility(
      site,
      camera.position,
      enabled && camera === city.camera && city.settings.mode === 'orbit',
    );
    if (group.visible !== view.near || entry.plane.constant !== view.plane)
      this.changed();
    group.visible = view.near;
    entry.plane.constant = view.plane;
  }

  show(scene: T.Scene, cells: readonly Cell[]) {
    this.cells = cells;
    if (cells.length) {
      if (!this.root.parent) scene.add(this.root);
      return;
    }
    this.root.removeFromParent();
    this.ready = this.allReady = true;
    for (const site of this.sites) this.hide(site);
  }

  private hide(site: Site) {
    if (site.hall) site.hall.group.visible = false;
    if (site.plane) site.plane.constant = 1e7;
    const owner = findLandmark(this.city, site.plan.kind);
    // The final engine takes over pending Ultra jobs as well as committed ones.
    if (!this.city.prepareLandmark) owner?.update(this.city.camera, false);
    if (site.medium.status !== 'failed') site.medium.cancel();
    if (this.mask[site.index]) {
      site.view?.removeFromParent();
      this.mask[site.index] = 0;
      this.changed();
    }
  }

  private changed() {
    this.city.renderer.shadowMap.needsUpdate = true;
    this.invalidate();
  }

  update(camera: T.Camera, allowNeighbours = true) {
    this.ready = this.allReady = true;
    if (!this.cells.length || !this.sites.length) return;
    const city = this.city;
    camera.updateWorldMatrix(true, false);
    this.frustum.setFromProjectionMatrix(
      this.projection.multiplyMatrices(
        camera.projectionMatrix,
        camera.matrixWorldInverse,
      ),
    );
    const visible = [];
    for (const site of this.sites) {
      // A visible model can extend over water or beyond the street cache.
      // The city's distance limit controls Ultra, never the native exterior.
      if (
        !city.settings.buildings ||
        !this.frustum.intersectsBox(site.bounds)
      ) {
        this.hide(site);
        continue;
      }
      const distance = site.bounds.distanceToPoint(camera.position);
      site.primary = intersects(site.bounds, this.cells[0]) || distance < 150;
      // A large facade across the cell boundary can dominate the view.
      // Measure the clipped projection, including only the visible portion.
      const share = screenShare(site.bounds, this.projection);
      site.score =
        (site.primary ? 0 : 10000) + distance / (1 + 8 * Math.sqrt(share));
      visible.push(site);
    }
    if (!visible.length) return;
    // The same queue survives handoff. Only one mesh is warmed per submitted
    // frame and only one complete model can commit in each camera update.
    city.landmarkWarmup ??= new LandmarkGpuWarmup({
      renderer: city.renderer,
      scene: city.scene,
      camera: city.camera,
      colorTarget: () => city.composer?.readBuffer ?? null,
      unavailable: () => city.disposed || city.contextLost,
    });
    city.landmarkWorker?.beginFrame();
    visible.sort(
      (a, b) => Number(b.primary) - Number(a.primary) || a.score - b.score,
    );
    let expand = allowNeighbours;
    for (const site of visible) {
      const { plan, medium } = site;
      const start = site.primary || expand;
      let owner = findLandmark(city, plan.kind);
      if (!owner) {
        if (start) medium.start();
        if (medium.status === 'prepared' && city.landmarkWorker?.admitGroup()) {
          medium.commit();
          owner = findLandmark(city, plan.kind);
        }
      } else if (medium.status !== 'failed') {
        // The city factory may have won the race while the worker was busy.
        medium.cancel();
      }
      // Suppressing new work must not downgrade a resident model when a
      // neighbouring district is selected or its terrain is still in flight.
      owner?.update(camera, true, start);
      if (!owner?.detailReady) {
        this.allReady = false;
        const status = owner?.loadState.status ?? medium.status;
        if (site.primary) this.ready = false;
        // Keep the worker free for primary upgrades. Afterwards start at
        // most one new neighbour while the previous model warms on the GPU.
        if (status !== 'failed' && (site.primary || status === 'loading'))
          expand = false;
      }
      if (!owner) {
        if (medium.status === 'preparing') this.invalidate();
        continue;
      }
      if (owner.loadState.status === 'preparing') this.invalidate();
      const model = owner.ultra?.visible ? owner.ultra : owner.medium;
      if (model !== site.model || !site.view) {
        site.view?.removeFromParent();
        site.model = model;
        site.lights = [];
        const view = (site.view = new T.Group());
        view.name = owner.holder.name;
        view.position.copy(owner.holder.position);
        view.quaternion.copy(owner.holder.quaternion);
        releaseReceivers(site);
        view.add(borrow(model, site, districtLighting(city)));
        if (site.plane) bindPlane(view, site.plane);
      }
      this.updateInterior(site, camera);
      if (!site.view.parent) {
        this.root.add(site.view);
        this.mask[site.index] = 1;
        this.changed();
        const level = model === owner.ultra ? 'ultra' : 'medium';
        performance.mark('atlas.landmark-' + level + '.' + plan.kind);
      }
      for (const lamp of site.lights)
        lamp.visible = city.uniforms.night.value > 0.15;
      for (const [source, copy] of site.receivers)
        copy.emissiveIntensity = source.emissiveIntensity;
    }
  }

  submitted() {
    if (this.cells.length) this.city.landmarkWarmup?.tick();
  }

  dispose() {
    this.root.removeFromParent();
    this.root.clear();
    for (const site of this.sites) {
      if (site.hall) this.releaseInterior(site.hall.owner);
      releaseReceivers(site);
      site.medium.dispose();
      const owner = findLandmark(this.city, site.plan.kind);
      if (owner && !this.city.landmarkDetails.includes(owner))
        owner.disposePending();
    }
    this.sites = [];
    this.mask.fill(0);
  }
}
