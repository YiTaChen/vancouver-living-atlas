import {
  TreeSelection,
  TreeAssetBarrier,
  type TreeCandidate,
} from './tree-selection';
import * as THREE from 'three';
import { createTreeGeometry } from './assets/tree-geometry';
import { MatureTrees } from './assets/mature-trees';
import type {
  TreeLeafCandidate,
  TreeMaterialCandidate,
} from './assets/tree-material-candidate';
import { hash } from './geo';
import type { CityEngine } from './engine';
import { QUALITY, type VisualQuality } from './quality';

export interface ForestTree {
  x: number;
  z: number;
  h: number;
  conifer: boolean;
  seed: number;
  slots?: { mesh: THREE.InstancedMesh; index: number; matrix: THREE.Matrix4 }[];
}
export function registerTree(
  t: ForestTree,
  mesh: THREE.InstancedMesh,
  index: number,
  matrix: THREE.Matrix4,
) {
  (t.slots ||= []).push({ mesh, index, matrix: matrix.clone() });
}

/** The internal tufts use a single anchor texel per species. Project their
 * radial normals onto the dominant face plane once at pool creation so the
 * same cut-out atlas can form leafy edges on both sides of every tuft.
 * Existing sprays and the QA variant's aSolid metadata stay intact. */
export function projectTuftLeaves(foliage: THREE.BufferGeometry) {
  const { aSolid, normal, uv } = foliage.attributes;
  if (!aSolid) return;
  const a = new THREE.Vector3(),
    b = new THREE.Vector3(),
    c = new THREE.Vector3();
  for (let i = 0; i < aSolid.count; i += 3) {
    if (aSolid.getX(i) < 0.5) continue;
    a.fromBufferAttribute(normal, i);
    b.fromBufferAttribute(normal, i + 1).sub(a);
    c.fromBufferAttribute(normal, i + 2).sub(a);
    const face = b.cross(c);
    const x = Math.abs(face.x),
      y = Math.abs(face.y),
      z = Math.abs(face.z);
    const axis = x > y && x > z ? 0 : y > z ? 1 : 2;
    const u = Math.floor(uv.getX(i) * 2) * 0.5 + 0.25;
    const v = Math.floor(uv.getY(i) * 2) * 0.5 + 0.25;
    for (let j = i; j < i + 3; j++) {
      a.fromBufferAttribute(normal, j);
      uv.setXY(
        j,
        u + (axis === 0 ? a.z : a.x) * 0.235,
        v + (axis === 1 ? a.z : a.y) * 0.235,
      );
    }
  }
}

