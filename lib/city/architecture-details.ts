import * as THREE from 'three';
import type { CityEngine } from './engine';
import { project, rings } from './geo';
import { galleryVolume } from './gallery-site';
import { replacedBuilding } from './replaced-buildings';
import { harbourTowerForPart } from './coal-harbour-tower-sources';
import { type Profile } from './facade-profile';
import type { PitchedRoof } from './building-roof';
import { roofCellWork } from './architecture-roof-budget';
import { RooftopEquipment } from './rooftop-equipment';
import { getCityMaterialLibrary } from './material-library';
import {
  architectureWork,
  type ArchitectureBox,
  type ArchitecturePart,
  type ArchitectureTier,
} from './architecture-plan';

export type ArchitectureQAContext = {
  id: string;
  tier: ArchitectureTier;
  surface: 'masonry' | 'metal';
  sourcePart(box: ArchitectureBox): ArchitecturePart | undefined;
};
/** The implementation is imported only by the separately gated visual-QA UI. */
export interface ArchitectureQAAdapter {
  readonly affectedCells: ReadonlySet<string>;
  didAttach?(): void;
  assemble(
    boxes: readonly ArchitectureBox[],
    context: ArchitectureQAContext,
  ): {
    meshes: THREE.InstancedMesh[];
    consumed: Set<number>;
  } | null;
  update(): boolean;
  dispose(): void;
}
export type ArchitectureCell = {
  id: string;
  parts: ArchitecturePart[];
  bounds: THREE.Box3;
};
type RecordState = {
  id: string;
  cell: ArchitectureCell;
  tier: ArchitectureTier;
  group: THREE.Group;
  ready: boolean;
  lastUsed: number;
  count: number;
  rooftopUnits: number;
};
type Build = {
  record: RecordState;
  work: Generator<ArchitectureBox | null>;
  masonry: ArchitectureBox[];
  metal: ArchitectureBox[];
  qaSourceParts?: WeakMap<ArchitectureBox, ArchitecturePart>;
};
export const ARCHITECTURE_BUDGET = {
  cellMetres: 220,
  roofInstancesPerCell: 650,
  streetInstancesPerCell: 1800,
  cachedCells: 38,
  maxStepsPerFrame: 96,
  openingStepsPerFrame: 1024,
  buildMs: 1.25,
} as const;

export function architectureRange(quality: string) {
  return quality === 'ultra'
    ? 2500
    : quality === 'high'
      ? 1700
      : quality === 'balanced'
        ? 650
        : 0;
}

/** Bounded, original architectural appearance layered over unchanged GIS/collision.
 * Instance data is prepared cooperatively; at most one small cell uploads/frame.
 * Source footprints/collision stay unchanged. Near roofs may share six small
 * Blender templates and the existing atlas; all other details remain boxes. */
export class ArchitecturalDetails {
  readonly root = new THREE.Group();
  readonly cells: ArchitectureCell[];
  readonly records = new Map<string, RecordState>();
  readonly geometry = new THREE.BoxGeometry(1, 1, 1);
  readonly materials = {
    masonry: new THREE.MeshStandardMaterial({
      roughness: 0.79,
      metalness: 0.02,
    }),
    metal: new THREE.MeshStandardMaterial({ roughness: 0.57, metalness: 0.38 }),
  };
  readonly rooftopEquipment = new RooftopEquipment(() =>
    this.e.extraTextures ? getCityMaterialLibrary(this.e as CityEngine) : null,
  );
  private rooftopEnabled = true;
  readonly stats = {
    rooftopUnits: 0,
    selectedCells: 0,
    pendingCells: 0,
    buildingCells: 0,
    readySelectedCells: 0,
    readyCells: 0,
    visibleCells: 0,
    visibleInstances: 0,
    allocatedInstances: 0,
    droppedAtBudget: 0,
    maxPlanMs: 0,
    maxAttachmentMs: 0,
  };
  private frustum = new THREE.Frustum();
  private projection = new THREE.Matrix4();
  private selected = new Set<string>();
  private pending: RecordState[] = [];
  private build: Build | null = null;
  private last = new THREE.Vector3(Infinity, Infinity, Infinity);
  private quality = '';
  private tick = 0;
  private selectionAt = -Infinity;
  private motionPolicy = '';
  private disposed = false;
  private qaAdapter: ArchitectureQAAdapter | null = null;
  private matrix = new THREE.Matrix4();
  private position = new THREE.Vector3();
  private rotation = new THREE.Quaternion();
  private scale = new THREE.Vector3();
  private axis = new THREE.Vector3(0, 1, 0);
  private color = new THREE.Color();

