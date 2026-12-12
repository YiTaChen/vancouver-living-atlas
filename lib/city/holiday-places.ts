import type { CityEngine } from './engine';
import { project, unproject } from './geo';
import { HolidayKit, type HolidaySite, type V3 } from './holiday-kit';
import type { PedestrianRenderPose } from './city-life/pedestrian-renderer';
import { winterDeer } from './holiday-deer';
import { plazaFir } from './holiday-fir';
import { marketVillage, marketObstacles } from './holiday-market';
import { streetScenes } from './holiday-streets';
import { hopeStars, promenade } from './holiday-waterfront';
import { VIEWS } from './types';

// Local metres in the shipped downtown survey. The rectangular spaces sit
// entirely inside the two plazas, away from streets and mapped tree slots.
const gallery = { x: 578, z: 313, yaw: 2.35 };
const market = { x: 719, z: -381, yaw: -0.39 };
const [pierX, pierZ] = project([-123.111352, 49.2886214]);
const pierYaw = -1.073;
const deck = {
  x: pierX - 38.15 * Math.cos(pierYaw),
  z: pierZ + 38.15 * Math.sin(pierYaw),
  yaw: pierYaw,
  y: 3.5 + 17.5,
};
const hope = { x: -11.82, z: 548.85, yaw: 2.337 };

export function holidayBlocked(x: number, z: number, pad: number) {
  const dx = x - gallery.x,
    dz = z - gallery.z;
  if (dx * dx + dz * dz < (3.62 + pad) ** 2) return true;
  if (dx * dx + dz * dz < 13 ** 2) {
    const u = dx * Math.cos(gallery.yaw) - dz * Math.sin(gallery.yaw);
    const v = dx * Math.sin(gallery.yaw) + dz * Math.cos(gallery.yaw);
    if (
      Math.abs(Math.abs(u) - 7.4) < 1.86 + pad &&
      Math.abs(v - 0.35) < 0.84 + pad
    )
      return true;
    if (
      Math.abs(Math.abs(u) - 10.1) < 0.24 + pad &&
      Math.abs(v + 3.36) < 0.24 + pad
    )
      return true;
  }
  const mx = x - market.x,
    mz = z - market.z;
  if (mx * mx + mz * mz > (15 + pad) ** 2) return false;
  const c = Math.cos(market.yaw),
    s = Math.sin(market.yaw);
  const u = mx * c - mz * s,
    v = mx * s + mz * c;
  return marketObstacles.some(([a, b, w, d, yaw]) => {
    const tx = u - a,
      tz = v - b;
    return (
      Math.abs(tx * Math.cos(yaw) - tz * Math.sin(yaw)) < w / 2 + pad &&
      Math.abs(tx * Math.sin(yaw) + tz * Math.cos(yaw)) < d / 2 + pad
    );
  });
}

const stops = {
  gallery: { ...gallery, yaw: 2.55, h: 8.65, d: 34.5, tilt: 0.107, width: 23 },
  market: { ...market, yaw: -0.31, h: 4.2, d: 28.3, tilt: 0.135, width: 34 },
  hope: { ...hope, h: 12.8, d: 69, tilt: 0.57, width: 81 },
  sails: {
    x: pierX,
    z: pierZ,
    yaw: pierYaw - Math.PI / 2 + 0.26,
    h: 29,
    d: 158,
    tilt: 0.407,
    width: 194,
  },
  robson: {
    x: 320,
    z: 244,
    yaw: -2.352,
    h: 4.35,
    d: 35.8,
    tilt: 0.055,
    width: 23,
  },
};
export type HolidayStop = keyof typeof stops;
export function visitHoliday(city: CityEngine, key: HolidayStop) {
  if (city.disposed || city.settings.mode !== 'orbit' || city.placement?.mode)
    return false;
  const stop = stops[key];
  // Pulling too far back on a portrait screen would put the camera inside
  // the buildings opposite Georgia or Burrard. Frame the centre instead.
  const limit = { gallery: 38, market: 59, hope: 76, sails: 264, robson: 43 }[
    key
  ];
  const targetHeight =
    key === 'sails' ? stop.h - city.elevation(stop.x, stop.z) : stop.h;
  city.fly({
    ...VIEWS.find((v) => v.id === (key === 'sails' ? 'canada' : 'downtown'))!,
    coord: unproject(stop.x, stop.z),
    targetHeight,
    azimuth: stop.yaw,
    distance: Math.min(
      limit,
      Math.max(stop.d, stop.width / (city.camera.aspect * 0.75)),
    ),
    elevation: stop.tilt,
  });
  return true;
}

