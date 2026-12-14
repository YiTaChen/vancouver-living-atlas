import * as THREE from 'three';
import { RESIDENTIAL_GROUND_LIMITS } from './residential-ground-plan';
import type { CityEngine } from './engine';
import { prepareRoadGraph, roadMaterialsForCity } from './road-surfaces';
import { heritagePavingMaterial } from './heritage-paving-material';

interface Part {
  file: string;
  sha: string;
}
interface Manifest {
  sources: Record<string, string>;
  overview: Part;
  land: Part;
  trees: Part;
  gardens: Part;
  corrections: Part;
  roads: (Part & { x: number; z: number })[];
  order: string[];
  paving: Record<string, number>;
}
declare const __CITY_PACK__: Manifest | null;
export const cityPack =
  typeof __CITY_PACK__ === 'undefined' ? null : __CITY_PACK__;

export async function matchesDigest(bytes: ArrayBuffer, expected: string) {
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return (
    Array.from(new Uint8Array(hash), (x) =>
      x.toString(16).padStart(2, '0'),
    ).join('') === expected
  );
}
export function canStream() {
  return cityPack &&
    typeof DecompressionStream !== 'undefined' &&
    globalThis.crypto?.subtle &&
    new URLSearchParams(location.search).get('startup') !== 'classic'
    ? cityPack
    : null;
}

export async function readPack(part: Part, signal: AbortSignal) {
  // A stuck optional section must not block the source-based path.
  const controller = new AbortController();
  const stop = () => controller.abort();
  signal.throwIfAborted();
  signal.addEventListener('abort', stop, { once: true });
  const timer = setTimeout(stop, 15000);
  try {
    const response = await fetch('/data/startup/' + part.file, {
      signal: controller.signal,
      priority: part === cityPack?.overview ? 'high' : 'auto',
    });
    if (!response.ok) throw Error('Missing startup section');
    const bytes = await response.arrayBuffer();
    if (!(await matchesDigest(bytes, part.sha)))
      throw Error('Stale startup section');
    const data = await new Response(
      new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')),
    ).arrayBuffer();
    signal.throwIfAborted();
    const length = new DataView(data).getUint32(0, true);
    const meta = JSON.parse(
      new TextDecoder().decode(new Uint8Array(data, 4, length)),
    );
    return { meta, buffer: data.slice(4 + length) };
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', stop);
  }
}
type Packet = Awaited<ReturnType<typeof readPack>>;
interface MeshRecord {
  name: string;
  userData?: Record<string, unknown>;
  attributes: [string, number][];
  count: number;
}
export function* unpackGeometry({ meta, buffer }: Packet) {
  const bytes = new Uint8Array(buffer),
    view = new DataView(buffer);
  let cursor = 0;
  for (const record of meta.meshes as MeshRecord[]) {
    const geometry = new THREE.BufferGeometry();
    for (const [key, size] of record.attributes) {
      if (size === 0) {
        geometry.computeVertexNormals();
        continue;
      }
      const words = new Uint32Array(record.count * size);
      for (let c = 0; c < size; c++) {
        for (let i = c; i < words.length; i += size) {
          let d = bytes[cursor++];
          if (!d) {
            words[i] = view.getUint32(cursor, true);
            cursor += 4;
            continue;
          }
          if (d >= 128) {
            d &= 127;
            for (let shift = 7; shift < 32; shift += 7) {
              const v = bytes[cursor++];
              d |= (v & 127) << shift;
              if (v < 128) break;
            }
          }
          words[i] = words[i - d * size];
        }
      }
      geometry.setAttribute(
        key,
        new THREE.BufferAttribute(new Float32Array(words.buffer), size),
      );
    }
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    yield { geometry, name: record.name, userData: record.userData ?? {} };
  }
  if (cursor !== bytes.length)
    throw Error('Unexpected startup geometry length');
}
type Surface =
  ReturnType<typeof unpackGeometry> extends Generator<infer S> ? S : never;

