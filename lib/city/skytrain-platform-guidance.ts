import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type {
  SkyTrainStationOwner,
  StationBoardingDoor,
  StationPlatform,
  StationPoint,
} from './skytrain-stations';
import type { WorldSkyTrainRoute } from './skytrain-world-service';
import type { PlatformSideGuide } from './skytrain-travel-types';

interface PlatformService {
  platform: StationPlatform;
  number: string;
  terminus: string;
  next: string;
  doors: readonly StationBoardingDoor[];
}

/** Names and platform numbers follow the same feed and direction as the train. */
const stopName = (name: string) =>
  name.split(' @ ')[0].replace(/ Station$/, '');
const arrows = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'] as const;
export function relativeBearingArrow(playerYaw: number, targetYaw: number) {
  return arrows[
    ((Math.round((playerYaw - targetYaw) / (Math.PI / 4)) % 8) + 8) % 8
  ];
}
function paintedMaterial(
  width: number,
  height: number,
  paint: (c: CanvasRenderingContext2D) => void,
) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) return null;
  paint(context);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshBasicMaterial({ map, toneMapped: false });
}

/** Platform paint and hanging signs are instanced separately; neither participates
 * in walking/eye collision. Geometry exists only at the currently visited station. */
export class SkyTrainPlatformGuidance {
  private readonly services: PlatformService[] = [];
  private readonly group = new THREE.Group();
  private readonly materials = new Set<THREE.MeshBasicMaterial>();
  private readonly geometries = new Set<THREE.BufferGeometry>();
  constructor(
    readonly owner: SkyTrainStationOwner,
    routes: readonly WorldSkyTrainRoute[],
  ) {
    this.group.name = 'skytrain-passenger-wayfinding';
    for (const platform of owner.geometryData.platforms) {
      const route = routes.find(
        (r) => r.lineId === platform.line && r.direction === platform.direction,
      );
      if (!route) continue;
      const index = route.stops.findIndex((s) => s.stationId === owner.data.id);
      if (index < 0) continue;
      const service: PlatformService = {
        platform,
        number: /@ Platform (\w+)/i.exec(route.stops[index].name)?.[1] ?? '',
        terminus: stopName(route.stops[route.stops.length - 1].name),
        next: route.stops[index + 1]
          ? stopName(route.stops[index + 1].name)
          : '',
        doors: owner.boardingDoors(platform.line, platform.direction),
      };
      if (service.doors.length) this.services.push(service);
    }
    this.buildSigns();
    owner.group.add(this.group);
  }
  sides(foot: StationPoint, yaw: number): PlatformSideGuide[] {
    const guides: PlatformSideGuide[] = [];
    for (const { platform, number, terminus, next, doors } of this.services) {
      if (foot.surfaceId !== platform.surfaceId || !next) continue;
      let distance = Infinity;
      let nearest = doors[0];
      for (const door of doors) {
        const p = door.waiting.position;
        const d = Math.hypot(p[0] - foot.position[0], p[2] - foot.position[2]);
        if (d < distance) {
          distance = d;
          nearest = door;
        }
      }
      // Once inside boarding range, point at the door rather than at the
      // patch of floor beneath the player (which yields an unstable bearing).
      const ready = distance <= 1.35;
      const target = ready ? nearest.threshold : nearest.waiting.position;
      const targetYaw = Math.atan2(
        target[0] - foot.position[0],
        target[2] - foot.position[2],
      );
      guides.push({
        number,
        terminus,
        next,
        distance: Math.ceil(distance),
        ready,
        arrow: relativeBearingArrow(yaw, targetYaw),
      });
    }
    return guides;
  }
  private buildSigns() {
    const floor = paintedMaterial(256, 128, (c) => {
      c.fillStyle = '#064c73';
      c.fillRect(0, 0, 256, 128);
      c.fillStyle = '#eefbff';
      c.fillRect(4, 4, 248, 120);
      c.fillStyle = '#064c73';
      c.fillRect(10, 10, 236, 108);
      c.fillStyle = '#ffffff';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.font = 'bold 45px sans-serif';
      c.fillText('▲', 128, 37);
      c.font = 'bold 35px sans-serif';
      c.fillText('WAIT HERE', 128, 93);
    });
    if (!floor) return;
    this.materials.add(floor);
    const ink = new THREE.PlaneGeometry(1.45, 0.83).rotateX(-Math.PI / 2);
    const front = new THREE.PlaneGeometry(2.6, 0.64);
    const back = front.clone().rotateY(Math.PI);
    const plate = mergeGeometries([front, back]);
    front.dispose();
    back.dispose();
    this.geometries.add(ink);
    this.geometries.add(plate);
    const matrix = new THREE.Object3D();
    for (const { platform, doors, number, terminus, next } of this.services) {
      const sign = paintedMaterial(512, 128, (c) => {
        c.fillStyle = '#072c4a';
        c.fillRect(0, 0, 512, 128);
        c.fillStyle = platform.line === 'expo' ? '#197bc2' : '#14b7ca';
        c.fillRect(0, 0, 512, 10);
        c.fillStyle = '#fff';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.font = 'bold 32px sans-serif';
        c.fillText(next ? 'To ' + terminus : 'Arrivals only', 256, 47, 490);
        c.font = 'bold 25px sans-serif';
        c.fillText(
          (number ? 'Platform ' + number : 'Platform') +
            (next ? '  ·  Next: ' + next : ''),
          256,
          95,
          492,
        );
      });
      if (!sign) continue;
      this.materials.add(sign);
      // Sorting by walking position works for reversed train formations too.
      const [first] = doors;
      const forwardX = Math.cos(first.waiting.yaw),
        forwardZ = -Math.sin(first.waiting.yaw);
      const sorted = [...doors].sort(
        (a, b) =>
          (a.waiting.position[0] - b.waiting.position[0]) * forwardX +
          (a.waiting.position[2] - b.waiting.position[2]) * forwardZ,
      );
      const signed = [
        ...new Set([
          sorted[0],
          sorted[Math.floor(sorted.length / 2)],
          sorted[sorted.length - 1],
        ]),
      ];
      const signs = new THREE.InstancedMesh(plate, sign, signed.length);
      signs.name = 'platform-direction-' + platform.id;
      signs.userData.cameraCollision = false;
      signed.forEach(({ waiting }, i) => {
        matrix.position.fromArray(waiting.position);
        matrix.position.y += 2.22;
        matrix.rotation.set(0, waiting.yaw + Math.PI / 2, 0);
        matrix.updateMatrix();
        signs.setMatrixAt(i, matrix.matrix);
      });
      this.group.add(signs);
      if (!next) continue;
      const marks = new THREE.InstancedMesh(ink, floor, doors.length);
      marks.name = 'platform-waiting-marks-' + platform.id;
      marks.userData.cameraCollision = false;
      doors.forEach(({ waiting }, i) => {
        matrix.position.fromArray(waiting.position);
        matrix.position.y += 0.045;
        matrix.rotation.set(0, waiting.yaw + Math.PI, 0);
        matrix.updateMatrix();
        marks.setMatrixAt(i, matrix.matrix);
      });
      this.group.add(marks);
    }
  }
  dispose() {
    this.group.removeFromParent();
    for (const m of this.group.children)
      if (m instanceof THREE.InstancedMesh) m.dispose();
    this.group.clear();
    for (const m of this.materials) {
      m.map?.dispose();
      m.dispose();
    }
    for (const g of this.geometries) g.dispose();
  }
}
