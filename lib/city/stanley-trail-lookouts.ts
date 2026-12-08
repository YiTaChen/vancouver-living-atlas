import * as THREE from 'three';
import type { CityEngine } from './engine';
import { project } from './geo';
import { walkableGroundMeshes } from './ground-surface';
import { parkRailObstacle } from './stanley-park-obstacles';
import { CivicMeshBuilder } from './assets/civic-mesh-builder';
import { BEAVER_LAKE_ARRIVAL } from './beaver-lake-wetland';
import { SIWASH_ROCK_PLACEMENT } from './assets/siwash-rock';

// Last two vertices of the mapped gravel approach to the former searchlight
// position, OSM 174995024. The low concrete nose and iron railing are visible
// from the seawall as well as the end of the trail.
export const SIWASH_LOOKOUT_PATH = 174995024;
const siwash = project([-123.1557885, 49.3084431]);
const toward = project([-123.1556737, 49.3083385]);
const lake = project(BEAVER_LAKE_ARRIVAL);
const rock = project([SIWASH_ROCK_PLACEMENT.lon, SIWASH_ROCK_PLACEMENT.lat]);

/** Only generated forest cells in the two small viewing openings are affected;
 * surveyed trees and the rest of the park retain their source distribution. */
export function inTrailLookoutClearing(x: number, z: number, crown: number) {
  function covers(start: number[], end: number[], width: number) {
    const dx = end[0] - start[0],
      dz = end[1] - start[1];
    const t = Math.max(
      0,
      Math.min(
        1,
        ((x - start[0]) * dx + (z - start[1]) * dz) / (dx * dx + dz * dz),
      ),
    );
    return (
      Math.hypot(x - start[0] - dx * t, z - start[1] - dz * t) < width + crown
    );
  }
  if (Math.abs(x - siwash[0]) < 55 && Math.abs(z - siwash[1]) < 55) {
    return covers(siwash, rock, 3.2);
  }
  if (Math.abs(x - lake[0]) < 36 && Math.abs(z - lake[1]) < 36) {
    return covers(lake, [lake[0] - 14, lake[1] + 14], 3.5);
  }
  return false;
}

export function addSiwashLookout(e: CityEngine, path: THREE.Mesh) {
  const [cx, cz] = siwash;
  const angle = Math.atan2(cx - toward[0], cz - toward[1]);
  const forwardX = Math.sin(angle),
    forwardZ = Math.cos(angle);
  const world = (x: number, z: number): [number, number] => [
    cx + forwardZ * x + forwardX * z,
    cz - forwardX * x + forwardZ * z,
  ];
  // Match StreetNavigation.groundHeight at the rear lip. A section of the
  // draped path dips below the walking sampler's 4 m window on this cliff.
  // Taking that triangle unconditionally buried the entire railing.
  const back = -2.3,
    radius = 3.2;
  const [ex, ez] = world(0, back);
  const ground = e.elevation(ex, ez),
    anchor = ground + 1.25;
  const ray = new THREE.Raycaster(
    new THREE.Vector3(ex, anchor + 4.00001, ez),
    new THREE.Vector3(0, -1, 0),
    0,
    8.00002,
  );
  const candidates = [path, ...walkableGroundMeshes(e.terrain)];
  const base =
    (ray.intersectObjects(candidates, false)[0]?.point.y ?? ground) + 0.035;
  const arc: number[][] = [];
  for (let i = 0; i <= 10; i++) {
    const a = (i * Math.PI) / 10;
    arc.push([Math.cos(a) * radius, Math.sin(a) * radius]);
  }
  const edge = [[radius, back], ...arc, [-radius, back]];
  const floor: number[] = [],
    walls: number[] = [];
  const b = new CivicMeshBuilder();
  const metal = 0x3d4848;
  for (let i = 0; i < edge.length; i++) {
    const [ax, az] = edge[i],
      [bx, bz] = edge[(i + 1) % edge.length];
    floor.push(0, 0, 0, bx, 0, bz, ax, 0, az);
    if (i === edge.length - 1) continue; // full width of trail enters from the rear
    const length = Math.hypot(bx - ax, bz - az);
    const yaw = Math.atan2(bx - ax, bz - az);
    (e.data.stanleyParkObstacles ??= []).push(
      parkRailObstacle(
        world(ax, az),
        world(bx, bz),
        0.14,
        base - 0.42,
        base + 1.09,
      ),
    );
    walls.push(
      ax,
      -3.2,
      az,
      bx,
      0,
      bz,
      bx,
      -3.2,
      bz,
      ax,
      -3.2,
      az,
      ax,
      0,
      az,
      bx,
      0,
      bz,
    );
    for (const h of [0.13, 1.02]) {
      b.box(
        0.047,
        0.06,
        length + 0.025,
        metal,
        (ax + bx) / 2,
        h,
        (az + bz) / 2,
        yaw,
      );
    }
    const count = Math.ceil(length / 0.23);
    for (let j = 0; j < count; j++) {
      const t = j / count,
        width = j === 0 ? 0.058 : 0.023;
      b.box(
        width,
        0.98,
        width,
        metal,
        ax + (bx - ax) * t,
        0.51,
        az + (bz - az) * t,
      );
    }
  }
  // Keep the platform floor separately sampleable; balusters never become floors.
  b.add(
    new THREE.BufferGeometry().setAttribute(
      'position',
      new THREE.Float32BufferAttribute(walls, 3),
    ),
    0xb1af9e,
  );
  const structure = b.finish(
    'Siwash Rock lookout curved concrete face and iron fence',
  );
  structure.position.set(cx, base, cz);
  structure.rotation.y = angle;
  e.terrain.add(structure);
  const top = new THREE.Mesh(
    e.geometry(floor),
    new THREE.MeshStandardMaterial({
      color: 0xb5ac95,
      roughness: 0.98,
      side: THREE.DoubleSide,
    }),
  );
  top.name = 'Siwash Rock lookout walking apron';
  top.userData.walkSurface = true;
  top.position.copy(structure.position);
  top.rotation.y = angle;
  e.roads.add(top);
}