/** A bounded near-camera pool; distant instances keep their inexpensive geometry. */
export class DetailedTrees {
  group = new THREE.Group();
  pools: {
    trunk: THREE.InstancedMesh;
    foliage: THREE.InstancedMesh;
    count: number;
  }[] = [];
  hidden = new Set<ForestTree>();
  last = new THREE.Vector3(Infinity, Infinity, Infinity);
  quality: VisualQuality | null = null;
  trees: (ForestTree & { y: number; variant: number })[];
  private selection: TreeCandidate<
    ForestTree & { y: number; variant: number }
  >[] = [];
  private spatial: TreeSelection<ForestTree & { y: number; variant: number }>;
  private assetBarrier = new TreeAssetBarrier();
  private refresh = false;
  private selectionAt = -Infinity;
  private motionPolicy = '';
  private lods = new Map<ForestTree, number>();
  private broken = new Set<ForestTree>();
  private brokenRevision = -1;
  private urgentBroken = false;
  private disposed = false;
  private wantedPools = 0;
  private leafCandidate: TreeLeafCandidate | null = null;
  private requestedMaterial: TreeMaterialCandidate = 'baseline';
  private activeMaterial: TreeMaterialCandidate = 'baseline';
  private geometryCandidate: 'baseline' | 'blender' = 'blender';
  private matureTrees: MatureTrees;
  private materials: {
    trunk: THREE.MeshStandardMaterial;
    leaf: THREE.MeshStandardMaterial;
    depth: THREE.MeshDepthMaterial;
  } | null = null;
  ready = false;
  assetsReady = false;
  constructor(
    private e: CityEngine,
    trees: ForestTree[],
    private growth?: THREE.DataTexture,
  ) {
    this.trees = trees.map((t) =>
      Object.assign(t, {
        y: t.slots?.[0]?.matrix.elements[13] ?? e.elevation(t.x, t.z),
        variant: Math.floor(hash(t.seed + 92) * 3),
      }),
    );
    this.spatial = new TreeSelection(this.trees);
    this.group.name = 'Nearby textured trees';
    e.vegetation.add(this.group);
    this.matureTrees = new MatureTrees(e);
  }
  initialize() {
    if (this.ready || this.disposed || this.e.disposed) return;
    this.ready = true;
    const loader = new THREE.TextureLoader();
    const settled = (asset: 'leaf' | 'bark', success: boolean) => {
      if (this.disposed || this.e.disposed) return;
      this.assetsReady = this.assetBarrier.settle(asset, success);
      this.refresh = true;
    };
    const atlas = loader.load(
      '/textures/trees/leaf-atlas.png',
      () => settled('leaf', true),
      undefined,
      () => settled('leaf', false),
    );
    atlas.colorSpace = THREE.SRGBColorSpace;
    atlas.anisotropy = Math.min(
      8,
      this.e.renderer.capabilities.getMaxAnisotropy(),
    );
    const bark = loader.load(
      '/textures/trees/bark-albedo.png',
      () => settled('bark', true),
      undefined,
      () => settled('bark', false),
    );
    bark.colorSpace = THREE.SRGBColorSpace;
    bark.wrapS = bark.wrapT = THREE.RepeatWrapping;
    bark.anisotropy = atlas.anisotropy;
    this.e.extraTextures.add(atlas);
    this.e.extraTextures.add(bark);
    const trunkMat = new THREE.MeshStandardMaterial({
      map: bark,
      bumpMap: bark,
      bumpScale: 0.045,
      roughness: 1,
      vertexColors: true,
    });
    const leafMat = new THREE.MeshStandardMaterial({
      map: atlas,
      alphaTest: 0.4,
      side: THREE.DoubleSide,
      vertexColors: true,
      roughness: 0.92,
    });
    // The source is RGB on a neutral checker, not RGBA. Remove the neutral matte
    // from filtered edge samples as well as rejecting the background. A binary
    // bright-pixel mask left white contamination around minified needles.
    const mask = (
      shader: Parameters<THREE.MeshStandardMaterial['onBeforeCompile']>[0],
    ) => {
      // The illustration on the source atlas depicts five maple leaves
      // across an entire spray. Use the same branch coverage as the distant
      // canopy at street scale, with the original atlas adding veins and
      // variation inside the leaf clusters. Both passes share this mask.
      if (this.growth) {
        shader.uniforms.uTreeSprigs = { value: this.growth };
        shader.vertexShader =
          'varying vec3 vSprigCell;\n' +
          shader.vertexShader.replace(
            '#include <begin_vertex>',
            '#include <begin_vertex>\nvSprigCell=vec3(floor(uv*2.),length(position.xz));',
          );
        shader.fragmentShader =
          'varying vec3 vSprigCell; uniform sampler2D uTreeSprigs;\n' +
          shader.fragmentShader.replace(
            '#include <map_fragment>',
            `
          #ifdef USE_MAP
            vec2 cell = vSprigCell.xy;
            vec2 branchUV=clamp(vMapUv*2.-cell,.003,.997);
            vec4 spray=texture2D(uTreeSprigs,branchUV);
            vec2 blade=mix(spray.ba,spray.rg,cell.y);
            vec2 edge=abs(branchUV-.5);
            float coverage=blade.x*(1.-smoothstep(.44,.50,max(edge.x,edge.y)));
            float fleck=clamp(blade.y/max(.08,coverage),0.,1.);
            // Keep each repeated leaf sample in its species cell.
            vec2 detailUv=(cell+.014+.972*fract(branchUV*3.))*.5;
            vec3 pigment=textureGrad(map,detailUv,dFdx(vMapUv)*2.916,dFdy(vMapUv)*2.916).rgb;
            // The needle clusters sit on smaller, more irregular sprays.
            float matte=min(pigment.r,min(pigment.g,pigment.b));
            float outside=smoothstep(.04,.157,vSprigCell.z);
            float rim=smoothstep(.09,.37,max(edge.x,edge.y));
            coverage*=1.-smoothstep(.38,.95,matte)*mix(.75*max(outside,rim),.63*rim,cell.y);
            float vein=smoothstep(.003,.15,pigment.g-pigment.b)*(pigment.g-.13);
            vec3 shade=mix(vec3(.044,.093,.052),vec3(.046,.076,.040),cell.y);
            vec3 sunlit=mix(vec3(.149,.252,.154),vec3(.19,.292,.132),cell.y);
            diffuseColor.rgb*=mix(shade,sunlit,clamp(fleck+.65*vein,0.,1.));
            diffuseColor.a *= coverage;
          #endif`,
          );
        return;
      }
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <map_fragment>',
        `#include <map_fragment>
#ifdef USE_MAP
 vec3 leafRGB = sampledDiffuseColor.rgb;
 float matte = min(leafRGB.r,min(leafRGB.g,leafRGB.b));
 float coverage = 1.0-matte;
 vec3 unmatte = max(vec3(0.),leafRGB-vec3(matte*0.85))/max(coverage,.001);
 diffuseColor.rgb *= unmatte/max(leafRGB,vec3(.001));
 diffuseColor.a *= coverage;
#endif`,
      );
    };
    const city = this.e;
    leafMat.onBeforeCompile = (shader) => {
      mask(shader);
      shader.uniforms.uLeafSnow = {
        get value() {
          return city.weather?.snowCover ?? 0;
        },
      };
      shader.uniforms.uLeafWet = {
        get value() {
          return city.weather?.wetness ?? 0;
        },
      };
      shader.uniforms.uLeafNight = city.uniforms.night;
      shader.vertexShader =
        'varying vec3 vLeafDirection;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `
          #include <begin_vertex>
          float taper = step(.5,uv.y);
          vec3 fromStem = vec3(position.x,(position.y-.56)*(.28+.49*taper)+.033,position.z);
          #ifdef USE_INSTANCING
            fromStem=mat3(instanceMatrix)*fromStem;
          #endif
          vLeafDirection=mat3(viewMatrix)*fromStem;
        `,
        );
      shader.fragmentShader =
        'varying vec3 vLeafDirection; uniform float uLeafSnow, uLeafWet, uLeafNight;\n' +
        shader.fragmentShader.replace(
          '#include <lights_physical_fragment>',
          `
          // The upper and outer leaves see more skylight. Curved branch
          // normals retain local detail within that larger volume.
          float leafTone=smoothstep(.026,.239,diffuseColor.g);
          vec3 radial=normalize(vLeafDirection);
          normal=normalize(radial+.41*normal);
          float leafUp=inverseTransformDirection(normal,viewMatrix).y;
          diffuseColor.rgb *= mix(vec3(.83,.88,.95),vec3(1.18,1.19,1.15),smoothstep(-.66,.68,leafUp));
          float leafFrost=uLeafSnow*smoothstep(.0,1.,leafUp*.48+.82*leafTone);
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.67,.75,.83),leafFrost*.70);
          roughnessFactor=mix(.92,.55,uLeafWet*(1.-leafFrost)*leafTone);
          totalEmissiveRadiance+=diffuseColor.rgb*(.106+.065*leafTone)*(1.-uLeafNight);
          #include <lights_physical_fragment>`,
        );
    };
    leafMat.customProgramCacheKey = () =>
      this.growth ? 'atlas-weather-sprig-v4' : 'atlas-weather-leaf-v4';
    const depth = new THREE.MeshDepthMaterial({
      map: atlas,
      alphaTest: 0.4,
      side: THREE.DoubleSide,
      depthPacking: THREE.RGBADepthPacking,
    });
    depth.onBeforeCompile = mask;
    depth.customProgramCacheKey = () =>
      this.growth ? 'atlas-sprig-depth-v4' : 'atlas-porous-leaf-depth-v3';
    this.materials = { trunk: trunkMat, leaf: leafMat, depth };
  }
  /** Explicit QA opt-in. A failed or superseded load keeps the baseline; changing
   * this mode never regenerates geometry, instances, source seeds or LOD pools. */
  async setMaterialCandidate(mode: TreeMaterialCandidate): Promise<boolean> {
    if (process.env.VANCOUVER_VISUAL_QA !== '1') return false;
    if (
      this.disposed ||
      this.e.disposed ||
      !['baseline', 'leaf-rgba'].includes(mode)
    )
      return false;
    this.requestedMaterial = mode;
    if (mode === 'leaf-rgba') {
      if (!this.leafCandidate) {
        const { TreeLeafCandidate } =
          await import('./assets/tree-material-candidate');
        if (this.disposed || this.e.disposed || this.requestedMaterial !== mode)
          return false;
        this.leafCandidate ??= new TreeLeafCandidate(this.e);
      }
      if (
        !(await this.leafCandidate.load()) ||
        this.disposed ||
        this.e.disposed ||
        this.requestedMaterial !== mode
      )
        return false;
    }
    this.activeMaterial = mode;
    const materials =
      mode === 'leaf-rgba' ? this.leafCandidate!.materials : this.materials;
    if (materials)
      for (const pool of this.pools) {
        pool.foliage.material = materials.leaf;
        pool.foliage.customDepthMaterial = materials.depth;
        this.e.prepareNightReceivers?.(pool.foliage);
      }
    this.e.renderer.shadowMap.needsUpdate = true;
    return true;
  }
  getMaterialCandidateState() {
    return {
      requested: this.requestedMaterial,
      active: this.activeMaterial,
      status: this.leafCandidate?.status ?? 'idle',
      extraTextures: this.leafCandidate ? 1 : 0,
    };
  }
  async setGeometryCandidate(mode: 'baseline' | 'blender') {
    if (
      process.env.VANCOUVER_VISUAL_QA !== '1' ||
      this.disposed ||
      this.e.disposed
    )
      return false;
    this.geometryCandidate = mode;
    if (mode === 'blender') await this.matureTrees.load();
    if (this.disposed || this.e.disposed) return false;
    this.update(true);
    return mode === 'baseline' || this.matureTrees.status === 'ready';
  }
  getGeometryCandidateState() {
    return { active: this.geometryCandidate, ...this.matureTrees.state() };
  }
  /** At most one unchanged geometry factory per render update; High never
   * creates Ultra pools. Unbuilt pools leave their original tree slots visible. */
  private buildNextPool() {
    if (
      this.disposed ||
      this.e.disposed ||
      !this.assetsReady ||
      !this.materials ||
      this.pools.length >= this.wantedPools
    )
      return false;
    const index = this.pools.length,
      detail = index >= 6,
      local = index % 6;
    const geometry = createTreeGeometry(
      local >= 3,
      local % 3,
      detail ? 'ultra' : 'medium',
    );
    projectTuftLeaves(geometry.foliage);
    const trunk = new THREE.InstancedMesh(
      geometry.trunk,
      this.materials.trunk,
      240,
    );
    const foliage = new THREE.InstancedMesh(
      geometry.foliage,
      this.activeMaterial === 'leaf-rgba'
        ? this.leafCandidate!.materials!.leaf
        : this.materials.leaf,
      240,
    );
    for (const m of [trunk, foliage]) {
      m.count = 0;
      m.castShadow = true;
      m.receiveShadow = true;
      m.frustumCulled = false;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      // Pools are admitted after the initial city material pass. Wrap before
      // their first render; shared material preparation remains idempotent.
      this.e.prepareNightReceivers?.(m);
      this.group.add(m);
    }
    foliage.customDepthMaterial =
      this.activeMaterial === 'leaf-rgba'
        ? this.leafCandidate!.materials!.depth
        : this.materials.depth;
    foliage.userData.alphaFoliage = true;
    // Dense append-only array: Engine's existing SSAO foliage enumeration stays valid.
    this.pools.push({ trunk, foliage, count: 0 });
    return true;
  }
  /** Terminal Engine teardown. Textures remain owned by Engine.extraTextures.
   * Once a pool exists its three materials are owned by scene traversal; before
   * that point no mesh can release them (e.g. failed/pending texture loads). */
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.matureTrees.dispose();
    this.assetsReady = false;
    this.wantedPools = 0;
    if (
      this.materials &&
      (this.pools.length === 0 || this.activeMaterial === 'leaf-rgba')
    ) {
      if (this.pools.length === 0) this.materials.trunk.dispose();
      this.materials.leaf.dispose();
      this.materials.depth.dispose();
    }
    this.leafCandidate?.dispose(
      this.pools.length > 0 && this.activeMaterial === 'leaf-rgba',
    );
    this.materials = null;
  }
  /** Session damage belongs to the impact world, rather than a particular LOD.
   * Hide every far slot immediately and rebuild only the bounded near pools.
   * The original matrices stay immutable for provenance; broken trees are never
   * restored when the camera, quality, asset load or admission budget changes. */
  syncBroken() {
    if (!this.collectBroken()) return false;
    this.update(true);
    return true;
  }
  private collectBroken() {
    const impacts = this.e.vehicleImpacts;
    if (
      this.disposed ||
      this.e.disposed ||
      !impacts ||
      impacts.revision === this.brokenRevision
    )
      return false;
    this.brokenRevision = impacts.revision;
    const zero = new THREE.Matrix4().makeScale(0, 0, 0),
      dirty = new Set<THREE.InstancedMesh>();
    let changed = false;
    this.trees.forEach((tree, index) => {
      if (this.broken.has(tree) || !impacts.isBroken(`tree:${index}`)) return;
      this.broken.add(tree);
      for (const slot of tree.slots ?? []) {
        slot.mesh.setMatrixAt(slot.index, zero);
        dirty.add(slot.mesh);
      }
      changed = true;
    });
    for (const mesh of dirty) mesh.instanceMatrix.needsUpdate = true;
    if (changed) {
      this.urgentBroken = true;
      this.refresh = true;
      this.e.renderer.shadowMap.needsUpdate = true;
    }
    return changed;
  }
  update(force = false) {
    const quality = this.e.settings.trees
      ? this.e.settings.quality
      : 'balanced';
    const camera = this.e.camera.position;
    if (this.disposed || this.e.disposed) return;
    this.collectBroken();
    const motion = this.e.sceneryMotion,
      budget = this.e.detailWorkBudget;
    const policy = motion
      ? `${motion.auto}:${motion.allowNewDetails}:${motion.fast}:${motion.mode}`
      : '';
    const retainFlight =
      !!motion?.auto &&
      motion.mode === 'flight' &&
      quality === 'balanced' &&
      this.e.settings.trees;
    // Auto flight keeps bounded existing medium trees, never an Ultra/mature
    // population. Every omitted replacement restores its original far slot.
    const detailQuality = retainFlight ? 'high' : quality;
    const changed =
      force ||
      this.urgentBroken ||
      quality !== this.quality ||
      policy !== this.motionPolicy ||
      (this.last.distanceToSquared(camera) >= 18 * 18 &&
        (!motion ||
          motion.nowMs - this.selectionAt >= motion.selectionIntervalMs));
    if (changed) {
      this.quality = quality;
      this.motionPolicy = policy;
      this.selectionAt = motion?.nowMs ?? -Infinity;
      this.last.copy(camera);
      if (!motion)
        this.selection =
          detailQuality === 'balanced'
            ? []
            : this.spatial.nearest(
                camera.x,
                camera.y,
                camera.z,
                QUALITY[detailQuality].treeDistance,
                detailQuality === 'ultra' ? 1080 : 450,
              );
      else {
        const range = QUALITY[detailQuality].treeDistance,
          limit = detailQuality === 'ultra' ? 1080 : 450;
        const actual = (candidate: (typeof this.selection)[number]) => ({
          ...candidate,
          d:
            (candidate.t.x - camera.x) ** 2 +
            (candidate.t.y + candidate.t.h * 0.55 - camera.y) ** 2 +
            (candidate.t.z - camera.z) ** 2,
        });
        const retained = range
          ? this.selection.map(actual).filter(({ d }) => d < (range + 36) ** 2)
          : [];
        const known = new Set(retained.map(({ t }) => t));
        const ahead = motion.lookAheadXYZ;
        const proposed =
          range && !retainFlight && motion.allowNewDetails
            ? this.spatial.nearest(...ahead, range, limit).map(actual)
            : [];
        const admissionLimit =
          motion.auto && motion.fast ? 16 : motion.moving ? 48 : limit;
        this.selection = retained
          .concat(
            proposed
              .filter(({ t, d }) => !known.has(t) && d < (range + 60) ** 2)
              .slice(0, admissionLimit),
          )
          .slice(0, limit)
          .sort((a, b) => a.d - b.d || a.ordinal - b.ordinal);
      }
      this.selection = this.selection.filter(({ t }) => !this.broken.has(t));
      this.e.data.treeSelection = { ...this.spatial.stats };
    }
    this.wantedPools = this.selection.length
      ? detailQuality === 'ultra' &&
        this.selection[0].d < (motion ? 240 * 240 : 220 * 220)
        ? 12
        : 6
      : 0;
    const allowNew = (motion?.allowNewDetails ?? true) && !retainFlight;
    if (this.selection.length && !this.ready && allowNew) {
      if (budget) budget.run(() => this.initialize(), { admission: true });
      else this.initialize();
    }
    // Browser comparisons rejected the mature broadleaf cost in High. Only
    // Ultra pays for this package, once an eligible close source tree exists.
    const useMatureTrees =
      detailQuality === 'ultra' && this.geometryCandidate === 'blender';
    if (
      useMatureTrees &&
      allowNew &&
      this.matureTrees.status === 'idle' &&
      this.selection.some(
        ({ t, d }) => !t.conifer && d < (motion ? 40 * 40 : 45 * 45),
      )
    ) {
      const load = () => {
        void this.matureTrees.load().then(() => {
          if (!this.disposed && !this.e.disposed) this.refresh = true;
        });
      };
      if (budget) budget.run(load, { admission: true });
      else load();
    }
    let built = false;
    if (allowNew && this.assetsReady && this.pools.length < this.wantedPools) {
      const build = () => {
        built = this.buildNextPool();
      };
      if (budget) budget.run(build, { admission: true });
      else build();
    }
    if (!changed && !built && !this.refresh) return;
    this.refresh = false;
    const rebuild = () => {
      const selected =
        this.assetsReady ||
        (useMatureTrees && this.matureTrees.status === 'ready')
          ? this.selection
          : [];
      this.matureTrees.reset();
      for (const p of this.pools) p.count = 0;
      const next = new Set<ForestTree>(),
        dirty = new Set<THREE.InstancedMesh>(),
        nextLods = new Map<ForestTree, number>();
      const dummy = new THREE.Object3D(),
        color = new THREE.Color(),
        zero = new THREE.Matrix4().makeScale(0, 0, 0);
      for (let i = 0; i < selected.length; i++) {
        const { t, d } = selected[i];
        if (
          useMatureTrees &&
          !t.conifer &&
          d <
            (motion ? (this.lods.get(t) === 2 ? 58 * 58 : 40 * 40) : 45 * 45) &&
          this.matureTrees.count < 8 &&
          this.matureTrees.add(t)
        ) {
          next.add(t);
          nextLods.set(t, 2);
          if (!this.hidden.has(t))
            for (const slot of t.slots || []) {
              slot.mesh.setMatrixAt(slot.index, zero);
              dirty.add(slot.mesh);
            }
          continue;
        }
        const detail =
          detailQuality === 'ultra' &&
          d <
            (motion
              ? this.lods.get(t) === 1
                ? 240 * 240
                : 200 * 200
              : 220 * 220) &&
          i < 480
            ? 1
            : 0;
        const slot = (t.conifer ? 3 : 0) + t.variant;
        const pool = this.pools[detail * 6 + slot] || this.pools[slot];
        if (!pool) continue;
        if (pool.count >= 240) continue; // The original instance remains visible.
        next.add(t);
        nextLods.set(t, detail);
        dummy.position.set(t.x, t.y, t.z);
        dummy.rotation.set(0, hash(t.seed) * Math.PI, 0);
        dummy.scale.setScalar(t.h);
        dummy.updateMatrix();
        pool.trunk.setMatrixAt(pool.count, dummy.matrix);
        pool.foliage.setMatrixAt(pool.count, dummy.matrix);
        color.setHSL(
          0.24 + hash(t.seed + 8) * 0.035,
          0.12,
          0.74 + hash(t.seed + 3) * 0.16,
        );
        pool.foliage.setColorAt(pool.count, color);
        pool.count++;
        if (!this.hidden.has(t))
          for (const slot of t.slots || []) {
            slot.mesh.setMatrixAt(slot.index, zero);
            dirty.add(slot.mesh);
          }
      }
      for (const t of this.hidden)
        if (!next.has(t) && !this.broken.has(t))
          for (const slot of t.slots || []) {
            slot.mesh.setMatrixAt(slot.index, slot.matrix);
            dirty.add(slot.mesh);
          }
      this.hidden = next;
      this.lods = nextLods;
      this.matureTrees.finish();
      for (const mesh of dirty) mesh.instanceMatrix.needsUpdate = true;
      for (const p of this.pools) {
        p.trunk.count = p.foliage.count = p.count;
        p.trunk.instanceMatrix.needsUpdate =
          p.foliage.instanceMatrix.needsUpdate = true;
        if (p.foliage.instanceColor) p.foliage.instanceColor.needsUpdate = true;
      }
      this.group.visible = next.size > 0;
      this.e.renderer.shadowMap.needsUpdate = true;
      this.e.data.detailedTreeCount = next.size;
      this.e.data.matureTreeAssets = this.getGeometryCandidateState();
      this.urgentBroken = false;
    };
    // A contact must not leave the old near/mature tree visible merely because
    // ordinary scenery work was deferred this frame. Pool sizes remain bounded.
    if (budget && !this.urgentBroken) {
      if (!budget.run(rebuild)) this.refresh = true;
    } else rebuild();
  }
}
