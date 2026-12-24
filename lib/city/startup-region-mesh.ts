import * as T from 'three';
import type { CityEngine } from './engine';
import { SiwashRockDetail } from './siwash-rock-detail';
import { readPositions } from './startup-vertices';
import { wetlandMap, mapWetlandUV } from './beaver-lake-wetland';
import { StartupLandmarks, type LandmarkInterior } from './startup-landmarks';
import { districtLighting } from './startup-street-lighting';
import { StartupStation, type StationFrame } from './startup-station';
import {
  StartupArchitecture,
  type ArchitecturePacket,
} from './startup-architecture';

type Surface = {
  water?: boolean;
  track?: boolean;
  station?: boolean;
  interior?: LandmarkInterior['id'];
  interiorFloor?: boolean;
  emissive?: number;
  intensity?: number;
  night?: number;
  opacity?: number;
  depthWrite?: false;
  basic: boolean;
  roughness: number;
  metalness: number;
  side: T.Side;
  cast: boolean;
  receive: boolean;
  wetland?: Parameters<typeof wetlandMap>[0];
};
type Batch = { surface: Surface; count: number; unique: number; scale: number };
type Packet = {
  version: number;
  x: number;
  z: number;
  layers: Batch[][];
  siwash: boolean;
  interior?: LandmarkInterior;
  architecture?: ArchitecturePacket;
  station?: StationFrame;
};

