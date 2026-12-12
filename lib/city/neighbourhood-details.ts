import * as THREE from 'three';
import type { CityEngine } from './engine';
import type { InteractionCandidate } from './proximity-interactions';
import { project } from './geo';
import { BEAVER_LAKE_ARRIVAL } from './beaver-lake-wetland';
import { applyStreetFinish } from './assets/street-car';
import { buildCloseCar, closeGeometry } from './assets/street-close';
import { streetCar, type StreetCarId } from './street-car-specs';
import {
  TRADES,
  frontageGeometry,
  neighbourhoodFinish,
  terraceGeometry,
  mallardGeometry,
  buskerGeometry,
  type Trade,
  type Range,
} from './assets/neighbourhood';

// The close traffic template uses white paint and a separate instance tint.
// Static meshes have no instance colour, so tint only the masked vertices and
// retain the baked occlusion on the panels. Wheels stay in their parked pose.
function parkedGeometry(id: StreetCarId) {
  const packet = buildCloseCar(id);
  const tint = new THREE.Color(streetCar(id).paint);
  for (let i = 0; i < packet.color.length; i += 3) {
    if (!packet.fleetFinish[i]) continue;
    packet.color[i] *= tint.r;
    packet.color[i + 1] *= tint.g;
    packet.color[i + 2] *= tint.b;
  }
  const geometry = closeGeometry(packet);
  geometry.deleteAttribute('trafficWheel');
  return geometry;
}
const parkedFinish = () =>
  applyStreetFinish(new THREE.MeshStandardMaterial({ vertexColors: true }));

/** Front midpoints extracted from public/data/buildings.geojson. Each row uses the
 * source structure ID, local east/south metres, and yaw of the street-facing normal.
 * These businesses and displays are fictional. No new entry or walkable floor. */
type Site = readonly [
  source: string,
  x: number,
  z: number,
  yaw: number,
  trade: Trade,
  extra?: 'table' | 'performer',
];
export const NEIGHBOURHOOD_FRONTS: readonly Site[] = [
  // Gastown · Water Street
  ['osm-structure-39', 1459.203, 215.21, 2.871428, 'coffee'],
  ['osm-structure-41', 1538.337, 216.339, -0.290389, 'vinyl', 'performer'],
  ['147406', 1591.7, 252.72, 2.874703, 'coffee'],
  ['147406', 1649.456, 268.516, 2.873782, 'vinyl'],
  ['147406', 1686.716, 278.706, 2.874749, 'coffee'],
  // Robson · extend west of the existing Burrard pilot
  ['osm-structure-78', 281.186, 225.235, 2.357406, 'shop'],
  ['149665', 208.512, 149.769, 2.405269, 'noodles'],
  ['150083', 142.859, 49.671, -0.777748, 'shop'],
  ['149665', 79.062, 20.091, 2.375286, 'noodles'],
  ['150357', 4.195, -53.205, 2.366141, 'shop'],
  ['151120', -59.611, -115.575, 2.371692, 'noodles'],
  ['151211', -122.52, -179.725, 2.335915, 'shop'],
  ['151782', -199.891, -254.737, 2.365481, 'noodles'],
  ['152125', -267.644, -322.261, 2.371455, 'shop'],
  // Yaletown · Hamilton and Mainland
  ['137779', 397.817, 1207.797, 0.788478, 'patio', 'table'],
  ['137194', 457.078, 1227.612, 0.788627, 'supper'],
  ['137194', 522.114, 1162.167, 0.788614, 'patio', 'table'],
  ['139480', 533.245, 1069.384, 0.780993, 'supper'],
  ['138897', 590.156, 1093.125, 0.794662, 'patio', 'table'],
  ['osm-structure-311', 637.249, 962.488, 0.790513, 'supper'],
  ['139836', 713.518, 962.729, 0.776934, 'patio', 'table'],
  // Coal Harbour · Bayshore, Cardero, Coal Harbour Quay and Hastings
  ['153196', -334.621, -773.126, -0.803917, 'sail'],
  ['osm-structure-153', -283.991, -719.244, -0.744471, 'flights'],
  ['153179', -164.378, -690.797, -0.75007, 'sail'],
  ['153074', -126.456, -616.752, 2.37258, 'flights'],
  ['153037', -31.345, -624.317, 2.365267, 'sail'],
  ['152972', 14.289, -577.56, 2.383365, 'flights'],
  ['152877', 17.475, -489.844, -0.377535, 'sail'],
];

