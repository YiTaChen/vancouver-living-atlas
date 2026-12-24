import * as T from 'three';
import type { CityEngine } from './engine';
import type { ArchitecturePart } from './architecture-plan';
import {
  ArchitecturalDetails,
  architectureRange,
  type ArchitectureCell,
} from './architecture-details';
import { getCityMaterialLibrary } from './material-library';
import { RooftopEquipment } from './rooftop-equipment';
import { readPack } from './startup-cache';
import { districtLighting } from './startup-street-lighting';
import { withRendererState } from './renderer-state';
import { prepareScenePrograms } from './prepare-scene-programs';

type Point = { x: number; z: number };
type Bounds = { min: number[]; max: number[] };
export type ArchitecturePacket = Bounds & { file: string; sha: string };
type Area = Point & {
  part: ArchitecturePacket;
  bounds: T.Box3;
  retryAt: number;
  cells?: ArchitectureCell[];
};
type SavedPart = Omit<ArchitecturePart, 'polygon' | 'roofExclusions'> & {
  polygon: number;
  roofExclusions: number[];
};
type Packet = Point & {
  shapes: ArchitecturePart['polygon'][];
  cells: (Bounds & { id: string; parts: SavedPart[] })[];
};

function bounds({ min, max }: Bounds) {
  const box = new T.Box3(new T.Vector3(...min), new T.Vector3(...max));
  if (box.isEmpty() || ![...min, ...max].every(Number.isFinite))
    throw Error('Invalid architecture bounds');
  return box;
}

function decode(area: Area, { x, z, shapes, cells }: Packet) {
  if (area.x !== x || area.z !== z || !cells.length)
    throw Error('Invalid architecture district');
  const polygon = (index: number) => {
    if (!(shapes[index]?.[0]?.length >= 3))
      throw Error('Invalid architecture footprint');
    return shapes[index];
  };
  return cells.map((cell) => ({
    id: cell.id,
    bounds: bounds(cell),
    parts: cell.parts.map((part) => ({
      ...part,
      polygon: polygon(part.polygon),
      roofExclusions: part.roofExclusions.map(polygon),
    })),
  }));
}

/** One native renderer shares its frame and instance budgets across all
 * resident districts. Downloads follow the already drawn building bodies. */
export class StartupArchitecture {
  readonly root = new T.Group();
  private areas = new Map<T.Group, Area>();
  private rendered = new Set<string>();
  private programs = new Map<string, Promise<void> | null>();
  private controller = new AbortController();
  private active: Area[] = [];
  private details?: ArchitecturalDetails;
  private pending?: { area: Area; controller: AbortController };
  private camera: T.PerspectiveCamera;

  constructor(
    private city: CityEngine,
    private invalidate: () => void,
    private read = readPack,
  ) {
    this.camera = city.camera;
  }

  install(models: T.Group, owner: Point, part: ArchitecturePacket) {
    if (!this.city.compatibleGraphics)
      this.areas.set(models, {
        x: owner.x,
        z: owner.z,
        part,
        bounds: bounds(part),
        retryAt: 0,
      });
  }

  // Native boxes share an instanced colour program. The optional rooftop kit
  // uses an atlas instead. Never synchronously query uniforms on the first
  // visible frame while a new program is still linking.
  private async prepare(mesh: T.InstancedMesh, key: string) {
    const { city } = this;
    const { renderer } = city;
    const { signal } = this.controller;
    try {
      await withRendererState(renderer, () => {
        // StartupLighting borrows the lights, fog and environment from
        // city.scene only during render. Here they are back on their owner.
        renderer.setRenderTarget(
          city.renderPass ? (city.composer?.readBuffer ?? null) : null,
        );
        return prepareScenePrograms(renderer, mesh, this.camera, {
          targetScene: city.scene,
          onlyNew: true,
          pollBudgetMs: 1,
          signal,
          unavailable: () => city.disposed || city.contextLost,
        });
      });
    } catch {
      if (!signal.aborted)
        performance.mark('atlas.architecture-shader-fallback.' + key);
    }
  }

  private admit(mesh: T.InstancedMesh) {
    const { renderer } = this.city;
    if (typeof renderer.compile !== 'function') return;
    const key =
      (mesh.instanceColor ? 'relief' : 'equipment') +
      Number(!!renderer.shadowMap.enabled);
    let wait = this.programs.get(key);
    if (wait === null) return;
    if (!wait) {
      // Preparation is optional. A failed poll must also release every
      // adjacent mesh waiting on this variant to Three's normal draw path.
      wait = this.prepare(mesh, key).then(() => {
        if (!this.controller.signal.aborted) this.programs.set(key, null);
      });
      this.programs.set(key, wait);
    }
    mesh.visible = false;
    void wait.then(() => {
      if (!mesh.parent || this.programs.get(key) !== null) return;
      mesh.visible = true;
      renderer.shadowMap.needsUpdate = true;
      this.invalidate();
    });
  }

