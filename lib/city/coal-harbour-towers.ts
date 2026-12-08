import * as THREE from 'three';
import type { CityEngine } from './engine';
import { project, rings } from './geo';
import {
  harbourTowerForPart,
  type HarbourTower,
} from './coal-harbour-tower-sources';

type Point = [number, number, number];
type Plan = [number, number];
type Batch = { positions: number[]; colours: number[] };
type Detail = 'close' | 'skyline';
const empty = (): Batch => ({ positions: [], colours: [] });
const finishes = {
  silver: new THREE.Color(0xc4cbd0),
  cream: new THREE.Color(0xe0dfcf),
  underside: new THREE.Color(0x6c7371),
  soffit: new THREE.Color(0xe5dfcf),
  rail: new THREE.Color(0xb2c2be),
  deepRail: new THREE.Color(0x40585c),
  russet: new THREE.Color(0xa15e52),
  copper: new THREE.Color(0x80695b),
  folded: new THREE.Color(0xf2ebd9),
  foldShadow: new THREE.Color(0x929a98),
  glass: new THREE.Color(0x739ca7),
};
type Finish = keyof typeof finishes;

function triangle(batch: Batch, a: Point, b: Point, c: Point, finish: Finish) {
  const colour = finishes[finish];
  batch.positions.push(...a, ...b, ...c);
  for (let i = 0; i < 3; i++) batch.colours.push(colour.r, colour.g, colour.b);
}

function quad(
  batch: Batch,
  a: Point,
  b: Point,
  c: Point,
  d: Point,
  finish: Finish,
) {
  triangle(batch, a, b, c, finish);
  triangle(batch, a, c, d, finish);
}

function edge(a: Plan, b: Plan, ground: number, orientation: number) {
  const dx = b[0] - a[0],
    dz = b[1] - a[1];
  const length = Math.hypot(dx, dz);
  const nx = (orientation * dz) / length,
    nz = (-orientation * dx) / length;
  return {
    length,
    nx,
    nz,
    // t is a fraction along the mapped wall; depth is metres outward.
    at(t: number, y: number, depth = 0.08): Point {
      return [
        a[0] + dx * t + nx * depth,
        ground + y,
        a[1] + dz * t + nz * depth,
      ];
    },
  };
}
type Edge = ReturnType<typeof edge>;

function wall(
  batch: Batch,
  e: Edge,
  start: number,
  end: number,
  bottom: number,
  top: number,
  finish: Finish,
  depth = 0.14,
) {
  quad(
    batch,
    e.at(start, bottom, depth),
    e.at(end, bottom, depth),
    e.at(end, top, depth),
    e.at(start, top, depth),
    finish,
  );
}

// A projecting deck has a visible soffit and edge from the water, with a
// slender cap and baluster framing the clear guard above it.
function deck(
  batch: Batch,
  e: Edge,
  a: number,
  b: number,
  y: number,
  depth: number,
  rim: Finish,
  guard?: Finish,
) {
  const bottom = y - 0.28;
  quad(
    batch,
    e.at(a, bottom),
    e.at(b, bottom),
    e.at(b, bottom, depth),
    e.at(a, bottom, depth),
    rim === 'underside' ? 'silver' : 'soffit',
  );
  quad(
    batch,
    e.at(a, y, depth),
    e.at(b, y, depth),
    e.at(b, y),
    e.at(a, y),
    rim,
  );
  wall(batch, e, a, b, bottom, y, rim, depth);
  if (guard) {
    // Leave the clear field open. The cap and mullion read against the window
    // behind the balcony without a solid dark band or a transparency pass.
    const outer = depth - 0.12,
      mid = (a + b) / 2,
      halfPost = 0.055 / e.length;
    wall(
      batch,
      e,
      a,
      b,
      y + 0.76,
      y + 0.86,
      guard === 'deepRail' ? 'rail' : 'silver',
      outer,
    );
    wall(
      batch,
      e,
      mid - halfPost,
      mid + halfPost,
      y + 0.02,
      y + 0.76,
      guard,
      outer,
    );
  }
}