/** Mid-block curb slots on 18m asphalt, 7.65m away from each road centre.
 * These are scenery, distinct from moving cars operated by TrafficVehicleAssets. */
export const CURB_SLOTS: readonly (readonly [
  edge: number,
  x: number,
  z: number,
  yaw: number,
  id: StreetCarId,
])[] = [
  [9, 562.938, 1065.826, 2.36248, 'wagon'],
  [152, 487.348, 1222.979, 2.3631, 'coupe'],
  [3769, 447.211, 1183.072, 2.36294, 'hatch'],
  [3918, 718.716, 988.46, 2.36434, 'sedan'],
  [3973, 603.087, 1105.736, 2.3622, 'rally'],
  [3775, -22.123, -85.252, 0.7891, 'hatch'],
];
const lake = project(BEAVER_LAKE_ARRIVAL);
const names = Object.keys(TRADES) as Trade[];
const TIER: readonly Range[] = ['street', 'display', 'close'];
const move = (site: Site, u: number, v: number): [number, number] => [
  site[1] + Math.cos(site[3]) * u + Math.sin(site[3]) * v,
  site[2] - Math.sin(site[3]) * u + Math.cos(site[3]) * v,
];
function labelSheet() {
  if (typeof document === 'undefined') return null;
  const sheet = document.createElement('canvas');
  sheet.width = 512;
  sheet.height = 1024;
  const ctx = sheet.getContext('2d');
  if (!ctx) return null;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  names.forEach((name, index) => {
    const [brand, trade, title, note, accent] = TRADES[name];
    for (let row = 0; row < 2; row++) {
      const x = row * 256,
        y = index * 128;
      ctx.fillStyle = row
        ? '#162e32'
        : '#' + accent.toString(16).padStart(6, '0');
      ctx.fillRect(x, y, 256, 128);
      ctx.strokeStyle = '#e5cda0';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 9, y + 10, 238, 108);
      ctx.fillStyle = '#fff1cc';
      ctx.font = row ? 'italic 32px Georgia' : 'bold 37px Georgia';
      ctx.fillText(row ? title : brand, x + 128, y + 48, 209);
      ctx.font = '600 16px sans-serif';
      ctx.fillText(row ? note : trade, x + 128, y + 86, 215);
    }
  });
  const texture = new THREE.CanvasTexture(sheet);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.name = 'Atlas neighbourhood signs and menus';
  return texture;
}
type Display = {
  root: THREE.Group;
  layers: Map<Range, THREE.Mesh>;
  board?: THREE.Mesh;
  arm?: THREE.Mesh;
};
type Box = {
  x: number;
  z: number;
  cos: number;
  sin: number;
  halfX: number;
  halfZ: number;
  parked: boolean;
};

/** All 500+ m terrain/landmark and 100–500 m façade treatments remain under
 * the original city LOD managers. This owner only streams extra 0–100m details. */
export class NeighbourhoodDetails {
  readonly root = new THREE.Group();
  private readonly displays = new Map<Site, Display>();
  private readonly geometry = new Map<string, THREE.BufferGeometry>();
  private readonly cars = new Map<number, THREE.Mesh>();
  private readonly footprints: Box[] = [];
  private readonly last = new THREE.Vector3(Infinity, Infinity, Infinity);
  private readonly material: THREE.MeshStandardMaterial;
  private readonly unregister?: () => void;
  private readonly ducks: THREE.Mesh[] = [];
  private labels?: THREE.MeshStandardMaterial;
  private carFinish?: THREE.MeshStandardMaterial;
  private active: Site | null = null;
  private previous = '';
  private disposed = false;
  private more = true;
  constructor(private readonly e: CityEngine) {
    this.root.name = 'Neighbourhood storefronts, curbs and wetland birds';
    e.scene.add(this.root);
    this.material = neighbourhoodFinish(e.uniforms.night);
    this.unregister = e.interactions?.registerProvider(
      'neighbourhood-details',
      () => this.actions(),
    );
    const reserve = (
      x: number,
      z: number,
      yaw: number,
      halfX: number,
      halfZ: number,
      parked = false,
    ) => {
      this.footprints.push({
        x,
        z,
        cos: Math.cos(yaw),
        sin: Math.sin(yaw),
        halfX,
        halfZ,
        parked,
      });
    };
    for (const site of NEIGHBOURHOOD_FRONTS) {
      reserve(...move(site, 0, 0.25), site[3], 2.25, 0.36);
      if (site[5] === 'table')
        reserve(...move(site, -0.92, 1.27), site[3], 0.88, 0.404);
    }
    for (const [, x, z, yaw, id] of CURB_SLOTS) {
      const spec = streetCar(id);
      reserve(x, z, yaw, spec.width / 2, spec.length / 2, true);
    }
  }

