import * as T from 'three';
import type { CityEngine } from './engine';
import type { District, readPack } from './startup-cache';
import { unpackGeometry, type Surface } from './startup-surfaces';
import { buildingBodyMaterial } from './building-bodies';
import { getCityMaterialLibrary } from './material-library';
import { roadMaterialsForCity, type RoadMaterialKind } from './road-surfaces';
import { heritagePavingMaterial } from './heritage-paving-material';
import { StartupStreetLighting } from './startup-street-lighting';
import {
  interiorVisibility,
  type InteriorFootprint,
} from './interior-visibility';
import {
  roadPaintMaterial,
  streetLampResources,
  streetLampInstances,
  placeStreetLamp,
} from './street-fixtures';

export type DistrictView = {
  group: T.Group;
  buildings: T.Group;
  pavement: T.Mesh;
  extraBuildings: number;
  readonly texturesUsable: boolean;
  readonly texturesReady: boolean;
};

// TravelOcclusion changes the city's road shader keys during construction.
// Keep the active preview's materials stable while sharing the atlas textures.
export class DistrictRenderer {
  private roads = new Map<string, T.MeshStandardMaterial>();
  private local = new Map<string, T.Material>();
  private picking = new T.MeshBasicMaterial({ side: T.DoubleSide });
  private fixtures?: ReturnType<typeof streetLampResources>;
  private lighting: StartupStreetLighting;
  private station?: {
    group: T.Group;
    site: InteriorFootprint;
    interior: T.Group;
    roof: T.Group;
  };
  private plane = new T.Plane(new T.Vector3(0, -1, 0), 1e7);
  constructor(private city: CityEngine) {
    this.lighting = new StartupStreetLighting(city);
  }

  roadMaterial(kind: RoadMaterialKind) {
    const material = roadMaterialsForCity(this.city, this.roads).material(kind);
    // Bridge decks can draw before the first district street packet arrives.
    this.city.snowCover?.coat(
      material,
      kind === 'asphalt-fine' ? 'road' : 'outdoor',
    );
    this.lighting.lighting.wrapMaterial(material);
    return material;
  }

  update(camera: T.Camera = this.city.camera) {
    this.lighting.update();
    if (this.fixtures)
      this.fixtures.capMaterial.emissiveIntensity =
        0.05 + this.city.uniforms.night.value * 1.7;
    if (this.station) {
      const { site, interior, roof } = this.station;
      const enabled =
        this.city.data.interiorCutaway ??
        this.city.interiors?.cutawayEnabled ??
        true;
      const view = interiorVisibility(
        site,
        camera.position,
        enabled &&
          camera === this.city.camera &&
          this.city.settings.mode === 'orbit',
      );
      interior.visible = view.near;
      roof.visible = !view.cut;
      this.plane.constant = view.plane;
    }
  }

  private material(name: string) {
    const cached = this.local.get(name);
    if (cached) return cached;
    let result: T.Material;
    switch (name) {
      case 'paint':
        result = roadPaintMaterial();
        break;
      case 'asphalt':
      case 'sidewalk':
      case 'curb':
        return this.roadMaterial(
          name === 'asphalt' ? 'asphalt-fine' : 'sidewalk-concrete',
        );
      case 'brick-asphalt':
      case 'brick-sidewalk': {
        const sidewalk = name === 'brick-sidewalk';
        result = heritagePavingMaterial(
          this.roadMaterial(sidewalk ? 'sidewalk-concrete' : 'asphalt-fine'),
          sidewalk,
          getCityMaterialLibrary(this.city),
        );
        break;
      }
      case 'path':
        result = new T.MeshStandardMaterial({
          color: 0xaea48c,
          roughness: 1,
          side: T.DoubleSide,
        });
        break;
      case 'bodies':
        result = buildingBodyMaterial(this.city);
        break;
      case 'station':
        result = new T.MeshStandardMaterial({
          vertexColors: true,
          roughness: 0.75,
          side: T.DoubleSide,
          emissive: 0xffffff,
          emissiveIntensity: 0.32,
        });
        result.onBeforeCompile = (s) => {
          s.fragmentShader = s.fragmentShader.replace(
            '#include <emissivemap_fragment>',
            '#include <emissivemap_fragment>\n totalEmissiveRadiance *= vColor.rgb;',
          );
        };
        break;
      case 'station-light':
      case 'station-glass': {
        const glass = name === 'station-glass';
        result = new T.MeshBasicMaterial({
          vertexColors: true,
          side: T.DoubleSide,
          transparent: glass,
          depthWrite: !glass,
          opacity: glass ? 0.16 : 1,
        });
        break;
      }
      default:
        throw Error('Unknown district surface ' + name);
    }
    this.local.set(name, result);
    return result;
  }