function foldedSunshades(
  batch: Batch,
  e: Edge,
  min: number,
  max: number,
  detail: Detail,
) {
  // Cardero's deep planes wrap the southern and western elevations.
  if (e.length < 6 || !(e.nz > 0.4 || e.nx < -0.4)) return;
  const bays = Math.max(1, Math.round(e.length / 4.6));
  const pitch = 3.15;
  for (let y = Math.max(13.4, min + 0.15); y + pitch < max; y += pitch) {
    // At skyline distance the panels merge into a light silhouette; the
    // top five rows retain their sawtooth and the tower body supplies the rest.
    if (detail === 'skyline' && y < max - 17) continue;
    for (let i = 0; i < bays; i++) {
      const a = i / bays,
        b = (i + 1) / bays;
      const ridge = e.at(b, y + pitch, 2.15),
        low = e.at(a, y + 0.17),
        high = e.at(a, y + pitch);
      triangle(batch, low, high, ridge, 'folded');
      triangle(batch, low, ridge, e.at(b, y + 0.17, 1.12), 'foldShadow');
    }
  }
}

// The measured municipal faces are straight chords. Subdivide only the
// projecting lip to describe the shallow, curved glass bow seen from the quay.
function sailResidence(
  batch: Batch,
  e: Edge,
  tower: 'carina' | 'callisto',
  sourceId: string,
  max: number,
  detail: Detail,
) {
  const cap = sourceId === '165151' || sourceId === '160623';
  const northEnd = e.nz < -0.45,
    close = detail === 'close';
  if (e.length < 3.5) return;
  if (cap) {
    // The compact higher roof footprint carries the angled silver sail rim.
    wall(batch, e, 0, 1, max - 1.85, max - 0.12, 'glass', 0.27);
    deck(batch, e, 0, 1, max - 0.06, 0.44, 'silver');
    return;
  }
  const panels = Math.min(6, Math.max(2, Math.ceil(e.length / 4.8)));
  const convex = (t: number) =>
    0.19 + (northEnd ? 1.38 : 0.75) * 4 * t * (1 - t);
  const pitch = tower === 'carina' ? 3.07 : 3.02;
  for (let j = 0; j < panels; j++) {
    const a = j / panels,
      b = (j + 1) / panels,
      d1 = convex(a),
      d2 = convex(b);
    // Both buildings have a light sail edge above the curved shoulders. The
    // wider glass field is left visible between flanking terrace stacks.
    const h1 = max - 0.2 - 1.25 * a,
      h2 = max - 0.2 - 1.25 * b;
    quad(
      batch,
      e.at(a, h1 - 1, d1),
      e.at(b, h2 - 1, d2),
      e.at(b, h2, d2),
      e.at(a, h1, d1),
      'silver',
    );
    if (e.length < 8 || !(northEnd || e.nx < -0.55)) continue;
    for (let y = 10.7; y + 0.9 < max - 2; y += pitch * (close ? 1 : 2)) {
      const side = j === 0 || (tower === 'callisto' && j === panels - 1);
      if (side) {
        deck(batch, e, a, b, y, 1.74, 'silver', close ? 'rail' : undefined);
      } else {
        quad(
          batch,
          e.at(a, y - 0.18, d1),
          e.at(b, y - 0.18, d2),
          e.at(b, y, d2),
          e.at(a, y, d1),
          'silver',
        );
      }
    }
  }
  if (e.length > 8) {
    wall(batch, e, 0.036, 0.08, 10.5, max - 1.0, 'silver', 0.3);
    if (close && e.nx > 0.3)
      wall(batch, e, 0.74, 0.765, 10.5, max - 1.0, 'underside', 0.27);
  }
}