  constructor(
    private e: Pick<
      CityEngine,
      'data' | 'buildings' | 'camera' | 'settings' | 'renderer'
    > &
      Partial<
        Pick<
          CityEngine,
          | 'extraTextures'
          | 'uniforms'
          | 'disposed'
          | 'compatibleGraphics'
          | 'sceneryMotion'
          | 'detailWorkBudget'
        >
      >,
    rooftopEquipment?: RooftopEquipment,
    cells?: ArchitectureCell[],
  ) {
    if (rooftopEquipment) this.rooftopEquipment = rooftopEquipment;
    // Cornices are streamed independently of the building body. Test the
    // centre of each instance so even long strips switch as a single piece.
    const gallery = e.uniforms?.gallery;
    if (gallery)
      for (const material of Object.values(this.materials)) {
        material.onBeforeCompile = (shader) => {
          shader.uniforms.uGallery = gallery;
          shader.vertexShader =
            galleryVolume +
            shader.vertexShader.replace(
              '#include <begin_vertex>',
              `#include <begin_vertex>
           #ifdef USE_INSTANCING
           if(uGallery>.5 && inGallery(instanceMatrix[3].xz)) transformed=vec3(0.);
           #endif`,
            );
        };
      }
    this.root.name =
      'Vancouver architecture — streamed roofs and lowrise fronts';
    this.e.buildings.add(this.root);
    this.cells = cells ?? ArchitecturalDetails.plan(e);
  }

  /** The startup bake and the completed city must agree on roof exclusions,
   * pitched eaves and which source buildings have custom replacements. */
  static plan(e: Pick<CityEngine, 'data'>) {
    const groups = new Map<string, ArchitectureCell>();
    const profiles = e.data.buildingProfiles as Map<string, Profile>;
    const foundations = e.data.buildingFoundations as Map<string, number>;
    const bodyRoofs = e.data.buildingRoofs as
      | Map<string, PitchedRoof>
      | undefined;
    const structureParts = new Map<string, ArchitecturePart[]>();
    const allParts: ArchitecturePart[] = [];
    for (const f of e.data.buildings.features) {
      const p = f.properties,
        key = String(p.structureId ?? p.buildingId ?? p.id);
      const height = Number(p.height),
        minHeight = Math.max(0, Number(p.minHeight) || 0);
      const ground = foundations?.get(key),
        profile = profiles?.get(key);
      if (
        replacedBuilding(p) ||
        harbourTowerForPart(p) ||
        ground === undefined ||
        !profile ||
        !Number.isFinite(height) ||
        height <= minHeight ||
        height < 5 ||
        height > 300
      )
        continue;
      for (const source of rings(f)) {
        const polygon = source.map((r) => r.slice(0, -1).map(project));
        if (polygon[0].length < 3) continue;
        const part = {
          key,
          polygon,
          height,
          minHeight,
          ground,
          profile,
          roof: true,
          roofEaveHeight: bodyRoofs?.get(key)?.eaveHeight,
        };
        allParts.push(part);
        if (!structureParts.has(key)) structureParts.set(key, []);
        structureParts.get(key)!.push(part);
      }
    }
    for (const part of allParts) {
      const { key, polygon, height, minHeight, ground } = part;
      const bounds = new THREE.Box3();
      for (const [x, z] of polygon[0]) {
        bounds.expandByPoint(new THREE.Vector3(x, ground + minHeight, z));
        bounds.expandByPoint(new THREE.Vector3(x, ground + height + 5, z));
      }
      const center = bounds.getCenter(new THREE.Vector3());
      const id = `${Math.floor(center.x / ARCHITECTURE_BUDGET.cellMetres)},${Math.floor(center.z / ARCHITECTURE_BUDGET.cellMetres)}`;
      let cell = groups.get(id);
      if (!cell) {
        cell = { id, bounds: new THREE.Box3(), parts: [] };
        groups.set(id, cell);
      }
      cell.bounds.union(bounds);
      part.roofExclusions = structureParts
        .get(key)!
        .filter((p) => p.height > height + 0.05)
        .map((p) => p.polygon);
      cell.parts.push(part);
    }
    const cells = [...groups.values()];
    // Source-file reordering must not reshuffle the visible subset at a cell budget.
    for (const cell of cells)
      cell.parts.sort(
        (a, b) =>
          a.key.localeCompare(b.key) ||
          a.minHeight - b.minHeight ||
          a.height - b.height ||
          a.polygon[0][0][0] - b.polygon[0][0][0] ||
          a.polygon[0][0][1] - b.polygon[0][0][1],
      );
    return cells;
  }

