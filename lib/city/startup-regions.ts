import * as T from 'three';
import type { CityEngine } from './engine';
import type { RoadMaterialKind } from './road-surfaces';
import { RegionMeshes } from './startup-region-mesh';
import { StartupForest, type ForestCell } from './startup-forest';
import { cityPack, readPack, type District } from './startup-cache';
import { StartupHarbour } from './startup-harbour';
import { DistrictFocus, screenShare } from './startup-focus';
import type { AutoQualityMode } from './auto-quality';
import {
  DistrictLayer,
  visibleStreetSlots,
  type StartupConnection,
} from './startup-residency';
import { DistrictMask, districtShader } from './startup-mask';
import { DistrictRenderer, type DistrictView } from './startup-district-render';
import { getCityMaterialLibrary, retryCityMaterials } from './material-library';
import {
  preloadTreeTextures,
  reservePrimaryTextures,
} from './progressive-textures';
import { QUALITY } from './quality';
import { SurfaceDecoder } from './startup-decoder';
import type { StartupShortcuts } from './startup-shortcuts';

type Point = { x: number; z: number };
type Region = {
  group: T.Group;
  terrain: T.Group;
  models: T.Group;
  forest: ForestCell;
  trees: number;
};
const inside =
  districtShader +
  `bool hasRegion(vec2 p) { return districtAt(p).r > .5; }
`;