  /** Fixed world footprints must not vanish when LOD or camera changes. */
  blocked(x: number, z: number, radius: number) {
    if (this.disposed) return false;
    for (const box of this.footprints) {
      if (box.parked ? !this.e.settings.traffic : !this.e.settings.buildings)
        continue;
      const dx = x - box.x,
        dz = z - box.z;
      if (Math.abs(dx) > 3 + radius || Math.abs(dz) > 3 + radius) continue;
      const a = Math.max(0, Math.abs(box.cos * dx - box.sin * dz) - box.halfX);
      const b = Math.max(0, Math.abs(box.sin * dx + box.cos * dz) - box.halfZ);
      if (a * a + b * b <= radius * radius) return true;
    }
    return false;
  }
  private actions(): InteractionCandidate[] {
    const nav = this.e.navigation;
    if (
      !nav ||
      nav.mode !== 'walk' ||
      nav.surface !== 'ground' ||
      nav.walkSeat ||
      !this.e.settings.buildings ||
      this.e.busVisit?.aboard ||
      this.e.skyTrainTravel?.active ||
      this.disposed
    )
      return [];
    for (const [site, display] of this.displays) {
      if (
        !display.root.visible ||
        !display.layers.get('close')?.visible ||
        !display.board
      )
        continue;
      const [x, z] = move(site, 1.44, 0.64),
        y = display.root.position.y;
      const dx = nav.position.x - x,
        dz = nav.position.z - z;
      if (
        dx * dx + dz * dz > 2.7 ** 2 ||
        Math.sin(site[3]) * dx + Math.cos(site[3]) * dz < 0 ||
        Math.abs(nav.position.y - y) > 2.25
      )
        continue;
      const board = display.board;
      return [
        {
          id: 'window-' + site[0] + '-' + site[1],
          kind: 'object',
          action: 'inspect',
          anchor: [x, y + 1.42, z],
          proximityPoint: [x, y, z],
          range: 2.7,
          priority: 2,
          execute: () => {
            if (
              !display.root.visible ||
              !display.layers.get('close')?.visible ||
              this.disposed
            )
              return false;
            board.visible = !board.visible;
            this.active = board.visible ? site : null;
            return true;
          },
        },
      ];
    }
    return [];
  }
  private cache(key: string, create: () => THREE.BufferGeometry) {
    let g = this.geometry.get(key);
    if (!g) {
      g = create();
      this.geometry.set(key, g);
    }
    return g;
  }
  private sign(kind: Trade, menu: boolean) {
    if (!this.labels) {
      const map = labelSheet();
      this.labels = new THREE.MeshStandardMaterial({
        map,
        emissiveMap: map,
        emissive: 0xffdda0,
        roughness: 0.73,
      });
    }
    const g = this.cache(kind + ':sign:' + menu, () => {
      const plane = new THREE.PlaneGeometry(
        menu ? 1.69 : 2.79,
        menu ? 0.851 : 0.748,
      );
      const uv = plane.attributes.uv;
      for (let i = 0; i < 4; i++)
        uv.setXY(
          i,
          (menu ? 0.504 : 0.004) + uv.getX(i) * 0.492,
          1 - (names.indexOf(kind) + 0.99 - uv.getY(i) * 0.98) / names.length,
        );
      return plane;
    });
    const sign = new THREE.Mesh(g, this.labels);
    sign.name = menu ? 'Inspect display' : 'Trade sign';
    if (menu) sign.position.set(-0.61, 1.431, 0.91);
    else sign.position.set(0, 2.759, 1.763);
    return sign;
  }
  private ground(x: number, z: number) {
    // Do not force a scene-wide ground index to be created during free Orbit.
    return this.e.navigation?.mode === 'walk'
      ? this.e.navigation.groundHeight(x, z)
      : (this.e.data.roadRelief?.(x, z) ?? this.e.elevation(x, z)) + 1.18;
  }
  private createLayer(site: Site, display: Display, layer: Range) {
    const kind = site[4];
    const mesh = new THREE.Mesh(
      this.cache(kind + ':' + layer, () => frontageGeometry(kind, layer)),
      this.material,
    );
    mesh.name = kind + ' ' + layer;
    display.root.add(mesh);
    display.layers.set(layer, mesh);
    if (layer === 'street') {
      mesh.add(this.sign(kind, false));
    }
    if (layer === 'close') {
      display.board = this.sign(kind, true);
      display.board.visible = false;
      mesh.add(display.board);
    }
    if (layer === 'display' && site[5]) {
      const table = site[5] === 'table';
      const u = table ? -0.92 : -1.17,
        v = table ? 1.27 : 1.11;
      const [x, z] = move(site, u, v);
      const piece = new THREE.Mesh(
        this.cache(site[5], () =>
          table ? terraceGeometry() : buskerGeometry(false),
        ),
        this.material,
      );
      piece.position.set(
        u,
        this.ground(x, z) - display.root.position.y + 0.016,
        v,
      );
      piece.name = table ? 'Sidewalk terrace' : 'Gastown guitarist';
      mesh.add(piece);
      if (!table) {
        display.arm = new THREE.Mesh(
          this.cache('strum', () => buskerGeometry(true)),
          this.material,
        );
        display.arm.position.set(-0.322, 1.272, 0.284);
        piece.add(display.arm);
      }
    }
  }

