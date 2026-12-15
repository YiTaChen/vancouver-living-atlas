import * as T from 'three';
import type { CityEngine } from './engine';
import { RegionMeshes } from './startup-region-mesh';
import { StartupForest, type ForestCell } from './startup-forest';
import { readPack, type District } from './startup-cache';
import { nearbyCells } from './startup-focus';

type Point = { x: number; z: number };
type Region = {
  group: T.Group;
  terrain: T.Group;
  models: T.Group;
  forest: ForestCell;
  trees: number;
};
const empty = 1e6;
const inside = `
uniform vec2 atlasCells[3];
bool hasRegion(vec2 p) {
  vec2 centre = floor((p+300.)/600.)*600.;
  return all(equal(centre,atlasCells[0])) || all(equal(centre,atlasCells[1])) || all(equal(centre,atlasCells[2]));
}
`;

// Only the render layer is replaced. Placement, collision and handoff still
// use their verified surfaces, never the quantized trees or decorative meshes.
export class StartupRegions {
  private meshes: RegionMeshes;
  private forests: StartupForest;
  get active() {
    return this.visible.length > 0;
  }
  get extraTrees() {
    return this.visible.reduce((n, d) => n + this.cache.get(d)!.trees, 0);
  }
  async painted() {
    await new Promise<void>((resolve) => {
      const frame = requestAnimationFrame(() => {
        clearTimeout(timer);
        resolve();
      });
      const timer = setTimeout(() => {
        cancelAnimationFrame(frame);
        resolve();
      }, 100);
    });
  }
  private centres = [
    new T.Vector2(empty, empty),
    new T.Vector2(empty, empty),
    new T.Vector2(empty, empty),
  ];
  private cache = new Map<District, Region>();
  private visible: District[] = [];
  private selected?: District;
  private frame?: District;
  private next = 0;
  private nearby?: { district: District; controller: AbortController };
  private failed = new Set<District>();
  private closed = false;
  private buildings = true;
  private trees = true;
  private frustum = new T.Frustum();
  private projection = new T.Matrix4();
  private box = new T.Box3();
  constructor(
    private city: CityEngine,
    private scene: T.Scene,
    private districts: District[],
    private treeLimit: number,
    private invalidate: () => void,
  ) {
    this.meshes = new RegionMeshes(city);
    this.forests = new StartupForest(city, scene, invalidate);
  }
  // The overview's ground and landmark batches remain resident as fallback.
  maskBase(material: T.MeshBasicMaterial, forest = false) {
    const previous = material.onBeforeCompile.bind(material);
    const key = material.customProgramCacheKey();
    material.customProgramCacheKey = () =>
      key + (forest ? '-forest-mask' : '-map-mask');
    material.onBeforeCompile = (s, renderer) => {
      previous(s, renderer);
      s.uniforms.atlasCells = { value: this.centres };
      if (forest) {
        s.vertexShader =
          inside +
          s.vertexShader.replace(
            '#include <project_vertex>',
            `#include <project_vertex>
        if(hasRegion(instanceMatrix[3].xz)) gl_Position=vec4(2.,2.,2.,1.);`,
          );
      } else {
        s.fragmentShader =
          inside +
          s.fragmentShader.replace(
            '#include <color_fragment>',
            `#include <color_fragment>
        if(hasRegion(atlasPos.xz))discard;`,
          );
      }
    };
  }
  settings(buildings: boolean, trees: boolean) {
    this.buildings = buildings;
    this.trees = trees;
    this.forests.visible = trees;
    for (const entry of this.cache.values()) {
      entry.models.visible = buildings;
      entry.forest.group.visible = trees;
    }
  }
  private async load(d: District, signal: AbortSignal, urgent: boolean) {
    const cached = this.cache.get(d);
    if (cached) {
      this.cache.delete(d);
      this.cache.set(d, cached);
      return;
    }
    const { meta, buffer } = await readPack(d.region!, signal, urgent, 4000);
    signal.throwIfAborted();
    const { x, z, trees, layers, localTrees } = meta;
    if (
      x !== d.x ||
      z !== d.z ||
      !Array.isArray(layers) ||
      layers.length !== 2 ||
      !Number.isSafeInteger(trees) ||
      trees < 0 ||
      trees > this.treeLimit ||
      !Number.isSafeInteger(localTrees) ||
      localTrees < trees ||
      localTrees * 24 > buffer.byteLength
    )
      throw Error('Invalid region');
    const { terrain, models } = this.meshes.read(meta, buffer, localTrees * 24);
    const forest = this.forests.create(buffer, localTrees, x, z);
    const group = new T.Group();
    group.position.set(x, 0, z);
    models.visible = this.buildings;
    forest.group.visible = this.trees;
    group.add(terrain, models, forest.group);
    this.cache.set(d, { group, terrain, models, forest, trees });
    if (this.cache.size > 6) {
      for (const [cell, region] of this.cache)
        if (!this.visible.includes(cell) && cell !== d) {
          this.release(region);
          this.cache.delete(cell);
          break;
        }
    }
  }
  private show(cells: District[]) {
    this.visible = cells.filter((d) => this.cache.has(d));
    for (const [d, region] of this.cache) {
      if (this.visible.includes(d)) {
        if (!region.group.parent) this.scene.add(region.group);
      } else region.group.removeFromParent();
    }
    this.forests.show(this.visible.map((d) => this.cache.get(d)!.forest));
    this.city.renderer.shadowMap.needsUpdate = true;
    this.centres.forEach((v, i) =>
      v.set(this.visible[i]?.x ?? empty, this.visible[i]?.z ?? empty),
    );
    this.invalidate();
  }
  clear() {
    this.nearby?.controller.abort();
    this.nearby = undefined;
    this.selected = this.frame = undefined;
    this.show([]);
  }
  ready(d: District) {
    return !d.region || this.cache.has(d);
  }
  async select(d: District, signal: AbortSignal) {
    if (!d.region) return;
    this.selected = d;
    performance.mark('atlas.region-request.' + d.region.file);
    try {
      await this.load(d, signal, true);
      signal.throwIfAborted();
      if (this.closed || this.selected !== d) return;
      this.show([d]);
      this.frame = d;
      this.next = performance.now() + 120;
    } catch {
      if (!signal.aborted)
        performance.mark('atlas.region-fallback.' + d.region.file);
    }
  }
  submitted() {
    if (this.frame) {
      performance.mark('atlas.region-lit.' + this.frame.region!.file);
      performance.mark('atlas.region-rendered.' + this.frame.region!.file);
      this.frame = undefined;
    }
  }
  // One optional lane after the subject has painted. Neighbours can never
  // occupy the foreground slot, interrupt travel or delay the main world.
  prepare(camera: T.PerspectiveCamera) {
    if (!this.active) return;
    this.meshes.update(camera);
    this.forests.update(camera);
  }
  update(now: number, camera: T.PerspectiveCamera, focus: Point) {
    const primary = this.selected;
    if (
      !primary ||
      this.frame ||
      !this.visible.length ||
      now < this.next ||
      this.closed
    )
      return;
    this.next = now + 160;
    if (
      (navigator as Navigator & { connection?: { saveData?: boolean } })
        .connection?.saveData
    )
      return;
    this.frustum.setFromProjectionMatrix(
      this.projection.multiplyMatrices(
        camera.projectionMatrix,
        camera.matrixWorldInverse,
      ),
    );
    const neighbours = nearbyCells(
      this.districts,
      primary,
      focus,
      camera.position,
      (cell) => {
        this.box.min.set(cell.x - 300, -20, cell.z - 300);
        this.box.max.set(cell.x + 300, 220, cell.z + 300);
        return !!cell.region && this.frustum.intersectsBox(this.box);
      },
    );
    const wanted = [primary, ...neighbours];
    const available = wanted.filter((c) => this.cache.has(c));
    if (
      available.length !== this.visible.length ||
      available.some((c) => !this.visible.includes(c))
    )
      this.show(available);
    const d = neighbours.find((c) => !this.cache.has(c) && !this.failed.has(c));
    if (this.nearby?.district === d) return;
    this.nearby?.controller.abort();
    this.nearby = undefined;
    if (!d) return;
    const controller = new AbortController();
    this.nearby = { district: d, controller };
    void this.load(d, controller.signal, false)
      .then(() => {
        if (!controller.signal.aborted && this.selected === primary)
          this.show(wanted);
      })
      .catch(() => {
        if (!controller.signal.aborted) this.failed.add(d);
      })
      .finally(() => {
        if (this.nearby?.controller === controller) this.nearby = undefined;
      });
  }
  private release(r: Region) {
    r.group.removeFromParent();
    this.meshes.release(r.terrain, r.models);
    this.forests.release(r.forest);
  }
  dispose() {
    this.closed = true;
    this.clear();
    this.cache.forEach((r) => this.release(r));
    this.cache.clear();
    this.meshes.dispose();
    this.forests.dispose();
  }
}
