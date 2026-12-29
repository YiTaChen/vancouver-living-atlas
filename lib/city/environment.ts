import { finishSteps } from './startup-steps';
import * as THREE from 'three';
import { deadmanCanopy } from './deadman-cover';
import { addBrocktonFields } from './brockton-fields';
import { prospectTreeClearance } from './prospect-lookout';
import { prepareParkPaths } from './park-paths';
import {
  BEAVER_LODGE_FOOTPRINT,
  finishBeaverLakeSurface,
  createBeaverLakePlants,
} from './beaver-lake-wetland';
import {
  addSiwashLookout,
  inTrailLookoutClearing,
  SIWASH_LOOKOUT_PATH,
} from './stanley-trail-lookouts';
import {
  createSiwashClosedRockPositions,
  createSiwashMainlandSkirtPositions,
} from './siwash-coast';
import { conformStanleyNorthboundCrossing } from './stanley-northbound-crossing';
import { createBuses, updateBuses, type BusRoute } from './city-buses';
import { CityBusAssets } from './bus-assets';
import { DetailedTrees, registerTree, type ForestTree } from './detailed-trees';
import {
  clearParkAsphaltTrees,
  type TreeRoadSurface,
  type TreeRoadPolygon,
} from './park-tree-road-clearance';
import {
  CanopyMotion,
  createCanopyGeometry,
  prepareConiferOrbit,
} from './assets/tree-canopy';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { CityEngine } from './engine';
import { project, rings, lines, inPolygon, hash } from './geo';
import type { Feature } from './types';
import { lakeSurfaces } from './water-world';
import { roadDecorationSteps } from './road-decorations';
import { trimRoad } from './road-trim';
import { TrafficVehicleAssets } from './traffic-vehicles';
import {
  NightStreetLighting,
  type NightStreetLamp,
  type NightStreetRoad,
} from './night-street-lighting';
import {
  createStanleyNightPolicy,
  reconcileStanleyStreetLamps,
  stanleyNightBounds,
} from './stanley-night-lighting';
import { TrafficNightLights } from './traffic-night-lights';
import {
  createDowntownNightPolicy,
  DOWNTOWN_NIGHT_BOUNDS,
} from './downtown-night-policy';
import { streetLampInstances, placeStreetLamp } from './street-fixtures';
import { adoptDistrictLights } from './startup-street-lighting';
export interface Traffic {
  mesh: THREE.InstancedMesh;
  cabins: THREE.InstancedMesh;
  lamps: THREE.InstancedMesh;
  lampPoles: THREE.InstancedMesh;
  /** Stable streetLampPoints index; no restoration until a new city session. */
  breakLamp: (index: number) => boolean;
  routes: {
    a: number[];
    b: number[];
    length: number;
    speed: number;
    phase: number;
  }[];
  boats: THREE.Group[];
  buses: THREE.InstancedMesh;
  busRoutes: BusRoute[];
  busAssets: CityBusAssets;
  vehicleAssets: TrafficVehicleAssets;
  streetLighting: NightStreetLighting;
  nightLights: TrafficNightLights;
  downtownAt: (x: number, z: number) => boolean;
  nightReceiversReady: boolean;
}
/** Source lamp indices are independent of the filtered downtown light field.
 * A broken off-field lamp still disappears; it must not switch off source zero
 * or a neighboring urban pool. No update path restores these instance slots. */
export function createStreetLampDamage(
  e: Pick<CityEngine, 'disposed' | 'renderer'>,
  poles: THREE.InstancedMesh,
  caps: THREE.InstancedMesh,
  lightSourceIndices: Int32Array,
  lighting: NightStreetLighting,
) {
  const broken = new Set<number>(),
    removed = new THREE.Matrix4().makeScale(0, 0, 0);
  return (index: number) => {
    if (
      e.disposed ||
      !Number.isInteger(index) ||
      index < 0 ||
      index >= lightSourceIndices.length ||
      index >= poles.count ||
      index >= caps.count ||
      broken.has(index)
    )
      return false;
    broken.add(index);
    poles.setMatrixAt(index, removed);
    caps.setMatrixAt(index, removed);
    poles.instanceMatrix.needsUpdate = caps.instanceMatrix.needsUpdate = true;
    if (lightSourceIndices[index] >= 0)
      lighting.disableLamp(lightSourceIndices[index]);
    e.renderer.shadowMap.needsUpdate = true;
    return true;
  };
}
/** Reconcile both tree sources with ordinary asphalt and height-aware Prospect
 * decks before any LOD/collider registration. Raw municipal data is unchanged. */