  private create() {
    const { city } = this;
    const camera = () => this.camera;
    const details = new ArchitecturalDetails(
      {
        buildings: this.root,
        renderer: city.renderer,
        data: city.data,
        get camera() {
          return camera();
        },
        get settings() {
          return city.settings;
        },
      },
      new RooftopEquipment(() =>
        city.extraTextures ? getCityMaterialLibrary(city) : null,
      ),
      [],
    );
    for (const material of Object.values(details.materials)) {
      city.snowCover?.coat(material);
      districtLighting(city)?.wrapMaterial(material);
    }
    // A completed plan can still be outside the frustum. Count the first
    // colour draw of each district, excluding shadow and normal passes.
    details.root.addEventListener('childadded', ({ child }) => {
      const record = [...details.records.values()].find(
        (r) => r.group === child,
      );
      if (!record) return;
      const file = this.active.find((area) => area.cells?.includes(record.cell))
        ?.part.file;
      for (const mesh of child.children) {
        if (!(mesh instanceof T.InstancedMesh)) continue;
        this.admit(mesh);
        if (!file || this.rendered.has(file)) continue;
        const previous = mesh.onAfterRender.bind(mesh);
        mesh.onAfterRender = (...args) => {
          previous(...args);
          if (args[2] !== this.camera || args[4] !== mesh.material) return;
          mesh.onAfterRender = previous;
          if (this.rendered.has(file)) return;
          this.rendered.add(file);
          performance.mark('atlas.architecture-rendered.' + file);
        };
      }
    });
    return details;
  }

  update(camera: T.Camera, allow: boolean, streets: readonly Point[]) {
    if (!this.areas.size && !this.details) return;
    if (!(camera instanceof T.PerspectiveCamera)) return;
    this.camera = camera;
    const { settings } = this.city;
    const range = settings.buildings ? architectureRange(settings.quality) : 0;
    const distance = (a: Area) => a.bounds.distanceToPoint(camera.position);
    const nearby = [...this.areas.values()]
      .filter(
        (a) =>
          distance(a) < range &&
          streets.some((s) => s.x === a.x && s.z === a.z),
      )
      .sort((a, b) => distance(a) - distance(b));
    // Four nearest districts cover a street corner. Distant roofs continue
    // to use the body shader until the city renderer takes over.
    const wanted = nearby.slice(0, 4);
    if (this.pending && !wanted.includes(this.pending.area))
      this.pending.controller.abort();
    if (allow && !this.pending) {
      const now = performance.now();
      const area = wanted.find((a) => !a.cells && a.retryAt <= now);
      if (area) {
        const controller = new AbortController();
        this.pending = { area, controller };
        void this.load(area, controller.signal);
      }
    }
    const active = nearby.filter((a) => a.cells);
    const changed =
      active.length !== this.active.length ||
      active.some((a) => !this.active.includes(a));
    if (changed) {
      this.active = active;
      const details = (this.details ??= this.create());
      details.cells.length = 0;
      for (const area of active) details.cells.push(...area.cells!);
    }
    if (this.details) {
      const before = this.details.stats.visibleCells;
      this.details.update(changed, true);
      if (changed || before !== this.details.stats.visibleCells)
        this.invalidate();
    }
  }

  private async load(area: Area, signal: AbortSignal) {
    try {
      const { meta } = await this.read(area.part, signal, false, 4000);
      signal.throwIfAborted();
      area.cells = decode(area, meta);
      performance.mark('atlas.architecture-loaded.' + area.part.file);
      this.invalidate();
    } catch {
      if (!signal.aborted) {
        area.retryAt = performance.now() + 3000;
        performance.mark('atlas.architecture-fallback.' + area.part.file);
      }
    } finally {
      this.pending = undefined;
    }
  }

  release(models: T.Group) {
    const area = this.areas.get(models);
    if (area && area === this.pending?.area) this.pending.controller.abort();
    if (area?.cells)
      this.details?.invalidateCells(new Set(area.cells.map((cell) => cell.id)));
    this.areas.delete(models);
  }

  dispose() {
    this.pending?.controller.abort();
    this.controller.abort();
    this.programs.clear();
    this.details?.dispose();
    this.details = undefined;
    this.areas.clear();
    this.rendered.clear();
    this.active = [];
    this.root.removeFromParent();
  }
}
