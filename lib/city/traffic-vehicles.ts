import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { hash } from './geo';
import {
  buildCloseCar,
  closeGeometry,
  type CloseCar,
} from './assets/street-close';
import { applyStreetFinish, buildStreetBody } from './assets/street-car';
import {
  STREET_FLEET,
  streetLights,
  type StreetLights,
  type StreetCarId,
  type StreetCarSpec,
} from './street-car-specs';

export interface StreetTrafficCar {
  index: number;
  id: StreetCarId;
  paint: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
}
type StreetActor = { spec: StreetCarSpec; paint: number; lights: StreetLights };
const civilian = STREET_FLEET.filter((spec) => spec.id !== 'patrol');
const fixtures = new Map<StreetCarId, StreetLights>(
  civilian.map((spec) => [spec.id, streetLights(spec)]),
);
function actorFor(index: number): StreetActor {
  // Each block gets every style, independent of camera moves and LOD changes.
  const cycle = Math.floor(index / civilian.length);
  const spec =
    civilian[
      (index * 7 + Math.floor(hash(cycle + 317) * civilian.length)) %
        civilian.length
    ];
  const factory =
    spec.id === 'taxi' || spec.id === 'rally' || hash(index + 621) < 0.6;
  return {
    spec,
    paint: factory
      ? spec.paint
      : palette[Math.floor(hash(index) * palette.length)],
    lights: fixtures.get(spec.id)!,
  };
}

import { installVehicleSurface } from './assets/vehicle-surface';

export interface TrafficRoute {
  a: number[];
  b: number[];
  length: number;
  speed: number;
  phase: number;
  odometer?: number;
}
/** Invoked with the exact renderer pose. Copy the matrix before retaining it:
 * one mutable Object3D is reused for all route actors. */
export type TrafficVehiclePoseVisitor = (
  model: 'sedan' | 'suv' | StreetLights,
  matrix: THREE.Matrix4,
  routeIndex: number,
) => void;

const CLOSE_CARS = 3;
const CLOSE_MODELS = 6;
const CLOSE_DISTANCE = 14;
const roles = ['paint', 'glass', 'rubber'] as const;
type Role = (typeof roles)[number];
const palette = [0xdeddd4, 0x424e58, 0x83877d, 0x983f34, 0xcfb476, 0x314a57];
export const TRAFFIC_VEHICLE_ASSETS = [
  {
    model: 'sedan',
    lod: 0,
    hash: 'f15f54aa806023c354d02c7509e31029ae9a0991984d078bb562f55fd57f8eb8',
    bytes: 136820,
  },
  {
    model: 'sedan',
    lod: 1,
    hash: '66bc16c5b5094a4e08430f759d536a2858f172b130311f15300b13c3aa813822',
    bytes: 70956,
  },
  {
    model: 'sedan',
    lod: 2,
    hash: '6f92637cb715ee705cc38c27088020772c110985cb632efd51de2a68bf25a2d8',
    bytes: 18484,
  },
  {
    model: 'suv',
    lod: 0,
    hash: '013df7a8b6c1d0bb45a6dbe027035beee12356c1c2c1911a097fd36c5283c126',
    bytes: 137192,
  },
  {
    model: 'suv',
    lod: 1,
    hash: '1a2a3f9805144a7183b20aeef3702d93065fa934831cdfa78937c331287e155f',
    bytes: 71324,
  },
  {
    model: 'suv',
    lod: 2,
    hash: '0678933975fadd122fa56e6c5e96b655cb7eb3944b3a187cd9cf9b9934d89f09',
    bytes: 18468,
  },
] as const;
export function trafficVehicleUrl(
  asset: (typeof TRAFFIC_VEHICLE_ASSETS)[number],
) {
  return `/models/blender/traffic-cars/traffic-${asset.model}.lod${asset.lod}.glb?v=${asset.hash.slice(0, 12)}`;
}

/** Only three materials per engine. Wheel vertices retain their source anchors;
 * GPU rotation avoids four extra wheel draws for every model and LOD. */
