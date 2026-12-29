import * as T from 'three';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import type { CityEngine } from './engine';
import { CanopyMotion } from './assets/tree-canopy';

// One extra RGBA16F + depth attachment, at most 36 MiB. The live layers
// still go through the same full-size lighting, output and FXAA passes.
const MAX_PIXELS = 3 * 1024 * 1024;

export class OrbitRenderPass extends RenderPass {
  private surface?: T.WebGLRenderTarget;
  private disabled = false;
  private view = new T.Matrix4();
  private projection = new T.Matrix4();
  private previousPose = false;
  private moved = false;
  private valid = false;
  private light = -1;
  private accumulation = -1;
  private layers = -1;
  private stations = -1;
  private beacon = false;
  private readonly base: T.Group[];

  constructor(private city: CityEngine) {
    super(city.scene, city.camera);
    this.base = [city.terrain, city.buildings, city.roads, city.vegetation];
  }

  private stationary() {
    const camera = this.camera;
    camera.updateMatrixWorld();
    // Compare at GPU precision. Damping leaves round-off in the double
    // precision camera transform even after the projected view has settled.
    const sameProjection = this.projection.equals(camera.projectionMatrix);
    let sameView = true;
    const view = camera.matrixWorldInverse.elements;
    for (let i = 0; i < 16; i++) {
      const value = Math.fround(view[i]);
      if (value !== this.view.elements[i]) sameView = false;
      this.view.elements[i] = value;
    }
    this.projection.copy(camera.projectionMatrix);
    this.moved = this.previousPose && !sameView;
    this.previousPose = true;
    return sameProjection && sameView;
  }

  override render(...args: Parameters<RenderPass['render']>) {
    const [renderer, , target, , mask] = args;
    const city = this.city;
    if (
      mask ||
      this.renderToScreen ||
      this.overrideMaterial ||
      this.scene.overrideMaterial ||
      this.scene !== city.scene ||
      this.camera !== city.camera ||
      !city.water ||
      city.settings.mode !== 'orbit' ||
      city.rocket?.active ||
      city.rocket?.placing ||
      city.rocket?.repairing ||
      renderer.shadowMap.enabled ||
      this.camera.position.y < 1800 ||
      renderer.getScissorTest() ||
      target.samples ||
      !target.depthBuffer ||
      target.stencilBuffer ||
      target.width * target.height > MAX_PIXELS
    ) {
      this.valid = false;
      this.previousPose = false;
      return super.render(...args);
    }

    // Use the same depth tie order on moving and resting frames. The sea
    // normally draws first with LEQUAL, so land must still win shoreline ties.
    const water = city.water.material as T.Material;
    const depth = water.depthFunc;
    const [terrain, buildings, roads, trees] = this.base;
    const landOrder = terrain.renderOrder,
      streetOrder = roads.renderOrder,
      treeOrder = trees.renderOrder,
      buildingOrder = buildings.renderOrder;
    let crowns: CanopyMotion | undefined;
    try {
      for (const group of this.base) group.renderOrder = -1000;
      water.depthFunc = T.LessDepth;
      if (this.disabled || city.transition) {
        this.previousPose = false;
        this.valid = false;
        return super.render(...args);
      }
      if (!this.stationary()) {
        this.valid = false;
        // Never put a motion frame into the reusable colour/depth surface.
        // Use consecutive view matrices: the velocity tracker ignores large
        // displacements, common on a fast drag several kilometres overhead.
        const motion = city.sceneryMotion;
        if (
          this.moved &&
          trees.visible &&
          city.settings.qualityMode === 'auto' &&
          motion?.auto &&
          motion.mode === 'orbit' &&
          motion.altitudeM > 1800
        ) {
          crowns = CanopyMotion.forGroup(trees);
          crowns?.begin(this.camera, target.height);
        }
        return super.render(...args);
      }
      if (!this.draw(renderer, target)) return super.render(...args);
    } finally {
      crowns?.restore();
      terrain.renderOrder = landOrder;
      roads.renderOrder = streetOrder;
      trees.renderOrder = treeOrder;
      buildings.renderOrder = buildingOrder;
      water.depthFunc = depth;
    }
  }

  private draw(renderer: T.WebGLRenderer, target: T.WebGLRenderTarget) {
    const { scene, camera, city } = this;
    const trees = city.vegetation.visible;
    const buildings = city.buildings.visible;
    const layers =
      Number(trees) +
      2 * Number(buildings) +
      4 * Number(city.terrain.visible) +
      8 * Number(city.roads.visible) +
      16 * city.uniforms.festival.value;
    const stations = city.skyTrainTravel?.stations.ownerCount ?? 0;
    const snow = city.snowCover.depth.value;
    // Prospect Point Light is the only clock-driven terrain mesh. It has
    // a two-second isophase signal, independent of the daylight clock.
    const beacon = Math.fround(city.uniforms.time.value) % 2 <= 1;
    const gl = renderer.getContext() as WebGL2RenderingContext;
    if (
      this.surface &&
      (this.surface.width !== target.width ||
        this.surface.height !== target.height)
    )
      this.dispose();
    const fresh = !this.surface;
    this.surface ??= target.clone();
    const surface = this.surface;

    if (
      !this.valid ||
      this.light !== city.lastLightUpdate ||
      this.beacon !== beacon ||
      this.layers !== layers ||
      this.accumulation !== snow ||
      this.stations !== stations
    ) {
      // Keep the city's light pool in both draws. Removing a zero-intensity
      // light would cause Three to compile a whole new set of shaders.
      const live = scene.children.filter(
        (o) =>
          o.visible &&
          !this.base.some((base) => o === base) &&
          !(o instanceof T.Light),
      );
      this.valid = false;
      try {
        for (const o of live) o.visible = false;
        renderer.setRenderTarget(surface);
        renderer.render(scene, camera);
      } finally {
        for (const o of live) o.visible = true;
      }
      this.light = city.lastLightUpdate;
      this.beacon = beacon;
      this.layers = layers;
      this.accumulation = snow;
      this.stations = stations;
      this.valid = true;
    }
    // Only temporarily change the read binding. Three retains ownership
    // of the draw framebuffer and sees its original bindings on return.
    renderer.setRenderTarget(surface);
    const source = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
    renderer.setRenderTarget(target);
    const dest = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
    const { width, height } = target;
    try {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, source);
      gl.blitFramebuffer(
        0,
        0,
        width,
        height,
        0,
        0,
        width,
        height,
        gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT,
        gl.NEAREST,
      );
    } finally {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, dest);
    }
    if (fresh && (!source || !dest || gl.getError() !== gl.NO_ERROR)) {
      this.dispose();
      this.disabled = true;
      return false;
    }

    const background = scene.background;
    const clear = renderer.autoClear;
    const terrain = city.terrain.visible,
      streets = city.roads.visible;
    try {
      scene.background = null;
      renderer.autoClear = false;
      for (const group of this.base) group.visible = false;
      renderer.render(scene, camera);
    } finally {
      scene.background = background;
      renderer.autoClear = clear;
      city.terrain.visible = terrain;
      city.buildings.visible = buildings;
      city.roads.visible = streets;
      city.vegetation.visible = trees;
    }
    return true;
  }

  override setSize() {
    this.dispose();
  }

  override dispose() {
    this.valid = false;
    this.surface?.dispose();
    this.surface = undefined;
  }
}
