import * as T from 'three';
import type { CityEngine } from './engine';
import type { District, readPack } from './startup-cache';
import { unpackGeometry } from './startup-surfaces';
import { buildingBodyMaterial } from './building-bodies';
import { getCityMaterialLibrary } from './material-library';
import { roadMaterialsForCity } from './road-surfaces';
import { heritagePavingMaterial } from './heritage-paving-material';

export type DistrictView = {
  group: T.Group;
  buildings: T.Group;
  pavement: T.Mesh;
  extraBuildings: number;
  readonly texturesReady: boolean;
};

// The street atlas and its two base materials belong to the city. Only
// construct local materials when the corresponding surface first arrives.
export class DistrictRenderer {
  private local = new Map<string, T.Material>();
  private picking = new T.MeshBasicMaterial({ side: T.DoubleSide });
  constructor(private city: CityEngine) {}

  private material(name: string) {
    const cached = this.local.get(name);
    if (cached) return cached;
    let result: T.Material;
    switch (name) {
      case 'asphalt':
      case 'sidewalk':
      case 'curb':
        return roadMaterialsForCity(this.city).material(
          name === 'asphalt' ? 'asphalt-fine' : 'sidewalk-concrete',
        );
      case 'brick-asphalt':
      case 'brick-sidewalk': {
        const { material, library } = roadMaterialsForCity(this.city);
        const sidewalk = name === 'brick-sidewalk';
        result = heritagePavingMaterial(
          material(sidewalk ? 'sidewalk-concrete' : 'asphalt-fine'),
          sidewalk,
          library,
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
  ): DistrictView {
    const { x, z, buildings: extraBuildings, meshes } = packet.meta;
    if (
      x !== part.x ||
      z !== part.z ||
      !Number.isSafeInteger(extraBuildings) ||
      extraBuildings < 0 ||
      !Array.isArray(meshes) ||
      !meshes.length
    )
      throw Error('Invalid district');
    const group = new T.Group();
    const buildings = new T.Group();
    const floors: Float32Array[] = [];
    for (const { name, geometry } of unpackGeometry(packet)) {
      const positions = geometry.attributes.position;
      if (
        positions.itemSize !== 3 ||
        positions.count % 3 ||
        !(positions.array instanceof Float32Array)
      )
        throw Error('Invalid district positions');
      const mesh = new T.Mesh(geometry, this.material(name));
      mesh.name = name;
      // Match the city's unshadowed geographic paths, including the seawall.
      mesh.receiveShadow = name !== 'path';
      mesh.castShadow = name === 'bodies';
      if (name === 'bodies' || name.startsWith('station')) {
        buildings.add(mesh);
      } else {
        group.add(mesh);
        if (name !== 'curb') floors.push(positions.array);
      }
    }
    group.add(buildings);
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
        name !== 'path' && !name.startsWith('station'),
    )
      ? getCityMaterialLibrary(this.city)
      : undefined;
    return {
      group,
      buildings,
      pavement,
      extraBuildings,
      get texturesReady() {
        return !atlas || atlas.ready.value === 1;
      },
    };
  }

  release(view: DistrictView) {
    view.group.removeFromParent();
    view.group.traverse((o) => {
      if (o instanceof T.Mesh) o.geometry.dispose();
    });
    view.pavement.geometry.dispose();
  }

  dispose() {
    for (const material of this.local.values()) material.dispose();
    this.local.clear();
    this.picking.dispose();
  }
}