function vehicleMaterial(role: Role) {
  const material = new THREE.MeshStandardMaterial({
    color: role === 'rubber' ? new THREE.Color(0.023, 0.028, 0.031) : 0xffffff,
    metalness: role === 'paint' ? 0.38 : role === 'glass' ? 0.08 : 0.02,
    roughness: role === 'paint' ? 0.3 : role === 'glass' ? 0.32 : 0.79,
    vertexColors: true,
  });
  material.name = `Traffic shared ${role}`;
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec4 trafficWheel;
attribute float trafficTravel;
vec3 rotateTrafficWheel(vec3 p) {
  float a = trafficTravel / trafficWheel.w;
  float c = cos(a), s = sin(a);
  return vec3(p.x, c * p.y - s * p.z, s * p.y + c * p.z);
}`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
if (trafficWheel.w > 0.0) {
  objectNormal = rotateTrafficWheel(objectNormal);
  #ifdef USE_TANGENT
    objectTangent = rotateTrafficWheel(objectTangent);
  #endif
}`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
if (trafficWheel.w > 0.0) {
  transformed = trafficWheel.xyz + rotateTrafficWheel(transformed - trafficWheel.xyz);
}`,
      );
  };
  material.customProgramCacheKey = () => 'traffic-source-wheel-v1';
  installVehicleSurface(
    material,
    role === 'paint' ? 'paint' : role === 'glass' ? 'glazing' : 'rubber',
  );
  return material;
}

/** The consumer owns each load, including malformed and late-arriving payloads. */
function disposeSource(scene: THREE.Object3D) {
  const geometries = new Set<THREE.BufferGeometry>(),
    materials = new Set<THREE.Material>(),
    textures = new Set<THREE.Texture>(),
    images = new Set<{ close?: () => void }>();
  scene.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    geometries.add(node.geometry);
    for (const material of Array.isArray(node.material)
      ? node.material
      : [node.material]) {
      materials.add(material);
      for (const value of Object.values(material))
        if (value instanceof THREE.Texture) {
          textures.add(value);
          if (value.image) images.add(value.image);
        }
    }
  });
  geometries.forEach((geometry) => geometry.dispose());
  materials.forEach((material) => material.dispose());
  textures.forEach((texture) => texture.dispose());
  images.forEach((bitmap) => bitmap.close?.());
}

/** Flatten source transforms, retain COLOR_0 and independent wheel pivots, and
 * merge only equivalent semantic materials. No silhouette simplification. */
export function trafficRoleGeometry(scene: THREE.Object3D) {
  const pieces: Record<Role, THREE.BufferGeometry[]> = {
      paint: [],
      glass: [],
      rubber: [],
    },
    merged = {} as Record<Role, THREE.BufferGeometry>;
  scene.updateMatrixWorld(true);
  try {
    scene.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return;
      const material = node.material;
      if (Array.isArray(material) || !roles.includes(material.name as Role))
        throw new Error('Traffic asset has an unknown material role');
      if (
        Object.values(material).some((value) => value instanceof THREE.Texture)
      )
        throw new Error('Traffic assets must remain texture-free');
      const role = material.name as Role,
        original = node.geometry,
        geometry = original.index ? original.toNonIndexed() : original.clone();
      pieces[role].push(geometry);
      geometry.applyMatrix4(node.matrixWorld);
      // These surfaces have no textures. Retain normals and linear RGBA colors
      // explicitly; normalize unused attributes before merging source primitives.
      for (const key of Object.keys(geometry.attributes))
        if (!['position', 'normal', 'color'].includes(key))
          geometry.deleteAttribute(key);
      const count = geometry.getAttribute('position').count,
        color = geometry.getAttribute('color'),
        rgba = new Float32Array(count * 4).fill(1);
      if (color)
        for (let i = 0; i < count; i++) {
          rgba[i * 4] = color.getX(i);
          rgba[i * 4 + 1] = color.getY(i);
          rgba[i * 4 + 2] = color.getZ(i);
          rgba[i * 4 + 3] = color.itemSize === 4 ? color.getW(i) : 1;
        }
      geometry.setAttribute('color', new THREE.BufferAttribute(rgba, 4));
      if (!geometry.getAttribute('normal')) geometry.computeVertexNormals();
      let wheel: THREE.Object3D | null = node;
      while (
        wheel &&
        wheel !== scene &&
        wheel.userData.semantic_role !== 'wheel-assembly'
      )
        wheel = wheel.parent;
      const anchors = new Float32Array(count * 4);
      if (wheel?.userData.semantic_role === 'wheel-assembly') {
        const center = new THREE.Vector3().setFromMatrixPosition(
            wheel.matrixWorld,
          ),
          radius = Number(wheel.userData.wheel_radius_m);
        if (!(radius > 0 && radius < 1))
          throw new Error('Invalid traffic wheel radius');
        for (let i = 0; i < count; i++) {
          anchors[i * 4] = center.x;
          anchors[i * 4 + 1] = center.y;
          anchors[i * 4 + 2] = center.z;
          anchors[i * 4 + 3] = radius;
        }
      }
      geometry.setAttribute(
        'trafficWheel',
        new THREE.BufferAttribute(anchors, 4),
      );
      geometry.clearGroups();
    });
    for (const role of roles) {
      if (!pieces[role].length)
        throw new Error(`Missing traffic ${role} geometry`);
      const geometry = mergeGeometries(pieces[role]);
      if (!geometry) throw new Error(`Could not batch traffic ${role}`);
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
      merged[role] = geometry;
    }
    return merged;
  } catch (error) {
    Object.values(merged).forEach((geometry) => geometry.dispose());
    throw error;
  } finally {
    Object.values(pieces)
      .flat()
      .forEach((geometry) => geometry.dispose());
  }
}

type Batch = {
  model: string;
  lod: number;
  meshes: THREE.InstancedMesh[];
  triangles: number;
};
type Loader = (url: string) => Promise<Pick<GLTF, 'scene'>>;
export class TrafficVehicleAssets {
  readonly group = new THREE.Group();
  readonly ready: Promise<void>;
  readonly stats = {
    status: 'loading',
    enabled: true,
    actors: 0,
    lodCounts: [0, 0, 0],
    triangles: 0,
    drawCalls: 0,
    renderedActors: 0,
    closeActors: 0,
    closeModels: 0,
    culledActors: 0,
    poseCacheBytes: 0,
    textures: 0,
    assetBytes: TRAFFIC_VEHICLE_ASSETS.reduce(
      (sum, asset) => sum + asset.bytes,
      0,
    ),
  };
  private disposed = false;
  private batches: Batch[] = [];
  private materials = roles.map(vehicleMaterial);
  private readonly models: ('sedan' | 'suv')[];
  private readonly streetActors: StreetActor[];
  private readonly actorBatches: Batch[][] = [];
  private readonly closeBatches = new Map<StreetCarId, Batch>();
  private readonly closest = new Int32Array(CLOSE_CARS);
  private readonly closeDistances = new Float64Array(CLOSE_CARS);
  private closeWorker: Worker | null | undefined;
  private pendingClose: StreetCarId | null = null;
  private fleetMaterial?: THREE.Material;
  private readonly taken = new Set<number>();
  private readonly returning = new Set<number>();
  private hadView = false;
  private readonly lastLod: Uint8Array;
  private readonly poseMatrices: Float64Array;
  private readonly wheelTravel: Float64Array;
  private posesReady = false;
  private readonly dummy = new THREE.Object3D();
  private readonly color = new THREE.Color();
  private readonly forward = new THREE.Vector3();
  private readonly up = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  private readonly roadRotation = new THREE.Matrix4();
  private readonly viewProjection = new THREE.Matrix4();
  private readonly frustum = new THREE.Frustum();
  private readonly actorBounds = new THREE.Sphere(new THREE.Vector3(), 3.5);
  private readonly lodAdmissions = [0, 0, 0];

  constructor(
    private readonly routes: readonly TrafficRoute[],
    parent: THREE.Object3D,
    load: Loader = (url) => new GLTFLoader().loadAsync(url),
    withStreetFleet = false,
  ) {
    this.streetActors = withStreetFleet
      ? routes.map((_, i) => actorFor(i))
      : [];
    this.models = routes.map((_, i) => {
      const spec = this.streetActors[i]?.spec;
      return (spec ? spec.height > 1.62 : hash(i + 91) < 0.28)
        ? 'suv'
        : 'sedan';
    });
    this.group.name = withStreetFleet
      ? 'Atlas street fleet'
      : 'Shared Blender traffic vehicles';
    this.lastLod = new Uint8Array(routes.length).fill(2);
    // One persistent double-precision snapshot per source actor. Render
    // preparation must not resample roads, advance time or call pose observers.
    this.poseMatrices = new Float64Array(routes.length * 16);
    this.wheelTravel = new Float64Array(routes.length);
    this.stats.poseCacheBytes =
      this.poseMatrices.byteLength + this.wheelTravel.byteLength;
    this.group.userData.trafficVehicleAssets = this.stats;
    this.group.visible = false;
    parent.add(this.group);
    this.ready = this.load(load);
  }

  /** Read a copy of the exact rendered pose, including curved lanes and grades.
   * Actors outside the view can still be physically beside the player. */
  carAt(index: number): StreetTrafficCar | null {
    const actor = this.streetActors[index];
    if (
      !actor ||
      this.disposed ||
      this.taken.has(index) ||
      !this.posesReady ||
      !Number.isInteger(index)
    )
      return null;
    const e = this.poseMatrices,
      i = index * 16;
    return {
      index,
      id: actor.spec.id,
      paint: actor.paint,
      x: e[i + 12],
      y: e[i + 13],
      z: e[i + 14],
      yaw: Math.atan2(e[i + 8], e[i + 10]),
      speed: this.routes[index].speed,
    };
  }

  nearestCar(
    x: number,
    y: number,
    z: number,
    radius = 5,
  ): StreetTrafficCar | null {
    if (
      this.disposed ||
      !this.posesReady ||
      radius <= 0 ||
      ![x, y, z, radius].every(Number.isFinite)
    )
      return null;
    let best = radius * radius,
      index = -1;
    const e = this.poseMatrices;
    for (let i = 0; i < this.streetActors.length; i++) {
      const k = i * 16;
      // A bridge, station, roof or garage immediately overhead isn't reachable.
      if (Math.abs(e[k + 13] - y) > 2.4) continue;
      const d = (e[k + 12] - x) ** 2 + (e[k + 14] - z) ** 2;
      if (d <= best && !this.taken.has(i)) {
        index = i;
        best = d;
      }
    }
    return index < 0 ? null : this.carAt(index);
  }

  isTaken(index: number) {
    return this.taken.has(index);
  }
  takeCar(index: number) {
    if (!this.carAt(index)) return false;
    this.taken.add(index);
    return true;
  }
  /** Roll back an acquisition that could not start, before the next simulation. */
  cancelTake(index: number) {
    this.returning.delete(index);
    this.taken.delete(index);
  }
  /** Queue a replacement, never materialise another car beside its driver.
   * The next simulation re-admits it only after a distant, offscreen frame. */
  returnCar(index: number) {
    if (this.taken.has(index)) this.returning.add(index);
  }

  /** Fixed-camera QA comparison only; production always uses accepted assets. */
  setEnabled(enabled: boolean) {
    if (process.env.VANCOUVER_VISUAL_QA !== '1' || this.disposed) return false;
    this.stats.enabled = enabled;
    if (!enabled) {
      this.posesReady = false;
      this.group.visible = false;
      this.stats.actors = this.stats.triangles = this.stats.drawCalls = 0;
      this.stats.renderedActors = this.stats.culledActors = 0;
      this.stats.lodCounts.fill(0);
      this.stats.closeActors = 0;
    }
    return true;
  }

  private async load(load: Loader) {
    // The two original Blender distant impostors stay in use. Close and medium
    // silhouettes come from the same dimensions and colours as the player's car.
    const assets = this.streetActors.length
      ? TRAFFIC_VEHICLE_ASSETS.filter((a) => a.lod === 2)
      : TRAFFIC_VEHICLE_ASSETS;
    this.stats.assetBytes = assets.reduce((sum, a) => sum + a.bytes, 0);
    const results = await Promise.allSettled(
      assets.map(async (asset) => {
        const gltf = await load(trafficVehicleUrl(asset));
        try {
          if (this.disposed) return null;
          return { asset, geometry: trafficRoleGeometry(gltf.scene) };
        } finally {
          disposeSource(gltf.scene);
        }
      }),
    );
    if (
      this.disposed ||
      results.some((result) => result.status === 'rejected')
    ) {
      for (const result of results)
        if (result.status === 'fulfilled' && result.value)
          Object.values(result.value.geometry).forEach((geometry) =>
            geometry.dispose(),
          );
      if (!this.disposed) this.stats.status = 'error';
      return;
    }
    for (const result of results) {
      if (result.status !== 'fulfilled' || !result.value) continue;
      const { asset, geometry } = result.value,
        population = this.models.filter(
          (model) => model === asset.model,
        ).length,
        capacity = Math.min(
          population,
          asset.lod === 0 ? 64 : asset.lod === 1 ? 192 : population,
        ),
        batch: Batch = {
          model: asset.model,
          lod: asset.lod,
          meshes: [],
          triangles: 0,
        };
      roles.forEach((role, index) => {
        this.addMesh(
          batch,
          geometry[role],
          this.materials[index],
          capacity,
          role,
        );
      });
      this.batches.push(batch);
    }
    if (this.streetActors.length) {
      const material = applyStreetFinish(vehicleMaterial('paint'));
      material.name = 'Street fleet shared body, trim and wheels';
      this.fleetMaterial = material;
      this.materials.push(material);
      for (const spec of civilian) {
        const count = this.streetActors.filter((a) => a.spec === spec).length;
        if (!count) continue;
        for (const lod of [0, 1]) {
          const batch: Batch = {
            model: spec.id,
            lod,
            meshes: [],
            triangles: 0,
          };
          this.addMesh(
            batch,
            buildStreetBody(spec, lod === 0 ? 'near' : 'mid'),
            material,
            Math.min(count, lod === 0 ? 64 : 192),
            'fleet',
          );
          this.batches.push(batch);
        }
      }
    }
    // Bind each route once. No per-frame model searches or per-car allocations.
    for (let i = 0; i < this.routes.length; i++) {
      this.actorBatches.push(
        [0, 1, 2].map((lod) => {
          const model =
            lod < 2 && this.streetActors.length
              ? this.streetActors[i].spec.id
              : this.models[i];
          return this.batches.find((b) => b.lod === lod && b.model === model)!;
        }),
      );
    }
    this.stats.status = 'ready';
  }

  private addMesh(
    batch: Batch,
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    capacity: number,
    role: string,
  ) {
    const mesh = new THREE.InstancedMesh(geometry, material, capacity);
    mesh.name = `Traffic ${batch.model} LOD${batch.lod} ${role}`;
    mesh.count = 0;
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute(
      'trafficTravel',
      new THREE.InstancedBufferAttribute(
        new Float32Array(capacity),
        1,
      ).setUsage(THREE.DynamicDrawUsage),
    );
    batch.triangles +=
      (geometry.index?.count ?? geometry.getAttribute('position').count) / 3;
    batch.meshes.push(mesh);
    this.group.add(mesh);
  }

  private addCloseModel(id: StreetCarId, packet: CloseCar) {
    if (this.disposed || !this.fleetMaterial) return;
    if (this.closeBatches.size >= CLOSE_MODELS) {
      // The visible candidates have just moved to the end of the LRU list.
      const oldest = this.closeBatches.keys().next().value!;
      const removed = this.closeBatches.get(oldest)!;
      this.closeBatches.delete(oldest);
      this.batches.splice(this.batches.indexOf(removed), 1);
      const mesh = removed.meshes[0];
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mesh.dispose();
    }
    const batch: Batch = { model: id, lod: 0, meshes: [], triangles: 0 };
    this.addMesh(
      batch,
      closeGeometry(packet),
      this.fleetMaterial,
      CLOSE_CARS,
      'close',
    );
    this.closeBatches.set(id, batch);
    this.batches.push(batch);
    this.stats.closeModels = this.closeBatches.size;
  }

  /** Build at most one template at a time. Until it arrives the existing
   * near model stays visible, including after a camera cut or fast pickup. */
  private requestClose(id: StreetCarId) {
    if (this.pendingClose) return;
    if (this.closeWorker === undefined && typeof Worker !== 'undefined') {
      try {
        const worker = new Worker(
          new URL('./assets/street-close.worker.ts', import.meta.url),
          {
            type: 'module',
            name: 'Atlas close vehicles',
          },
        );
        this.closeWorker = worker;
        worker.onmessage = ({ data }: MessageEvent<CloseCar>) => {
          const requested = this.pendingClose;
          this.pendingClose = null;
          if (requested) this.addCloseModel(requested, data);
        };
        worker.onerror = () => {
          worker.terminate();
          this.closeWorker = null;
          this.pendingClose = null;
        };
      } catch {
        this.closeWorker = null;
      }
    }
    if (this.closeWorker) {
      this.pendingClose = id;
      this.closeWorker.postMessage(id);
    } else {
      // Headless QA and hosts without module workers use the same template.
      this.addCloseModel(id, buildCloseCar(id));
    }
  }

  private inView(offset: number) {
    this.actorBounds.center.set(
      this.poseMatrices[offset + 12] + this.poseMatrices[offset + 4],
      this.poseMatrices[offset + 13] + this.poseMatrices[offset + 5],
      this.poseMatrices[offset + 14] + this.poseMatrices[offset + 6],
    );
    return this.frustum.intersectsSphere(this.actorBounds);
  }

  /** A bounded nearest-first selection on the final camera, independent of
   * route order. No extra road samples, vehicle advances or light visits. */
  private selectClose(camera: THREE.Camera) {
    const eye = camera.matrixWorld.elements;
    const poses = this.poseMatrices;
    this.closeDistances.fill(CLOSE_DISTANCE ** 2);
    for (let i = 0; i < this.streetActors.length; i++) {
      // A full near quota can leave a physically closer car in the mid
      // tier. Both tiers already have a four-contact pose and wheel travel.
      if (this.taken.has(i) || this.lastLod[i] === 2) continue;
      const k = i * 16;
      const dy = poses[k + 13] - eye[13];
      if (Math.abs(dy) > 5) continue;
      const dist =
        (poses[k + 12] - eye[12]) ** 2 +
        dy * dy +
        (poses[k + 14] - eye[14]) ** 2;
      if (dist >= this.closeDistances[CLOSE_CARS - 1] || !this.inView(k))
        continue;
      let j = CLOSE_CARS - 1;
      while (j > 0 && dist < this.closeDistances[j - 1]) {
        this.closest[j] = this.closest[j - 1];
        this.closeDistances[j] = this.closeDistances[j - 1];
        j--;
      }
      this.closest[j] = i;
      this.closeDistances[j] = dist;
    }
    let missing: StreetCarId | undefined;
    for (const index of this.closest) {
      if (index < 0) break;
      const id = this.streetActors[index].spec.id;
      const batch = this.closeBatches.get(id);
      if (batch) {
        this.closeBatches.delete(id);
        this.closeBatches.set(id, batch);
      } else missing ??= id;
    }
    if (missing) this.requestClose(missing);
  }

  /** Return false until the installed fleet is usable, retaining the city fallback. */
  update(
    time: number,
    camera: THREE.Vector3,
    roadHeight: (x: number, z: number) => number,
    visitPose?: TrafficVehiclePoseVisitor,
    viewCamera?: THREE.Camera,
    deferRender = false,
    motion?: (index: number, route: TrafficRoute, time: number) => number,
  ) {
    if (this.disposed || !this.stats.enabled || this.stats.status !== 'ready')
      return false;
    this.lodAdmissions.fill(0);

    for (let i = 0; i < this.routes.length; i++) {
      const route = this.routes[i],
        phase = motion
          ? motion(i, route, time)
          : (route.phase + (time * route.speed) / route.length) % 1,
        x = THREE.MathUtils.lerp(route.a[0], route.b[0], phase),
        z = THREE.MathUtils.lerp(route.a[1], route.b[1], phase),
        y = roadHeight(x, z),
        distance = Math.hypot(camera.x - x, camera.y - y, camera.z - z),
        previous = this.lastLod[i];
      if (this.taken.has(i)) {
        if (!this.returning.has(i) || distance <= 60) continue;
        // Use the last displayed view. Repacking that view never mutates ownership.
        this.actorBounds.center.set(x, y + 1, z);
        if (this.hadView && this.frustum.intersectsSphere(this.actorBounds))
          continue;
        this.cancelTake(i);
      }
      // Hysteresis avoids flickering at boundaries. Overflow falls back one LOD,
      // preserving every route actor while bounding expensive near geometry.
      let lod =
        distance < (previous === 0 ? 75 : 65)
          ? 0
          : distance < (previous < 2 ? 240 : 220)
            ? 1
            : 2;
      // Admission order includes offscreen actors, preserving the previous
      // exact pose/LOD history supplied to independent lights/observers.
      if (lod === 0 && this.lodAdmissions[0] >= 64) lod = 1;
      if (lod === 1 && this.lodAdmissions[1] >= 192) lod = 2;
      this.lodAdmissions[lod]++;
      this.lastLod[i] = lod;
      const model = this.models[i],
        actor = lod < 2 ? this.streetActors[i] : undefined,
        yaw = Math.atan2(route.b[0] - route.a[0], route.b[1] - route.a[1]);
      let rootY = y;
      this.dummy.rotation.set(0, yaw, 0);
      if (lod < 2) {
        const halfAxle = actor?.spec.axle ?? (model === 'suv' ? 1.39 : 1.35),
          offset = actor?.spec.axleOffset ?? 0,
          halfTrack = actor?.spec.track ?? (model === 'suv' ? 0.81 : 0.785),
          dx = Math.sin(yaw),
          dz = Math.cos(yaw),
          frontZ = offset + halfAxle,
          rearZ = offset - halfAxle,
          front = roadHeight(x + dx * frontZ, z + dz * frontZ),
          rear = roadHeight(x + dx * rearZ, z + dz * rearZ),
          right = roadHeight(x + dz * halfTrack, z - dx * halfTrack),
          left = roadHeight(x - dz * halfTrack, z + dx * halfTrack),
          grade = (front - rear) / (2 * halfAxle),
          crossSlope = (right - left) / (2 * halfTrack);
        this.forward.set(dx, grade, dz).normalize();
        this.up
          .set(-dx * grade - dz * crossSlope, 1, -dz * grade + dx * crossSlope)
          .normalize();
        this.right.crossVectors(this.up, this.forward).normalize();
        this.roadRotation.makeBasis(this.right, this.up, this.forward);
        this.dummy.quaternion.setFromRotationMatrix(this.roadRotation);
        // Interpolate back from the axle midpoint to the route's body centre.
        rootY = (front + rear) / 2 - offset * grade;
      }
      this.dummy.position.set(x, rootY, z);
      this.dummy.updateMatrix();
      visitPose?.(actor?.lights ?? model, this.dummy.matrix, i);
      this.poseMatrices.set(this.dummy.matrix.elements, i * 16);
      const radius = actor?.spec.radius ?? (model === 'suv' ? 0.35 : 0.32);
      const travel =
        route.odometer ?? (motion ? phase * route.length : time * route.speed);
      this.wheelTravel[i] = travel % (Math.PI * 2 * radius);
    }
    this.posesReady = true;
    this.stats.actors = this.routes.length - this.taken.size;
    this.group.visible = true;
    // Legacy callers still receive immediately packed instances. The city
    // defers only this renderer work until every camera owner has updated.
    if (!deferRender) this.prepareRender(viewCamera);
    return true;
  }

  /** Pack the last exact simulation snapshot against the final render camera.
   * Moving/turning/teleporting the camera cannot leave a stale one-frame cull.
   * No actor, road-height query, visitor, time or LOD history changes here. */
  prepareRender(viewCamera?: THREE.Camera) {
    if (
      this.disposed ||
      !this.stats.enabled ||
      this.stats.status !== 'ready' ||
      !this.posesReady
    )
      return false;
    for (const batch of this.batches)
      for (const mesh of batch.meshes) mesh.count = 0;
    this.stats.lodCounts.fill(0);
    this.stats.triangles = 0;
    this.stats.drawCalls = 0;
    this.stats.renderedActors = this.stats.culledActors = 0;
    this.stats.closeActors = 0;
    this.closest.fill(-1);
    this.hadView = !!viewCamera;
    if (viewCamera) {
      viewCamera.updateMatrixWorld();
      this.viewProjection.multiplyMatrices(
        viewCamera.projectionMatrix,
        viewCamera.matrixWorldInverse,
      );
      this.frustum.setFromProjectionMatrix(this.viewProjection);
      if (this.streetActors.length) this.selectClose(viewCamera);
    }
    for (let i = 0; i < this.routes.length; i++) {
      const offset = i * 16;
      if (this.taken.has(i)) continue;
      // These actors do not cast shadows. Only instance packing is culled;
      // the earlier simulation already visited every unchanged physical pose.
      if (viewCamera && !this.inView(offset)) {
        this.stats.culledActors++;
        continue;
      }
      this.stats.renderedActors++;
      const lod = this.lastLod[i];
      const close = this.closest.includes(i)
        ? this.closeBatches.get(this.streetActors[i].spec.id)
        : undefined;
      if (close) this.stats.closeActors++;
      const batch = close ?? this.actorBatches[i][lod],
        slot = batch.meshes[0].count;
      this.dummy.matrix.fromArray(this.poseMatrices, offset);
      this.color.setHex(
        this.streetActors[i]?.paint ??
          palette[Math.floor(hash(i) * palette.length)],
      );
      for (let roleIndex = 0; roleIndex < batch.meshes.length; roleIndex++) {
        const mesh = batch.meshes[roleIndex];
        mesh.setMatrixAt(slot, this.dummy.matrix);
        if (roleIndex === 0) mesh.setColorAt(slot, this.color);
        // Modulo limits long-running float precision loss; every wheel of a
        // template has the same radius and uses its own original center.
        mesh.geometry
          .getAttribute('trafficTravel')
          .setX(slot, this.wheelTravel[i]);
        mesh.count++;
      }
      this.stats.lodCounts[lod]++;
      this.stats.triangles += batch.triangles;
    }
    for (const batch of this.batches)
      for (const mesh of batch.meshes) {
        mesh.visible = mesh.count > 0;
        if (!mesh.count) continue;
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        (
          mesh.geometry.getAttribute(
            'trafficTravel',
          ) as THREE.InstancedBufferAttribute
        ).needsUpdate = true;
        this.stats.drawCalls++;
      }
    return true;
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.stats.status = 'disposed';
    this.group.removeFromParent();
    for (const batch of this.batches)
      for (const mesh of batch.meshes) {
        mesh.geometry.dispose();
        mesh.dispose();
      }
    this.materials.forEach((material) => material.dispose());
    this.batches = [];
    this.actorBatches.length = 0;
    this.closeWorker?.terminate();
    this.closeWorker = null;
    this.pendingClose = null;
    this.closeBatches.clear();
    this.stats.closeActors = this.stats.closeModels = 0;
    this.taken.clear();
    this.returning.clear();
    this.group.clear();
  }
}