// The same half-open cut applies to colour and directional-shadow draws.
// Neighbouring parcels can arrive in any order, including at a shared edge.
function clipCell(material: T.Material) {
  material.customProgramCacheKey = () => 'atlas-local-map-v2';
  material.onBeforeCompile = (s) => {
    s.vertexShader =
      'varying vec2 tileXZ;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\ntileXZ=position.xz;',
      );
    s.fragmentShader =
      'varying vec2 tileXZ;\n' +
      s.fragmentShader.replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
        if(any(lessThan(tileXZ,vec2(-300.))) || any(greaterThanEqual(tileXZ,vec2(300.)))) discard;`,
      );
  };
}

export class RegionMeshes {
  private materials = new Map<
    string,
    T.MeshStandardMaterial | T.MeshBasicMaterial
  >();
  private night = new Map<T.MeshStandardMaterial, number>();
  private tracks = new Set<T.Material>();
  private stations = new Map<T.Group, StartupStation>();
  private depth = new T.MeshDepthMaterial();
  private rock?: SiwashRockDetail;
  private camera: T.Camera;
  private landmarks: StartupLandmarks;
  private architecture: StartupArchitecture;

  constructor(
    private city: CityEngine,
    invalidate: () => void = () => {},
  ) {
    clipCell(this.depth);
    this.camera = city.camera;
    this.landmarks = new StartupLandmarks(city, invalidate);
    this.architecture = new StartupArchitecture(city, invalidate);
    city.snowCover?.watch(this.architecture.root);
  }

  setLandmarks(entries: unknown) {
    this.landmarks.configure(entries);
  }

  showLandmarks(scene: T.Scene, cells: readonly { x: number; z: number }[]) {
    this.landmarks.show(scene, cells);
    if (!cells.length) this.architecture.root.removeFromParent();
    else if (!this.architecture.root.parent) scene.add(this.architecture.root);
  }

  get landmarksReady() {
    return this.landmarks.ready;
  }

  get allLandmarksReady() {
    return this.landmarks.allReady;
  }

  submitted() {
    this.landmarks.submitted();
  }

  maskBase(s: Parameters<T.Material['onBeforeCompile']>[0], inside: string) {
    // Only land and landmark layers use this shader. The eight reserved IDs
    // never participate in the ordinary building owner's district mask.
    s.uniforms.atlasNative = { value: this.landmarks.mask };
    s.vertexShader =
      'uniform float atlasNative[8]; varying float atlasSite;\n' +
      s.vertexShader.replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        atlasSite = floor(wall * .5);
        if (atlasSite > .5 && atlasNative[int(atlasSite) - 1] > .5)
          gl_Position = vec4(2.,2.,2.,1.);`,
      );
    s.fragmentShader =
      inside +
      'varying float atlasSite;\n' +
      s.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        if(atlasSite < .5 && hasRegion(atlasPos.xz)) discard;`,
      );
  }

  private material(surface: Surface, parkOnly: boolean) {
    const key = JSON.stringify([surface, parkOnly]);
    let m = this.materials.get(key);
    if (!m) {
      const common = {
        side: surface.side,
        vertexColors: true,
        transparent: surface.opacity !== undefined,
        opacity: surface.opacity ?? 1,
        depthWrite: surface.depthWrite ?? true,
      };
      m = surface.basic
        ? new T.MeshBasicMaterial(common)
        : new T.MeshStandardMaterial({
            ...common,
            emissive: surface.emissive ?? 0,
            emissiveIntensity: surface.intensity ?? 1,
            roughness: surface.roughness,
            metalness: surface.metalness,
            map: surface.wetland ? wetlandMap(surface.wetland) : null,
          });
      if (surface.night && m instanceof T.MeshStandardMaterial)
        this.night.set(m, surface.night);
      if (!surface.interior) clipCell(m);
      else if (m instanceof T.MeshStandardMaterial) {
        // Same coloured ambient term as the public hall's merged surfaces.
        m.onBeforeCompile = (s) => {
          s.fragmentShader = s.fragmentShader.replace(
            '#include <emissivemap_fragment>',
            '#include <emissivemap_fragment>\n#ifdef USE_COLOR\n totalEmissiveRadiance *= vColor.rgb;\n#endif',
          );
        };
        m.customProgramCacheKey = () => 'interior-coloured-ambient-v1';
      }
      if (!surface.interior && !surface.water) this.city.snowCover?.coat(m);
      if (surface.track) {
        m.visible = this.city.settings.trains;
        this.tracks.add(m);
      } else if (m instanceof T.MeshStandardMaterial)
        districtLighting(this.city)?.wrapMaterial(m, { parkOnly });
      this.materials.set(key, m);
    }
    return m;
  }

  read(meta: Packet, buffer: ArrayBuffer, offset: number) {
    if (
      meta.version !== 2 ||
      !Array.isArray(meta.layers) ||
      meta.layers.length !== 2 ||
      !Number.isSafeInteger(offset) ||
      offset < 0 ||
      offset > buffer.byteLength
    )
      throw Error('Invalid region packet');
    const hall = meta.interior && new T.Group();
    const station =
      meta.station &&
      new StartupStation(this.city, meta.station, meta.x, meta.z);
    let floor = false;
    const layer = (batches: Batch[], parkOnly: boolean) => {
      if (!Array.isArray(batches)) throw Error('Invalid local mesh layer');
      const group = new T.Group();
      for (const { count, unique, scale, surface } of batches) {
        if (
          !Number.isSafeInteger(count) ||
          count <= 0 ||
          count % 3 ||
          !Number.isSafeInteger(unique) ||
          unique <= 0 ||
          unique > count ||
          !Number.isFinite(scale) ||
          scale <= 0 ||
          offset + 6 * unique + 9 * count > buffer.byteLength ||
          ![T.FrontSide, T.BackSide, T.DoubleSide].includes(surface.side) ||
          !Number.isFinite(surface.roughness) ||
          !Number.isFinite(surface.metalness)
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
          new T.BufferAttribute(
            new Uint8Array(buffer, next, 3 * count),
            3,
            true,
          ),
        );
        g.setAttribute(
          'normal',
          new T.BufferAttribute(
            new Int8Array(buffer, next + 3 * count, 3 * count),
            3,
            true,
          ),
        );
        offset = next + 6 * count;
        if (surface.wetland) mapWetlandUV(g, surface.wetland, meta.x, meta.z);
        const mesh = new T.Mesh(g, this.material(surface, parkOnly));
        mesh.castShadow = surface.cast;
        mesh.receiveShadow = surface.receive;
        if (surface.station) {
          if (!station || !parkOnly || !surface.track)
            throw Error('Invalid station layer');
          // The group may outlive the district until the transit owner arrives.
          mesh.material = mesh.material.clone();
          this.city.snowCover?.coat(mesh.material);
          mesh.material.visible = true;
          station.install(mesh);
        } else if (surface.interior) {
          if (!hall || meta.interior?.id !== surface.interior || parkOnly)
            throw Error('Invalid regional interior');
          if (surface.interiorFloor && count > 0) floor = true;
          hall.add(mesh);
        } else {
          if (surface.cast) mesh.customDepthMaterial = this.depth;
          group.add(mesh);
        }
      }
      return group;
    };
    const terrain = layer(meta.layers[0], true),
      models = layer(meta.layers[1], false);
    if (offset !== buffer.byteLength)
      throw Error('Unexpected local map length');
    if (hall && meta.interior) {
      if (!floor) throw Error('Missing public interior floor');
      hall.name = 'Public interior / ' + meta.interior.id;
      hall.position.set(meta.x, 0, meta.z);
      this.landmarks.installInterior(meta.interior, hall, models);
    }
    if (meta.siwash) {
      const landmarks = new T.Group();
      const city = this.city;
      const currentCamera = () => this.camera;
      this.rock = new SiwashRockDetail({
        landmarks,
        renderer: this.city.renderer,
        get settings() {
          return city.settings;
        },
        get camera() {
          return currentCamera();
        },
      });
      // Its selection bounds and native placement are in world coordinates.
      landmarks.position.set(-meta.x, 0, -meta.z);
      models.add(landmarks);
    }
    if (meta.architecture)
      this.architecture.install(models, meta, meta.architecture);
    if (station) {
      if (!station.children.length) throw Error('Missing station structure');
      this.stations.set(terrain, station);
      terrain.add(station);
    }
    return { terrain, models };
  }

  update(
    camera: T.Camera = this.city.camera,
    allowNeighbours = true,
    streets: readonly { x: number; z: number }[] = [],
  ) {
    this.camera = camera;
    this.rock?.update();
    this.landmarks.update(camera, allowNeighbours);
    this.architecture.update(camera, allowNeighbours, streets);
    for (const station of this.stations.values()) station.update(streets);
    for (const m of this.tracks) m.visible = this.city.settings.trains;
    for (const [m, intensity] of this.night)
      m.emissiveIntensity = this.city.uniforms.night.value * intensity;
  }

  release(terrain: T.Group, models: T.Group) {
    const station = this.stations.get(terrain);
    if (station?.parent === terrain) station.dispose();
    this.stations.delete(terrain);
    this.architecture.release(models);
    this.landmarks.releaseInterior(models);
    if (this.rock?.holder.parent?.parent === models) {
      this.rock.dispose();
      this.rock = undefined;
    }
    for (const group of [terrain, models])
      for (const child of group.children)
        if (child instanceof T.Mesh) child.geometry.dispose();
  }

  dispose() {
    this.architecture.dispose();
    this.landmarks.dispose();
    this.rock?.dispose();
    this.rock = undefined;
    this.depth.dispose();
    for (const material of this.materials.values()) {
      material.map?.dispose();
      material.dispose();
    }
    this.night.clear();
    this.tracks.clear();
    this.materials.clear();
  }
}
