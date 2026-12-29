import * as T from 'three';
import type { CityEngine } from './engine';
import { gallerySite, galleryBlocked } from './gallery-site';
import { hash } from './geo';
import {
  makeChristmasTree,
  makeChristmasWreath,
  makeLightSpan,
} from './christmas-models';

// Curated clearings in the atlas, not a map of actual event installations.
// The opening view has no terrain sampler. Its terrain sample is replaced with
// the final walkable floor as soon as the full navigation index is ready.
const plazas = [
  gallerySite,
  { name: 'Jack Poole Plaza', x: 722, y: 3.895, z: -350, scale: 1.54 },
  { name: 'Robson', x: 159, y: 34.876, z: 267, scale: 0.95 },
  { name: 'Victory Square', x: 1303, y: 14.55, z: 411, scale: 1.03 },
  { name: 'English Bay', x: -1032, y: 11.713, z: 210, scale: 1.15 },
  { name: 'Granville Island', x: -509, y: 3.911, z: 1583, scale: 0.9 },
  { name: 'Yaletown', x: 626, y: 6.653, z: 1253, scale: 1.08 },
  { name: 'Stanley Park', x: -554, y: 13.238, z: -1375, scale: 1.3 },
];

function fairyGlow() {
  const data = new Uint8Array(32 * 32 * 4);
  for (let i = 0; i < 32 * 32; i++) {
    const d = Math.hypot((i % 32) - 15.5, Math.floor(i / 32) - 15.5) / 16;
    data.set([255, 255, 255, Math.round(255 * Math.max(0, 1 - d) ** 3)], i * 4);
  }
  const map = new T.DataTexture(data, 32, 32);
  map.magFilter = T.LinearFilter;
  map.needsUpdate = true;
  return new T.PointsMaterial({
    map,
    vertexColors: true,
    size: 1.15,
    toneMapped: false,
    blending: T.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
}

// Project the soft contact shadow and lantern bounce onto the actual plaza.
// One tiny patch per nearby display avoids a city-wide dynamic light pass.
function plazaLight(night: { value: number }) {
  return new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { night },
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec2 vDisc;
      void main(){
        vDisc = uv*2.-1.;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      varying vec2 vDisc;
      uniform float night;
      void main(){
        #include <logdepthbuf_fragment>
        float r = length(vDisc);
        float shadow = .36 * (1.-smoothstep(.18,.62,r));
        float pool = pow(max(0.,1.-r*r),4.) * night;
        float intensity = .06 + .94*night;
        vec3 colour = mix(vec3(.012,.025,.044),vec3(1.,.44,.09),pool);
        gl_FragColor = vec4(colour,mix(shadow,.34*pool,intensity));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

type Anchor = { x: number; y: number; z: number; cos: number; sin: number };
const promenades = [
  // Gastown, Robson, the Gallery, convention centre, English Bay and Yaletown
  [1450, 194, 245],
  [165, 323, 195],
  [575, 304, 165],
  [720, -326, 155],
  [-1032, 210, 135],
  [626, 1253, 156],
];

function spanMatrix(start: Anchor, end: Anchor, matrix: T.Matrix4) {
  const dx = end.x - start.x,
    dz = end.z - start.z;
  const along = dx * start.sin + dz * start.cos;
  // Never span intersections or attach to a lamp on a different street.
  if (
    along < 33 ||
    along > 47 ||
    Math.abs(dx * start.cos - dz * start.sin) > 1.1 ||
    end.cos * start.cos + end.sin * start.sin < 0.992 ||
    Math.abs(end.y - start.y) > 4
  )
    return false;
  const len = Math.hypot(dx, dz);
  matrix.set(
    dx / 45,
    0,
    -dz / len,
    start.x,
    (end.y - start.y) / 45,
    1,
    0,
    start.y,
    dz / 45,
    0,
    dx / len,
    start.z,
    0,
    0,
    0,
    1,
  );
  return true;
}

const stagSite = { x: 733, y: 3.77, z: -344 };
const maxWreaths = 20;

export class ChristmasLayer {
  readonly group = new T.Group();
  private readonly fir = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.95,
  });
  private readonly body = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.5,
    metalness: 0.2,
  });
  private readonly lights = new T.MeshBasicMaterial({
    vertexColors: true,
    toneMapped: false,
    side: T.DoubleSide,
  });
  private readonly glow = fairyGlow();
  private readonly pools = new Map<T.Group, T.Mesh<T.PlaneGeometry>>();
  private readonly bounce: T.ShaderMaterial;
  private sails?: ReturnType<typeof import('./festival-sails').makeSails>;
  private sailsRequested = false;
  private streets?: ReturnType<typeof import('./festival-streets').makeStreets>;
  private streetsRequest: 'idle' | 'pending' | 'failed' = 'idle';
  private readonly tree = makeChristmasTree();
  private readonly wreath = makeChristmasWreath();
  private readonly greens = new T.InstancedMesh(
    this.wreath.body,
    this.body,
    maxWreaths,
  );
  private readonly bulbs = new T.InstancedMesh(
    this.wreath.lights,
    this.lights,
    maxWreaths,
  );
  private readonly spans = new T.InstancedMesh(makeLightSpan(), this.lights, 8);
  private readonly trees: T.Group[] = [];
  private gallery?: ReturnType<typeof import('./gallery-plaza').makeGallery>;
  private galleryRequest: 'idle' | 'pending' | 'failed' = 'idle';
  private market?: ReturnType<
    typeof import('./harbour-market').makeHarbourMarket
  >;
  private marketRequest: 'idle' | 'pending' | 'failed' = 'idle';
  private nearbyFir?: ReturnType<
    typeof import('./gallery-tree').makeNeighbourhoodFir
  >;
  private firRequest: 'idle' | 'pending' | 'failed' = 'idle';
  private litModel?: T.Object3D;
  private readonly walkerGlow = { value: 0 };
  private readonly restoreWalker = new Map<T.Material, () => void>();
  private stag?: T.Group;
  private releaseStag?: () => void;
  private stagRequest: 'idle' | 'pending' | 'failed' = 'idle';
  private santa?: ReturnType<typeof import('./santa-flight').makeSanta>;
  private sleighRequest: 'idle' | 'pending' | 'failed' = 'idle';
  private watchRequested = false;
  private skyTime = 0;
  private disposed = false;
  private readonly last = new T.Vector3(Infinity, Infinity, Infinity);
  private readonly matrix = new T.Matrix4();
  private grounded = false;
  private revision = -1;

  constructor(
    private e: CityEngine,
    scene = e.scene,
    private readonly loadStag = () => import('./christmas-stag'),
    private readonly loadGallery = () => import('./gallery-plaza'),
    private readonly loadMarket = () => import('./harbour-market'),
    private readonly loadFir = () => import('./gallery-tree'),
  ) {
    this.group.name = 'Christmas';
    if (e.uniforms?.festival) e.uniforms.festival.value = 1;
    this.bounce = plazaLight(e.snowCover.night);
    e.snowCover.coat(this.fir, 'forest');
    for (const { name, x, y, z, scale } of plazas) {
      const site = new T.Group();
      site.name = name;
      site.position.set(x, y, z);
      site.rotation.y = Math.PI / 4;
      site.scale.setScalar(scale);
      const fir = new T.Mesh(this.tree.fir, this.fir);
      fir.castShadow = true;
      fir.receiveShadow = true;
      site.add(
        fir,
        new T.Mesh(this.tree.body, this.body),
        new T.Mesh(this.tree.lights, this.lights),
        new T.Points(this.tree.glow, this.glow),
      );
      this.trees.push(site);
      this.group.add(site);
    }
    this.greens.name = 'Lamp wreaths';
    this.bulbs.name = 'Wreath stars and fairy lights';
    this.bulbs.instanceMatrix = this.greens.instanceMatrix;
    this.greens.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.greens.count = this.bulbs.count = 0;
    this.spans.name = 'Promenade snowflake lights';
    this.spans.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.spans.count = 0;
    this.group.add(this.greens, this.bulbs, this.spans);
    scene.add(this.group);
    e.renderer.shadowMap.needsUpdate = true;
  }

  watchSanta() {
    if (this.santa) this.santa.watch();
    else {
      this.watchRequested = true;
      if (this.sleighRequest === 'failed') this.sleighRequest = 'idle';
    }
  }
  releaseSanta() {
    this.watchRequested = false;
    this.santa?.stopWatching();
  }
  get watchingSanta() {
    return this.watchRequested || !!this.santa?.following;
  }
  // Called once per live frame, before the sky, cutaway and snow passes.
  // A second draw for PNG capture must not advance the flight a second time.
  advanceSanta(seconds: number) {
    if (this.disposed) return;
    const e = this.e;
    if (
      this.watchingSanta &&
      (e.settings.mode !== 'orbit' || e.transition || e.placement?.mode)
    )
      this.releaseSanta();
    const dt = Math.max(0, Math.min(seconds, 0.22));
    if (this.santa) {
      this.santa.update(dt);
      return;
    }
    this.skyTime += dt;
    // The default peninsula view sits above 6 km, higher still on a
    // portrait phone. Only delay for the live city's initial frames.
    if (
      this.sleighRequest !== 'idle' ||
      (!this.watchRequested && this.skyTime < 4)
    )
      return;
    this.sleighRequest = 'pending';
    void import('./santa-flight')
      .then(({ makeSanta }) => {
        if (this.disposed) return;
        this.santa = makeSanta(e);
        this.group.add(this.santa.group);
        if (this.watchRequested) this.santa.watch();
        this.watchRequested = false;
      })
      .catch((error) => {
        if (!this.disposed) {
          this.sleighRequest = 'failed';
          this.watchRequested = false;
          console.warn('Sleigh unavailable', error);
        }
      });
  }

  blocked(x: number, z: number, radius: number) {
    if (this.streets?.group.visible && this.streets.blocked(x, z, radius))
      return true;
    if (this.market?.blocked(x, z, radius)) return true;
    if (
      this.stag?.visible &&
      (stagSite.x - x) ** 2 + (stagSite.z - z) ** 2 < (1.17 + radius) ** 2
    )
      return true;
    if (
      galleryBlocked(
        x,
        z,
        radius,
        !!this.gallery?.group.visible,
        !!this.e.settings?.buildings,
      )
    )
      return true;
    return plazas.some(
      (site) =>
        site !== gallerySite &&
        (site.x - x) ** 2 + (site.z - z) ** 2 <
          (site.scale * 1.74 + radius) ** 2,
    );
  }

  update(camera: T.Camera = this.e.camera) {
    if (this.disposed) return;
    const navigation = this.e.navigation;
    const night = this.e.snowCover.night.value;
    if (this.sails) this.sails.update(camera);
    else if (
      !this.sailsRequested &&
      night > 0.07 &&
      this.e.landmarks &&
      camera.position.y < 4300
    ) {
      this.sailsRequested = true;
      void import('./festival-sails')
        .then(({ makeSails }) => {
          if (!this.disposed) this.sails = makeSails(this.e);
        })
        .catch((error) => {
          if (!this.disposed)
            console.warn('Harbour projection unavailable', error);
        });
    }
    this.glow.opacity = 0.26 + 0.68 * night;
    this.body.emissive.setRGB(0.063 * night, 0.019 * night, 0.004 * night);
    this.lights.color.setScalar(1 + night * 0.52);
    const dist = camera.position.distanceToSquared(this.trees[0].position);
    const nearGallery = dist < 280 ** 2;
    if (this.gallery) {
      this.gallery.group.visible = nearGallery;
      if (nearGallery) this.gallery.update(camera);
    } else if (!nearGallery) {
      if (this.galleryRequest === 'failed') this.galleryRequest = 'idle';
    } else if (this.galleryRequest === 'idle' && navigation?.groundSurface) {
      this.galleryRequest = 'pending';
      void this.loadGallery()
        .then(({ makeGallery }) => {
          if (this.disposed) return;
          this.galleryRequest = 'idle';
          if (
            camera.position.distanceToSquared(this.trees[0].position) >=
            280 ** 2
          )
            return;
          this.gallery = makeGallery(this.e);
          this.gallery.group.visible = false;
          this.group.add(this.gallery.group);
        })
        .catch(() => {
          if (!this.disposed) this.galleryRequest = 'failed';
        });
    }
    if (this.e.uniforms?.gallery) {
      const active = Number(
        !!this.gallery?.group.visible && this.gallery.facadeReady,
      );
      if (this.e.uniforms.gallery.value !== active)
        this.e.renderer.shadowMap.needsUpdate = true;
      this.e.uniforms.gallery.value = active;
    }
    let close = -1;
    for (const [i, tree] of this.trees.entries()) {
      if (!this.grounded && navigation?.groundSurface)
        tree.position.y = navigation.groundHeight(
          tree.position.x,
          tree.position.z,
        );
      // Two civic displays read from the panorama. The smaller trees are
      // confined to their neighbourhoods and keep the skyline legible.
      tree.visible =
        tree.scale.x > 1.4 ||
        camera.position.distanceToSquared(tree.position) < 750 ** 2;
      if (
        tree === this.trees[0] &&
        this.gallery?.group.visible &&
        this.gallery.firReady
      )
        tree.visible = false;
      if (i && camera.position.distanceToSquared(tree.position) < 135 ** 2)
        close = i;
      this.illuminate(tree, camera.position, tree.scale.x * 4.6);
    }
    if (close === -1) {
      this.nearbyFir?.leave();
      if (this.firRequest === 'failed') this.firRequest = 'idle';
    } else if (this.nearbyFir) {
      this.nearbyFir.update(
        this.trees[close],
        close,
        this.e.renderer.domElement.height,
      );
    } else if (navigation?.groundSurface && this.firRequest === 'idle') {
      this.firRequest = 'pending';
      void this.loadFir()
        .then(({ makeNeighbourhoodFir }) => {
          if (this.disposed) return;
          this.nearbyFir = makeNeighbourhoodFir(
            this.e.snowCover.night,
            this.e.snowCover.depth,
          );
          this.firRequest = 'idle';
        })
        .catch(() => {
          if (!this.disposed) this.firRequest = 'failed';
        });
    }
    if (navigation?.groundSurface) this.grounded = true;
    if (this.streets) {
      this.streets.update(camera);
    } else {
      this.updateWreaths(camera.position);
      if (camera.position.y > 190) {
        if (this.streetsRequest === 'failed') this.streetsRequest = 'idle';
      } else if (
        this.streetsRequest === 'idle' &&
        this.group.parent === this.e.scene &&
        navigation?.groundSurface &&
        this.e.data?.roads?.features &&
        this.e.traffic?.lampPoles
      ) {
        this.streetsRequest = 'pending';
        void import('./festival-streets')
          .then(({ makeStreets }) => {
            if (this.disposed) return;
            this.streets = makeStreets(this.e);
            this.group.add(this.streets.group);
            this.greens.count = this.bulbs.count = this.spans.count = 0;
            this.greens.visible =
              this.bulbs.visible =
              this.spans.visible =
                false;
          })
          .catch((error) => {
            if (!this.disposed) {
              this.streetsRequest = 'failed';
              console.warn('Street lights unavailable', error);
            }
          });
      }
    }
    this.lightTraveller(night);
    const { x, y, z } = stagSite;
    const nearPier =
      (camera.position.x - x) ** 2 +
        (camera.position.z - z) ** 2 +
        (camera.position.y - y) ** 2 <
      175 ** 2;
    const nearMarket =
      (camera.position.x - 724) ** 2 +
        (camera.position.y - 4) ** 2 +
        (camera.position.z + 367) ** 2 <
      175 ** 2;
    if (this.market) this.market.update(camera);
    else if (!nearMarket) {
      if (this.marketRequest === 'failed') this.marketRequest = 'idle';
    } else if (navigation?.groundSurface && this.marketRequest === 'idle') {
      this.marketRequest = 'pending';
      void this.loadMarket()
        .then(({ makeHarbourMarket }) => {
          if (this.disposed) return;
          this.market = makeHarbourMarket(this.e);
          this.market.group.visible = false;
          this.group.add(this.market.group);
          this.marketRequest = 'idle';
        })
        .catch(() => {
          if (!this.disposed) this.marketRequest = 'failed';
        });
    }
    if (this.stag) {
      this.stag.visible = nearPier;
      this.illuminate(this.stag, camera.position, 3.3);
    }
    if (!nearPier && this.stagRequest === 'failed') this.stagRequest = 'idle';
    if (nearPier && !this.stag && this.stagRequest === 'idle') {
      // One attempt per waterfront visit, including offline or broken chunks.
      this.stagRequest = 'pending';
      void this.loadStag()
        .then(({ makeStag, disposeStag }) => {
          if (this.disposed) return;
          const stag = makeStag();
          // The player may have left while the module was in flight. Only
          // a fresh camera sample may reveal the sculpture and its collider.
          stag.visible = false;
          this.stag = stag;
          this.stagRequest = 'idle';
          this.releaseStag = () => disposeStag(stag);
          stag.position.set(x, y, z);
          stag.rotation.y = -0.42;
          this.group.add(stag);
        })
        .catch(() => {
          if (!this.disposed) this.stagRequest = 'failed';
        });
    }
  }

  private lightTraveller(night: number) {
    const nav = this.e.navigation;
    let glow = 0;
    if (nav?.mode === 'walk' && night > 0 && nav.walker?.group.visible) {
      if (this.streets?.group.visible && this.e.roads.visible)
        glow =
          night *
          0.31 *
          this.streets.festivalIntensity(nav.position.x, nav.position.z);
      for (const tree of this.trees) {
        const d = nav.position.distanceToSquared(tree.position);
        glow = Math.max(
          glow,
          night * 0.45 * (1 - T.MathUtils.smoothstep(d, 6 ** 2, 36 ** 2)),
        );
      }
      if (this.market?.group.visible)
        glow = Math.max(
          glow,
          night *
            0.36 *
            (1 -
              T.MathUtils.smoothstep(
                nav.position.distanceToSquared(this.market.group.position),
                12 ** 2,
                25 ** 2,
              )),
        );
    }
    const driving = nav?.mode === 'drive';
    if (
      driving &&
      nav?.car.visible &&
      this.streets?.group.visible &&
      this.e.roads.visible
    ) {
      glow =
        night *
        0.43 *
        this.streets.festivalIntensity(nav.position.x, nav.position.z);
    }
    this.walkerGlow.value = glow;
    const root = driving ? nav?.car : nav?.walker?.group;
    const model = root?.children[0];
    if (!glow || !model || this.litModel === model) return;

    this.releaseWalker();
    this.litModel = model;
    // The car uses separate paint and trim. The citizen uses a fabric PBR
    // atlas. Tint the fully sampled albedo, including character overrides.
    // The temporary procedural walker may be replaced while in the plaza.
    root.traverse((child) => {
      if (!(child instanceof T.Mesh)) return;
      for (const material of Array.isArray(child.material)
        ? child.material
        : [child.material]) {
        if (
          !(material instanceof T.MeshStandardMaterial) ||
          this.restoreWalker.has(material)
        )
          continue;
        // Retain the exact functions so we can restore the renderer hooks.
        // Both calls below explicitly pass this material as the receiver.
        // oxlint-disable-next-line typescript/unbound-method
        const original = material.onBeforeCompile;
        // oxlint-disable-next-line typescript/unbound-method
        const key = material.customProgramCacheKey;
        const priorKey = key.call(material);
        const patched: typeof original = (shader, renderer) => {
          original.call(material, shader, renderer);
          shader.uniforms.uWalkerGlow = this.walkerGlow;
          shader.fragmentShader =
            'uniform float uWalkerGlow;\n' +
            shader.fragmentShader.replace(
              '#include <emissivemap_fragment>',
              `#include <emissivemap_fragment>
            float diffuseBounce=.52+.48*max(0.,dot(normal,normalize(vec3(.35,.5,.78))));
            totalEmissiveRadiance += diffuseColor.rgb*vec3(1.,.86,.73)*diffuseBounce*uWalkerGlow;`,
            );
        };
        material.onBeforeCompile = patched;
        material.customProgramCacheKey = () => priorKey + '|plaza-light';
        material.needsUpdate = true;
        this.restoreWalker.set(material, () => {
          if (material.onBeforeCompile !== patched) return;
          material.onBeforeCompile = original;
          material.customProgramCacheKey = key;
          material.needsUpdate = true;
        });
      }
    });
  }

  private releaseWalker() {
    this.litModel = undefined;
    for (const restore of this.restoreWalker.values()) restore();
    this.restoreWalker.clear();
  }

  private illuminate(site: T.Group, eye: T.Vector3, radius: number) {
    const nav = this.e.navigation;
    const visible =
      site.visible && eye.distanceToSquared(site.position) < 110 ** 2;
    const existing = this.pools.get(site);
    if (existing) {
      existing.visible = visible;
      return;
    }
    if (!visible || !nav?.groundSurface) return;
    const floor = new T.PlaneGeometry(radius * 2, radius * 2, 10, 10);
    floor.rotateX(-Math.PI / 2);
    const pos = floor.attributes.position;
    const { x, y, z } = site.position;
    for (let i = 0; i < pos.count; i++) {
      const h = nav.groundHeight(x + pos.getX(i), z + pos.getZ(i));
      pos.setY(i, T.MathUtils.clamp(h - y, -0.55, 0.55) + 0.028);
    }
    const pool = new T.Mesh(floor, this.bounce);
    pool.position.copy(site.position);
    pool.name = 'Christmas light on paving';
    pool.userData.excludeFromSSAO = true;
    pool.raycast = () => {};
    this.group.add(pool);
    this.pools.set(site, pool);
  }

  private updateWreaths(camera: T.Vector3) {
    const scene = this.group.parent;
    const live = scene === this.e.scene;
    const poles = this.e.traffic?.lampPoles;
    const sources: T.InstancedMesh[] = [];
    if (live) {
      if (poles && this.e.roads.visible && poles.visible) sources.push(poles);
    } else if (scene) {
      // Opening districts attach and detach as direct children of the scene.
      for (const district of scene.children) {
        if (!(district instanceof T.Group) || !district.visible) continue;
        const mesh = district.children.find(
          (m) => m.name === 'Street lamp poles',
        );
        if (mesh instanceof T.InstancedMesh && mesh.visible) sources.push(mesh);
      }
    }
    // A hit lamp is removed by zeroing its matrix and updating its version.
    const revision = sources.reduce(
      (r, m) =>
        Math.imul(r, 31) +
        m.id * 32768 +
        m.instanceMatrix.version * 8192 +
        m.count,
      0,
    );
    if (
      revision === this.revision &&
      this.last.distanceToSquared(camera) < 5 ** 2
    )
      return;
    this.last.copy(camera);
    this.revision = revision;
    const anchors: Anchor[] = [];
    const nearPromenade = promenades.some(
      ([x, z, r]) => Math.hypot(x - camera.x, z - camera.z) < r + 140,
    );
    let count = 0;
    for (const source of sources) {
      const m = source.instanceMatrix.array;
      for (let i = 0; i < source.count; i++) {
        const j = i * 16,
          x = m[j + 12],
          z = m[j + 14];
        if (
          !m[j + 5] ||
          Math.abs(camera.y - m[j + 13]) > 38 ||
          (camera.x - x) ** 2 + (camera.z - z) ** 2 > 128 ** 2
        )
          continue;
        if (
          nearPromenade &&
          promenades.some(
            ([cx, cz, r]) => (cx - x) ** 2 + (cz - z) ** 2 < r * r,
          )
        )
          anchors.push({ x, y: m[j + 13], z, cos: m[j], sin: -m[j + 2] });
        if (count >= maxWreaths) continue;
        // Same subset in a streamed tile and in the complete city, even
        // when their instance indices differ.
        if (hash(Math.round(x) * 7919 + Math.round(z)) > 0.54) continue;
        source.getMatrixAt(i, this.matrix);
        this.greens.setMatrixAt(count++, this.matrix);
      }
    }
    let spans = 0;
    for (const start of anchors) {
      if (spans === this.spans.instanceMatrix.count) break;
      for (const end of anchors) {
        if (!spanMatrix(start, end, this.matrix)) continue;
        this.spans.setMatrixAt(spans++, this.matrix);
        break;
      }
    }
    this.spans.count = spans;
    this.spans.visible = spans > 0;
    if (spans) {
      this.spans.instanceMatrix.needsUpdate = true;
      this.spans.computeBoundingSphere();
    }
    this.greens.count = this.bulbs.count = count;
    this.greens.visible = this.bulbs.visible = count > 0;
    if (count) {
      this.greens.instanceMatrix.needsUpdate = true;
      this.greens.computeBoundingSphere();
      this.bulbs.computeBoundingSphere();
    }
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    for (const mesh of this.pools.values()) mesh.geometry.dispose();
    this.pools.clear();
    this.bounce.dispose();
    if (this.e.uniforms?.gallery) this.e.uniforms.gallery.value = 0;
    if (this.e.uniforms?.festival) this.e.uniforms.festival.value = 0;
    this.walkerGlow.value = 0;
    this.releaseWalker();
    this.santa?.dispose();
    this.sails?.dispose();
    this.streets?.dispose();
    this.nearbyFir?.dispose();
    this.gallery?.dispose();
    this.market?.dispose();
    this.releaseStag?.();
    this.group.removeFromParent();
    this.spans.dispose();
    this.spans.geometry.dispose();
    this.greens.dispose();
    this.bulbs.dispose();
    for (const g of [
      ...Object.values(this.tree),
      ...Object.values(this.wreath),
    ])
      g.dispose();
    this.glow.map?.dispose();
    for (const m of [this.fir, this.body, this.lights, this.glow]) m.dispose();
    this.e.renderer.shadowMap.needsUpdate = true;
  }
}