export function framingSails(city: CityEngine) {
  const target = city.controls.target;
  return (
    target.y > 22 && (target.x - pierX) ** 2 + (target.z - pierZ) ** 2 < 65 ** 2
  );
}

function marketSquare(k: HolidayKit) {
  // A shallow platform follows the 4 m plaza datum. Rows of boards carry
  // warm spill baked near each chalet counter, without extra point lights.
  k.box([0, -0.154, 0], [24.8, 0.26, 16.68], 0x44251b);
  for (let i = 0; i < 38; i++) {
    const z = (i - 18.5) * 0.438;
    for (let j = 0; j < 16; j++) {
      const x = (j - 7.5) * 1.55;
      const d = Math.min(
        (x * 0.55) ** 2 + (z + 0.5) ** 2,
        (Math.abs(x) - 6.35) ** 2 + (z - 3.13) ** 2,
        (Math.abs(x) - 6.8) ** 2 + (z + 1) ** 2,
      );
      const g = Math.round(
        35 * Math.exp(-d * 0.13) + 4 * Math.sin(i * 753 + j * 82),
      );
      const c =
        ((122 + g * 2) << 16) + ((83 + g) << 8) + 57 + Math.round(g * 0.47);
      const a = x - 0.773,
        b = x + 0.773;
      k.quad(
        [a, 0, z - 0.211],
        [a, 0, z + 0.211],
        [b, 0, z + 0.211],
        [b, 0, z - 0.211],
        c,
      );
    }
  }
  marketVillage(k);
}

function treeSquare(k: HolidayKit) {
  plazaFir(k);
  const brass = 0xc28d48,
    gold = 0xffce75;
  // Pavers around the tree drum and two illuminated winter sculptures.
  const p = (i: number, r: number): V3 => {
    const a = (i * Math.PI) / 44;
    return [r * Math.cos(a), 0.027 - 0.025 * r * Math.sin(a), r * Math.sin(a)];
  };
  for (let i = 0; i < 88; i++)
    for (const r of [3.48, 4, 4.52, 5.04, 5.56]) {
      const rim = r > 5.5;
      k.quad(
        p(i, r),
        p(i + 1, r),
        p(i + 1, r + 0.512),
        p(i, r + 0.512),
        rim ? 0xb5905f : [0xc5ae97, 0xad9a86, 0xbeaa90][i % 3],
      );
      if (rim) k.light(p(i, 5.9), gold, 0.32, 0.12);
    }
  for (const face of [-1, 1] as const) {
    const x = 7.4 * face;
    k.box([x, -0.045, 0.35], [3.72, 0.5, 1.67], 0x204439);
    k.box([x, 0.172, 0.35], [3.745, 0.036, 1.691], gold, true);
    winterDeer(k, x, 0.205, 0.35, 1, face === 1 ? -1 : 1);
    const post = 10.1 * face;
    k.rod([post, -0.22, -3.36], [post, 6.3, -3.36], 0.092, 0x313331, false, 7);
    k.ball([post, 6.3, -3.36], 0.2, gold, true);
    k.light([post, 6.3, -3.36], gold, 1.23);
    for (let i = 0; i < 36; i++) {
      const a = (i: number): V3 => {
        const f = i / 36;
        return [
          post * (1 - f),
          6.22 + 1.3 * f - 1.38 * Math.sin(f * Math.PI),
          -3.36 + 3.36 * f,
        ];
      };
      k.rod(a(i), a(i + 1), 0.026, brass, false, 4);
      const [u, y, z] = a(i),
        b: V3 = [u, y - (i % 4 ? 0.13 : 0.52), z];
      k.rod(a(i), b, 0.013, brass, false, 3);
      k.ball(b, i % 4 ? 0.043 : 0.098, gold, true);
      k.light(b, i % 4 ? gold : 0xffefe6, i % 4 ? 0.55 : 1.09, 0.33);
    }
  }
}