export class StartupRegions {
  private meshes: RegionMeshes;
  private forests: StartupForest;
  private renderer: DistrictRenderer;
  private harbour: StartupHarbour;
  private controller = new AbortController();
  private decoder?: SurfaceDecoder;
  readonly mask: DistrictMask;
  private focus: DistrictFocus<District>;
  private land: DistrictLayer<Region>;
  private streets: DistrictLayer<DistrictView>;
  private wanted: District[] = [];
  private planned = false;
  // Presets can share a tile and still have different frusta.
  replan() {
    this.next = 0;
    this.planned = false;
    this.focus.reset();
  }
  get completeView() {
    if (
      !this.planned ||
      !this.wanted.length ||
      !this.harbour.ready ||
      !this.meshes.allLandmarksReady ||
      !this.land.covers(this.wanted) ||
      !this.streets.covers(this.wanted, (v) => v.texturesReady)
    )
      return 0;
    this.report();
    return this.wanted.length;
  }
  private get visible() {
    return this.land.visible;
  }
  get active() {
    return this.visible.length > 0;
  }
  get view() {
    return this.selected && this.streets.get(this.selected);
  }
  roadMaterial(kind: RoadMaterialKind) {
    return this.renderer.roadMaterial(kind);
  }
  pavements(focus: Point) {
    const distance = (d: District) => Math.hypot(focus.x - d.x, focus.z - d.z);
    return this.streets.visible
      .filter(
        (d) =>
          d === this.selected ||
          (Math.abs(d.x - focus.x) < 445 && Math.abs(d.z - focus.z) < 445),
      )
      .sort((a, b) => distance(a) - distance(b))
      .slice(0, 4)
      .map((d) => this.streets.get(d)!.pavement);
  }
  get extraTrees() {
    return this.visible.reduce((n, d) => n + this.land.get(d)!.trees, 0);
  }
  get extraBuildings() {
    return this.streets.visible.reduce(
      (n, d) => n + this.streets.get(d)!.extraBuildings,
      0,
    );
  }
  get landmarksReady() {
    return this.meshes.landmarksReady;
  }
  setLandmarks(sites: unknown) {
    this.meshes.setLandmarks(sites);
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
  private selected?: District;
  private frame?: District;
  private next = 0;
  private closed = false;
  private buildings = true;
  private trees = true;
  private frustum = new T.Frustum();
  private projection = new T.Matrix4();
  private box = new T.Box3();
  constructor(
    private city: CityEngine,
    private scene: T.Scene,
    districts: District[],
    private treeLimit: number,
    private invalidate: () => void,
    shortcuts: StartupShortcuts,
    private onView: () => void,
  ) {
    this.meshes = new RegionMeshes(city, this.invalidate);
    this.forests = new StartupForest(city, scene, invalidate);
    this.renderer = new DistrictRenderer(city);
    this.harbour = new StartupHarbour(
      city,
      scene,
      invalidate,
      () => this.surfaceDecoder(),
      cityPack?.harbour,
    );
    this.mask = new DistrictMask(districts);
    this.focus = new DistrictFocus(districts);
    globalThis.addEventListener?.(
      'online',
      () => {
        this.land.reconnect();
        this.streets.reconnect();
        this.next = 0;
      },
      { signal: this.controller.signal },
    );
    const attach = (v: { group: T.Group }, show: boolean) => {
      if (show) scene.add(v.group);
      else v.group.removeFromParent();
    };
    const changed = () => {
      this.mask.update(this.visible, this.streets.visible);
      this.city.renderer.shadowMap.needsUpdate = true;
      invalidate();
    };
    this.land = new DistrictLayer<Region>(
      20,
      (d, signal, urgent) => this.load(d, signal, urgent),
      attach,
      (r) => this.release(r),
      () => {
        this.meshes.showLandmarks(this.scene, this.visible);
        this.forests.show(this.visible.map((d) => this.land.get(d)!.forest));
        changed();
      },
    );
    this.streets = new DistrictLayer<DistrictView>(
      20,
      async (d, signal, urgent) => {
        const packet = await shortcuts.read(d, signal, urgent);
        signal.throwIfAborted();
        // Transfer a copy only for larger packets. Small shoreline cells are
        // faster to decode directly than waiting for worker startup.
        const decoded =
          packet.buffer.byteLength > 48000
            ? await this.surfaceDecoder().read(packet)
            : undefined;
        signal.throwIfAborted();
        const view = this.renderer.read(packet, d, decoded ?? undefined);
        view.buildings.visible = this.buildings;
        return view;
      },
      attach,
      (view) => this.renderer.release(view),
      changed,
    );
  }
  private surfaceDecoder() {
    return (this.decoder ??= new SurfaceDecoder(this.controller.signal));
  }
  // The overview's ground and landmark batches remain resident as fallback.
  maskBase(material: T.MeshBasicMaterial, forest = false) {
    const previous = material.onBeforeCompile.bind(material);
    const key = material.customProgramCacheKey();
    material.customProgramCacheKey = () =>
      key + (forest ? '-forest-mask' : '-map-mask');
    material.onBeforeCompile = (s, renderer) => {
      previous(s, renderer);
      s.uniforms.districtMask = { value: this.mask.texture };
      if (forest) {
        s.vertexShader =
          inside +
          s.vertexShader.replace(
            '#include <project_vertex>',
            `#include <project_vertex>
        if(hasRegion(instanceMatrix[3].xz)) gl_Position=vec4(2.,2.,2.,1.);`,
          );
      } else {
        this.meshes.maskBase(s, inside);
      }
    };
  }
  settings(buildings: boolean, trees: boolean) {
    this.buildings = buildings;
    this.trees = trees;
    this.forests.visible = trees;
    this.streets.forEach((view) => {
      view.buildings.visible = buildings;
    });
    this.land.forEach((entry) => {
      entry.models.visible = buildings;
      entry.forest.group.visible = trees;
    });
  }
  private async load(d: District, signal: AbortSignal, urgent: boolean) {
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
    return { group, terrain, models, forest, trees };
  }
  clear() {
    this.selected = this.frame = undefined;
    this.wanted = [];
    this.meshes.showLandmarks(this.scene, []);
    this.focus.reset();
    for (const layer of [this.land, this.streets]) {
      layer.retain([]);
      layer.show([]);
    }
  }
  ready(d: District) {
    return !d.region || this.visible.includes(d);
  }
  private publish(d: District, terrain: boolean) {
    if (this.closed || !this.wanted.includes(d)) return;
    if (terrain) this.land.show(this.wanted);
    else this.streets.show(this.wanted);
    if (d === this.selected) {
      if (terrain) this.frame = d;
      else this.onView();
    }
    this.invalidate();
  }
  async select(
    d: District,
    signal: AbortSignal,
    reason: string,
    camera: T.PerspectiveCamera,
  ) {
    this.selected = d;
    this.planned = false;
    const resume = reservePrimaryTextures(this.city, signal);
    try {
      if (d.atlas) {
        getCityMaterialLibrary(this.city);
        this.surfaceDecoder();
      }
      const { settings } = this.city;
      const range = QUALITY[settings.quality].treeDistance;
      if (
        d.forest &&
        settings.trees &&
        range > 0 &&
        Math.hypot(
          Math.max(0, Math.abs(camera.position.x - d.x) - 300),
          Math.max(0, Math.abs(camera.position.z - d.z) - 300),
          Math.max(0, camera.position.y - 130),
        ) < range
      )
        preloadTreeTextures(this.city);
      this.frame = undefined;
      // Do not remove the previous draw while a replacement is still in flight.
      this.wanted = [
        d,
        ...this.wanted.filter((cell) => cell !== d).slice(0, 15),
      ];
      this.meshes.showLandmarks(this.scene, this.wanted);
      this.next = 0;
      if (d.region) performance.mark('atlas.region-request.' + d.region.file);
      const land =
        d.region &&
        this.land.select(d, signal).then(
          () => {
            if (!signal.aborted) this.publish(d, true);
          },
          () => {
            if (!signal.aborted)
              performance.mark('atlas.region-fallback.' + d.region!.file);
          },
        );
      const streets = this.streets.select(d, signal).then(
        () => {
          if (!signal.aborted) this.publish(d, false);
        },
        () => {
          if (!signal.aborted)
            performance.mark('atlas.detail-fallback.' + reason);
        },
      );
      await Promise.all([land, streets]);
      if (!signal.aborted) await this.painted();
    } finally {
      resume();
    }
  }
  submitted() {
    this.meshes.submitted();
    // Advance the two fallbacks together. A quick terrain response should
    // not discard the old streets while the new ones still lack a material.
    if (
      this.selected &&
      this.ready(this.selected) &&
      this.streets.visible.includes(this.selected) &&
      this.view?.texturesUsable
    ) {
      this.land.submitted();
      this.streets.submitted();
    }
    if (this.frame) {
      performance.mark('atlas.region-lit.' + this.frame.region!.file);
      performance.mark('atlas.region-rendered.' + this.frame.region!.file);
      this.frame = undefined;
    }
  }
  prepare(camera: T.PerspectiveCamera) {
    this.renderer.update(camera);
    // Keep existing secondary detail while the first land and street
    // draw has priority over new neighbour and harbour requests.
    const allowNeighbours =
      !!this.selected &&
      !!this.view &&
      !this.frame &&
      this.ready(this.selected);
    this.meshes.update(camera, allowNeighbours, this.streets.visible);
    this.harbour.update(camera, !!this.selected, allowNeighbours);
    if (!this.active) return;
    this.forests.update(camera);
  }
  update(
    now: number,
    camera: T.PerspectiveCamera,
    focus: Point,
    mode: AutoQualityMode,
  ) {
    const primary = this.selected;
    if (!primary || this.frame || now < this.next || this.closed) return;
    retryCityMaterials(this.city);
    const network = (
      navigator as Navigator & {
        connection?: StartupConnection;
      }
    ).connection;
    const limited = network?.saveData || network?.effectiveType?.includes('2g');
    this.next = now + (limited ? 220 : 65);
    camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(
      this.projection.multiplyMatrices(
        camera.projectionMatrix,
        camera.matrixWorldInverse,
      ),
    );
    const distance = Math.hypot(
      camera.position.x - focus.x,
      camera.position.z - focus.z,
      camera.position.y,
    );
    const limit = network?.saveData
      ? 1
      : limited
        ? 4
        : this.city.compatibleGraphics
          ? 6
          : Math.min(16, 6 + Math.ceil(distance / 190));
    const latency = Math.max(this.land.latencyMs, this.streets.latencyMs);
    const wanted = this.focus.plan(
      primary,
      now,
      focus,
      camera.position,
      (cell) => {
        this.box.min.set(cell.x - 300, -20, cell.z - 300);
        this.box.max.set(cell.x + 300, 260, cell.z + 300);
        return (
          this.frustum.intersectsBox(this.box) &&
          screenShare(this.box, this.projection)
        );
      },
      this.visible,
      limit,
      mode,
      latency,
    );
    this.planned = true;
    this.wanted = wanted;
    this.land.show(wanted);
    this.streets.show(wanted);
    const terrain = wanted.filter((d) => d.region);
    // Consume only spare capacity after both visible layers are present.
    // No background packets on constrained connections or during stalls.
    const ahead =
      limited ||
      network?.effectiveType === '3g' ||
      latency > 2000 ||
      !this.land.covers(terrain) ||
      !this.streets.covers(wanted)
        ? []
        : this.focus.prefetch.slice(0, this.city.compatibleGraphics ? 1 : 3);
    this.land.fill(
      terrain,
      now,
      (d) => this.publish(d, true),
      ahead.filter((d) => d.region),
    );
    const slots = visibleStreetSlots(
      network,
      this.city.compatibleGraphics,
      latency,
    );
    this.streets.fill(
      wanted,
      now,
      (d) => {
        this.publish(d, false);
        // Fill a vacant lane at the next render, never inside the decode task.
        if (slots === 2) this.next = 0;
      },
      ahead,
      slots,
    );
    this.report();
  }
  private report() {
    const canvas = this.city.renderer.domElement;
    const { geometries, textures } = this.city.renderer.info.memory;
    const state = [
      this.wanted.length,
      this.visible.length,
      this.streets.visible.length,
      this.land.size,
      this.streets.size,
      geometries,
      textures,
    ].join(',');
    if (canvas.dataset.regions !== state) canvas.dataset.regions = state;
  }
  private release(r: Region) {
    r.group.removeFromParent();
    this.meshes.release(r.terrain, r.models);
    this.forests.release(r.forest);
  }
  dispose() {
    this.closed = true;
    this.clear();
    this.controller.abort();
    this.land.dispose();
    this.streets.dispose();
    this.harbour.dispose();
    this.renderer.dispose();
    this.mask.texture.dispose();
    delete this.city.renderer.domElement.dataset.regions;
    this.meshes.dispose();
    this.forests.dispose();
  }
}