  // TrafficStop owns this separate mesh. Keep the model dependency out of
  // the navigation controller and allocate only as a stop becomes imminent.
  createStopPatrol() {
    const mesh = new THREE.Mesh(parkedGeometry('patrol'), parkedFinish());
    mesh.name = 'Harbour Unit · traffic stop';
    mesh.receiveShadow = true;
    return mesh;
  }

  private park(index: number) {
    const [, x, z, yaw, id] = CURB_SLOTS[index],
      spec = streetCar(id);
    this.carFinish ??= parkedFinish();
    const car = new THREE.Mesh(
      this.cache('parked:' + id, () => parkedGeometry(id)),
      this.carFinish,
    );
    car.receiveShadow = true;
    const sample = (offset: number) => {
      const a = x + Math.sin(yaw) * offset,
        b = z + Math.cos(yaw) * offset;
      const anchor =
        (this.e.data.roadRelief?.(a, b) ?? this.e.elevation(a, b)) + 1.05;
      return this.e.data.roadSurface?.sample(a, b, anchor) ?? anchor;
    };
    const front = sample(spec.axleOffset + spec.axle),
      rear = sample(spec.axleOffset - spec.axle),
      grade = (front - rear) / (2 * spec.axle);
    car.position.set(x, (front + rear) / 2 - spec.axleOffset * grade + 0.01, z);
    car.rotation.set(-Math.atan(grade), yaw, 0, 'YXZ');
    car.name = 'Curbside ' + spec.name;
    this.root.add(car);
    this.cars.set(index, car);
  }
  private birds(x: number, y: number, z: number) {
    const near =
      this.e.settings.terrain &&
      Math.hypot(
        x - lake[0] + 9,
        z - lake[1] - 14,
        y - this.e.elevation(...lake),
      ) < 43;
    if (near && !this.ducks.length) {
      const water = this.e.waterWorld?.at(lake[0] - 10, lake[1] + 13);
      if (water?.kind !== 'lake') return;
      const bird = this.cache('mallard', mallardGeometry);
      for (let i = 0; i < 3; i++) {
        const duck = new THREE.Mesh(bird, this.material);
        duck.name = 'Beaver Lake mallard';
        duck.position.y = water.level + 0.02;
        this.root.add(duck);
        this.ducks.push(duck);
      }
    }
    this.ducks.forEach((bird, i) => {
      bird.visible = near;
      if (!near) return;
      const t = this.e.uniforms.time.value * 0.145 + i * 0.726;
      bird.position.x = lake[0] - 10 + 3.2 * Math.cos(t);
      bird.position.z = lake[1] + 13 + 1.7 * Math.sin(t) + i * 0.67;
      bird.rotation.y = Math.atan2(-3.2 * Math.sin(t), 1.7 * Math.cos(t));
      bird.rotation.z = 0.043 * Math.sin(t * 11);
      bird.rotation.x = 0.064 * Math.sin(t * 16);
    });
  }