type Tile = ReturnType<HolidayKit['finish']>;
type Entry = { site: HolidaySite; tile?: Tile; street: boolean };
export class HolidayPlaces {
  private entries: Entry[];
  private lampCount = -1;
  private revision = -1;
  private lastNight = -1;
  private materialCount = 0;
  constructor(private city: CityEngine) {
    const onGround = (
      p: { x: number; z: number; yaw: number },
      id: string,
      range: number,
      build: HolidaySite['build'],
    ) => ({ ...p, y: city.elevation(p.x, p.z) + 0.04, id, range, build });
    const sites: HolidaySite[] = [
      onGround(gallery, 'gallery', 456, treeSquare),
      onGround(market, 'market', 355, marketSquare),
      onGround(hope, 'hope', 370, (k) => hopeStars(k, 3, 21, true)),
      onGround({ x: -37.9, z: 532, yaw: 2.342 }, 'hope-west', 310, (k) =>
        hopeStars(k, 7, 18),
      ),
      onGround({ x: 22.35, z: 582.52, yaw: 2.35 }, 'hope-east', 310, (k) =>
        hopeStars(k, 10, 22),
      ),
      { ...deck, id: 'canada', range: 387, build: promenade },
    ];
    this.entries = sites.map((site) => ({ site, street: false }));
  }
  private sailWash(brightness: number) {
    const list = this.city.data.nightMaterials ?? [];
    if (this.lastNight === brightness && this.materialCount === list.length)
      return;
    this.lastNight = brightness;
    this.materialCount = list.length;
    for (const { material } of list) {
      const wash = material.userData?.holidayWash;
      if (wash) wash.value = brightness;
    }
  }
  update(enabled: boolean, time: number) {
    const city = this.city,
      camera = city.camera.position;
    const night = city.uniforms.night.value;
    this.sailWash(enabled ? night : 0);
    const revision = city.vehicleImpacts?.revision ?? 0;
    const lampCount = city.data.streetLampPoints?.length ?? 0;
    if (enabled && this.lampCount !== lampCount) {
      for (const entry of this.entries) if (entry.street) entry.tile?.dispose();
      this.entries = this.entries.filter((entry) => !entry.street);
      for (const site of streetScenes(city))
        this.entries.push({ site, street: true });
      this.lampCount = lampCount;
    }
    let next: Entry | undefined;
    let closest = Infinity;
    for (const entry of this.entries) {
      const { site, street } = entry;
      const d =
        (site.x - camera.x) ** 2 +
        (site.z - camera.z) ** 2 +
        (site.y - camera.y) ** 2;
      const cutaway =
        site.id === 'canada' &&
        city.interiors?.sites.some(
          (s) => s.id === 'canada' && s.plane.constant < 1000,
        );
      const visible =
        enabled &&
        !cutaway &&
        (street ? city.settings.trees : city.settings.buildings);
      if (
        entry.tile &&
        (!visible ||
          (street && revision !== this.revision) ||
          d > (site.range + 110) ** 2)
      ) {
        entry.tile.dispose();
        entry.tile = undefined;
      }
      if (!visible) continue;
      if (entry.tile) {
        entry.tile.root.visible = d < (site.range + 28) ** 2;
        entry.tile.update(time * 0.001, night);
      } else if (d < site.range ** 2 && d < closest) {
        next = entry;
        closest = d;
      }
    }
    this.revision = revision;
    // Build only the closest missing tile per frame. Retain a small outer
    // band so reversing the camera doesn't thrash GPU buffers.
    if (next) {
      const kit = new HolidayKit();
      next.site.build(kit);
      const tile = kit.finish(next.site);
      tile.update(time * 0.001, night);
      city.scene.add(tile.root);
      next.tile = tile;
    }
  }
  dispose() {
    this.sailWash(0);
    for (const entry of this.entries) entry.tile?.dispose();
    this.entries = [];
  }
}

