import * as T from 'three';
import { createCanopyGeometry } from './assets/tree-canopy';
import { readPack, type District } from './startup-cache';
import { readPositions } from './startup-vertices';
import { nearbyCells } from './startup-focus';

type Point = { x: number; z: number };
type Region = {
  group: T.Group;
  terrain: T.Mesh;
  models: T.Mesh;
  forest: T.Group;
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
  baseForest!: Int16Array;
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
  private material = new T.MeshBasicMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    toneMapped: false,
  });
  private foliage = new T.MeshBasicMaterial({
    vertexColors: true,
    toneMapped: false,
  });
  private bark = new T.MeshBasicMaterial({
    color: 0x695745,
    toneMapped: false,
  });
  private shapes?: T.BufferGeometry[];
  private buildings = true;
  private trees = true;
  private baseColor = new T.Color(0x695745);
  private frustum = new T.Frustum();
  private projection = new T.Matrix4();
  private box = new T.Box3();
  constructor(
    private scene: T.Scene,
    private districts: District[],
    private treeLimit: number,
    private invalidate: () => void,
  ) {
    this.material.customProgramCacheKey = () => 'atlas-local-map';
    this.material.onBeforeCompile = (s) => {
      s.vertexShader =
        'varying vec2 tileXZ;\n' +
        s.vertexShader.replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\ntileXZ=position.xz;',
        );
      s.fragmentShader =
        'varying vec2 tileXZ;\n' +
        s.fragmentShader.replace(
          '#include <color_fragment>',
          `#include <color_fragment>
      if(any(lessThan(tileXZ,vec2(-300.))) || any(greaterThanEqual(tileXZ,vec2(300.)))) discard;`,
        );
    };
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
  settings(buildings: boolean, trees: boolean, tint: T.Color) {
    this.buildings = buildings;
    this.trees = trees;
    this.material.color.copy(tint);
    this.foliage.color.copy(tint);
    this.bark.color.copy(this.baseColor).multiply(tint);
    for (const entry of this.cache.values()) {
      entry.models.visible = buildings;
      entry.forest.visible = trees;
    }
  }
  private forest(extra: Int16Array, x: number, z: number) {
    // A region only downloads trees absent from the panorama. Reuse the
    // panorama positions for local crowns under the same half-open mask.
    const base = this.baseForest,
      positions: number[] = [];
    for (let i = 0; i < base.length; i += 4) {
      const dx = base[i] / 4 - x,
        dz = base[i + 2] / 4 - z;
      if (dx >= -300 && dx < 300 && dz >= -300 && dz < 300)
        positions.push(base[i], base[i + 1], base[i + 2], base[i + 3]);
    }
    const data = new Int16Array(positions.length + extra.length);
    data.set(positions);
    data.set(extra, positions.length);
    const group = new T.Group();
    if (!data.length) return group;
    const shapes = (this.shapes ??= [
      createCanopyGeometry(true),
      createCanopyGeometry(false, 'distant'),
      new T.CylinderGeometry(0.13, 0.2, 0.64, 5),
    ]);
    let conifers = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i] < 0) conifers++;
    const sizes = [conifers, data.length / 4 - conifers, data.length / 4];
    const meshes = shapes.map(
      (shape, i) =>
        new T.InstancedMesh(
          shape,
          i === 2 ? this.bark : this.foliage,
          sizes[i],
        ),
    );
    const counts = [0, 0, 0],
      mat = new T.Matrix4(),
      scale = new T.Vector3(),
      color = new T.Color();
    for (let i = 0; i < data.length; i += 4) {
      const tx = data[i] / 4 - x,
        ty = data[i + 1] / 4,
        tz = data[i + 2] / 4 - z;
      const h = Math.abs(data[i + 3]) / 4,
        kind = data[i + 3] < 0 ? 0 : 1;
      const idx = counts[kind]++;
      mat
        .makeRotationY(i * 0.375)
        .scale(scale.setScalar(h))
        .setPosition(tx, ty, tz);
      meshes[kind].setMatrixAt(idx, mat);
      color
        .setHex(kind ? 0x67894e : 0x396249)
        .multiplyScalar(0.85 + 0.095 * (idx % 5));
      meshes[kind].setColorAt(idx, color);
      mat.makeScale(h * 0.065, h, h * 0.065).setPosition(tx, ty + 0.31 * h, tz);
      meshes[2].setMatrixAt(i / 4, mat);
    }
    for (const mesh of meshes) group.add(mesh);
    return group;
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
    const { x, z, trees, layers } = meta;
    if (
      x !== d.x ||
      z !== d.z ||
      layers.length !== 2 ||
      !Number.isSafeInteger(trees) ||
      trees < 0 ||
      trees > this.treeLimit ||
      trees * 8 > buffer.byteLength
    )
      throw Error('Invalid region');
    let offset = trees * 8;
    const geometry = (layer: number) => {
      const { count, unique, scale } = layers[layer];
      if (
        !Number.isSafeInteger(count) ||
        count < 0 ||
        count % 3 ||
        !Number.isSafeInteger(unique) ||
        unique < 0 ||
        unique > count ||
        !(scale > 0)
      )
        throw Error('Invalid local mesh');
      const { coords, indices, next } = readPositions(
        buffer,
        offset,
        count,
        unique,
      );
      const pos = new Float32Array(3 * count);
      for (let i = 0; i < count; i++) {
        const j = indices[i];
        pos[i * 3] = coords[j] / scale;
        pos[i * 3 + 1] = coords[j + unique] / 64;
        pos[i * 3 + 2] = coords[j + unique * 2] / scale;
      }
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.BufferAttribute(pos, 3));
      g.setAttribute(
        'color',
        new T.BufferAttribute(new Uint8Array(buffer, next, 3 * count), 3, true),
      );
      offset = next + 3 * count;
      return new T.Mesh(g, this.material);
    };
    const terrain = geometry(0),
      models = geometry(1);
    if (offset !== buffer.byteLength)
      throw Error('Unexpected local map length');
    const forest = this.forest(new Int16Array(buffer, 0, trees * 4), x, z);
    const group = new T.Group();
    group.position.set(x, 0, z);
    models.visible = this.buildings;
    forest.visible = this.trees;
    group.add(terrain, models, forest);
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
      performance.mark('atlas.region-rendered.' + this.frame.region!.file);
      this.frame = undefined;
    }
  }
  // One optional lane after the subject has painted. Neighbours can never
  // occupy the foreground slot, interrupt travel or delay the main world.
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
    r.terrain.geometry.dispose();
    r.models.geometry.dispose();
    for (const m of r.forest.children)
      if (m instanceof T.InstancedMesh) m.dispose();
  }
  dispose() {
    this.closed = true;
    this.clear();
    this.cache.forEach((r) => this.release(r));
    this.cache.clear();
    this.shapes?.forEach((s) => s.dispose());
    this.material.dispose();
    this.foliage.dispose();
    this.bark.dispose();
  }
}
