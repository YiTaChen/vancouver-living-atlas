import { LandmarkLoadState } from './landmark-load-state';
import {
  createLandmarkWorkerService,
  disposeDetachedLandmark,
} from './landmark-worker-service';
import type {
  LandmarkId,
  ResolvedGroundPlanBase,
} from './landmark-worker-protocol';
import { CIVIC_LANDMARK_SITES } from './civic-landmark-sites';
import { districtLighting } from './startup-street-lighting';
import * as THREE from 'three';
import { project } from './geo';
import { QUALITY } from './quality';
import type { CityEngine } from './engine';

// The worker may finish before, during or after landmarkSteps. Only the first
// owner registers materials, night points and water obstacles in the city.
const owners = new WeakMap<CityEngine, Map<LandmarkId, LandmarkDetail>>();
export function findLandmark(city: CityEngine, kind: LandmarkId) {
  return owners.get(city)?.get(kind);
}
export function cityLandmark(
  city: CityEngine,
  plan: ResolvedGroundPlanBase,
  create: () => THREE.Group,
) {
  const cached = findLandmark(city, plan.kind);
  if (cached) return cached;
  const detail = new LandmarkDetail(
    city,
    create,
    plan,
    plan.kind === 'central-library'
      ? CIVIC_LANDMARK_SITES['central-library'].detailDistance
      : Infinity,
  );
  if (!owners.has(city)) owners.set(city, new Map());
  owners.get(city)!.set(plan.kind, detail);
  return detail;
}

