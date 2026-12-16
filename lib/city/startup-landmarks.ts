import * as T from 'three';
import type { CityEngine } from './engine';
import { project } from './geo';
import { LandmarkGpuWarmup } from './gpu-landmark-warmup';
import { cityLandmark, findLandmark, LandmarkDetail } from './landmark-detail';
import { LandmarkLoadState } from './landmark-load-state';
import {
  assertResolvedPlan,
  type ResolvedGroundPlanBase,
} from './landmark-worker-protocol';
import {
  createLandmarkWorkerService,
  disposeDetachedLandmark,
} from './landmark-worker-service';
import { QUALITY } from './quality';

type Cell = { x: number; z: number };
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
};

// A second scene needs separate transforms, never a second copy of geometry,
// PBR materials or the Science World glow map. Avoid copying the original
// groups' metadata (night registries, collision rings and prepared objects).
function borrow(source: T.Object3D, lights: T.Points[]): T.Object3D {
  const view = source instanceof T.Group ? new T.Group() : source.clone(false);
  if (view instanceof T.Points) lights.push(view);
  if (source instanceof T.Group) {
    view.name = source.name;
    view.position.copy(source.position);
    view.quaternion.copy(source.quaternion);
    view.scale.copy(source.scale);
    view.visible = source.visible;
    view.renderOrder = source.renderOrder;
    view.layers.mask = source.layers.mask;
  }
  for (const child of source.children) view.add(borrow(child, lights));
  return view;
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
        score: Infinity,
        primary: false,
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

  show(scene: T.Scene, cells: readonly Cell[]) {
    this.cells = cells;
    if (cells.length) {
      if (!this.root.parent) scene.add(this.root);
      return;
    }
    this.root.removeFromParent();
    this.ready = true;
    for (const site of this.sites) this.hide(site);
  }

  private hide(site: Site) {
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

  update(camera: T.Camera) {
    if (!this.cells.length || !this.sites.length) return;
    const city = this.city;
    this.ready = true;
    camera.updateWorldMatrix(true, false);
    this.frustum.setFromProjectionMatrix(
      this.projection.multiplyMatrices(
        camera.projectionMatrix,
        camera.matrixWorldInverse,
      ),
    );
    const range = Math.max(
      600,
      QUALITY[city.settings.quality].landmarkDistance,
    );
    const visible = [];
    for (const site of this.sites) {
      const distance = site.bounds.distanceToPoint(camera.position);
      if (
        !city.settings.buildings ||
        !this.frustum.intersectsBox(site.bounds) ||
        (distance > range &&
          !this.cells.some((c) => intersects(site.bounds, c)))
      ) {
        this.hide(site);
        continue;
      }
      site.primary = intersects(site.bounds, this.cells[0]) || distance < 150;
      site.score = distance + (site.primary ? 0 : 10000);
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
    visible.sort((a, b) => a.score - b.score);
    for (const site of visible) {
      const { plan, medium } = site;
      let owner = findLandmark(city, plan.kind);
      if (!owner) {
        medium.start();
        if (medium.status === 'prepared' && city.landmarkWorker?.admitGroup()) {
          medium.commit();
          owner = findLandmark(city, plan.kind);
        }
      } else if (medium.status !== 'failed') {
        // The city factory may have won the race while the worker was busy.
        medium.cancel();
      }
      if (!owner) {
        if (site.primary) this.ready = false;
        if (medium.status === 'preparing') this.invalidate();
        continue;
      }
      owner.update(camera);
      if (site.primary && !owner.detailReady) this.ready = false;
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
        view.add(borrow(model, site.lights));
      }
      if (!site.view.parent) {
        this.root.add(site.view);
        this.mask[site.index] = 1;
        this.changed();
        const level = model === owner.ultra ? 'ultra' : 'medium';
        performance.mark('atlas.landmark-' + level + '.' + plan.kind);
      }
      for (const lamp of site.lights)
        lamp.visible = city.uniforms.night.value > 0.15;
    }
  }

  submitted() {
    if (this.cells.length) this.city.landmarkWarmup?.tick();
  }

  dispose() {
    this.root.removeFromParent();
    this.root.clear();
    for (const site of this.sites) {
      site.medium.dispose();
      const owner = findLandmark(this.city, site.plan.kind);
      if (owner && !this.city.landmarkDetails.includes(owner))
        owner.disposePending();
    }
    this.sites = [];
    this.mask.fill(0);
  }
}
