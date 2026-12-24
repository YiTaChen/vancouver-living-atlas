import * as THREE from 'three';
import { GroundSurfaceIndex, walkableGroundMeshes } from './ground-surface';
import { StreetNavigation } from './navigation';

/** The full city's terrain, roads and curbs are static after handoff.
 * Waterfront retires its legacy floor, carves the SeaBus connector and may
 * restore both. Re-index only those local meshes on the next height query.
 * Local previews keep the synchronous ground lookup until handoff. */
export class StreamingStreetNavigation extends StreetNavigation {
  private permanentGround: GroundSurfaceIndex | null = null;

  override clearGround(
    x: number,
    z: number,
    mode: string = this.mode,
    pendingFurniture = false,
    pointProbe = false,
  ) {
    // The preview and full city share the live decoration layer. Removing it
    // immediately restores the normal clearances at the same coordinates.
    const radius = pointProbe ? 0 : mode === 'drive' ? 1.1 : 0.35;
    if (this.e.christmas?.blocked(x, z, radius)) return false;
    return super.clearGround(x, z, mode, pendingFurniture, pointProbe);
  }

  private waterfrontFloors() {
    const site = this.e.interiors?.sites.find(
      (site) => site.id === 'waterfront',
    );
    if (!site) return [];
    return [
      ...walkableGroundMeshes(site.group),
      ...(site.envelope ? walkableGroundMeshes(site.envelope) : []),
    ];
  }

  *prepareGroundSteps(): Generator<void, GroundSurfaceIndex> {
    if (this.groundSurface) return this.groundSurface;
    if (!this.permanentGround) {
      const local = new Set(this.waterfrontFloors());
      this.permanentGround = yield* GroundSurfaceIndex.createSteps(
        walkableGroundMeshes(this.e.scene).filter((mesh) => !local.has(mesh)),
        // Curb faces obstruct volumes but never supply a walking height.
        (this.e.roads?.children ?? []).filter(
          (object): object is THREE.Mesh =>
            object instanceof THREE.Mesh &&
            object.userData.groundObstruction === true &&
            !object.userData.protectedSurface,
        ),
      );
    }
    this.groundSurface = this.permanentGround.withLocalFloors(
      this.waterfrontFloors(),
    );
    return this.groundSurface;
  }

  override groundHeight(x: number, z: number) {
    if (!this.groundSurface && this.permanentGround)
      this.groundSurface = this.permanentGround.withLocalFloors(
        this.waterfrontFloors(),
      );
    return super.groundHeight(x, z);
  }

  override destroy() {
    this.permanentGround = null;
    super.destroy();
  }
}