  /** QA-only replacement hook; the normal build cannot enable this adapter. */
  setQAModuleAdapter(adapter: ArchitectureQAAdapter | null) {
    if (process.env.VANCOUVER_VISUAL_QA !== '1' || this.disposed) {
      adapter?.dispose();
      return false;
    }
    if (adapter === this.qaAdapter) return true;
    const cells = new Set([
      ...(this.qaAdapter?.affectedCells ?? []),
      ...(adapter?.affectedCells ?? []),
    ]);
    this.qaAdapter?.dispose();
    this.qaAdapter = adapter;
    this.invalidateQAStreetCells(cells);
    return true;
  }
  invalidateQAStreetCells(cells: ReadonlySet<string>) {
    if (process.env.VANCOUVER_VISUAL_QA !== '1' || this.disposed) return;
    this.invalidateCells(cells, 'street');
  }
  /** Reversible comparison control; production defaults to accepted assets. */
  setRooftopEnabled(enabled: boolean) {
    if (this.rooftopEnabled === enabled || this.disposed) return;
    this.rooftopEnabled = enabled;
    this.last.set(Infinity, Infinity, Infinity);
  }
  private invalidateRoofCells(cells: ReadonlySet<string>) {
    this.invalidateCells(cells, 'roof');
  }
  /** Evict both tiers when the owner of a regional footprint leaves cache. */
  invalidateCells(cells: ReadonlySet<string>, tier?: ArchitectureTier) {
    if (!cells.size) return;
    const affected = (record: RecordState) =>
      (!tier || record.tier === tier) && cells.has(record.cell.id);
    if (this.build && affected(this.build.record)) this.cancelBuild();
    this.pending = this.pending.filter((record) => !affected(record));
    for (const record of this.records.values())
      if (affected(record)) this.release(record);
    this.last.set(Infinity, Infinity, Infinity);
  }
  update(force = false, opening = false) {
    if (this.disposed) return;
    this.invalidateRoofCells(this.rooftopEquipment.takeInvalidated());
    if (process.env.VANCOUVER_VISUAL_QA === '1' && this.qaAdapter?.update())
      this.invalidateQAStreetCells(this.qaAdapter.affectedCells);
    this.tick++;
    const q = this.e.settings.buildings ? this.e.settings.quality : 'off';
    const motion = this.e.sceneryMotion,
      policy = motion
        ? `${motion.auto}:${motion.allowNewDetails}:${motion.fast}`
        : '';
    if (
      force ||
      q !== this.quality ||
      policy !== this.motionPolicy ||
      (this.last.distanceToSquared(this.e.camera.position) > 30 * 30 &&
        (!motion ||
          motion.nowMs - this.selectionAt >= motion.selectionIntervalMs))
    ) {
      this.quality = q;
      this.motionPolicy = policy;
      this.selectionAt = motion?.nowMs ?? -Infinity;
      this.last.copy(this.e.camera.position);
      const ahead = motion
        ? new THREE.Vector3(...motion.lookAheadXYZ)
        : this.last;
      const distances = this.cells
        .map((cell) => ({
          cell,
          distance: cell.bounds.distanceToPoint(this.last),
          lead: cell.bounds.distanceToPoint(ahead),
        }))
        .sort(
          (a, b) =>
            a.distance - b.distance || a.cell.id.localeCompare(b.cell.id),
        );
      const roofRange = architectureRange(q);
      const streetRange = q === 'ultra' ? 550 : q === 'high' ? 300 : 0;
      const selected: {
        cell: ArchitectureCell;
        tier: ArchitectureTier;
        distance: number;
      }[] = [];
      for (const [tier, range, limit] of [
        ['roof', roofRange, q === 'ultra' ? 20 : q === 'high' ? 16 : 6],
        ['street', streetRange, q === 'ultra' ? 10 : 7],
      ] as const) {
        if (!range) continue;
        selected.push(
          ...distances
            .filter((p) =>
              motion
                ? this.selected.has(`${p.cell.id}/${tier}`)
                  ? p.distance < range + (tier === 'roof' ? 80 : 50)
                  : motion.allowNewDetails &&
                    p.lead < range &&
                    p.distance < range + 90
                : p.distance < range,
            )
            .sort(
              (a, b) =>
                (motion
                  ? Number(this.selected.has(`${b.cell.id}/${tier}`)) -
                    Number(this.selected.has(`${a.cell.id}/${tier}`))
                  : 0) ||
                a.lead - b.lead ||
                a.cell.id.localeCompare(b.cell.id),
            )
            .slice(0, limit)
            .map((p) => ({ ...p, tier })),
        );
      }
      if (
        !motion ||
        motion.allowNewDetails ||
        q === 'off' ||
        !this.rooftopEnabled
      )
        this.rooftopEquipment.configure(
          selected
            .filter((p) => p.tier === 'roof')
            .map((p) => ({ id: p.cell.id, distance: p.distance })),
          this.rooftopEnabled && !this.e.compatibleGraphics ? q : 'off',
        );
      this.invalidateRoofCells(this.rooftopEquipment.takeInvalidated());
      // Nearby street architecture is ready before more distant rooftop decoration.
      selected.sort(
        (a, b) =>
          a.distance +
          (a.tier === 'roof' ? 100 : 0) -
          (b.distance + (b.tier === 'roof' ? 100 : 0)),
      );
      this.selected = new Set(selected.map((p) => `${p.cell.id}/${p.tier}`));
      if (this.build && !this.selected.has(this.build.record.id))
        this.cancelBuild();
      this.pending = [];
      for (const { cell, tier } of selected) {
        const id = `${cell.id}/${tier}`;
        let record = this.records.get(id);
        if (!record) {
          record = {
            id,
            cell,
            tier,
            group: new THREE.Group(),
            ready: false,
            lastUsed: this.tick,
            count: 0,
            rooftopUnits: 0,
          };
          record.group.name = `Architecture ${id}`;
          record.group.visible = false;
          this.records.set(id, record);
        }
        record.lastUsed = this.tick;
        if (!record.ready && record !== this.build?.record)
          this.pending.push(record);
      }
      for (const record of this.records.values()) {
        const visible = record.ready && this.selected.has(record.id);
        if (record.group.visible !== visible)
          this.e.renderer.shadowMap.needsUpdate = true;
        record.group.visible = visible;
      }
      this.evict();
    }
    this.pump(opening);
    this.refreshStats();
  }

