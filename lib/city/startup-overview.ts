import * as T from 'three';
import { sampleAtmosphere } from './atmosphere';
import type { OverviewInset } from './minimap';
import type { CityEngine } from './engine';
import { readPack, type District } from './startup-cache';
import type { StartupQueue } from './startup-queue';
import { readPositions } from './startup-vertices';

import { StartupShortcuts } from './startup-shortcuts';
import { StartupTravel } from './startup-travel';
import type { StartupInputs } from './startup-inputs';
import type { Departure } from './startup-destinations';
const inputEvents = [
  'pointermove',
  'pointerdown',
  'pointerup',
  'pointercancel',
  'lostpointercapture',
  'wheel',
  'keydown',
  'blur',
];

/** Shares the real camera, controls, WebGL context and coordinate system.
 * Temporary street samples are scoped to the opening controllers. */
export class StartupOverview {
  readonly travel: StartupTravel;
  private shortcuts: StartupShortcuts;
  private viewFrame?: string;
  private warmTimer?: ReturnType<typeof setTimeout>;
  private shadow: T.DataTexture;
  private scene = new T.Scene();
  private frame = 0;
  private changed = true;
  private lastHud = -Infinity;
  private sampledAt = performance.now();
  private renderedFrames = 0;
  private night = 0;
  private baseBuildings: number;
  private baseTrees: number;
  private extraTreeLimit: number;
  private updateForest: (extra?: Int16Array) => void;
  readonly inset?: OverviewInset;
  private syncLayers: () => void;
  private tint: (night: number, overcast: boolean) => void;
  private inputAt = -Infinity;
  private resumeAt = 0;
  private before = new T.Vector3();
  private responded = false;
  private pending = false;
  private priorMin: number;
  private priorPolar: number;
  private lastWidth = 0;
  private lastHeight = 0;
  private held = new Set<number>();
  private focusTimer?: ReturnType<typeof setTimeout>;
  private tile?: District;
  private visual?: T.Mesh;
  private drawn?: string;
  private reason?: string;
  private surface: T.MeshBasicMaterial;
  private centre = new T.Vector2(1e6, 1e6);
  private recent = new Map<string, T.BufferGeometry>();
  private departure?: { x: number; z: number };
  get priorityTarget() {
    return this.departure ?? this.city.controls.target;
  }
  private input = (ev: Event) => {
    if (!ev.isTrusted) return;
    const canvas = ev.target === this.city.renderer.domElement;
    const pointer = ev as PointerEvent;
    const wasHeld = this.held.has(pointer.pointerId);
    if (ev.type === 'blur' && ev.target === window) this.held.clear();
    if (ev.type === 'pointerdown' && canvas) this.held.add(pointer.pointerId);
    if (['pointerup', 'pointercancel', 'lostpointercapture'].includes(ev.type))
      this.held.delete(pointer.pointerId);
    if (ev.type === 'blur' || ev.type === 'lostpointercapture') return;
    // A short pause is common between successive drags and wheel bursts.
    // Only the expensive main-thread stages are held back. Network, worker
    // decode and the selected district all continue.
    if (
      wasHeld ||
      (canvas && (ev.type === 'wheel' || ev.type === 'pointerdown'))
    )
      this.resumeAt = performance.now() + 1500;
    // Include the approach to the controls and pauses with a button held.
    this.inputAt = performance.now();
    if (
      !canvas ||
      !(ev.type === 'wheel' || (ev.type === 'pointermove' && pointer.buttons))
    )
      return;
    clearTimeout(this.focusTimer);
    if (!this.departure && !this.travel.mode)
      this.focusTimer = setTimeout(() => {
        const { camera, controls } = this.city;
        if (camera.position.distanceTo(controls.target) < 1450)
          this.focus('camera', controls.target);
        else if (this.tile) this.focus(null);
      }, 130);
    if (!this.responded && !this.pending) {
      this.pending = true;
      this.before.copy(this.city.camera.position);
      performance.mark('atlas.first-input');
    }
  };
  private invalidate = () => {
    this.changed = true;
  };
  constructor(
    private city: CityEngine,
    packet: Awaited<ReturnType<typeof readPack>>,
    private districts: District[],
    private queue: StartupQueue,
  ) {
    const { meta, buffer } = packet;
    this.inset = meta.inset;
    // Use the source counts of this particular bake, never the final scene's
    // in-progress construction counters.
    this.baseBuildings = meta.buildings ?? 0;
    this.baseTrees = meta.trees;
    this.extraTreeLimit = meta.extraTrees ?? 0;
    const scene = this.scene;
    scene.background = new T.Color(0xc4deea);
    scene.fog = new T.FogExp2(0xc4deea, 0.000035);
    const sea = new T.Mesh(
      new T.PlaneGeometry(70000, 70000),
      new T.MeshBasicMaterial({ color: 0x24647a, toneMapped: false }),
    );
    sea.rotation.x = -Math.PI / 2;
    scene.add(sea);
    const shadow = (this.shadow = new T.DataTexture(
      new Uint8Array(buffer, buffer.byteLength - meta.size ** 2),
      meta.size,
      meta.size,
      T.RedFormat,
    ));
    shadow.magFilter = shadow.minFilter = T.LinearFilter;
    shadow.needsUpdate = true;
    const surface = (this.surface = new T.MeshBasicMaterial({
      vertexColors: true,
      side: T.DoubleSide,
      toneMapped: false,
    }));
    // Directional lighting is baked in linear space. Floor bands are evaluated
    // only on walls and fade with pixel footprint to avoid moiré in the skyline.
    const light = (material: T.MeshBasicMaterial, walls: boolean) => {
      material.customProgramCacheKey = () =>
        walls ? 'atlas-wall' : 'atlas-street';
      material.onBeforeCompile = (s) => {
        if (!walls) s.uniforms.districtCentre = { value: this.centre };
        s.uniforms.sunMap = { value: shadow };
        s.uniforms.sunProjection = {
          value: new T.Vector3(...meta.sunXZ, meta.span),
        };
        s.vertexShader =
          (walls ? 'attribute float wall;' : '') +
          `varying vec4 atlasPos;
      ` +
          s.vertexShader.replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
       atlasPos=vec4((modelMatrix*vec4(position,1.)).xyz,${walls ? 'wall' : '0.'});`,
          );
        s.fragmentShader =
          `varying vec4 atlasPos;
      uniform vec2 districtCentre;
      uniform sampler2D sunMap;
      uniform vec3 sunProjection;
      ` +
          s.fragmentShader.replace(
            '#include <color_fragment>',
            `#include <color_fragment>
      ${walls ? '' : 'if(distance(cameraPosition,atlasPos.xyz)<45.||all(lessThan(abs(atlasPos.xz-districtCentre),vec2(299.))))discard;'}
      vec2 uvSun=(atlasPos.xz-atlasPos.y*sunProjection.xy)/sunProjection.z+.5;
      float occ=smoothstep(3.,10.,texture2D(sunMap,uvSun).r*255.-atlasPos.y);
      diffuseColor.rgb*=mix(vec3(1.),vec3(.48,.56,.66),occ);
      float floorNo=atlasPos.y/3.2;
      float w=max(fwidth(floorNo),.001);
      float band=1.-smoothstep(.25-w,.25+w,abs(fract(floorNo)-.5));
      // Derive narrow panes from the wall plane only at street distances.
      vec3 normalWall=cross(dFdx(atlasPos.xyz),dFdy(atlasPos.xyz));
      float along=abs(normalWall.x)>abs(normalWall.z)?atlasPos.z:atlasPos.x;
      float pane=along/1.8;
      float widthPx=max(fwidth(pane),.001);
      float grid=1.-smoothstep(.34-widthPx,.34+widthPx,abs(fract(pane)-.5));
      float nearWall=1.-smoothstep(.14,.48,widthPx);
      float windowMask=atlasPos.w*band*(1.-smoothstep(.35,1.1,w));
      vec3 glazing=diffuseColor.rgb*.23+vec3(.026,.071,.093);
      vec3 wallColour=mix(diffuseColor.rgb*.55,mix(diffuseColor.rgb*.83,glazing,grid),nearWall);
      diffuseColor.rgb=mix(diffuseColor.rgb,wallColour,windowMask);`,
          );
      };
    };
    light(surface, true);
    const col = new T.Color();
    let offset = 0;
    const buildings = new T.Group(),
      landmarks = new T.Group();
    scene.add(buildings, landmarks);
    let land!: T.Mesh;
    for (const [index, { count, scale, unique }] of meta.layers.entries()) {
      const p = new Float32Array(count * 3),
        color = new Uint8Array(buffer, offset, count * 3),
        walls = new Uint8Array(buffer, offset + count * 3, count);
      const { coords, indices, next } = readPositions(
        buffer,
        offset + count * 4,
        count,
        unique,
      );
      offset = next;
      for (let i = 0; i < count; i++) {
        const k = indices[i];
        p[i * 3] = coords[k] / scale;
        p[i * 3 + 1] = coords[k + unique] / 8;
        p[i * 3 + 2] = coords[k + 2 * unique] / scale;
      }
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.BufferAttribute(p, 3));
      g.setAttribute('color', new T.BufferAttribute(color, 3, true));
      g.setAttribute('wall', new T.BufferAttribute(walls, 1));
      const mesh = new T.Mesh(g, surface);
      mesh.frustumCulled = false;
      if (index === 1) land = mesh;
      if (index === 3) buildings.add(mesh);
      else if (index === 4) landmarks.add(mesh);
      else scene.add(mesh);
    }
    offset += offset % 2;
    const street = new T.BufferGeometry();
    street.setAttribute(
      'position',
      new T.BufferAttribute(new Int16Array(buffer, offset, meta.streets), 3),
    );
    const ribbons = new T.Mesh(
      street,
      new T.MeshBasicMaterial({
        color: 0x727575,
        side: T.DoubleSide,
        toneMapped: false,
      }),
    );
    light(ribbons.material, false);
    ribbons.scale.setScalar(0.25);
    scene.add(ribbons);
    const trees = new Int16Array(
      buffer,
      offset + meta.streets * 2,
      meta.trees * 4,
    );
    const canopy = new T.InstancedMesh(
      new T.IcosahedronGeometry(1, 0),
      new T.MeshBasicMaterial({ toneMapped: false }),
      meta.trees + this.extraTreeLimit,
    );
    const trunks = new T.InstancedMesh(
      new T.CylinderGeometry(0.11, 0.19, 1, 5),
      new T.MeshBasicMaterial({ color: 0x685240 }),
      meta.trees + this.extraTreeLimit,
    );
    const mat = new T.Matrix4();
    const placeTrees = (trees: Int16Array, start: number) => {
      for (let j = 0; j < trees.length; j += 4) {
        const i = start + j / 4,
          h = Math.abs(trees[j + 3]) / 4;
        const needle = trees[j + 3] < 0;
        const stem = Math.min(h * 0.7, Math.max(3.5, h * 0.4)),
          crown = (h - stem) / 2;
        mat.makeScale(1, stem + crown, 1);
        mat.setPosition(
          trees[j] / 4,
          trees[j + 1] / 4 + (stem + crown) / 2,
          trees[j + 2] / 4,
        );
        trunks.setMatrixAt(i, mat);
        const width = h * (needle ? 0.23 : 0.34);
        mat.makeScale(width, crown, width);
        mat.setPosition(
          trees[j] / 4,
          trees[j + 1] / 4 + stem + crown,
          trees[j + 2] / 4,
        );
        canopy.setMatrixAt(i, mat);
        canopy.setColorAt(
          i,
          col
            .setHex(needle ? 0x315c45 : 0x63844f)
            .multiplyScalar(0.8 + 0.12 * (i % 5)),
        );
      }
    };
    placeTrees(trees, 0);
    // Only the selected cell occupies the tail of these buffers. Reusing
    // the same two draw calls avoids allocating a mesh for every district.
    this.updateForest = (extra) => {
      const n = extra ? extra.length / 4 : 0;
      canopy.count = trunks.count = this.baseTrees + n;
      if (!n || !extra) return;
      placeTrees(extra, this.baseTrees);
      for (const attr of [
        canopy.instanceMatrix,
        trunks.instanceMatrix,
        canopy.instanceColor!,
      ]) {
        attr.clearUpdateRanges();
        attr.addUpdateRange(this.baseTrees * attr.itemSize, n * attr.itemSize);
        attr.needsUpdate = true;
      }
    };
    this.updateForest();
    canopy.frustumCulled = trunks.frustumCulled = false;
    scene.add(canopy, trunks);
    this.syncLayers = () => {
      buildings.visible = landmarks.visible = city.settings.buildings;
      canopy.visible = trunks.visible = city.settings.trees;
      const detail = this.visual?.geometry;
      if (detail)
        detail.setDrawRange(
          0,
          city.settings.buildings ? Infinity : detail.userData.pavement,
        );
    };
    this.tint = (night, overcast) => {
      const light = (overcast ? 0.74 : 1) * (1 - 0.86 * night);
      surface.color.setRGB(light, light, light + 0.1 * night);
      for (const material of [
        sea.material,
        ribbons.material,
        canopy.material,
        trunks.material,
      ]) {
        const original = (material.userData.day ??= material.color.clone());
        material.color.copy(original).multiplyScalar(light);
      }
      const haze = scene.background as T.Color;
      haze
        .setHex(overcast ? 0x95a5b3 : 0xc4deea)
        .multiplyScalar(1 - 0.97 * night);
      scene.fog?.color.copy(haze);
    };
    this.syncLayers();
    const controls = city.controls;
    this.priorMin = controls.minDistance;
    this.priorPolar = controls.maxPolarAngle;
    controls.minDistance = 260;
    controls.maxPolarAngle = Math.PI * 0.405;
    controls.addEventListener('change', this.invalidate);
    for (const type of inputEvents)
      window.addEventListener(type, this.input, {
        capture: true,
        passive: true,
      });
    this.shortcuts = new StartupShortcuts(districts, queue);
    this.travel = new StartupTravel(
      city,
      scene,
      { land, buildings, landmarks, sea },
      queue,
      this.invalidate,
      (id, x, z) => {
        this.departure = { x, z };
        this.focus(id, this.departure);
      },
    );
    this.draw();
    this.resumeAt = performance.now() + 1100;
  }
  settingsChanged(night: number) {
    this.syncLayers();
    this.night = night;
    this.tint(night, this.city.atmosphere === 'overcast');
    this.changed = true;
  }
  screenshot() {
    this.city.renderer.render(
      this.scene,
      this.travel.camera ?? this.city.camera,
    );
    return this.city.renderer.domElement.toDataURL('image/png');
  }
  private draw = () => {
    const { renderer, camera, controls, container } = this.city;
    if (this.city.disposed || this.city.contextLost) return;
    this.frame = requestAnimationFrame(this.draw);
    if (document.hidden || this.city.pageSuspended) return;
    if (!this.travel.active) controls.update();
    this.travel.update();
    const time = performance.now();
    this.city.minimap?.draw(time, false, this.travel.minimapTarget);
    if (time - this.lastHud >= 125) {
      this.lastHud = time;
      const clock = this.city.clock;
      const before = Math.floor(clock.hour * 60);
      clock.tick(time);
      const minuteChanged = before !== Math.floor(clock.hour * 60);
      // Advance the same clock without updating the full sky or shadows in
      // the background. The overview only needs a redraw around twilight.
      if (minuteChanged) {
        const next = sampleAtmosphere(clock.hour).night;
        if (next !== this.night) this.settingsChanged(next);
      }
      const distance = Math.round(camera.position.distanceTo(controls.target));
      const heading = controls.getAzimuthalAngle();
      const stats = this.city.stats;
      const interval = time - this.sampledAt;
      const sample = interval >= 750;
      if (sample) {
        // Static maps draw on demand. A single invalidation isn't a frame rate.
        stats.fps =
          this.renderedFrames > 1
            ? Math.round((this.renderedFrames * 1000) / interval)
            : 0;
        this.sampledAt = time;
        this.renderedFrames = 0;
      }
      if (
        sample ||
        distance !== stats.distance ||
        heading !== stats.heading ||
        !stats.clock ||
        minuteChanged
      ) {
        stats.distance = distance;
        stats.heading = heading;
        stats.clock = this.city.clock.snapshot();
        const detail = this.visual?.geometry.userData;
        // Background construction owns city.stats. Publish only the visible
        // layers here and leave the final scene counters intact for handoff.
        this.city.onStats({
          ...stats,
          buildings: this.baseBuildings + (detail?.buildings ?? 0),
          trees: this.baseTrees + (detail?.trees?.length ?? 0) / 4,
        });
      }
    }
    if (
      !this.changed &&
      this.lastWidth === container.clientWidth &&
      this.lastHeight === container.clientHeight
    )
      return;
    this.lastWidth = container.clientWidth;
    this.lastHeight = container.clientHeight;
    this.changed = false;
    const update = renderer.shadowMap.needsUpdate;
    try {
      renderer.render(this.scene, this.travel.camera ?? camera);
      this.renderedFrames++;
      this.travel.submitted();
      this.city.updateLabels();
      if (this.viewFrame) {
        performance.mark('atlas.view-rendered.' + this.viewFrame);
        this.viewFrame = undefined;
      }
    } finally {
      renderer.shadowMap.needsUpdate = update;
    }
    if (this.drawn) {
      performance.mark('atlas.detail-rendered.' + this.drawn);
      this.city.startupModels?.warm(this.drawn);
      this.drawn = undefined;
    }
    if (
      this.pending &&
      camera.position.distanceToSquared(this.before) > 0.0001
    ) {
      this.responded = true;
      this.pending = false;
      performance.mark('atlas.camera-response');
    }
  };
  view(id: string) {
    this.changed = true;
    this.viewFrame = id;
    this.resumeAt = performance.now() + 850;
    this.departure = undefined;
    this.focus(id === 'overview' ? null : id, this.city.controls.target);
  }
  interactive() {
    this.shortcuts.interactive();
    // Prepare the actors in the first quiet gap only. A continuous drag
    // must never pay for speculative controller or shader initialization.
    const quiet = () =>
      !this.held.size &&
      !this.travel.mode &&
      !this.queue.paused &&
      performance.now() - this.inputAt > 600;
    this.warmTimer = setTimeout(() => {
      if (quiet()) this.travel.warm(quiet);
    }, 1150);
  }
  connect(inputs: StartupInputs) {
    this.travel.connect(inputs);
    this.shortcuts.start(inputs.shared);
  }
  tool(mode: string, load: () => Promise<unknown>) {
    // Imports are shared by the normal controllers. Only the current intent
    // may consume them; a superseding choice releases the queue immediately.
    performance.mark('atlas.request-tool.' + mode);
    void this.queue.prioritize(async (signal) => {
      // A stalled dynamic import must not prevent the main world from
      // loading. The real controller awaits the same module on entry.
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const loaded = await Promise.race([
          load().then(() => true),
          new Promise<false>((resolve) => {
            timer = setTimeout(() => resolve(false), 4000);
          }),
        ]);
        if (!signal.aborted)
          performance.mark(
            (loaded ? 'atlas.module-ready.' : 'atlas.module-wait.') + mode,
          );
      } catch {
        if (!signal.aborted) performance.mark('atlas.module-retry.' + mode);
      } finally {
        clearTimeout(timer);
      }
    });
  }
  suggest() {
    if (this.travel.mode) this.shortcuts.select(this.travel.mode);
    this.travel.suggest();
  }
  trip(mode: Departure | null, event?: PointerEvent, shortcut = false) {
    this.viewFrame = undefined;
    this.queue.cancel();
    this.departure = undefined;
    this.focus(null, undefined, shortcut);
    this.resumeAt = performance.now() + 850;
    this.travel.select(mode, event);
    if (shortcut && mode) this.suggest();
  }
  private focus(
    reason: string | null,
    target?: { x: number; z: number },
    switchingToPreset = false,
  ) {
    clearTimeout(this.focusTimer);
    this.inputAt = performance.now();
    let selected: District | undefined;
    if (reason && target) {
      let nearest = 850;
      for (const d of this.districts) {
        const distance = Math.hypot(d.x - target.x, d.z - target.z);
        if (distance < nearest) {
          nearest = distance;
          selected = d;
        }
      }
    }
    if (!switchingToPreset) this.shortcuts.interrupt(selected);
    if (this.reason !== reason || selected !== this.tile)
      this.city.startupModels?.cancel();
    if (selected === this.tile) {
      if (!selected) this.queue.cancel();
      if (reason && selected && reason !== 'camera') {
        this.reason = reason;
        if (this.visual) {
          this.drawn = reason;
          this.changed = true;
        }
      }
      return;
    }
    this.reason = reason ?? undefined;
    this.tile = selected;
    if (this.visual) this.scene.remove(this.visual);
    this.visual = undefined;
    this.updateForest();
    this.lastHud = -Infinity;
    this.travel.surface();
    this.drawn = undefined;
    this.centre.setScalar(1e6);
    this.changed = true;
    if (!selected) {
      this.queue.cancel();
      return;
    }
    const part = selected;
    performance.mark('atlas.detail-request.' + reason);
    void this.queue.prioritize(async (signal) => {
      try {
        let geometry = this.recent.get(part.file);
        if (!geometry) {
          const { meta, buffer } = await this.shortcuts.read(part, signal);
          signal.throwIfAborted();
          const {
            count,
            x,
            z,
            trees = 0,
            buildings = 0,
            bodyVertices = 0,
            station = 0,
          } = meta;
          const treeBytes = trees * 8;
          const pavement = count - station * 3 - bodyVertices;
          if (
            x !== part.x ||
            z !== part.z ||
            !Number.isInteger(count) ||
            count % 3 ||
            ![trees, buildings, bodyVertices, station].every(
              (v) => Number.isSafeInteger(v) && v >= 0,
            ) ||
            trees > this.extraTreeLimit ||
            bodyVertices % 3 ||
            pavement < 0 ||
            buffer.byteLength !== treeBytes + count * 9 + bodyVertices
          )
            throw Error('Invalid district');
          const q = new Int16Array(buffer, treeBytes, count * 3),
            p = new Float32Array(count * 3);
          for (let i = 0; i < count; i++) {
            p[3 * i] = x + q[i] / 32;
            p[3 * i + 1] = q[count + i] / 64;
            p[3 * i + 2] = z + q[2 * count + i] / 32;
          }
          geometry = new T.BufferGeometry();
          geometry.userData.pavement = pavement;
          geometry.userData.buildings = buildings;
          geometry.userData.trees = new Int16Array(buffer, 0, trees * 4);
          const walls = new Uint8Array(count);
          walls.set(
            new Uint8Array(buffer, treeBytes + count * 9, bodyVertices),
            count - bodyVertices,
          );
          geometry.setAttribute('position', new T.BufferAttribute(p, 3));
          geometry.setAttribute('wall', new T.BufferAttribute(walls, 1));
          geometry.setAttribute(
            'color',
            new T.BufferAttribute(
              new Uint8Array(buffer, treeBytes + count * 6, count * 3),
              3,
              true,
            ),
          );
        }
        this.recent.delete(part.file);
        this.recent.set(part.file, geometry);
        if (this.recent.size > 3) {
          const oldest = this.recent.keys().next().value!;
          this.recent.get(oldest)!.dispose();
          this.recent.delete(oldest);
        }
        this.visual = new T.Mesh(geometry, this.surface);
        this.visual.frustumCulled = false;
        this.updateForest(geometry.userData.trees);
        this.syncLayers();
        this.lastHud = -Infinity;
        // Only pavement may participate in placement or street heights.
        // Both the station and the optional building shells follow it.
        const road = new T.BufferGeometry();
        road.setAttribute('position', geometry.attributes.position);
        road.setDrawRange(0, geometry.userData.pavement);
        this.travel.surface(new T.Mesh(road, this.surface));
        this.scene.add(this.visual);
        this.centre.set(part.x, part.z);
        this.changed = true;
        this.drawn = this.reason;
        // Draw runs first in the next frame. Keep background slots parked until then.
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, 100);
          requestAnimationFrame(() => {
            clearTimeout(timer);
            resolve();
          });
        });
      } catch {
        if (signal.aborted) return;
        this.tile = undefined;
        performance.mark('atlas.detail-fallback.' + reason);
      }
    });
  }
  // Never impose a fixed maximum gesture duration. Allow the lightweight
  // network and worker jobs to progress while the user controls the map.
  async yieldForInput() {
    while (!this.city.disposed && !this.city.contextLost) {
      if (this.queue.paused) await this.queue.unblocked();
      const now = performance.now();
      if (
        !this.held.size &&
        !this.travel.interacting &&
        now >= this.resumeAt &&
        now - this.inputAt >= 280
      )
        return;
      await new Promise<void>((resolve) => setTimeout(resolve, 32));
    }
  }
  dispose() {
    clearTimeout(this.warmTimer);
    this.shortcuts.dispose();
    this.travel.dispose();
    cancelAnimationFrame(this.frame);
    const controls = this.city.controls;
    controls.removeEventListener('change', this.invalidate);
    controls.minDistance = this.priorMin;
    controls.maxPolarAngle = this.priorPolar;
    for (const type of inputEvents)
      window.removeEventListener(type, this.input, true);
    clearTimeout(this.focusTimer);
    this.queue.cancel();
    if (this.visual) this.scene.remove(this.visual);
    this.recent.forEach((g) => g.dispose());
    this.recent.clear();
    const materials = new Set<T.Material>();
    this.scene.traverse((m) => {
      if (!(m instanceof T.Mesh)) return;
      if (m instanceof T.InstancedMesh) m.dispose();
      m.geometry.dispose();
      materials.add(m.material);
    });
    materials.forEach((m) => m.dispose());
    this.shadow.dispose();
    this.scene.clear();
  }
}
