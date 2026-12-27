import { strict as assert } from 'node:assert';
import { gunzipSync } from 'node:zlib';
import {
  writePack,
  splitOverview,
  saveGeometry as encodeGeometry,
  digest,
} from './startup-pack.mjs';
import { saveLaunches } from './startup-launch.mjs';
import { saveRegions } from './startup-regions.mjs';
import { saveArchitecture } from './startup-architecture.mjs';
import { bakeFullTextures, bakeNearTextures } from './bake-near-textures.mjs';
import { prepareDistricts } from './startup-districts.mjs';
import { saveHarbour } from './startup-harbour.mjs';
import { saveOverview } from './startup-overview.mjs';
const folder = '.cache/city-bake';
fs.mkdirSync(folder, { recursive: true });
const manifest = { sources: {} };
import fs from 'node:fs';
import * as T from 'three';
import { createServer } from 'vite';
const vite = await createServer({
  configFile: false,
  server: { middlewareMode: true, watch: null, ws: false },
  appType: 'custom',
  resolve: { alias: { '@': process.cwd() } },
});
const source = (name) => vite.ssrLoadModule('/lib/city/' + name + '.ts');
try {
  const { CityEngine } = await source('engine');
  const { unpackGeometry } = await source('startup-cache');
  // Exercise the real browser decoder against the files on disk before
  // publishing this build. A single changed position or normal fails the bake.
  let verified = 0;
  function saveGeometry(folder, name, entries, extra) {
    const part = encodeGeometry(folder, name, entries, extra);
    const file = fs.readFileSync(folder + '/' + part.file);
    assert.equal(digest(file), part.sha);
    const bytes = gunzipSync(file);
    const start = 4 + bytes.readUInt32LE(0);
    const meta = JSON.parse(bytes.toString('utf8', 4, start));
    const buffer = bytes.buffer.slice(
      bytes.byteOffset + start,
      bytes.byteOffset + bytes.length,
    );
    const raw = (a) =>
      Buffer.from(a.array.buffer, a.array.byteOffset, a.array.byteLength);
    let index = 0;
    for (const item of unpackGeometry({ meta, buffer })) {
      const original = entries[index++];
      assert.equal(item.name, original.name);
      assert.deepEqual(
        item.userData,
        JSON.parse(JSON.stringify(original.userData ?? {})),
      );
      const decoded = item.geometry.attributes;
      assert.deepEqual(
        Object.keys(decoded),
        Object.keys(original.geometry.attributes),
      );
      for (const [key, attr] of Object.entries(original.geometry.attributes)) {
        assert.equal(decoded[key].itemSize, attr.itemSize);
        assert(
          raw(attr).equals(raw(decoded[key])),
          name + ' / ' + item.name + ' / ' + key,
        );
      }
      verified++;
    }
    assert.equal(index, entries.length);
    return part;
  }
  const { project, rings, lines } = await source('geo');
  T.TextureLoader.prototype.load = () => new T.Texture();
  const e = Object.assign(Object.create(CityEngine.prototype), {
    data: {},
    settings: { buildings: true, quality: 'balanced' },
    compatibleGraphics: true,
    camera: new T.PerspectiveCamera(),
    renderer: { shadowMap: {}, capabilities: { getMaxAnisotropy: () => 4 } },
    uniforms: { night: { value: 0 } },
    stats: {},
    extraTextures: new Set(),
    roadMaterials: new Map(),
    scene: new T.Scene(),
    prospectBluff: (await source('prospect-bluff')).prospectBluff,
    landmarkDetails: [],
  });
  for (const key of [
    'roads',
    'terrain',
    'vegetation',
    'landmarks',
    'buildings',
    'trafficGroup',
  ]) {
    e.scene.add((e[key] = new T.Group()));
  }
  for (const name of [
    'roads',
    'buildings',
    'parks',
    'land',
    'context',
    'paths',
    'shoreline',
    'context-land',
    'terrain',
    'bridges',
    'trees',
    'context-terrain',
    'railways',
    'harbour-sites',
    'harbour-piers',
    'harbour-routes',
    'beach-coast',
  ]) {
    const file = 'public/data/' + name;
    const url = file + (fs.existsSync(file + '.json') ? '.json' : '.geojson');
    manifest.sources[url.slice(6)] = digest(fs.readFileSync(url));
    e.data[
      {
        terrain: 'elevation',
        'context-terrain': 'contextTerrain',
        'beach-coast': 'beachCoast',
      }[name] ?? name
    ] = JSON.parse(
      fs.readFileSync(
        file + (fs.existsSync(file + '.json') ? '.json' : '.geojson'),
      ),
    );
  }
  e.beachGround = new (await source('beach-ground')).BeachGround(
    e.data.beachCoast,
  );
  const polygons = (features) =>
    features.flatMap((f) => rings(f).map((p) => p.map((r) => r.map(project))));
  e.data.originalLandPolys = polygons(e.data.land.features);
  e.landPolys = polygons(e.data.beachCoast.land.features);
  e.parkPolys = e.data.parks.features.flatMap((f) =>
    rings(f).map((p) => ({
      name: f.properties.name || f.properties.park_name || '',
      poly: p.map((r) => r.map(project)),
    })),
  );
  let time = performance.now();
  const lap = (name) => {
    console.log(name, Math.round(performance.now() - time));
    time = performance.now();
  };
  e.makeLand();
  lap('land');
  await (await source('context')).makeContext(e);
  lap('context');
  const context = e.scene.children.at(-1);
  (await source('causeway')).prepareCauseway(e);
  lap('causeway');
  e.makeRoads();
  lap('roads');
  const roads = e.roads.children.slice();
  e.makeBuildings();
  lap('buildings');
  (await source('bridges')).createBridgeApproaches(e);
  lap('bridges');
  (await source('environment')).createNature(e);
  lap('nature');
  const ground = [
    e.terrain.children[0],
    ...e.terrain.children.filter((o) => o.userData.groundShoreSource),
    ...roads,
  ];
  const before = ground.map((m) => m.geometry);
  (await source('harmonize-ground')).harmonizeGround(e);
  lap('ground');
  manifest.corrections = saveGeometry(
    folder,
    'finish',
    ground.flatMap((m, i) =>
      before[i] === m.geometry
        ? []
        : [
            {
              geometry: m.geometry,
              name: i < 3 ? ['land', 'seawall', 'rock'][i] : m.name,
              userData: m.userData,
            },
          ],
    ),
    { report: { ...e.data.groundHarmonization, elapsedMs: 0 } },
  );

  (await source('prospect-lookout')).addProspectLookout(e);
  (await source('brockton-lighthouse')).addBrocktonLighthouse(e);
  (await source('beach-amenities')).createBeachAmenities(e);
  const start = e.buildings.children.length;
  (await source('residential-ground')).createResidentialGround(e);
  const gardens = e.buildings.children.splice(start);
  manifest.gardens = saveGeometry(
    folder,
    'gardens',
    gardens.map((lod) => lod.children[0]),
    {
      positions: gardens.map((lod) => lod.position.toArray()),
      report: e.data.residentialGround,
    },
  );
  (await source('landmarks')).createLandmarks(e);
  lap('landmarks');
  const { readPositions } = await source('startup-vertices');
  // The inset uses the same projection as the full minimap. Discard
  // sub-pixel coastline detail here so it needs no extra startup request.
  const reduceLine = (line) => {
    const points = [];
    for (const [x, z] of line) {
      const last = points.at(-1);
      if (!last || Math.hypot(x - last[0], z - last[1]) >= 32)
        points.push([Math.round(x / 8) * 8, Math.round(z / 8) * 8]);
    }
    return points;
  };
  const simplify = (polys) =>
    polys
      .map((p) => p.map(reduceLine).filter((r) => r.length >= 3))
      .filter((p) => p.length);
  const inset = {
    land: simplify(e.landPolys),
    regional: simplify(polygons(e.data['context-land'].features)),
    parks: simplify(e.parkPolys.map((p) => p.poly)),
    roads: e.data.roads.features
      .filter((f) => /arterial/i.test(f.properties.class || ''))
      .flatMap((f) => lines(f).map((l) => reduceLine(l.map(project))))
      .filter((l) => l.length > 1),
  };
  const { PublicInteriors } = await source('interiors');
  e.interiors = new PublicInteriors(e);
  const station = e.interiors.sites.find((s) => s.id === 'waterfront');
  const { WaterWorld } = await source('water-world');
  e.waterWorld = new WaterWorld(
    e.landPolys,
    e.data['context-land'],
    e.data.waterSurfaces,
    e.data.buildings,
    JSON.parse(fs.readFileSync('lib/city/landmark-footprints.json', 'utf8')),
    e.beachGround,
  );
  for (const ring of [
    ...e.data.beachCoast.groundObstacleFootprints,
    ...(e.data.solidWaterFootprints ?? []),
  ])
    e.waterWorld.addObstacle(ring);
  const { staticStreetSteps } = await source('environment');
  const { finishSteps } = await source('startup-steps');
  const { streetLighting } = finishSteps(staticStreetSteps(e));
  const scenery = prepareDistricts(
    folder,
    e,
    roads,
    station.envelope,
    saveGeometry,
    streetLighting,
    station,
  );
  // Interior batches now share the shell's owner. Keep a single copy and a
  // closed exterior in the fallback skyline, including the overwater SkyWalk.
  for (const site of e.interiors.sites) site.group.removeFromParent();
  streetLighting.dispose();
  manifest.details = scenery.details;
  manifest.harbour = saveHarbour(
    folder,
    e.data,
    (await source('harbour')).createHarbour,
    project,
    saveGeometry,
  );
  const overview = saveOverview(
    folder,
    e,
    context,
    roads,
    readPositions,
    inset,
    scenery,
  );
  manifest.overview = splitOverview(folder, overview);
  const railway = (await source('railway')).createRailway(e);
  const { ArchitecturalDetails } = await source('architecture-details');
  const architecture = saveArchitecture(
    folder,
    ArchitecturalDetails.plan(e),
    scenery.details,
  );
  const { SkyTrainStationOwner, validateRuntimeStation } =
    await source('skytrain-stations');
  const { adaptSkyTrainStationFrame, validateSkyTrainRoutes } =
    await source('skytrain-ride-path');
  const stationId = 'main-street-science-world';
  const mainStreet = new SkyTrainStationOwner(
    adaptSkyTrainStationFrame(
      validateRuntimeStation(
        JSON.parse(
          fs.readFileSync(
            'public/models/skytrain-stations/' + stationId + '.json',
          ),
        ),
        stationId,
      ),
      validateSkyTrainRoutes(
        JSON.parse(fs.readFileSync('public/models/skytrain-routes.json')),
      ),
    ),
    (x, z) => e.elevation(x, z),
    'ultra',
    true,
  );
  saveRegions(
    folder,
    e,
    gardens,
    scenery,
    readPositions,
    railway,
    architecture,
    mainStreet,
  );
  mainStreet.dispose();
  railway.group.removeFromParent();
  lap('local map regions');
  manifest.launches = await saveLaunches(folder, e, source);
  manifest.land = saveGeometry(
    folder,
    'land',
    [{ name: 'land', geometry: before[0] }, e.libraryGroundCover].filter(
      Boolean,
    ),
  );

  const { NIGHT_STREET_FIELD_SIZE: size } = await source(
    'night-street-lighting',
  );
  const { DOWNTOWN_NIGHT_BOUNDS, createDowntownNightPolicy } = await source(
    'downtown-night-policy',
  );
  const { stanleyNightBounds, createStanleyNightPolicy } = await source(
    'stanley-night-lighting',
  );
  function raster({ minX, maxX, minZ, maxZ }, allowed) {
    const grid = new Uint8Array((size + 2) ** 2),
      dx = (maxX - minX) / size,
      dz = (maxZ - minZ) / size;
    for (let z = -1; z <= size; z++)
      for (let x = -1; x <= size; x++)
        grid[(z + 1) * (size + 2) + x + 1] = Number(
          allowed(minX + (x + 0.5) * dx, minZ + (z + 0.5) * dz),
        );
    return Buffer.from(grid.buffer);
  }
  const excluded = [
    ...e.parkPolys.map((p) => p.poly),
    ...polygons(
      e.data.context.features.filter((f) => f.properties.class === 'wood'),
    ),
    ...e.data.waterPolys,
  ];
  const downtown = raster(
    DOWNTOWN_NIGHT_BOUNDS,
    createDowntownNightPolicy(excluded, (x, z) => e.onLand(x, z)),
  );
  const park = raster(
    stanleyNightBounds(),
    createStanleyNightPolicy(
      e.parkPolys.filter((p) => p.name === 'Stanley Park').map((p) => p.poly),
      e.data.waterPolys,
      (x, z) => e.onLand(x, z),
    ),
  );
  const trees = e.detailedTrees.trees;
  const forest = new Float64Array(trees.length * 4);
  trees.forEach((t, i) =>
    forest.set([t.x, t.z, t.h * (t.conifer ? -1 : 1), t.seed], 4 * i),
  );
  manifest.trees = writePack(
    folder,
    'trees',
    {
      stats: e.data.stanleyTreeRoadClearance,
      count: trees.length,
      grid: park.length,
    },
    [Buffer.from(forest.buffer), downtown, park],
  );
  const cells = new Map();
  roads.forEach((mesh, i) => {
    const [x, z] = mesh.name.split(' ').at(-1).split(',').map(Number);
    const key = [Math.floor(x / 3), Math.floor(z / 3)].join(',');
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push({
      name: mesh.name,
      geometry: before[i + 3],
      userData: mesh.userData,
    });
  });
  manifest.roads = [];
  for (const [key, list] of cells) {
    const [x, z] = key.split(',').map((n) => (Number(n) + 0.5) * 1800);
    manifest.roads.push({
      x,
      z,
      ...saveGeometry(folder, 'roads-' + manifest.roads.length, list),
    });
  }
  console.log('Verified exact geometry round trips:', verified);
  manifest.order = roads.map((m) => m.name);
  assert.equal(new Set(manifest.order).size, manifest.order.length);
  assert.equal(
    new Set(gardens.map((lod) => lod.children[0].name)).size,
    gardens.length,
  );
  manifest.paving = e.data.pavementStats;
  fs.mkdirSync('public/data/startup', { recursive: true });
  for (const file of fs.readdirSync('public/data/startup'))
    if (/^[a-z0-9-]+-[a-f0-9]{16}\.bin$/.test(file))
      fs.unlinkSync('public/data/startup/' + file);
  for (const { file } of [
    manifest.overview,
    ...(manifest.overview.split?.tail ?? []),
    manifest.gardens,
    manifest.land,
    manifest.trees,
    manifest.corrections,
    ...manifest.roads,
    ...manifest.details.flatMap((d) => [d, ...(d.split?.tail ?? [])]),
    ...manifest.harbour,
    ...architecture.values(),
    ...manifest.details.map((district) => district.region),
    ...Object.values(manifest.launches),
  ])
    fs.copyFileSync(folder + '/' + file, 'public/data/startup/' + file);
  manifest.nearTextures = await bakeNearTextures('public/data/startup');
  manifest.fullTextures = await bakeFullTextures('public/data/startup');
  fs.writeFileSync('.cache/city-startup.json', JSON.stringify(manifest));
} finally {
  await vite.close();
}