export function reconcileParkRoadTrees(e: CityEngine, trees: ForestTree[]) {
  const scope = e.parkPolys
    .filter((p) => p.name === 'Stanley Park')
    .map((p) => p.poly as unknown as TreeRoadPolygon);
  const surfaces: TreeRoadSurface[] = [];
  e.roads.traverse((object) => {
    if (
      !(object instanceof THREE.Mesh) ||
      !object.userData.asphaltSurface ||
      (object.userData.protectedSurface && !object.userData.parkTreeClearance)
    )
      return;
    const geometry = object.geometry,
      position = geometry.getAttribute('position');
    if (!position) return;
    object.updateWorldMatrix(true, false);
    const interleaved = position instanceof THREE.InterleavedBufferAttribute;
    surfaces.push({
      positions: interleaved ? position.data.array : position.array,
      stride: interleaved ? position.data.stride : position.itemSize,
      offset: interleaved ? position.offset : 0,
      vertexCount: position.count,
      indices: geometry.index?.array,
      matrix: object.matrixWorld.elements,
      start: geometry.drawRange.start,
      count: geometry.drawRange.count,
      asphaltSurface: true,
      protectedSurface: !!object.userData.protectedSurface,
      parkTreeClearance: !!object.userData.parkTreeClearance,
    });
  });
  const result = clearParkAsphaltTrees(
    trees,
    surfaces,
    scope,
    e.data.trees.trees.length,
    (x, z) => e.elevation(x, z),
  );
  // Keep the array and retained object identities stable for consumers and QA.
  trees.length = 0;
  for (const tree of result.retained) trees.push(tree);
  e.data.stanleyTreeRoadClearance = {
    ...result.stats,
    excludedTrees: result.excluded,
  };
  return e.data.stanleyTreeRoadClearance;
}
/** Geometry and materials are shared across a forest's spatial batches. */
export function createForestShapes() {
  const conifer = createCanopyGeometry(true);
  return {
    conifer,
    leaf: createCanopyGeometry(false),
    lowLeaf: createCanopyGeometry(false, 'distant'),
    trunkGeo: new THREE.CylinderGeometry(0.13, 0.2, 0.64, 5),
    trunkMat: new THREE.MeshStandardMaterial({ color: 0x695745, roughness: 1 }),
    needles: new THREE.MeshStandardMaterial({
      roughness: 1,
      vertexColors: true,
    }),
    leaves: new THREE.MeshStandardMaterial({
      roughness: 1,
      vertexColors: true,
    }),
  };
}
export function createNature(
  e: CityEngine,
  cache?: { trees: ForestTree[]; stats: unknown } | null,
) {
  return finishSteps(natureSteps(e, cache));
}
export function* natureSteps(
  e: CityEngine,
  cache?: { trees: ForestTree[]; stats: unknown } | null,
) {
  const woodPolys = e.data.context.features
    .filter((f: Feature) => f.properties.class === 'wood')
    .flatMap((f: Feature) => rings(f).map((p) => p.map((r) => r.map(project))));
  const surfaces = lakeSurfaces(e.data.context, (x, z) => e.elevation(x, z));
  const waters = surfaces.map((s) => s.polygon!);
  e.data.waterSurfaces = surfaces;
  e.data.waterMeshes = [];
  const beaches = e.data.context.features
    .filter((f: Feature) => f.properties.class === 'beach')
    .flatMap((f: Feature) => rings(f).map((p) => p.map((r) => r.map(project))));
  e.data.waterPolys = waters;
  e.data.beachPolys = [
    ...e.data.beachCoast.fixtures.beaches.flatMap(
      (b: { drySandPolygons?: number[][][][] }) => b.drySandPolygons || [],
    ),
    ...e.data.beachCoast.beachOverlays.features.flatMap((f: Feature) =>
      rings(f).map((p) => p.map((r) => r.map(project))),
    ),
  ];
  // Inland water lies at the local lake shore elevation, never at sea level.
  for (const surface of surfaces) {
    const poly = surface.polygon!,
      level = surface.level,
      pts = poly.map((r: number[][]) =>
        r
          .slice(0, -1)
          .map((p) => new THREE.Vector2(...(p as [number, number]))),
      ),
      flat = pts.flat(),
      pos: number[] = [];
    for (const tri of THREE.ShapeUtils.triangulateShape(pts[0], pts.slice(1)))
      for (const i of tri) {
        const p = flat[i];
        pos.push(p.x, level, p.y);
      }
    const mesh = new THREE.Mesh(
      e.geometry(pos),
      new THREE.MeshStandardMaterial({
        color: 0x3b7776,
        roughness: 0.42,
        metalness: 0.12,
        side: THREE.DoubleSide,
      }),
    );
    if (surface.id === 'lake-24705947-0') {
      finishBeaverLakeSurface(mesh, surface);
      e.terrain.add(
        createBeaverLakePlants(surface, e.data.paths, (x, z) =>
          e.elevation(x, z),
        ),
      );
      (e.data.solidWaterFootprints ??= []).push(BEAVER_LODGE_FOOTPRINT);
    }
    mesh.userData.waterId = surface.id;
    e.data.waterMeshes.push(mesh);
    e.terrain.add(mesh);
  }
  // Second/Third sand is already part of the first terrain mesh. Other beach
  // overlays are clipped to the same reconciled coast during data preparation.
  for (const f of e.data.beachCoast.beachOverlays.features)
    for (const p of rings(f)) {
      const sand = e.polygonMesh(
        p.map((r) => r.map(project)),
        0xc9b98d,
        1.6,
      );
      if (sand) sand.userData.beachSand = true;
    }
  // A narrow seawall follows the measured shoreline, except natural beach sections.
  const shorePos: number[] = [],
    rockPos: number[] = [];
  for (const f of e.data.beachCoast.shoreline.features)
    for (const l of lines(f)) {
      const closedRock = createSiwashClosedRockPositions(l, (x, z) =>
        e.elevation(x, z),
      );
      if (closedRock) {
        rockPos.push(...closedRock);
        continue;
      }
      const ps = l.map(project);
      for (let i = 0; i < ps.length - 1; i++) {
        const a = ps[i],
          b = ps[i + 1],
          len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (len < 0.1) continue;
        const mainlandRock = createSiwashMainlandSkirtPositions(
          l[i],
          l[i + 1],
          (x, z) => e.elevation(x, z),
        );
        if (mainlandRock) {
          rockPos.push(...mainlandRock);
          continue;
        }
        const [lon, lat] = [l[i][0], l[i][1]],
          isCliff = lat > 49.303 && lon < -123.15;
        const colorLine = isCliff ? rockPos : shorePos;
        const wa = isCliff ? 4.5 : 3;
        const dx = ((b[1] - a[1]) / len) * wa,
          dz = (-(b[0] - a[0]) / len) * wa;
        for (const p of [
          [a[0] - dx, a[1] - dz],
          [a[0] + dx, a[1] + dz],
          [b[0] + dx, b[1] + dz],
          [a[0] - dx, a[1] - dz],
          [b[0] + dx, b[1] + dz],
          [b[0] - dx, b[1] - dz],
        ])
          colorLine.push(
            p[0],
            Math.max(0.7, e.elevation(p[0], p[1])) + 1.15,
            p[1],
          );
      }
    }
  for (const [pos, color] of [
    [shorePos, 0xb3b1a0],
    [rockPos, 0x807d67],
  ] as [number[], number][]) {
    const mesh = new THREE.Mesh(
      e.geometry(pos),
      new THREE.MeshStandardMaterial({
        color,
        roughness: 1,
        side: THREE.DoubleSide,
      }),
    );
    mesh.receiveShadow = true;
    mesh.userData.walkSurface = true;
    mesh.userData.groundShoreSource = 'measured-shoreline-strip';
    mesh.userData.groundShoreKind = color === 0xb3b1a0 ? 'seawall' : 'rock';
    e.terrain.add(mesh);
  }
  yield;
  // Trails are geographic source lines. Merge their geometry to keep draw calls low.
  const pathGeos: THREE.BufferGeometry[] = [
    e.geometry(e.data.beachCoast.pathPositions),
  ];
  // Keep the exact rendered path triangles for the local ground reconciliation;
  // rebuilding them from DEM samples would change their already-validated floor.
  e.data.groundPathSources = [
    {
      id: 'coastal-paths',
      kind: 'path',
      level: 'ground',
      positions: Array.from(pathGeos[0].getAttribute('position').array),
    },
  ];
  const groundSourceIds = new Set([
    44032491, 74267973, 115939816, 363686270, 648864806, 381179591, 863811845,
  ]);
  const coastalPathIds = new Set<number>(e.data.beachCoast.replacementPathIds);
  const { isParkTrail, draper } = prepareParkPaths(e);
  addBrocktonFields(e.terrain, draper);
  let drapedPaths = 0;
  let pathIndex = 0;
  for (const f of e.data.paths.features) {
    if (++pathIndex % 64 === 0) yield;
    // Lowden’s Lookout is a filled walkable terrace in addProspectLookout.
    if (Number(f.properties.sourceId ?? f.properties.id) === 1158086219)
      continue;
    if (coastalPathIds.has(Number(f.properties.sourceId ?? f.properties.id)))
      continue;
    if (
      e.data.causeway?.excludedPathIds.has(
        Number(f.properties.sourceId ?? f.properties.id),
      )
    )
      continue;
    for (const l of lines(f)) {
      const mesh = e.ribbon(
        l.map(project),
        f.properties.width || 2.5,
        0xb2a587,
        1.5,
      );
      if (isParkTrail(f)) {
        const original = mesh.geometry;
        mesh.geometry = draper.drape(original);
        original.dispose();
        drapedPaths++;
      }
      e.prospectBluff?.alignShorePath(
        Number(f.properties.sourceId ?? f.properties.id),
        mesh.geometry,
      );
      const crossing = conformStanleyNorthboundCrossing(e, f, mesh.geometry);
      if (crossing !== mesh.geometry) {
        mesh.geometry.dispose();
        mesh.geometry = crossing;
      }
      pathGeos.push(mesh.geometry);
      const sourceId = Number(f.properties.sourceId ?? f.properties.id);
      if (sourceId === SIWASH_LOOKOUT_PATH) addSiwashLookout(e, mesh);
      if (groundSourceIds.has(sourceId))
        e.data.groundPathSources.push({
          id: `OSM:${sourceId}`,
          kind: 'path',
          level: 'ground',
          positions: Array.from(mesh.geometry.getAttribute('position').array),
        });
      e.roads.remove(mesh);
      (mesh.material as THREE.Material).dispose();
    }
  }
  e.data.drapedParkPathCount = drapedPaths;
  if (pathGeos.length) {
    const merged = mergeGeometries(pathGeos),
      m = new THREE.Mesh(
        merged!,
        new THREE.MeshStandardMaterial({
          color: 0xaea48c,
          side: THREE.DoubleSide,
          roughness: 1,
        }),
      );
    m.userData.walkSurface = true;
    m.userData.groundPath = true;
    m.name = 'Geographic ground paths';
    e.roads.add(m);
    pathGeos.forEach((g) => g.dispose());
  }
  yield;
  const trees: ForestTree[] = cache?.trees ?? [];
  if (cache) e.data.stanleyTreeRoadClearance = cache.stats;
  else {
    for (let i = 0; i < e.data.trees.trees.length; i++) {
      const t = e.data.trees.trees[i],
        p = project(t),
        [lon, lat] = t;
      if (lon < -123.165 || lon > -123.095 || lat < 49.267 || lat > 49.315)
        continue;
      if (!e.onLand(p[0], p[1])) continue;
      const species = String(t[4] || '');
      trees.push({
        x: p[0],
        z: p[1],
        h: Math.max(5, Math.min(26, Number(t[2]) || 10)),
        conifer: /THUJA|PINUS|PICEA|PSEUDOTSUGA|TSUGA|ABIES/i.test(species),
        seed: i,
      });
    }
    const forest = woodPolys.length
      ? woodPolys
      : e.parkPolys.filter((p) => p.name === 'Stanley Park').map((p) => p.poly);
    for (let x = -2700; x < 400; x += 13)
      for (let z = -3180; z < 0; z += 13) {
        const seed = x * 3.11 + z * 11.5,
          xx = x + (hash(seed) - 0.5) * 12,
          zz = z + (hash(seed + 2) - 0.5) * 12,
          height = 16 + hash(seed + 3) * 21;
        if (
          !forest.some((p: number[][][]) => inPolygon([xx, zz], p)) ||
          !e.onLand(xx, zz) ||
          inTrailLookoutClearing(xx, zz, height * 0.3) ||
          prospectTreeClearance(xx, zz, height * 0.3) ||
          waters.some((p: number[][][]) => inPolygon([xx, zz], p)) ||
          beaches.some((p: number[][][]) => inPolygon([xx, zz], p)) ||
          // Keep the full generated crown clear of the physical road/path mesh.
          // Surveyed municipal tree XY remains unchanged.
          e.data.travelSurfaces?.overlapsDisk(xx, zz, height * 0.3 + 1)
        )
          continue;
        trees.push({
          x: xx,
          z: zz,
          h: height,
          conifer: hash(seed + 9) > 0.16,
          seed,
        });
      }
    // Broad-canopy cells from the regional survey share the existing tree LODs.
    for (const tree of deadmanCanopy()) {
      if (
        e.onLand(tree.x, tree.z) &&
        !e.data.travelSurfaces?.overlapsDisk(tree.x, tree.z, tree.h * 0.3 + 1)
      )
        trees.push(tree);
    }
  }
  yield;
  if (!cache) {
    reconcileParkRoadTrees(e, trees);
  }
  yield* forestSteps(
    e.vegetation,
    trees,
    (t) => e.elevation(t.x, t.z),
    createForestShapes(),
    () => (e.settings.mode === 'orbit' ? e.camera : undefined),
  );
  e.stats.trees = trees.length;
  if (e.detailedTrees) e.detailedTrees.installCity(trees);
  else e.detailedTrees = new DetailedTrees(e, trees);
}
/** Region packets supply the baked elevation directly, before terrain is ready.
 * Preserve world-space instance matrices and the city's exact LOD selection. */