function towerPart(
  batch: Batch,
  tower: HarbourTower,
  sourceId: string,
  ring: Plan[],
  ground: number,
  min: number,
  max: number,
  detail: Detail,
) {
  const winding = Math.sign(
    ring.reduce((s, a, i) => {
      const b = ring[(i + 1) % ring.length];
      return s + a[0] * b[1] - b[0] * a[1];
    }, 0),
  );
  if (!winding) return;
  const close = detail === 'close';
  const podium = min === 0 && max <= 16;
  for (let i = 0; i < ring.length; i++) {
    const e = edge(ring[i], ring[(i + 1) % ring.length], ground, winding);
    if (e.length < 1.15) continue;
    const long = e.length > 7;
    if (podium) {
      if (long && close) {
        // Stone piers and continuous glazed/terrace head on existing podiums.
        deck(
          batch,
          e,
          0,
          1,
          max - 0.16,
          0.68,
          tower === 'one' ? 'russet' : 'cream',
        );
        const bays = Math.max(1, Math.round(e.length / 5.5));
        for (let j = 0; j < bays; j++) {
          const a = (j + 0.16) / bays;
          wall(
            batch,
            e,
            a,
            a + 0.095 / bays,
            0.4,
            max - 0.38,
            tower === 'melville' ? 'copper' : 'silver',
            0.23,
          );
        }
      }
      continue;
    }
    if (tower === 'carina' || tower === 'callisto') {
      sailResidence(batch, e, tower, sourceId, max, detail);
      continue;
    }
    if (tower === 'cardero') {
      foldedSunshades(batch, e, min, max, detail);
      if (long && close) {
        deck(batch, e, 0, 1, 13.2, 0.65, 'silver');
        if (e.nz < -0.4 || e.nx > 0.4)
          wall(batch, e, 0, 0.055, 13.2, max, 'silver', 0.26);
      }
      continue;
    }
    const oneTop = tower === 'one' && min >= 72;
    const twoTop = tower === 'two' && min >= 100;
    if (oneTop && long) {
      // The penthouse's russet end and long glazed cheek sit above distinct
      // setbacks in the OSM mass. Do not paint the entire tower brick red.
      if (e.nx < -0.25 || e.nz > 0.7)
        wall(batch, e, 0, 0.66, min + 0.08, max - 0.06, 'russet', 0.21);
      deck(batch, e, -0.015, 1.015, max - 0.08, 1.06, 'silver');
    }
    if (twoTop) {
      // Cantilevered flat roof planes span both setbacks and read from below.
      deck(
        batch,
        e,
        -0.026,
        1.026,
        max - 0.08,
        min >= 106 ? 1.92 : 1.32,
        'cream',
      );
    }
    if (tower === 'three' && min >= 97 && long) {
      wall(batch, e, 0.035, 0.093, min + 0.1, max - 0.12, 'cream', 0.38);
      if (min >= 127) deck(batch, e, 0, 1, max - 0.06, 0.6, 'silver');
    }
    if (tower === 'bayshore' && sourceId !== '158753') {
      if (long) {
        wall(batch, e, 0, 0.08, min + 6, max, 'silver', 0.24);
        deck(batch, e, 0, 1, max - 0.08, 0.42, 'silver');
      }
      continue;
    }
    if (tower === 'melville' && min >= 118) {
      // The taller curved screen rises against the existing penthouse cap.
      // A few triangular panes follow its rounded northwestern footprint.
      if (e.nx < -0.3 || e.nz < -0.35) {
        const base = min + 0.28,
          rise = (p: Plan) =>
            max - Math.min(4.5, Math.abs(p[0] - ring[0][0]) * 0.22);
        const h1 = rise(ring[i]),
          h2 = rise(ring[(i + 1) % ring.length]);
        quad(
          batch,
          e.at(0, base, 0.31),
          e.at(1, base, 0.31),
          e.at(1, h2, 0.61),
          e.at(0, h1, 0.61),
          'glass',
        );
        quad(
          batch,
          e.at(0, h1 - 0.23, 0.67),
          e.at(1, h2 - 0.23, 0.67),
          e.at(1, h2, 0.67),
          e.at(0, h1, 0.67),
          'silver',
        );
      }
      continue;
    }
    if (oneTop || twoTop) continue;
    if (!long) {
      // The short measured facets of One wrap its glazed bow.
      if (tower === 'one' && min === 10 && e.nz < -0.2) {
        for (let y = 15.4; y < max; y += close ? 3.4 : 6.8)
          deck(batch, e, 0, 1, y, 0.39, 'silver');
      }
      continue;
    }
    const bottom = Math.max(min + 0.18, tower === 'bayshore' ? 5.9 : 0);
    const rim: Finish =
      tower === 'one'
        ? 'russet'
        : tower === 'melville'
          ? 'silver'
          : tower === 'bayshore'
            ? 'underside'
            : 'cream';
    if (tower === 'one' && e.length > 12)
      wall(batch, e, 0.07, 0.2, bottom, max - 0.16, 'russet', 0.22);
    if (tower === 'three' && (e.nz < -0.55 || e.nx < -0.45))
      wall(batch, e, 0.07, 0.12, bottom, max - 0.16, 'silver', 0.31);
    if (tower === 'bayshore')
      wall(batch, e, 0.025, 0.075, bottom, max - 0.12, 'silver', 0.26);
    if (tower === 'melville' && e.nz > 0.25)
      wall(batch, e, 0.04, 0.09, bottom, max - 0.17, 'copper', 0.18);
    const dp =
      tower === 'bayshore'
        ? 2.18
        : tower === 'two'
          ? 2.3
          : tower === 'three'
            ? 1.65
            : 1.42;
    const pitch =
      tower === 'bayshore'
        ? 3.18
        : tower === 'two'
          ? 3.25
          : tower === 'one'
            ? 3.4
            : 3.35;
    // Respect each real measured setback. Keep one floor phase across parts.
    const first = Math.ceil((bottom - 1.1) / pitch),
      last = Math.floor((max - 1.0) / pitch);
    for (let floor = first; floor <= last; floor++) {
      if (!close && floor % 2 !== 0) continue;
      const y = 1.1 + floor * pitch;
      if (tower === 'two') {
        // Broader full-width open terraces wrap the narrow ends, while the
        // long glass elevations have a much slimmer continuous strip.
        if (e.length < 18 || e.nx < -0.45)
          deck(
            batch,
            e,
            0.02,
            0.98,
            y,
            dp,
            'cream',
            close ? 'rail' : undefined,
          );
        else deck(batch, e, 0, 1, y, 0.48, 'silver');
      } else if (tower === 'three') {
        if (e.length > 10)
          deck(batch, e, 0.34, 0.68, y, dp, 'silver', 'deepRail');
      } else if (tower === 'one') {
        if (e.length > 9) deck(batch, e, 0.16, 0.75, y, dp, rim, 'deepRail');
      } else if (tower === 'bayshore') {
        deck(batch, e, 0.19, 0.83, y, dp, rim, 'deepRail');
      } else if (e.nx > 0.4 || e.nz < -0.44) {
        deck(batch, e, 0.2, 0.62, y, 0.93, 'silver', 'deepRail');
      }
    }
  }
}

