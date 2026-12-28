import { orbitDamping } from './orbit-lifecycle';
import * as T from 'three';
import { sampleAtmosphere } from './atmosphere';
import type { OverviewInset } from './minimap';
import type { CityEngine } from './engine';
import { readPack, type District } from './startup-cache';
import type { StartupQueue } from './startup-queue';
import { readPositions } from './startup-vertices';

import type { RoadMaterialKind } from './road-surfaces';
import { districtShader } from './startup-mask';
import { StartupPanorama } from './startup-panorama';
import { StartupLighting } from './startup-lighting';
import { StartupRegions } from './startup-regions';
import { localView, nearestCell } from './startup-focus';
import { makeSeaGeometry, openingSea } from './water-waves';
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
  private base = new T.Group();
  private panorama = new StartupPanorama();
  private canCache = false;
  private seaMaterial = new T.MeshBasicMaterial({
    color: 0x24647a,
    toneMapped: false,
  });
  private frame = 0;
  private changed = true;
  private lastHud = -Infinity;
  private sampledAt = performance.now();
  private renderedFrames = 0;
  private previousOrbitFrame = 0;
  private sampleDrawAt = 0;
  private probeUntil = 0;
  private night = 0;
  private baseBuildings: number;
  private baseTrees: number;
  readonly inset?: OverviewInset;
  private syncLayers: () => void;
  private tint: (night: number, overcast: boolean) => void;
  private inputAt = -Infinity;
  private resumeAt = 0;
  private before = new T.Vector3();
  private responded = false;
  private pending = false;
  private lastWidth = 0;
  private lastHeight = 0;
  private held = new Set<number>();
  private regions: StartupRegions;
  private sea: ReturnType<typeof openingSea>;
  private home: T.Vector3;
  private focusChanged = false;
  private lastWaterFrame = 0;
  private onCameraChange = () => {
    this.focusChanged = true;
    this.invalidate();
  };
  private tile?: District;
  private get visual() {
    return this.regions.view;
  }
  private lighting: StartupLighting;
  private decks: {
    mesh: T.Mesh;
    kind: RoadMaterialKind;
    base: T.Material;
  }[] = [];
  private decksLit = false;
  private shadeDecks(lit: boolean) {
    if (lit === this.decksLit) return;
    this.decksLit = lit;
    for (const { mesh, kind, base } of this.decks) {
      if (lit && !mesh.geometry.hasAttribute('uv')) {
        const p = mesh.geometry.getAttribute('position');
        const uv = new Float32Array(p.count * 2);
        for (let i = 0; i < p.count; i++) {
          uv[2 * i] = p.getX(i) / 3;
          uv[2 * i + 1] = p.getZ(i) / 3;
        }
        mesh.geometry.setAttribute('uv', new T.BufferAttribute(uv, 2));
        mesh.geometry.computeVertexNormals();
      }
      mesh.material = lit ? this.regions.roadMaterial(kind) : base;
      mesh.receiveShadow = lit;
      mesh.castShadow = lit;
    }
  }
  private usableMarked = false;
  private drawn?: string;
  private readyMarked = false;
  private completedQuality?: string;
  private reason?: string;
  private departure?: { x: number; z: number };
  get priorityTarget() {
    return (
      this.travel.minimapTarget ?? this.departure ?? this.city.controls.target
    );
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
    // A hovering mouse or pen can move continuously without a gesture.
    // Don't keep resetting the city's idle window unless a button is down.
    if (ev.type === 'pointermove' && !wasHeld && !pointer.buttons) return;
    // A short pause is common between successive drags and wheel bursts.
    // Only the expensive main-thread stages are held back. Network, worker
    // decode and the selected district all continue.
    if (
      wasHeld ||
      (canvas && (ev.type === 'wheel' || ev.type === 'pointerdown'))
    )
      this.resumeAt = performance.now() + 1500;
    this.inputAt = performance.now();
    if (
      !canvas ||
      !(ev.type === 'wheel' || (ev.type === 'pointermove' && pointer.buttons))
    )
      return;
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
    const scene = this.scene;
    this.shortcuts = new StartupShortcuts(districts, queue);
    this.regions = new StartupRegions(
      city,
      scene,
      districts,
      meta.extraTrees,
      () => {
        this.changed = true;
        this.lastHud = -Infinity;
      },
      this.shortcuts,
      () => {
        this.drawn = this.reason;
        this.changed = true;
        this.lastHud = -Infinity;
      },
    );
    this.regions.setLandmarks(meta.landmarks);
    this.home = city.controls.target.clone();
    scene.background = new T.Color(0xc4deea);
    scene.fog = new T.FogExp2(0xc4deea, 0.000035);
    const sea = new T.Mesh(makeSeaGeometry(), this.seaMaterial);
    this.sea = openingSea(sea.material);
    sea.rotation.x = -Math.PI / 2;
    scene.add(sea);
    this.lighting = new StartupLighting(city, scene, sea);
    const shadow = (this.shadow = new T.DataTexture(
      new Uint8Array(buffer, buffer.byteLength - meta.size ** 2),
      meta.size,
      meta.size,
      T.RedFormat,
    ));
    shadow.magFilter = shadow.minFilter = T.LinearFilter;
    shadow.needsUpdate = true;
    const surface = new T.MeshBasicMaterial({
      vertexColors: true,
      side: T.DoubleSide,
      toneMapped: false,
    });
    // Directional lighting is baked in linear space. Floor bands are evaluated
    // only on walls and fade with pixel footprint to avoid moiré in the skyline.
    const light = (material: T.MeshBasicMaterial, walls: boolean) => {
      material.customProgramCacheKey = () =>
        walls ? 'atlas-wall' : 'atlas-street';
      material.onBeforeCompile = (s) => {
        s.uniforms.districtMask = { value: this.regions.mask.texture };
        s.uniforms.sunMap = { value: shadow };
        s.uniforms.sunProjection = {
          value: new T.Vector3(...meta.sunXZ, meta.span),
        };
        s.vertexShader =
          (walls
            ? 'attribute float wall; uniform sampler2D districtMask;'
            : '') +
          `varying vec4 atlasPos;
      ` +
          s.vertexShader.replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
       atlasPos=vec4((modelMatrix*vec4(position,1.)).xyz,${walls ? 'mod(wall,2.)' : '0.'});`,
          );
        // Upper bits identify the packet owning each complete building. Hide
        // it only after its measured replacement is ready, including at seams.
        if (walls && material === surface)
          s.vertexShader = s.vertexShader.replace(
            '#include <project_vertex>',
            `#include <project_vertex>
          float owner = floor(wall*.5);
          if(texture2D(districtMask, (vec2(mod(owner,16.),floor(owner/16.))+.5)/16.).b>.5) gl_Position=vec4(2.,2.,2.,1.);`,
          );
        s.fragmentShader =
          `varying vec4 atlasPos;
      ${walls ? '' : districtShader}
      uniform sampler2D sunMap;
      uniform vec3 sunProjection;
      ` +
          s.fragmentShader.replace(
            '#include <color_fragment>',
            `#include <color_fragment>
      ${walls ? '' : 'if(distance(cameraPosition,atlasPos.xyz)<45.||districtAt(atlasPos.xz).g>.5)discard;'}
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
      float windowMask=${material === surface ? 'atlasPos.w' : '0.'}*band*(1.-smoothstep(.35,1.1,w));
      vec3 glazing=diffuseColor.rgb*.23+vec3(.026,.071,.093);
      vec3 wallColour=mix(diffuseColor.rgb*.55,mix(diffuseColor.rgb*.83,glazing,grid),nearWall);
      diffuseColor.rgb=mix(diffuseColor.rgb,wallColour,windowMask);`,
          );
      };
    };
    light(surface, true);
    const regionalBase = surface.clone();
    regionalBase.color = surface.color;
    light(regionalBase, true);
    this.regions.maskBase(regionalBase);
    city.snowCover.coat(surface);
    city.snowCover.coat(regionalBase, 'map');
    const col = new T.Color();
    let offset = 0;
    const buildings = new T.Group(),
      landmarks = new T.Group();
    scene.add(this.base);
    this.base.add(buildings, landmarks);
    let land!: T.Mesh;
    for (const [
      index,
      { count, scale, unique, deck },
    ] of meta.layers.entries()) {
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
      const mesh = new T.Mesh(
        g,
        index === 1 || index === 4 ? regionalBase : surface,
      );
      // Normal overrides bypass the vertex/fragment masks on these baked
      // silhouettes. Only the measured replacements contribute local AO.
      mesh.userData.excludeFromSSAO = true;
      mesh.frustumCulled = false;
      if (index === 1) land = mesh;
      if (deck && count) this.decks.push({ mesh, kind: deck, base: surface });
      if (index === 3) buildings.add(mesh);
      else if (index === 4) landmarks.add(mesh);
      else this.base.add(mesh);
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
    ribbons.userData.excludeFromSSAO = true;
    light(ribbons.material, false);
    city.snowCover.coat(ribbons.material, 'road');
    ribbons.scale.setScalar(0.25);
    this.base.add(ribbons);
    const trees = new Int16Array(
      buffer,
      offset + meta.streets * 2,
      meta.trees * 4,
    );
    const canopy = new T.InstancedMesh(
      new T.IcosahedronGeometry(1, 0),
      new T.MeshBasicMaterial({ toneMapped: false }),
      meta.trees,
    );
    const trunks = new T.InstancedMesh(
      new T.CylinderGeometry(0.11, 0.19, 1, 5),
      new T.MeshBasicMaterial({ color: 0x685240 }),
      meta.trees,
    );
    const mat = new T.Matrix4();
    for (let j = 0; j < trees.length; j += 4) {
      const i = j / 4,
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
    canopy.userData.excludeFromSSAO = trunks.userData.excludeFromSSAO = true;
    canopy.frustumCulled = trunks.frustumCulled = false;
    this.regions.maskBase(canopy.material, true);
    this.regions.maskBase(trunks.material, true);
    city.snowCover.coat(canopy.material, 'forest');
    this.base.add(canopy, trunks);
    this.syncLayers = () => {
      this.regions.settings(city.settings.buildings, city.settings.trees);
      buildings.visible = landmarks.visible = city.settings.buildings;
      canopy.visible = trunks.visible = city.settings.trees;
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
    // Listen to the actual transform, including touch, damping, keyboard and
    // toolbar zoom. Direct destinations call view() immediately after fly().
    controls.addEventListener('change', this.onCameraChange);
    for (const type of inputEvents)
      window.addEventListener(type, this.input, {
        capture: true,
        passive: true,
      });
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
    this.night = night;
    this.tint(night, this.city.atmosphere === 'overcast');
    this.syncLayers();
    this.changed = true;
  }
  private render(time: number, snowOnly = false) {
    this.city.renderSeason(
      this.scene,
      time,
      this.travel.activeWorld,
      this.night,
    );
    this.shadeDecks(!!(this.tile || this.travel.mode));
    if (this.tile || this.travel.mode) {
      this.lighting.render(time, this.travel.activeWorld);
    } else {
      const camera = this.travel.camera ?? this.city.camera;
      if (
        snowOnly &&
        this.panorama.draw(
          this.city.renderer,
          this.scene,
          camera,
          this.base,
          this.seaMaterial,
        )
      )
        return;
      this.city.renderer.render(this.scene, camera);
    }
  }
  screenshot() {
    this.render(performance.now());
    return this.city.renderer.domElement.toDataURL('image/png');
  }
  private draw = () => {
    const { camera, controls, container } = this.city;
    if (this.city.disposed || this.city.contextLost) return;
    this.frame = requestAnimationFrame(this.draw);
    if (document.hidden || this.city.pageSuspended) {
      this.sampleDrawAt = 0;
      return;
    }
    const frameStart = performance.now();
    if (!this.travel.active) {
      controls.dampingFactor = orbitDamping(
        frameStart - this.previousOrbitFrame,
      );
      controls.update();
    }
    this.previousOrbitFrame = frameStart;
    this.travel.update();
    const { autoQuality, settings } = this.city;
    // Choosing a departure still shows the map. Cap an actual flight on its
    // first regional draw, before shadows and ambient occlusion are selected.
    const trip = this.travel.active ? this.travel.mode : null;
    const mode =
      trip === 'seaplane' || trip === 'helicopter'
        ? 'flight'
        : (trip ?? 'orbit');
    if (
      settings.qualityMode === 'auto' &&
      autoQuality.observeOpening(
        frameStart,
        this.sampleDrawAt && this.tile
          ? frameStart - this.sampleDrawAt
          : undefined,
        !this.travel.mode && !this.held.size && frameStart - this.inputAt > 500,
        mode,
        this.city.compatibleGraphics ? 'balanced' : 'high',
      )
    ) {
      settings.quality = autoQuality.snapshot().quality;
      this.city.resizeQuality();
      this.probeUntil = -1;
      this.changed = true;
      performance.mark('atlas.auto-opening.' + autoQuality.snapshot().reason);
    }
    this.sampleDrawAt = 0;
    const time = performance.now();
    const distance = camera.position.distanceTo(controls.target);
    if (this.focusChanged && !this.travel.mode) {
      this.focusChanged = false;
      const target = controls.target;
      const next = localView(distance, target, this.home)
        ? nearestCell(this.districts, target)
        : undefined;
      if (next !== this.tile) this.focus(next ? 'camera' : null, target);
    }
    if (!this.queue.selecting)
      this.regions.update(
        time,
        this.travel.camera ?? camera,
        this.priorityTarget,
        mode,
      );
    this.regions.prepare(this.travel.camera ?? camera);
    // The city owns a different set of building groups. Prepare its nearest
    // windows and roofs in spare frames while the preview still draws them.
    // Keep the same per-frame work limit as normal city rendering.
    if (
      this.visual &&
      this.usableMarked &&
      !this.queue.selecting &&
      !this.travel.mode &&
      !this.held.size &&
      frameStart - this.inputAt > 280 &&
      performance.now() - frameStart < 5
    )
      this.city.architecturalDetails?.update(false, true);
    // Once per opening, sample real local frames for a short interval.
    // A 20 Hz on-demand water redraw alone cannot expose sustained GPU load.
    if (
      this.probeUntil !== -1 &&
      this.visual &&
      this.regions.active &&
      settings.qualityMode === 'auto' &&
      settings.quality === 'balanced' &&
      !this.city.compatibleGraphics &&
      !this.travel.mode &&
      !this.held.size
    ) {
      if (!this.probeUntil) this.probeUntil = frameStart + 850;
      if (frameStart < this.probeUntil) this.changed = true;
      else this.probeUntil = -1;
    }
    if (this.travel.mode && this.tile && this.visual)
      this.travel.surface(this.regions.pavements(this.priorityTarget));
    const snowfall = this.city.season.snow && this.city.season.snowfall > 0;
    const animationDue = time - this.lastWaterFrame >= 50;
    const snowFrame = snowfall && animationDue;
    if (
      animationDue &&
      (snowfall ||
        (this.tile &&
          (distance < 1600 ||
            this.travel.active ||
            this.regions.active ||
            this.visual)))
    ) {
      this.lastWaterFrame = time;
      if (this.tile) this.changed = true;
    }
    this.sea.time.value = time * 0.001;
    this.city.minimap?.draw(time, false, this.travel.minimapTarget);
    if (time - this.lastHud >= 125) {
      this.lastHud = time;
      const clock = this.city.clock;
      const before = Math.floor(clock.hour * 60);
      if (this.regions.active || this.visual) this.city.tickClock(time);
      else clock.tick(time);
      const minuteChanged = before !== Math.floor(clock.hour * 60);
      // A distant panorama only needs its baked tint updated at twilight.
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
        // Background construction owns city.stats. Publish only the visible
        // layers here and leave the final scene counters intact for handoff.
        this.city.onStats({
          ...stats,
          buildings: this.baseBuildings + this.regions.extraBuildings,
          trees: this.baseTrees + this.regions.extraTrees,
        });
      }
    }
    const dirty =
      this.changed ||
      this.lastWidth !== container.clientWidth ||
      this.lastHeight !== container.clientHeight;
    if (!dirty && !snowFrame) return;
    const cacheable =
      this.canCache &&
      snowfall &&
      !this.tile &&
      !this.travel.mode &&
      !this.regions.active &&
      !this.visual;
    if (!cacheable) this.panorama.dispose();
    else if (dirty) this.panorama.invalidate();
    this.lastWidth = container.clientWidth;
    this.lastHeight = container.clientHeight;
    this.changed = false;
    if (this.visual && this.regions.active && settings.qualityMode === 'auto')
      this.sampleDrawAt = frameStart;
    this.render(time, cacheable && !dirty);
    this.renderedFrames++;
    this.regions.submitted();
    // These marks describe submitted primary draws, separately from
    // neighbouring cells, optional upgrades and the full city handoff.
    const trees = this.city.detailedTrees;
    if (
      this.tile?.region &&
      this.regions.ready(this.tile) &&
      this.visual &&
      trees
    ) {
      const detail = {
        quality: this.city.settings.quality,
        texturedTrees: trees.hidden.size,
        treeMaps: trees.textureLevel,
      };
      if (
        !this.usableMarked &&
        this.visual.texturesUsable &&
        trees.detailUsable
      ) {
        performance.mark('atlas.region-usable.' + this.tile.region.file, {
          detail,
        });
        this.usableMarked = true;
      }
      if (
        !this.readyMarked &&
        this.visual.texturesReady &&
        trees.detailReady &&
        this.regions.landmarksReady
      ) {
        performance.mark('atlas.region-ready.' + this.tile.region.file, {
          detail,
        });
        this.readyMarked = true;
      }
      // Only report this after a real render of every requested layer.
      // Unlike region-ready, this also waits for cells outside the primary.
      if (this.completedQuality !== detail.quality && trees.detailReady) {
        const cells = this.regions.completeView;
        if (cells) {
          performance.mark('atlas.view-ready.' + this.reason, {
            detail: { ...detail, cells, primary: this.tile.region.file },
          });
          this.completedQuality = detail.quality;
        }
      }
    }
    this.travel.submitted();
    this.city.updateLabels();
    if (this.viewFrame) {
      performance.mark('atlas.view-rendered.' + this.viewFrame);
      this.viewFrame = undefined;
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
    this.focusChanged = false;
    this.changed = true;
    this.viewFrame = id;
    this.regions.replan();
    this.completedQuality = undefined;
    this.resumeAt = performance.now() + 850;
    this.departure = undefined;
    this.focus(id === 'overview' ? null : id, this.city.controls.target);
  }
  interactive() {
    this.canCache = true;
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
    this.focusChanged = false;
    this.focus(null);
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
    this.focusChanged = false;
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
    this.inputAt = performance.now();
    const selected =
      reason && target ? nearestCell(this.districts, target) : undefined;
    if (!switchingToPreset) this.shortcuts.interrupt(selected);
    if (this.reason !== reason || selected !== this.tile)
      this.city.startupModels?.cancel();
    if (
      selected === this.tile &&
      (!selected ||
        this.queue.selecting ||
        (this.visual && this.regions.ready(selected)))
    ) {
      if (!selected) this.queue.cancel();
      if (reason && selected) {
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
    this.readyMarked = this.usableMarked = false;
    this.completedQuality = undefined;
    this.lastHud = -Infinity;
    this.drawn = undefined;
    this.changed = true;
    if (!selected) {
      this.queue.cancel();
      this.regions.clear();
      this.travel.surface();
      return;
    }
    performance.mark('atlas.detail-request.' + reason);
    void this.queue.prioritize(
      (signal) =>
        this.regions.select(
          selected,
          signal,
          reason!,
          this.travel.camera ?? this.city.camera,
        ),
      1200,
    );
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
    controls.removeEventListener('change', this.onCameraChange);
    for (const type of inputEvents)
      window.removeEventListener(type, this.input, true);
    this.queue.cancel();
    this.shadeDecks(false);
    this.regions.dispose();
    this.panorama.dispose();
    this.sea.dispose();
    this.lighting.dispose();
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
