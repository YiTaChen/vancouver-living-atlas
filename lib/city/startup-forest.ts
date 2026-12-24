import * as THREE from 'three';
import type { CityEngine } from './engine';
import { DetailedTrees, type ForestTree } from './detailed-trees';
import { createForestShapes, forestSteps } from './environment';
import { finishSteps } from './startup-steps';

export type ForestCell = {
  group: THREE.Group;
  trees: (ForestTree & { y: number })[];
};

/** The cached cells own only far instances. A single textured pool follows
 * the active camera and is handed to the city with its GPU resources intact. */
export class StartupForest {
  private near = new THREE.Group();
  private shapes?: ReturnType<typeof createForestShapes>;
  private detail?: DetailedTrees;
  constructor(
    private city: CityEngine,
    scene: THREE.Scene,
    private invalidate: () => void,
  ) {
    scene.add(this.near);
    city.snowCover?.watch(this.near, 'forest');
  }
  set visible(value: boolean) {
    this.near.visible = value;
  }
  create(
    buffer: ArrayBuffer,
    localTrees: number,
    x: number,
    z: number,
  ): ForestCell {
    const data = new DataView(buffer, 0, localTrees * 24);
    const trees: ForestCell['trees'] = [];
    for (let i = 0; i < data.byteLength; i += 24) {
      const tx = data.getFloat32(i, true),
        y = data.getFloat32(i + 4, true),
        tz = data.getFloat32(i + 8, true),
        height = data.getFloat32(i + 12, true),
        // Preserve the original seed exactly. A rounded seed changes the
        // procedural species/variant, canopy colour and rotation.
        seed = data.getFloat64(i + 16, true);
      if (
        ![tx, y, tz, height, seed].every(Number.isFinite) ||
        !height ||
        Math.abs(tx - x) > 301 ||
        Math.abs(tz - z) > 301
      )
        throw Error('Invalid regional tree');
      trees.push({
        x: tx,
        y,
        z: tz,
        h: Math.abs(height),
        conifer: height < 0,
        seed,
      });
    }
    const group = new THREE.Group();
    // Cancel the enclosing cell translation. Near and far instances both use
    // world coordinates, just as they do after handoff.
    group.position.set(-x, 0, -z);
    if (trees.length) {
      this.shapes ??= createForestShapes();
      finishSteps(forestSteps(group, trees, (t) => t.y, this.shapes));
    }
    this.city.snowCover?.watch(group, 'forest');
    return { group, trees };
  }
  show(cells: ForestCell[]) {
    if (!this.detail && !cells.length) return;
    this.detail = this.city.detailedTrees ??= new DetailedTrees(this.city, []);
    this.detail.setRegion(
      this.near,
      cells.flatMap((cell) => cell.trees),
    );
    // With no active region there is no next update. Restore hidden slots
    // before an evicted cell releases its instance buffers.
    if (!cells.length) this.detail.update(true, this.city.camera);
  }
  update(camera: THREE.Camera) {
    if (this.detail?.update(false, camera)) this.invalidate();
  }
  release(cell: ForestCell) {
    cell.group.removeFromParent();
    cell.group.traverse((mesh) => {
      if (mesh instanceof THREE.InstancedMesh) mesh.dispose();
    });
  }
  dispose() {
    this.detail?.setRegion(null);
    this.detail = undefined;
    this.near.removeFromParent();
    if (this.shapes) {
      for (const resource of Object.values(this.shapes)) resource.dispose();
      this.shapes = undefined;
    }
  }
}
