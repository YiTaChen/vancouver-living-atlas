import { lines, project } from './geo';
import type { Feature } from './types';

export type District =
  | 'gastown'
  | 'robson'
  | 'yaletown'
  | 'waterfront'
  | 'chinatown'
  | 'westend'
  | 'granville'
  | 'island'
  | 'park'
  | 'downtown'
  | 'residential';

// Art direction zones, not administrative boundaries. The peninsula grid
// turns through 45 degrees before meeting the Gastown and False Creek grids.
export function districtAt(x: number, z: number): District {
  const across = x + z,
    along = z - x;
  if (z < -1050 || (across < -1670 && z < -350)) return 'park';
  if (z > 1500 && x > 740) return 'waterfront';
  if (z > 1340 && z < 1890 && x > -815 && x < -138) return 'island';
  if (z > 1675 || x < -1350) return 'residential';
  if (x >= 1170 && z < 470 && z > -0.05 * x + 80 && x < 1995) return 'gastown';
  if (x >= 1610 && z >= 460 && z < 995) return 'chinatown';
  if (x >= 1950) return 'residential';
  if (Math.abs(along + 75) < 72 && x >= -805 && x <= 1020) return 'robson';
  if (Math.abs(across - 1110) < 65 && z > 0 && z < 1320) return 'granville';
  if (z > 840 && across > 1280 && x < 1150) return 'yaletown';
  if (along < -488 || (z < -560 && x > -365)) return 'waterfront';
  if (across < 340 || (along > 925 && x < 0)) return 'westend';
  return 'downtown';
}

function activity(name: string, kind: string, x: number, z: number) {
  if (/^(WATER|ROBSON|MAINLAND|GRANVILLE) ST$/.test(name) && z < 1400) return 1;
  if (/^(HAMILTON|HOMER) ST$/.test(name) && z > 790) return 0.96;
  if (
    /^(DENMAN ST|DAVIE ST|E PENDER ST|W 4TH AV|CANADA PLACE|JOHNSTON ST|RAILSPUR ALLEY|ALBERNI ST|BURRARD ST|W GEORGIA ST|W CORDOVA ST|CAMBIE ST|CARRALL ST|ABBOTT ST|W HASTINGS ST|POWELL ST|ANDERSON ST|ATHLETES WAY|MANITOBA ST|SALT ST|MAIN ST)$/.test(
      name,
    )
  )
    return 0.88;
  if (/^(STANLEY PARK|PARK DRIVE|PIPELINE|PROSPECT POINT)/.test(name))
    return 0.12;
  if (
    /^(BEACH AV|MORTON AV|MARINASIDE|PACIFIC BOULEVARD|DUNSMUIR ST|THURLOW ST|BUTE ST|HORNBY ST|SEYMOUR ST|W PENDER ST|BEATTY ST|RICHARDS ST|W 2ND AV|E 2ND AV|QUEBEC ST|CARTWRIGHT ST)/.test(
      name,
    )
  )
    return 0.71;
  if (/arterial/i.test(kind)) return 0.58;
  switch (districtAt(x, z)) {
    case 'gastown':
    case 'island':
    case 'yaletown':
    case 'chinatown':
      return 0.59;
    case 'downtown':
    case 'waterfront':
      return 0.43;
    case 'park':
      return 0.08;
    default:
      return 0.24;
  }
}

export interface Street {
  name: string;
  x: number;
  z: number;
  dx: number;
  dz: number;
  length: number;
  width: number;
  intensity: number;
}
const block = 72;
const blocks = new Map<number, Street[]>();
let lastSource: Feature[] | undefined;

// Use the very same centrelines that placed the city lamps. Keep each
// segment in every cell within fifty metres, so lookups never scan the city.
export function indexStreets(features: Feature[]) {
  if (lastSource === features) return;
  blocks.clear();
  lastSource = features;
  for (const f of features) {
    const p = f.properties,
      name = String(p.name || '').replace(/^\d+-\d+\s+/, '');
    if (
      !name ||
      /bikeway|lane/i.test(p.class) ||
      /bridge|causeway|ramp/i.test(name)
    )
      continue;
    for (const line of lines(f)) {
      for (let i = 1; i < line.length; i++) {
        const [x, z] = project(line[i - 1]),
          [u, v] = project(line[i]);
        const length = Math.hypot(u - x, v - z);
        if (length < 0.15) continue;
        const segment: Street = {
          x,
          z,
          dx: (u - x) / length,
          dz: (v - z) / length,
          length,
          name,
          width: p.width || 9,
          intensity: activity(name, p.class, (x + u) / 2, (z + v) / 2),
        };
        for (
          let a = Math.floor((Math.min(x, u) - 50) / block);
          a <= Math.floor((Math.max(x, u) + 50) / block);
          a++
        )
          for (
            let b = Math.floor((Math.min(z, v) - 50) / block);
            b <= Math.floor((Math.max(z, v) + 50) / block);
            b++
          ) {
            const key = a * 1024 + b,
              bucket = blocks.get(key);
            if (bucket) bucket.push(segment);
            else blocks.set(key, [segment]);
          }
      }
    }
  }
}
export function nearestStreet(x: number, z: number) {
  const nearby = blocks.get(
    Math.floor(x / block) * 1024 + Math.floor(z / block),
  );
  if (!nearby) return null;
  let d2 = 2500,
    best: Street | undefined,
    tx = 0,
    tz = 0;
  for (const s of nearby) {
    const t = Math.max(
      0,
      Math.min(s.length, (x - s.x) * s.dx + (z - s.z) * s.dz),
    );
    const u = s.x + t * s.dx,
      v = s.z + t * s.dz;
    const error = (x - u) ** 2 + (z - v) ** 2;
    if (error < d2) {
      best = s;
      tx = u;
      tz = v;
      d2 = error;
    }
  }
  if (!best) return null;
  return { ...best, x: tx, z: tz, distance: Math.sqrt(d2) };
}
export function festivalIntensity(x: number, z: number) {
  const nearby = blocks.get(
    Math.floor(x / block) * 1024 + Math.floor(z / block),
  );
  if (!nearby) return 0;
  let intensity = 0;
  for (const s of nearby) {
    if (s.intensity <= intensity) continue;
    const t = Math.max(
      0,
      Math.min(s.length, (x - s.x) * s.dx + (z - s.z) * s.dz),
    );
    const d = Math.hypot(x - s.x - t * s.dx, z - s.z - t * s.dz);
    // Taper down side streets. The sidewalk, canopies and first row of
    // shop windows all share the main street intensity.
    intensity = Math.max(intensity, s.intensity * Math.min(1, (49 - d) / 28));
  }
  return intensity;
}
