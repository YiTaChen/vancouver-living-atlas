import * as THREE from 'three';
import type { CityEngine } from './engine';
import type { LandmarkDetail } from './landmark-detail';
import { LibraryChaseCamera } from './library-camera';
import { project } from './geo';
import { landmarkLocalXZ } from './landmark-ground';
import { libraryConcourseY } from './library-concourse';
import type { PlacementPoint } from './placement-geometry';
import { CIVIC_LANDMARK_SITES } from './civic-landmark-sites';
import {
  libraryFloorY,
  LIBRARY_STOREY,
} from './assets/library-interior-layout';

type InteriorModule = typeof import('./assets/library-interior');
const placement = CIVIC_LANDMARK_SITES['central-library'].placement;
const [x, z] = project([placement.lon, placement.lat]);

/** This shell-independent visitor model survives exterior LOD swaps. The city
 * overview does not fetch the furnishings or construct their geometry. */
export class LibraryVisit {
  private group: THREE.Group | null = null;
  private interior: InteriorModule | null = null;
  private loading = false;
  private disposed = false;
  private retryAfter = 0;
  private level: number | null | undefined;
  private pendingFloors = 0;
  private lastDetailFrame = -1;
  private chase = new LibraryChaseCamera();
  constructor(
    private city: CityEngine,
    private exterior?: LandmarkDetail,
  ) {}

  isFloorVisible(level: number) {
    return (
      this.city.settings.buildings &&
      this.group?.visible === true &&
      this.interior?.libraryFloorVisible(this.group, level) === true
    );
  }

  constrainCamera(
    pivot: THREE.Vector3,
    desired: THREE.Vector3,
    aim: THREE.Vector3,
    dt: number,
    snap: boolean,
  ) {
    const nearby =
      this.city.settings.buildings &&
      this.exterior &&
      this.exterior.bounds.distanceToPoint(pivot) <
        pivot.distanceTo(desired) + 2;
    const shell =
      nearby && this.exterior
        ? this.exterior.ultra?.visible
          ? this.exterior.ultra
          : this.exterior.medium
        : undefined;
    return this.chase.apply(
      pivot,
      desired,
      aim,
      shell,
      nearby && this.group?.visible ? this.group : undefined,
      this.level,
      dt,
      snap,
    );
  }

  resetCamera() {
    this.chase.reset();
  }

  entry(): PlacementPoint {
    // Dilawri Square is outside the Robson end of the glazed promenade.
    const [wx, wz] = landmarkLocalXZ([x, z], placement.yaw, -52, 4.5);
    const [tx, tz] = landmarkLocalXZ([x, z], placement.yaw, -40, 15);
    return {
      x: wx,
      y: placement.baseY + libraryConcourseY(-52, 4.5),
      z: wz,
      yaw: Math.atan2(tx - wx, tz - wz),
      surface: 'ground',
      name: 'Dilawri Square · Central Library',
      snappedDistance: 0,
    };
  }

  update() {
    if (this.disposed) return;
    const walking = this.city.settings.mode === 'walk';
    const eye =
      walking && this.city.navigation
        ? this.city.navigation.position
        : this.city.camera.position;
    const distance = Math.hypot(eye.x - x, eye.z - z);
    // Fetch on the street approach, well before reaching either portal.
    const nearby =
      this.city.settings.buildings &&
      distance < (this.group?.visible ? 205 : 175) &&
      Math.abs(eye.y - placement.baseY) < 115;
    if (this.group) this.group.visible = nearby;
    if (!nearby) {
      if (this.level != null && this.group && this.interior)
        this.interior.setLibraryInteriorLevel(this.group, null, true);
      this.pendingFloors = 0;
      this.level = undefined;
      return;
    }
    if (!this.interior) {
      void this.prepare();
      return;
    }
    if (!this.group) {
      const model = this.interior.createLibraryInterior();
      model.position.set(x, placement.baseY, z);
      model.rotation.y = placement.yaw;
      this.city.landmarks.add(model);
      model.updateMatrixWorld(true);
      this.group = model;
    }
    const furnishingRange = this.level == null ? 75 : 90;
    const level =
      walking && distance < furnishingRange
        ? THREE.MathUtils.clamp(
            Math.round(
              (eye.y - placement.baseY - libraryFloorY(2)) / LIBRARY_STOREY,
            ) + 2,
            1,
            9,
          )
        : null;
    const budget = this.city.detailWorkBudget;
    if (level !== this.level) {
      // useLibraryLift calls this synchronously before moving the camera. Always
      // serve that floor, even if optional scenery has consumed all admissions.
      this.pendingFloors = this.interior.setLibraryInteriorLevel(
        this.group,
        level,
        true,
      );
      this.lastDetailFrame = budget?.stats.frames ?? -1;
      this.level = level;
      return;
    }
    if (
      !this.pendingFloors ||
      this.city.sceneryMotion?.allowNewDetails === false
    )
      return;
    if (budget && this.lastDetailFrame === budget.stats.frames) return;
    const model = this.group,
      interior = this.interior;
    const next = () => {
      this.lastDetailFrame = budget?.stats.frames ?? -1;
      this.pendingFloors = interior.advanceLibraryFurnishings(model);
      this.chase.invalidateGeometry();
    };
    if (budget) budget.run(next, { admission: true });
    else next();
  }

  async prepare() {
    if (
      this.disposed ||
      this.loading ||
      this.interior ||
      performance.now() < this.retryAfter
    )
      return;
    this.loading = true;
    try {
      const interior = await import('./assets/library-interior');
      if (!this.disposed) this.interior = interior;
    } catch (error) {
      this.retryAfter = performance.now() + 15000;
      console.error('Could not load Central Library interior', error);
    } finally {
      this.loading = false;
    }
  }

  dispose() {
    // Attached meshes and their shared sign atlas are released by CityEngine's
    // scene teardown. A pending import must never attach to that released scene.
    this.disposed = true;
    this.pendingFloors = 0;
    this.interior = null;
    this.group = null;
  }
}