export function* forestSteps<T extends ForestTree>(
  vegetation: THREE.Group,
  trees: T[],
  elevation: (tree: T) => number,
  {
    conifer,
    leaf,
    lowLeaf,
    trunkGeo,
    trunkMat,
    needles,
    leaves,
  }: ReturnType<typeof createForestShapes>,
  orbitCamera?: () => THREE.PerspectiveCamera | undefined,
) {
  const prepareConifer =
    orbitCamera && prepareConiferOrbit(conifer, orbitCamera);
  const motion = orbitCamera && new CanopyMotion(vegetation, conifer, lowLeaf);
  const cells = new Map<string, typeof trees>();
  for (const t of trees) {
    const key = Math.floor(t.x / 350) + ',' + Math.floor(t.z / 350);
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key)!.push(t);
  }
  const dummy = new THREE.Object3D();
  for (const cell of cells.values()) {
    yield;
    for (const [list, geo, mat] of [
      [cell.filter((t) => t.conifer), conifer, needles],
      [cell.filter((t) => !t.conifer), leaf, leaves],
    ] as [typeof trees, THREE.BufferGeometry, THREE.MeshStandardMaterial][]) {
      if (!list.length) continue;
      const mesh = new THREE.InstancedMesh(geo, mat, list.length);
      let tallest = 0;
      for (let i = 0; i < list.length; i++) {
        const t = list[i];
        tallest = Math.max(tallest, t.h);
        dummy.position.set(t.x, elevation(t), t.z);
        dummy.scale.set(t.h, t.h, t.h);
        dummy.rotation.set(0, hash(t.seed) * Math.PI, 0);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        registerTree(t, mesh, i, dummy.matrix);
        const c = t.conifer
          ? new THREE.Color(0x315e48).lerp(
              new THREE.Color(0x6d8651),
              hash(t.seed + 3) * 0.6,
            )
          : new THREE.Color(0x527849).lerp(
              new THREE.Color(0x9cad67),
              hash(t.seed + 3) * 0.6,
            );
        mesh.setColorAt(i, c);
      }
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      if (geo === leaf) {
        const low = new THREE.InstancedMesh(lowLeaf, mat, list.length);
        low.instanceMatrix = mesh.instanceMatrix;
        low.instanceColor = mesh.instanceColor;
        low.castShadow = false;
        low.receiveShadow = true;
        low.computeBoundingSphere();
        motion?.add(low, false, tallest);
        const lod = new THREE.LOD(),
          center = mesh.boundingSphere!.center;
        lod.position.copy(center);
        mesh.position.copy(center).negate();
        low.position.copy(mesh.position);
        lod.addLevel(mesh, 0);
        lod.addLevel(low, 500);
        vegetation.add(lod);
      } else {
        prepareConifer?.(mesh);
        motion?.add(mesh, true, tallest);
        vegetation.add(mesh);
      }
    }
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, cell.length);
    for (let i = 0; i < cell.length; i++) {
      const t = cell[i];
      dummy.position.set(t.x, elevation(t) + t.h * 0.31, t.z);
      dummy.scale.set(t.h * 0.065, t.h, t.h * 0.065);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);
      registerTree(t, trunks, i, dummy.matrix);
    }
    trunks.computeBoundingSphere();
    const trunkLod = new THREE.LOD();
    trunkLod.position.copy(trunks.boundingSphere!.center);
    trunks.position.copy(trunkLod.position).negate();
    trunkLod.addLevel(trunks, 0);
    trunkLod.addLevel(new THREE.Group(), 1800);
    vegetation.add(trunkLod);
  }
}
export function createStreetDetails(e: CityEngine): Traffic {
  return finishSteps(trafficSteps(e));
}
// The offline regional bake needs the exact markings, lamp inventory and
// receiver fields without creating vehicles, routes or their asset loaders.
export function* staticStreetSteps(e: CityEngine) {
  const stanleyPolygons = e.parkPolys
      .filter((park) => park.name === 'Stanley Park')
      .map((park) => park.poly),
    reconciled = reconcileStanleyStreetLamps(
      yield* roadDecorationSteps(e, e.data.roadGraph),
      stanleyPolygons,
      e.data.roadGraph,
      (x, z) => e.onLand(x, z),
    ),
    lampPoints = reconciled.lampPoints;
  yield;
  e.data.streetLampPoints = lampPoints;
  e.data.stanleyStreetLamps = reconciled;
  e.data.streetGeometry.lamps = lampPoints.length;
  const dummy = new THREE.Object3D();
  const { lamps, lightCaps } = streetLampInstances(lampPoints.length);
  const excluded = [
    ...e.parkPolys.map((p) => p.poly),
    ...e.data.context.features
      .filter((f: Feature) => f.properties.class === 'wood')
      .flatMap((f: Feature) =>
        rings(f).map((p) => p.map((r) => r.map(project))),
      ),
    ...(e.data.waterPolys || []),
  ];
  const downtownAt = createDowntownNightPolicy(excluded, (x, z) =>
    e.onLand(x, z),
  );
  const lightSources: NightStreetLamp[] = [],
    parkLightSources: NightStreetLamp[] = [],
    sourceParkIndices = new Set(
      reconciled.sourcePoles.map((pole) => pole.lampIndex),
    ),
    parkSourceToLamp: number[] = [],
    lampLightSourceIndices = new Int32Array(lampPoints.length).fill(-1);
  for (let i = 0; i < lampPoints.length; i++) {
    const [x, z, yaw] = lampPoints[i];
    const head = placeStreetLamp(
      lamps,
      lightCaps,
      dummy,
      i,
      x,
      e.elevation(x, z) + 1,
      z,
      yaw,
    );
    const parkSource = sourceParkIndices.has(i);
    if (parkSource || downtownAt(head.x, head.z)) {
      const source = {
        ...head,
        groundY:
          nightAsphaltHeight(e, head.x, head.z) ??
          (e.data.roadRelief?.(head.x, head.z) ?? e.elevation(head.x, head.z)) +
            1.05,
      };
      if (parkSource) {
        parkSourceToLamp.push(i);
        parkLightSources.push(source);
      } else {
        lampLightSourceIndices[i] = lightSources.length;
        lightSources.push(source);
      }
    }
  }
  for (const [parkIndex, lampIndex] of parkSourceToLamp.entries())
    lampLightSourceIndices[lampIndex] = lightSources.length + parkIndex;
  // Shared immutable map is also exposed for inventory/impact acceptance.
  e.data.streetLampLightSourceIndices = lampLightSourceIndices;
  e.roads.add(lamps, lightCaps);
  yield;
  const streetRoads: NightStreetRoad[] = [];
  for (const edge of e.data.roadGraph.edges) {
    const na = e.data.roadGraph.nodes[edge.a],
      nb = e.data.roadGraph.nodes[edge.b];
    if (
      na.level !== 'ground' ||
      nb.level !== 'ground' ||
      edge.classes.some((c: string) =>
        /bikeway|lane|private|non.city/i.test(c),
      ) ||
      edge.names.some((n: string) => /bridge|causeway/i.test(n))
    )
      continue;
    const [ax, az] = na.point,
      [bx, bz] = nb.point;
    if (
      !downtownAt(ax, az) &&
      !downtownAt(bx, bz) &&
      !downtownAt((ax + bx) / 2, (az + bz) / 2)
    )
      continue;
    const ground = (x: number, z: number) =>
      nightAsphaltHeight(e, x, z) ??
      (e.data.roadRelief?.(x, z) ?? e.elevation(x, z)) + 1.05;
    streetRoads.push({
      a: [ax, ground(ax, az), az],
      b: [bx, ground(bx, bz), bz],
      width: Math.min(50, edge.corridorWidth || edge.width + 6),
    });
  }
  const streetLighting = new NightStreetLighting({
    lamps: lightSources,
    roads: streetRoads,
    allowed: downtownAt,
    allowedGrid: e.data.downtownLightGrid,
    bounds: DOWNTOWN_NIGHT_BOUNDS,
    park: {
      lamps: parkLightSources,
      bounds: stanleyNightBounds(),
      allowedGrid: e.data.parkLightGrid,
      allowed: createStanleyNightPolicy(
        stanleyPolygons,
        e.data.waterPolys || [],
        (x, z) => e.onLand(x, z),
      ),
    },
  });
  return {
    lamps,
    lightCaps,
    lampLightSourceIndices,
    streetLighting,
    downtownAt,
  };
}