  private *qaStreetWork(
    parts: readonly ArchitecturePart[],
    sources: WeakMap<ArchitectureBox, ArchitecturePart>,
  ) {
    if (process.env.VANCOUVER_VISUAL_QA !== '1') return;
    for (const part of parts)
      for (const box of architectureWork([part], 'street')) {
        if (box) sources.set(box, part);
        yield box;
      }
  }
  private pump(opening: boolean) {
    const motion = this.e.sceneryMotion,
      budget = this.e.detailWorkBudget;
    if (motion && !motion.allowNewDetails) return;
    if (!this.build && !this.pending.length) return;
    const allowance = Math.min(
      ARCHITECTURE_BUDGET.buildMs,
      motion?.preparationBudgetMs ?? ARCHITECTURE_BUDGET.buildMs,
      budget?.remainingMs() ?? ARCHITECTURE_BUDGET.buildMs,
    );
    if (allowance <= 0) return;
    // During opening, the former step cap could take 19 frames to finish
    // one dense facade even when each step took only microseconds. Use the
    // same 1.25 ms deadline and still attach at most one cell per frame.
    if (opening && !this.build && this.pending.length > 1) {
      const camera = this.e.camera;
      camera.updateWorldMatrix(true, false);
      this.frustum.setFromProjectionMatrix(
        this.projection.multiplyMatrices(
          camera.projectionMatrix,
          camera.matrixWorldInverse,
        ),
      );
      // Re-evaluate when starting a cell, including turns in place. Only
      // change the order, preserving the city's exact selection and limits.
      const first = this.pending.findIndex((record) =>
        this.frustum.intersectsBox(record.cell.bounds),
      );
      if (first > 0) this.pending.unshift(...this.pending.splice(first, 1));
    }
    const steps = motion?.fast
      ? 8
      : motion?.moving
        ? 32
        : opening
          ? ARCHITECTURE_BUDGET.openingStepsPerFrame
          : ARCHITECTURE_BUDGET.maxStepsPerFrame;
    const work = () => this.pumpWork(allowance, steps);
    if (budget) budget.run(work, { admission: !this.build });
    else work();
  }
  private pumpWork(budgetMs: number, steps: number) {
    if (!this.build) {
      const record = this.pending.shift();
      if (!record) return;
      const qaSourceParts =
        process.env.VANCOUVER_VISUAL_QA === '1' && record.tier === 'street'
          ? new WeakMap<ArchitectureBox, ArchitecturePart>()
          : undefined;
      this.build = {
        qaSourceParts,
        record,
        work:
          record.tier === 'roof'
            ? roofCellWork(
                record.cell.parts,
                ARCHITECTURE_BUDGET.roofInstancesPerCell,
                this.e.camera.position.toArray(),
              )
            : qaSourceParts
              ? this.qaStreetWork(record.cell.parts, qaSourceParts)
              : architectureWork(record.cell.parts, record.tier),
        masonry: [],
        metal: [],
      };
    }
    const build = this.build,
      start = performance.now();
    const limit =
      build.record.tier === 'roof'
        ? ARCHITECTURE_BUDGET.roofInstancesPerCell
        : ARCHITECTURE_BUDGET.streetInstancesPerCell;
    let complete = false;
    for (let step = 0; step < steps; step++) {
      const value = build.work.next();
      if (value.done) {
        complete = true;
        break;
      }
      if (value.value) build[value.value.surface].push(value.value);
      if (build.masonry.length + build.metal.length >= limit) {
        this.stats.droppedAtBudget++;
        build.work.return(undefined);
        complete = true;
        break;
      }
      if (performance.now() - start >= budgetMs) break;
    }
    this.stats.maxPlanMs = Math.max(
      this.stats.maxPlanMs,
      performance.now() - start,
    );
    if (!complete) return;
    const attachStart = performance.now();
    for (const surface of ['masonry', 'metal'] as const) {
      let boxes = build[surface];
      if (!boxes.length) continue;
      if (build.record.tier === 'roof' && surface === 'metal') {
        const replacement = this.rooftopEquipment.assemble(
          boxes,
          build.record.cell.id,
          this.e.camera.position,
        );
        if (replacement?.units) {
          boxes = boxes.filter((_, index) => !replacement.consumed.has(index));
          for (const mesh of replacement.meshes) build.record.group.add(mesh);
          // Count source descriptors to preserve the original hard admission cap.
          build.record.count += replacement.consumed.size;
          build.record.rooftopUnits = replacement.units;
        }
      }
      if (process.env.VANCOUVER_VISUAL_QA === '1' && this.qaAdapter) {
        const replacement = this.qaAdapter.assemble(boxes, {
          id: build.record.id,
          tier: build.record.tier,
          surface,
          sourcePart: (box) => build.qaSourceParts?.get(box),
        });
        if (replacement) {
          const valid = [...replacement.consumed].every(
            (index) =>
              Number.isInteger(index) && index >= 0 && index < boxes.length,
          );
          const count = replacement.meshes.reduce(
            (sum, mesh) => sum + mesh.count,
            0,
          );
          if (!valid || count !== replacement.consumed.size)
            throw new Error(
              'QA architecture replacements must preserve population',
            );
          boxes = boxes.filter((_, index) => !replacement.consumed.has(index));
          for (const mesh of replacement.meshes) build.record.group.add(mesh);
          build.record.count += count;
        }
      }
      if (!boxes.length) continue;
      const mesh = new THREE.InstancedMesh(
        this.geometry,
        this.materials[surface],
        boxes.length,
      );
      mesh.name = `${build.record.id}/${surface}`;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      for (let i = 0; i < boxes.length; i++) {
        const b = boxes[i];
        this.position.set(b.x, b.y, b.z);
        this.rotation.setFromAxisAngle(this.axis, b.yaw);
        this.scale.set(b.width, b.height, b.depth);
        this.matrix.compose(this.position, this.rotation, this.scale);
        mesh.setMatrixAt(i, this.matrix);
        mesh.setColorAt(i, this.color.setHex(b.color));
      }
      mesh.computeBoundingBox();
      mesh.computeBoundingSphere();
      build.record.group.add(mesh);
      build.record.count += boxes.length;
    }
    build.record.ready = true;
    build.record.group.visible = this.selected.has(build.record.id);
    this.root.add(build.record.group);
    this.e.renderer.shadowMap.needsUpdate = true;
    // CPU matrix/bounds attachment only; actual GPU/driver cost is measured in
    // the normal renderer's frame-time observer, not mislabeled here as upload.
    this.stats.maxAttachmentMs = Math.max(
      this.stats.maxAttachmentMs,
      performance.now() - attachStart,
    );
    this.build = null;
    this.evict();
    if (process.env.VANCOUVER_VISUAL_QA === '1') this.qaAdapter?.didAttach?.();
  }