  update() {
    if (this.disposed) return;
    const e = this.e,
      camera = e.camera.position,
      nav = e.navigation;
    const p =
      nav?.mode === 'walk' && camera.distanceToSquared(nav.position) < 14 ** 2
        ? nav.position
        : camera;
    if (this.labels)
      this.labels.emissiveIntensity = 0.11 + 0.72 * e.uniforms.night.value;
    if (Math.abs(p.x - lake[0]) < 68 || this.ducks.length)
      this.birds(p.x, p.y, p.z);
    for (const display of this.displays.values())
      if (display.arm && display.root.visible)
        display.arm.rotation.z = Math.sin(e.uniforms.time.value * 10) * 0.26;
    const state =
      String(e.settings.buildings) + e.settings.traffic + e.settings.quality;
    if (
      !this.more &&
      state === this.previous &&
      this.last.distanceToSquared(p) < 0.49
    )
      return;
    this.last.copy(p);
    this.previous = state;
    this.more = false;
    const distance = (x: number, z: number) =>
      Math.hypot(x - p.x, z - p.z, p.y - e.elevation(x, z) - 1.5);
    const limit = e.settings.quality === 'balanced' ? 4 : 7;
    const candidates: { site: Site; distance: number }[] = [];
    if (e.settings.buildings && p.y < 175)
      for (const site of NEIGHBOURHOOD_FRONTS) {
        if (Math.abs(site[1] - p.x) > 103 || Math.abs(site[2] - p.z) > 103)
          continue;
        const d = distance(site[1], site[2]);
        if (d <= 100) candidates.push({ site, distance: d });
      }
    candidates.sort((a, b) => a.distance - b.distance);
    for (const display of this.displays.values()) display.root.visible = false;
    let prepared = false;
    for (const { site, distance: d } of candidates.slice(0, limit)) {
      let display = this.displays.get(site);
      if (!display) {
        const root = new THREE.Group(),
          [x, z] = move(site, 0, 0.95);
        root.name = 'Street frontage ' + site[0] + ' / ' + site[4];
        root.position.set(site[1], this.ground(x, z), site[2]);
        root.rotation.y = site[3];
        this.root.add(root);
        display = { root, layers: new Map() };
        this.displays.set(site, display);
      }
      display.root.visible = true;
      for (const [index, range] of TIER.entries()) {
        const visible = d <= [100, 30, 5.5][index];
        const mesh = display.layers.get(range);
        if (mesh) mesh.visible = visible;
        else if (visible) {
          if (!prepared) {
            this.createLayer(site, display, range);
            prepared = true;
          } else this.more = true;
        }
      }
    }
    if (this.active) {
      const display = this.displays.get(this.active);
      if (!display?.root.visible || !display.layers.get('close')?.visible) {
        if (display?.board) display.board.visible = false;
        this.active = null;
      }
    }
    for (const [i, [, x, z]] of CURB_SLOTS.entries()) {
      const visible =
        e.settings.traffic &&
        p.y < 125 &&
        Math.abs(x - p.x) < 47 &&
        Math.abs(z - p.z) < 47 &&
        distance(x, z) <= 43;
      const car = this.cars.get(i);
      if (car) car.visible = visible;
      else if (visible) {
        if (!prepared) {
          this.park(i);
          prepared = true;
        } else this.more = true;
      }
    }
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.unregister?.();
    this.root.removeFromParent();
    for (const geometry of this.geometry.values()) geometry.dispose();
    this.geometry.clear();
    this.material.dispose();
    this.labels?.map?.dispose();
    this.labels?.dispose();
    this.carFinish?.dispose();
    this.displays.clear();
    this.cars.clear();
    this.ducks.length = 0;
    this.root.clear();
  }
}