export function* trafficSteps(e: CityEngine): Generator<void, Traffic> {
  const roads = e.data.roads.features.filter(
    (f: Feature) =>
      !/bikeway|lane|private|non.city/i.test(f.properties.class || '') &&
      !/bridge|causeway/i.test(f.properties.name || ''),
  );
  const {
    lamps,
    lightCaps,
    lampLightSourceIndices,
    streetLighting,
    downtownAt,
  } = yield* staticStreetSteps(e);
  const routes: Traffic['routes'] = [],
    busRoutes: BusRoute[] = [];
  for (let k = 0; k < roads.length; k++) {
    const f = roads[k],
      w = e.data.roadWidths?.get(f) ?? f.properties.width ?? 10;
    for (const [part, line] of lines(f).entries()) {
      const sourceIndex = e.data.roads.features.indexOf(f);
      for (const ps of trimRoad(
        line.map(project),
        e.data.causeway?.cuts.get(`${sourceIndex}:${part}`) || [],
      )) {
        for (let i = 0; i < ps.length - 1; i++) {
          const a = ps[i],
            b = ps[i + 1],
            len = Math.hypot(b[0] - a[0], b[1] - a[1]);
          if (len < 25) continue;
          const dx = (b[0] - a[0]) / len,
            dz = (b[1] - a[1]) / len,
            px = dz,
            pz = -dx;
          if (len > 55 && hash(k * 23 + i) > 0.6) {
            const direction = hash(k + 7) > 0.5 ? 1 : -1;
            const aa = [
                a[0] + px * w * (w < 10 ? 0.21 : 0.23) * direction,
                a[1] + pz * w * (w < 10 ? 0.21 : 0.23) * direction,
              ],
              bb = [
                b[0] + px * w * (w < 10 ? 0.21 : 0.23) * direction,
                b[1] + pz * w * (w < 10 ? 0.21 : 0.23) * direction,
              ];
            if (e.onLand((aa[0] + bb[0]) / 2, (aa[1] + bb[1]) / 2))
              (w >= 10 &&
              len > 110 &&
              busRoutes.length < 28 &&
              /ROBSON|BURRARD|GRANVILLE|GEORGIA|DAVIE|DENMAN|PENDER|HASTINGS/i.test(
                f.properties.name || '',
              )
                ? busRoutes
                : routes
              ).push({
                a: direction > 0 ? aa : bb,
                b: direction > 0 ? bb : aa,
                length: len,
                speed: 6 + hash(k) * 5,
                phase: hash(k + 4),
              });
          }
        }
      }
    }
  }
  yield;
  const body = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1.8, 0.8, 4.3),
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      metalness: 0.28,
      roughness: 0.38,
    }),
    routes.length,
  );
  const cabins = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1.52, 0.65, 2.25),
    new THREE.MeshStandardMaterial({
      color: 0x35505b,
      metalness: 0.38,
      roughness: 0.3,
    }),
    routes.length,
  );
  const palette = [0xdeddd4, 0x424e58, 0x83877d, 0x983f34, 0xcfb476, 0x314a57];
  for (let i = 0; i < routes.length; i++)
    body.setColorAt(
      i,
      new THREE.Color(palette[Math.floor(hash(i) * palette.length)]),
    );
  body.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  cabins.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  body.frustumCulled = cabins.frustumCulled = false;
  e.trafficGroup.add(body, cabins);
  const boats: THREE.Group[] = [];
  const buses = createBuses(busRoutes.length);
  buses.count = 0;
  e.trafficGroup.add(buses);
  const vehicleAssets = new TrafficVehicleAssets(routes, e.trafficGroup);
  const busAssets = new CityBusAssets(busRoutes, e.trafficGroup, {
    interiorVersion: 'v2',
    exteriorVersion: 'hybrid',
  });
  streetLighting.update(e.clock.hour, e.uniforms.night.value);
  adoptDistrictLights(e, streetLighting);
  // One owner wraps both fields before warmup. Terrain receives only the finite
  // park pools permitted by the park mask; water/sky/interiors stay independent.
  wrapNightStreetMaterials(e.terrain, streetLighting, { parkOnly: true });
  for (const group of [
    e.roads,
    e.buildings,
    e.vegetation,
    e.trafficGroup,
    e.landmarks,
  ])
    wrapNightStreetMaterials(group, streetLighting);
  void vehicleAssets.ready.then(() => {
    if (!e.disposed)
      wrapNightStreetMaterials(vehicleAssets.group, streetLighting);
  });
  const nightLights = new TrafficNightLights(e.trafficGroup);
  const breakLamp = createStreetLampDamage(
    e,
    lamps,
    lightCaps,
    lampLightSourceIndices,
    streetLighting,
  );
  return {
    mesh: body,
    cabins,
    lamps: lightCaps,
    lampPoles: lamps,
    breakLamp,
    routes,
    boats,
    buses,
    busRoutes,
    busAssets,
    vehicleAssets,
    streetLighting,
    nightLights,
    downtownAt,
    nightReceiversReady: false,
  };
}
/** Use the same finite local road datum as the vehicle renderer. Undefined
 * means no accepted asphalt; a light footprint must not spill onto a park. */