// Load the nearest road districts first. Chunks never become collision inputs
// individually. The source order is restored before the bridge builder runs.
export async function stageCity(
  pack: Manifest,
  signal: AbortSignal,
  target: THREE.Vector3,
) {
  const pending = [...pack.roads],
    roads = new Map<string, Surface>();
  const group = new AbortController();
  const abort = () => group.abort();
  signal.addEventListener('abort', abort, { once: true });
  const fetchPart = (part: Part) => readPack(part, group.signal);
  let began = performance.now();
  async function collect(part: Part, destination: Map<string, Surface>) {
    const packet = await fetchPart(part);
    for (const item of unpackGeometry(packet)) {
      destination.set(item.name, item);
      if (performance.now() - began >= 4) {
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
        group.signal.throwIfAborted();
        began = performance.now();
      }
    }
    return packet.meta;
  }
  async function district() {
    while (pending.length) {
      const score = (p: (typeof pending)[number]) =>
        (p.x - target.x) ** 2 + (p.z - target.z) ** 2;
      pending.sort((a, b) => score(a) - score(b));
      await collect(pending.shift()!, roads);
    }
  }
  const land = new Map<string, Surface>(),
    finish = new Map<string, Surface>();
  try {
    signal.throwIfAborted();
    const gardens = new Map<string, Surface>();
    const [, report, forest, plots] = await Promise.all([
      collect(pack.land, land),
      collect(pack.corrections, finish),
      fetchPart(pack.trees),
      collect(pack.gardens, gardens),
      district(),
      district(),
    ]);
    if (
      !land.has('land') ||
      !finish.has('land') ||
      roads.size !== pack.order.length ||
      !pack.order.every((key) => roads.has(key))
    )
      throw Error('Incomplete city geometry');
    const raw = new Float64Array(forest.buffer, 0, forest.meta.count * 4);
    const trees = [];
    for (let i = 0; i < raw.length; i += 4)
      trees.push({
        x: raw[i],
        z: raw[i + 1],
        h: Math.abs(raw[i + 2]),
        conifer: raw[i + 2] < 0,
        seed: raw[i + 3],
      });
    return {
      installLand(e: CityEngine) {
        e.data.downtownLightGrid = new Uint8Array(
          forest.buffer,
          raw.byteLength,
          forest.meta.grid,
        );
        e.data.parkLightGrid = new Uint8Array(
          forest.buffer,
          raw.byteLength + forest.meta.grid,
          forest.meta.grid,
        );
        const mat = new THREE.MeshStandardMaterial({
          vertexColors: true,
          roughness: 1,
        });
        for (const item of land.values()) {
          const m = new THREE.Mesh(item.geometry, mat);
          m.receiveShadow = true;
          if (item.name === 'land') {
            m.userData.walkSurface = true;
            e.terrain.add(m);
          } else {
            m.name = item.name;
            m.visible = !e.settings.buildings;
            e.libraryGroundCover = m;
            e.scene.add(m);
          }
        }
        land.clear();
      },
      installGardens(e: CityEngine) {
        const mat = new THREE.MeshStandardMaterial({
          vertexColors: true,
          roughness: 1,
        });
        let i = 0;
        for (const item of gardens.values()) {
          const mesh = new THREE.Mesh(item.geometry, mat);
          mesh.receiveShadow = true;
          mesh.name = item.name;
          const lod = new THREE.LOD();
          lod.position.fromArray(plots.positions[i++]);
          lod.addLevel(mesh, 0);
          lod.addLevel(
            new THREE.Group(),
            RESIDENTIAL_GROUND_LIMITS.showDistanceM,
            0.12,
          );
          e.buildings.add(lod);
        }
        gardens.clear();
        e.data.residentialGround = plots.report;
      },
      installRoads(e: CityEngine) {
        prepareRoadGraph(e);
        const { material, library } = roadMaterialsForCity(e);
        const special = new Map<boolean, THREE.Material>();
        for (const name of pack.order) {
          const item = roads.get(name)!;
          const sidewalk = !item.userData.asphaltSurface;
          const base = material(
            sidewalk ? 'sidewalk-concrete' : 'asphalt-fine',
          );
          const brick = item.geometry.hasAttribute('aHeritagePaving');
          if (brick && !special.has(sidewalk))
            special.set(
              sidewalk,
              heritagePavingMaterial(base, sidewalk, library),
            );
          const mesh = new THREE.Mesh(
            item.geometry,
            brick ? special.get(sidewalk)! : base,
          );
          mesh.userData = item.userData;
          mesh.name = name;
          mesh.receiveShadow = true;
          e.roads.add(mesh);
        }
        e.data.pavementStats = pack.paving;
        roads.clear();
      },
      trees,
      stats: forest.meta.stats,
      finish(e: CityEngine) {
        const replace = (obj: THREE.Object3D, key: string) => {
          const update = finish.get(key);
          if (!update || !(obj instanceof THREE.Mesh)) return;
          obj.geometry.dispose();
          obj.geometry = update.geometry;
          Object.assign(obj.userData, update.userData);
          finish.delete(key);
        };
        replace(e.terrain.children[0], 'land');
        for (const mesh of e.terrain.children)
          if (mesh.userData.groundShoreSource)
            replace(mesh, mesh.userData.groundShoreKind);
        for (const mesh of e.roads.children) replace(mesh, mesh.name);
        if (finish.size) throw Error('Unmatched city surface');
        e.data.groundHarmonization = report.report;
      },
    };
  } catch {
    abort();
    return null;
  } finally {
    signal.removeEventListener('abort', abort);
  }
}