function mesh(batch: Batch, material: THREE.Material, centre: THREE.Vector3) {
  const g = new THREE.BufferGeometry();
  g.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(batch.positions, 3),
  );
  g.setAttribute('color', new THREE.Float32BufferAttribute(batch.colours, 3));
  g.translate(-centre.x, -centre.y, -centre.z);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  const m = new THREE.Mesh(g, material);
  m.receiveShadow = true;
  return m;
}

export function addCoalHarbourTowers(
  e: Pick<CityEngine, 'data' | 'buildings' | 'compatibleGraphics'>,
) {
  // Two waterfront clusters and the inland tower share the city's ordinary
  // building visibility. Each cell draws just one opaque mesh at each LOD.
  const cells = new Map<
    string,
    { close: Batch; skyline: Batch; centres: THREE.Vector3[] }
  >();
  for (const f of e.data.buildings.features) {
    const p = f.properties,
      tower = harbourTowerForPart(p);
    if (!tower) continue;
    const key = String(p.structureId ?? p.buildingId ?? p.id);
    const ground = e.data.buildingFoundations.get(key);
    if (ground === undefined) continue;
    const district =
      tower === 'bayshore' || tower === 'cardero'
        ? 'Bayshore and Cardero'
        : tower === 'melville'
          ? 'The Melville'
          : 'Harbour Green';
    let cell = cells.get(district);
    if (!cell) {
      cell = { close: empty(), skyline: empty(), centres: [] };
      cells.set(district, cell);
    }
    for (const polygon of rings(f)) {
      const ring = polygon[0].slice(0, -1).map(project);
      if (ring.length < 3) continue;
      const h = Number(p.height),
        min = Number(p.minHeight) || 0;
      cell.centres.push(
        new THREE.Vector3(ring[0][0], ground + (min + h) / 2, ring[0][1]),
      );
      for (const detail of ['close', 'skyline'] as const) {
        towerPart(
          cell[detail],
          tower,
          String(p.id),
          ring,
          ground,
          min,
          h,
          detail,
        );
      }
    }
  }
  if (!cells.size) return;
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.66,
    metalness: 0.12,
    side: THREE.DoubleSide,
  });
  for (const [name, cell] of cells) {
    const centre = new THREE.Box3()
      .setFromPoints(cell.centres)
      .getCenter(new THREE.Vector3());
    const lod = new THREE.LOD();
    lod.name = 'Coal Harbour architecture — ' + name;
    lod.position.copy(centre);
    lod.addLevel(mesh(cell.close, material, centre), 0);
    lod.addLevel(
      mesh(cell.skyline, material, centre),
      e.compatibleGraphics ? 150 : 520,
      0.12,
    );
    lod.addLevel(new THREE.Object3D(), 1750, 0.1);
    e.buildings.add(lod);
  }
}