export function nightAsphaltHeight(e: CityEngine, x: number, z: number) {
  const anchor = (e.data.roadRelief?.(x, z) ?? e.elevation(x, z)) + 1.05;
  return e.data.roadSurface?.sample(x, z, anchor);
}
export function wrapNightStreetMaterials(
  group: THREE.Object3D,
  lighting: NightStreetLighting,
  options: { parkOnly?: boolean } = {},
) {
  group.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    for (const material of Array.isArray(object.material)
      ? object.material
      : [object.material])
      if (material instanceof THREE.MeshStandardMaterial)
        lighting.wrapMaterial(material, {
          ...options,
          facade: /atlas-city-bodies-pbr-v\d+(?:-|$)/.test(
            material.customProgramCacheKey(),
          ),
        });
  });
}
const dummy = new THREE.Object3D();
const nightPose = new THREE.Matrix4();
export function updateTraffic(e: CityEngine, traffic: Traffic, time: number) {
  traffic.nightLights.beginFrame(e.camera.position, {
    nightAmount: e.uniforms.night.value,
    quality: e.settings.quality,
    compatible: e.compatibleGraphics,
    downtownAt: (x, z) => (traffic.downtownAt(x, z) ? 1 : 0),
    roadHeight: (x, z) => nightAsphaltHeight(e, x, z),
  });
  if (e.busWorldService?.ready) {
    // Source-backed service owns every bus body. Leave car traffic and its
    // admission/performance policy unchanged; never double-render random buses.
    traffic.busAssets.setExcludedRoutes(
      new Set(traffic.busRoutes.map((_, i) => i)),
    );
    traffic.busAssets.group.visible = false;
    traffic.buses.count = 0;
    e.busWorldService.forEachVehiclePose((matrix) =>
      traffic.nightLights.addVehicle('bus', matrix),
    );
  } else {
    traffic.busAssets.group.visible = true;
    const parkedRoute = e.busVisit?.routeIndex;
    const parked = new Set<number>(parkedRoute == null ? [] : [parkedRoute]);
    traffic.busAssets.setExcludedRoutes(parked);
    const replaced = traffic.busAssets.update(
      time,
      e.camera.position,
      (x, z) => {
        const fallback =
          (e.data.roadRelief?.(x, z) ?? e.elevation(x, z)) + 1.05;
        return e.data.roadSurface?.sample(x, z, fallback) ?? fallback;
      },
      {
        quality: e.settings.quality,
        compatible: e.compatibleGraphics,
        allowNew: e.sceneryMotion?.allowNewDetails !== false,
      },
    );
    for (const route of parked) replaced.add(route);
    updateBuses(
      traffic.buses,
      traffic.busRoutes,
      time,
      (x, z) => e.data.roadRelief?.(x, z) ?? e.elevation(x, z),
      e.camera.position,
      replaced,
    );
  }
  if (!traffic.nightReceiversReady && traffic.busAssets.group.children.length) {
    wrapNightStreetMaterials(traffic.busAssets.group, traffic.streetLighting);
    traffic.nightReceiversReady = true;
  }
  // Each imported bus has several material batches sharing one root matrix.
  // Submit just one batch so its lamps are counted once.
  const nearBuses = traffic.busAssets.group.children.find(
    (child): child is THREE.InstancedMesh =>
      child instanceof THREE.InstancedMesh,
  );
  if (nearBuses?.visible && traffic.busAssets.group.visible)
    for (let i = 0; i < nearBuses.count; i++) {
      nearBuses.getMatrixAt(i, nightPose);
      traffic.nightLights.addVehicle('bus', nightPose);
    }
  if (traffic.buses.visible)
    for (let i = 0; i < traffic.buses.count; i++) {
      traffic.buses.getMatrixAt(i, nightPose);
      traffic.nightLights.addVehicle('bus-fallback', nightPose);
    }
  const loaded = traffic.vehicleAssets.update(
    time,
    e.camera.position,
    (x, z) => {
      const fallback = (e.data.roadRelief?.(x, z) ?? e.elevation(x, z)) + 1.05;
      return e.data.roadSurface?.sample(x, z, fallback) ?? fallback;
    },
    (model, matrix) => traffic.nightLights.addVehicle(model, matrix),
    undefined,
    true,
  );
  traffic.mesh.visible = traffic.cabins.visible = !loaded;
  if (loaded) {
    traffic.nightLights.endFrame();
    return;
  }
  traffic.routes.forEach((r, i) => {
    const t = (r.phase + (time * r.speed) / r.length) % 1,
      x = THREE.MathUtils.lerp(r.a[0], r.b[0], t),
      z = THREE.MathUtils.lerp(r.a[1], r.b[1], t);
    dummy.position.set(
      x,
      (e.data.roadRelief?.(x, z) ?? e.elevation(x, z)) + 1.8,
      z,
    );
    dummy.rotation.set(0, Math.atan2(r.b[0] - r.a[0], r.b[1] - r.a[1]), 0);
    dummy.updateMatrix();
    traffic.mesh.setMatrixAt(i, dummy.matrix);
    dummy.position.y += 0.65;
    dummy.updateMatrix();
    traffic.cabins.setMatrixAt(i, dummy.matrix);
    dummy.position.y -= 1.4; // Convert body/cabin pivot to tyre contact.
    dummy.updateMatrix();
    traffic.nightLights.addVehicle('sedan-fallback', dummy.matrix);
  });
  traffic.nightLights.endFrame();
  traffic.mesh.instanceMatrix.needsUpdate = true;
  traffic.cabins.instanceMatrix.needsUpdate = true;
}