  read(
    packet: Awaited<ReturnType<typeof readPack>>,
    part: District,
    decoded?: Surface[],
  ): DistrictView {
    const {
      x,
      z,
      buildings: extraBuildings,
      meshes,
      lamps = [],
      night,
      interior: site,
    } = packet.meta;
    if (
      x !== part.x ||
      z !== part.z ||
      !Number.isSafeInteger(extraBuildings) ||
      extraBuildings < 0 ||
      !Array.isArray(meshes) ||
      !Array.isArray(lamps) ||
      lamps.length % 4 ||
      !lamps.every(Number.isFinite) ||
      (!meshes.length && !lamps.length)
    )
      throw Error('Invalid district');
    const group = new T.Group();
    const buildings = new T.Group();
    const station = site
      ? {
          group,
          site,
          interior: new T.Group(),
          roof: new T.Group(),
        }
      : undefined;
    if (station) {
      this.city.renderer.localClippingEnabled = true;
      buildings.add(station.interior, station.roof);
    }
    this.lighting.install(part.file, night);
    const lighting = this.lighting.lighting;
    if (lamps.length) {
      const fixtures = (this.fixtures ??= streetLampResources());
      const { lamps: poles, lightCaps } = streetLampInstances(
        lamps.length / 4,
        fixtures,
      );
      const dummy = new T.Object3D();
      for (let i = 0; i < lamps.length; i += 4)
        placeStreetLamp(
          poles,
          lightCaps,
          dummy,
          i / 4,
          lamps[i],
          lamps[i + 1],
          lamps[i + 2],
          lamps[i + 3],
        );
      lighting.wrapMaterial(fixtures.poleMaterial);
      lighting.wrapMaterial(fixtures.capMaterial);
      this.update();
      group.add(poles, lightCaps);
    }
    const floors: Float32Array[] = [];
    for (const { name, geometry } of decoded ?? unpackGeometry(packet)) {
      const positions = geometry.attributes.position;
      if (
        positions.itemSize !== 3 ||
        positions.count % 3 ||
        !(positions.array instanceof Float32Array)
      )
        throw Error('Invalid district positions');
      const materialName = name.startsWith('station')
        ? name.replace('-interior', '').replace('-roof', '')
        : name;
      const mesh = new T.Mesh(geometry, this.material(materialName));
      if (
        station &&
        name.startsWith('station') &&
        !mesh.material.clippingPlanes
      ) {
        mesh.material.clippingPlanes = [this.plane];
        mesh.material.clipShadows = true;
        mesh.material.needsUpdate = true;
      }
      mesh.name = name;
      if (!name.startsWith('station')) this.city.snowCover?.watch(mesh);
      if (mesh.material instanceof T.MeshStandardMaterial)
        lighting.wrapMaterial(mesh.material, { facade: name === 'bodies' });
      // Match the city's unshadowed geographic paths, including the seawall.
      mesh.receiveShadow = name !== 'path';
      mesh.castShadow = name === 'bodies';
      if (station && name.startsWith('station-interior')) {
        station.interior.add(mesh);
      } else if (station && name === 'station-roof') {
        station.roof.add(mesh);
      } else if (name === 'bodies' || name.startsWith('station')) {
        buildings.add(mesh);
      } else {
        group.add(mesh);
        if (name !== 'curb' && name !== 'paint') floors.push(positions.array);
      }
    }
    group.add(buildings);
    if (station) {
      this.station = station;
      this.update();
    }
    // The placement API accepts one independent mesh. Keep only the exact
    // walkable triangles, even when a shell, roof or curb overlaps the street.
    const positions = new Float32Array(
      floors.reduce((n, a) => n + a.length, 0),
    );
    let offset = 0;
    for (const array of floors) {
      positions.set(array, offset);
      offset += array.length;
    }
    const ground = new T.BufferGeometry();
    ground.setAttribute('position', new T.BufferAttribute(positions, 3));
    const pavement = new T.Mesh(ground, this.picking);
    const atlas = meshes.some(
      ({ name }: { name: string }) =>
        name !== 'path' && name !== 'paint' && !name.startsWith('station'),
    )
      ? getCityMaterialLibrary(this.city)
      : undefined;
    return {
      group,
      buildings,
      pavement,
      extraBuildings,
      get texturesUsable() {
        return !atlas || atlas.ready.value === 1;
      },
      get texturesReady() {
        return !atlas || atlas.fullReady;
      },
    };
  }

  release(view: DistrictView) {
    if (this.station?.group === view.group) this.station = undefined;
    view.group.removeFromParent();
    view.group.traverse((o) => {
      if (o instanceof T.InstancedMesh) o.dispose();
      else if (o instanceof T.Mesh) o.geometry.dispose();
    });
    view.pavement.geometry.dispose();
  }

  dispose() {
    this.station = undefined;
    this.lighting.dispose();
    if (this.fixtures)
      for (const resource of Object.values(this.fixtures)) resource.dispose();
    for (const material of this.roads.values()) material.dispose();
    this.roads.clear();
    for (const material of this.local.values()) material.dispose();
    this.local.clear();
    this.picking.dispose();
  }
}