export class LandmarkDetail {
  medium: THREE.Group;
  ultra: THREE.Group | null = null;
  holder = new THREE.Group();
  bounds: THREE.Box3;
  loadState: LandmarkLoadState<THREE.Group>;
  private wanted = false;
  private priority = Infinity;
  constructor(
    private e: CityEngine,
    create: (detail: boolean) => THREE.Group,
    readonly groundPlan?: ResolvedGroundPlanBase,
    private maxDetailDistance = Infinity,
  ) {
    this.medium = create(false);
    const p = this.medium.userData.placement;
    const [x, z] = project([p.lon, p.lat]);
    this.holder.name = this.medium.name;
    this.holder.position.set(x, p.baseY ?? p.base ?? e.elevation(x, z), z);
    this.holder.rotation.y = p.yaw || 0;
    this.holder.add(this.medium);
    e.landmarks.add(this.holder);
    this.registerNight(this.medium);
    this.holder.updateMatrixWorld(true);
    this.bounds = new THREE.Box3().setFromObject(this.holder);
    for (const ring of this.medium.userData.solidFootprints || []) {
      const world = ring.map(([x, z]: number[]) => {
        const v = new THREE.Vector3(x, 0, z).applyMatrix4(
          this.holder.matrixWorld,
        );
        return [v.x, v.z];
      });
      (e.data.solidWaterFootprints ||= []).push([world]);
    }
    this.loadState = new LandmarkLoadState({
      load: () => {
        if (!this.groundPlan)
          throw new Error(
            'Resolved landmark ground plan unavailable; medium retained',
          );
        const client = (this.e.landmarkWorker ||=
          createLandmarkWorkerService());
        return client.request(
          this.groundPlan.kind,
          this.groundPlan,
          this.priority,
        );
      },
      prepare: (group, signal) => {
        this.prepareNightGeometry(group);
        // The warmup must compile the final night receiver shader. Cancelled
        // groups release their materials and the lighting owner drops them.
        this.e.prepareNightReceivers?.(group);
        if (this.e.prepareLandmark)
          return this.e.prepareLandmark(group, signal, this.holder);
        return this.e.landmarkWarmup?.prepare(group, signal, this.holder);
      },
      attach: (group) => {
        // Also covers groups prepared before the traffic/lighting owner existed.
        this.e.prepareNightReceivers?.(group);
        this.holder.add(group);
        this.registerNight(group);
        this.ultra = group;
        this.e.renderer.shadowMap.needsUpdate = true;
      },
      release: disposeDetachedLandmark,
      error: (message) => {
        (this.e.data.landmarkWorkerErrors ||= {})[this.holder.name] = message;
      },
    });
  }
  // Detached geometry only; cancellation can release it without stale engine registries.
  prepareNightGeometry(group: THREE.Group) {
    LandmarkDetail.prepareNightGeometry(this.e, group);
  }
  static prepareNightGeometry(city: CityEngine, group: THREE.Group) {
    if (group.userData.nightGeometryPrepared) return;
    group.userData.nightGeometryPrepared = true;
    // Snow belongs inside the temporary lighting hook: handoff removes that
    // hook and installs a single live field around the same outdoor surface.
    city.snowCover?.watch(group);
    const lighting = districtLighting(city);
    if (lighting && !city.traffic)
      group.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        const m = object.material;
        for (const material of Array.isArray(m) ? m : [m])
          if (material instanceof THREE.MeshStandardMaterial)
            lighting.wrapMaterial(material);
      });
    const points = group.userData.nightPoints as number[][] | undefined;
    if (points?.length) {
      const size = 32,
        rgba = new Uint8Array(size * size * 4);
      for (let y = 0; y < size; y++)
        for (let x = 0; x < size; x++) {
          const r = Math.hypot(x - 15.5, y - 15.5) / 15.5,
            i = (y * size + x) * 4;
          rgba[i] = rgba[i + 1] = rgba[i + 2] = 255;
          rgba[i + 3] = Math.round(Math.max(0, 1 - r) ** 2 * 255);
        }
      const glow = new THREE.DataTexture(rgba, size, size, THREE.RGBAFormat);
      glow.needsUpdate = true;
      const geometry = new THREE.BufferGeometry().setAttribute(
        'position',
        new THREE.Float32BufferAttribute(points.flat(), 3),
      );
      const lights = new THREE.Points(
        geometry,
        new THREE.PointsMaterial({
          color: new THREE.Color(0xa7dcff).multiplyScalar(2.4),
          size: 2.4,
          map: glow,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          toneMapped: false,
        }),
      );
      lights.name = 'Science World night light glow';
      lights.visible = city.uniforms.night.value > 0.15;
      group.add(lights);
      (group.userData.preparedNightObjects ||= []).push(lights);
    }
  }
  registerNight(group: THREE.Group) {
    if (group.userData.nightRegistered) return;
    this.prepareNightGeometry(group);
    group.userData.nightRegistered = true;
    for (const object of group.userData.preparedNightObjects || []) {
      object.visible = this.e.uniforms.night.value > 0.15;
      (this.e.data.nightObjects ||= []).push(object);
    }
    const list = group.userData.nightMaterials || [];
    for (const n of list)
      n.material.emissiveIntensity = this.e.uniforms.night.value * n.intensity;
    (this.e.data.nightMaterials ||= []).push(...list);
  }
  get detailReady() {
    return !this.wanted || this.loadState.status === 'ready';
  }
  update(
    camera: THREE.Camera = this.e.camera,
    inView = true,
    allowStart = true,
  ) {
    const range = Math.min(
      QUALITY[this.e.settings.quality].landmarkDistance,
      this.maxDetailDistance,
    );
    const distance = this.bounds.distanceToPoint(camera.position);
    this.priority = distance;
    const active =
      inView &&
      this.e.settings.buildings &&
      range > 0 &&
      distance < range * (this.wanted ? 1.12 : 1);
    this.wanted = active;
    const admitted = this.e.sceneryMotion?.allowNewDetails ?? true;
    if (active && admitted && allowStart) this.loadState.start();
    else if (
      !active &&
      ['loading', 'preparing', 'prepared'].includes(this.loadState.status)
    )
      this.loadState.cancel();
    if (
      active &&
      admitted &&
      this.loadState.status === 'prepared' &&
      this.e.landmarkWorker
    ) {
      const commit = () => {
        if (this.e.landmarkWorker?.admitGroup()) this.loadState.commit();
      };
      if (this.e.detailWorkBudget)
        this.e.detailWorkBudget.run(commit, { admission: true });
      else commit();
    }
    const showUltra =
      active && this.loadState.status === 'ready' && !!this.ultra;
    if (this.medium.visible === showUltra)
      this.e.renderer.shadowMap.needsUpdate = true;
    this.medium.visible = !showUltra;
    if (this.ultra) this.ultra.visible = showUltra;
  }
  /** Pending groups are outside the scene and require explicit release. */
  disposePending() {
    this.loadState.dispose();
  }
}