  private cancelBuild() {
    this.build?.work.return(undefined);
    this.build = null;
  }
  private release(record: RecordState) {
    record.group.traverse((o) => {
      if (o instanceof THREE.InstancedMesh) {
        if (process.env.VANCOUVER_VISUAL_QA === '1')
          o.userData.releaseArchitectureCandidate?.();
        o.dispose();
      }
    });
    record.group.clear();
    record.group.removeFromParent();
    this.records.delete(record.id);
  }
  private evict() {
    const removable = [...this.records.values()]
      .filter((r) => !this.selected.has(r.id) && r !== this.build?.record)
      .sort((a, b) => a.lastUsed - b.lastUsed);
    while (
      this.records.size > ARCHITECTURE_BUDGET.cachedCells &&
      removable.length
    )
      this.release(removable.shift()!);
  }
  private refreshStats() {
    this.stats.selectedCells = this.selected.size;
    this.stats.pendingCells = this.pending.length + Number(this.build !== null);
    this.stats.buildingCells = Number(this.build !== null);
    this.stats.readySelectedCells = 0;
    this.stats.readyCells = 0;
    this.stats.visibleCells = 0;
    this.stats.visibleInstances = 0;
    this.stats.rooftopUnits = 0;
    this.stats.allocatedInstances = 0;
    for (const record of this.records.values()) {
      this.stats.readyCells += Number(record.ready);
      this.stats.allocatedInstances += record.count;
      if (record.group.visible) {
        this.stats.readySelectedCells++;
        this.stats.visibleCells++;
        this.stats.visibleInstances += record.count;
        this.stats.rooftopUnits += record.rooftopUnits;
      }
    }
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    if (process.env.VANCOUVER_VISUAL_QA === '1') this.qaAdapter?.dispose();
    this.qaAdapter = null;
    this.cancelBuild();
    this.pending.length = 0;
    this.selected.clear();
    for (const record of this.records.values()) this.release(record);
    this.root.removeFromParent();
    this.rooftopEquipment.dispose();
    this.geometry.dispose();
    this.materials.masonry.dispose();
    this.materials.metal.dispose();
    this.refreshStats();
  }
}
