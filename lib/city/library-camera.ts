import * as THREE from 'three';
import { TravelCameraCollision } from './travel-camera-collision';

/** Constrain the rendered boom to this visit's architectural geometry. The
 * requested zoom and the actor's position remain owned by StreetNavigation. */
export class LibraryChaseCamera {
  private collision = new TravelCameraCollision('interior');
  private arm: number | undefined;
  private previousPivot = new THREE.Vector3(Infinity, 0, 0);
  private previousEye = new THREE.Vector3();
  private activeExterior?: THREE.Object3D;
  private activeInterior?: THREE.Object3D;
  private activeLevel: number | null | undefined;
  private lastAvailable = 0;
  private clear = new THREE.Vector3();
  private behind = new THREE.Vector3();
  private lead = new THREE.Vector3();
  private turn = new THREE.Vector3();

  /** A neighbouring floor was attached without moving the camera. Recheck
   * clearance on the next frame and preserve the current damped arm. */
  invalidateGeometry() {
    this.activeInterior = undefined;
  }

  reset() {
    this.arm = undefined;
    this.previousPivot.x = Infinity;
  }

  apply(
    pivot: THREE.Vector3,
    desired: THREE.Vector3,
    aim: THREE.Vector3,
    exterior: THREE.Object3D | undefined,
    interior: THREE.Object3D | undefined,
    level: number | null | undefined,
    dt: number,
    snap: boolean,
  ): number | undefined {
    const requested = this.behind.subVectors(desired, pivot).length();
    if (requested < 1e-5) {
      this.reset();
      return;
    }
    if (!exterior && !interior && this.arm === undefined) return;
    this.behind.multiplyScalar(1 / requested);
    const roots: THREE.Object3D[] = [];
    if (exterior) roots.push(exterior);
    if (interior) roots.push(interior);
    const moved = this.lead.subVectors(pivot, this.previousPivot).length();
    const sameScene =
      this.activeExterior === exterior &&
      this.activeInterior === interior &&
      this.activeLevel === level;
    const still =
      sameScene &&
      moved < 1e-8 &&
      this.previousEye.distanceToSquared(desired) < 1e-14;
    const available = still
      ? this.lastAvailable
      : roots.length
        ? pivot.distanceTo(
            this.collision.resolve(pivot, desired, roots, 0.24, this.clear),
          )
        : requested;
    let target = available;
    if (
      !snap &&
      this.arm !== undefined &&
      dt > 0 &&
      moved < 0.7 &&
      roots.length
    ) {
      const rotation = this.turn
        .subVectors(this.previousEye, this.previousPivot)
        .normalize()
        .multiplyScalar(-1)
        .add(this.behind)
        .length();
      if (moved > 0.001 || (rotation > 0.001 && rotation < 0.28)) {
        // Probe a short continuation of the actual walk and camera turn.
        // Current contact remains the hard limit, even on a sudden reversal.
        this.lead.multiplyScalar(
          moved > 0.001 ? Math.min(0.3 / moved, 0.13 / dt) : 0,
        );
        const next = pivot.clone().add(this.lead);
        const nextDirection = this.behind.clone();
        if (rotation > 0.001 && rotation < 0.28)
          nextDirection
            .addScaledVector(this.turn, Math.min(0.09 / rotation, 0.1 / dt))
            .normalize();
        const nextEye = next.clone().addScaledVector(nextDirection, requested);
        target = Math.min(
          target,
          next.distanceTo(
            this.collision.resolve(next, nextEye, roots, 0.24, this.clear),
          ),
        );
      }
    }
    this.previousPivot.copy(pivot);
    this.previousEye.copy(desired);
    this.activeExterior = exterior;
    this.activeInterior = interior;
    this.activeLevel = level;
    this.lastAvailable = available;
    this.arm = Math.min(
      available,
      this.arm === undefined || snap || moved > 2
        ? available
        : THREE.MathUtils.damp(
            this.arm,
            target,
            target < this.arm ? 16 : 5.5,
            dt,
          ),
    );
    if (this.arm >= requested - 0.012) {
      if (!roots.length) this.reset();
      return;
    }
    desired.copy(pivot).addScaledVector(this.behind, this.arm);
    if (this.arm < 1.1) {
      // Keep looking forward when a wall leaves less than a shoulder's length.
      // A second short sweep ensures the raised eye also clears the ceiling.
      const offset = 1 - THREE.MathUtils.smoothstep(this.arm, 0.35, 1.1);
      const raised = desired.clone();
      raised.y += 0.45 * offset;
      if (roots.length)
        this.collision.resolve(desired, raised, roots, 0.14, this.clear);
      else this.clear.copy(raised);
      desired.copy(this.clear);
      aim.copy(desired).addScaledVector(this.behind, -1);
    }
    return this.arm;
  }
}