// The existing pedestrian renderer owns the meshes and total population
// budget. Add groups at the counters and photo spots using spare slots only.
const plazas = [gallery, market];
const byTree = [
  [-5.3, 3.7, 2.32],
  [-5.9, 3.24, 1.7],
  [-4.5, 4.3, 2.76],
  [4.34, 5.06, -2.8],
  [5.06, 4.74, -2.22],
  [5.8, 5.11, -2.21],
  [-2.51, 8.9, 2.9],
  [-1.79, 8.93, 3.51],
  [10.2, 0.85, -1.8],
  [10.92, 1.16, -1.62],
];
const byMarket = [
  [-2.91, 3.14, -1.9],
  [-4.12, 3.68, -3.08],
  [6.19, 2.94, 1.46],
  [6.34, 4.41, 1.54],
  [1.11, 0.26, -2.85],
  [0.36, -0.19, 3.04],
  [-6.29, -1.65, -1.51],
  [-5.29, -2.51, -2.92],
  [3.99, -2.66, 2.86],
  [5.26, 2.31, -1.43],
  [-2.6, 6.95, 0.69],
  [-1.93, 7.19, -2.29],
  [2.06, 5.75, 2.92],
  [2.95, 5.31, -1.73],
];
export function holidayVisitors(
  city: CityEngine,
  poses: PedestrianRenderPose[],
  limit: number,
  now: number,
) {
  const eye = city.camera.position;
  for (const site of plazas) {
    if ((site.x - eye.x) ** 2 + (site.z - eye.z) ** 2 > 68 ** 2) continue;
    const scene = site === gallery ? byTree : byMarket;
    const c = Math.cos(site.yaw),
      s = Math.sin(site.yaw);
    for (let i = 0; i < scene.length && poses.length < limit; i++) {
      const [u, v, yaw] = scene[i];
      const x = site.x + c * u + s * v,
        z = site.z - s * u + c * v;
      const dist = Math.hypot(x - eye.x, z - eye.z);
      if (
        dist < 1.32 ||
        poses.some(
          (p) => (p.position[0] - x) ** 2 + (p.position[2] - z) ** 2 < 0.35,
        )
      )
        continue;
      const phase = now * (0.54 + 0.06 * (i % 3)) + i * 1.36;
      poses.push({
        actorId: 'winter-' + (site === gallery ? 'gallery-' : 'market-') + i,
        position: [
          x,
          site === market
            ? city.elevation(market.x, market.z) + 0.04
            : Math.max(
                city.elevation(x, z) + 0.03,
                city.elevation(site.x, site.z) + 0.066 - 0.025 * v,
              ),
          z,
        ],
        distanceM: dist,
        variant: (['tote', 'commuter', 'raincoat'] as const)[i % 3],
        yawRadians: site.yaw + yaw,
        phaseRadians: phase,
        walkWeight: 0,
        lookYawRadians: 0.39 * Math.sin(phase),
        scale: 0.93 + 0.045 * (i % 4),
        tint: i % 2 ? [1.9, 1, 0.72] : [1.25, 1.47, 1.76],
      });
    }
  }
}
