import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import * as T from 'three';
import { saveRegions } from '../tools/startup-regions.mjs';
import { cityModule } from './helpers/city-modules.mjs';
import { cityElevation } from './helpers/city-elevation.mjs';

const { RegionMeshes } = await import(cityModule('startup-region-mesh'));
const { SkyTrainWorldTravel } = await import(
  cityModule('skytrain-world-travel')
);
const { readPositions } = await import(cityModule('startup-vertices'));
const { SkyTrainStationOwner, validateRuntimeStation } = await import(
  cityModule('skytrain-stations')
);
const { adaptSkyTrainStationFrame, validateSkyTrainRoutes } = await import(
  cityModule('skytrain-ride-path')
);
const { createSkyTrainGuidewayUniforms } = await import(
  cityModule('skytrain-guideway-clearance')
);

// Compare every visible triangle in world space at regional packet precision.
function triangles(group) {
  group.updateWorldMatrix(true, true);
  const result = [];
  const v = new T.Vector3(),
    matrix = new T.Matrix4();
  group.traverseVisible((m) => {
    if (!m.isMesh) return;
    const {
      index,
      attributes: { position },
    } = m.geometry;
    for (let j = 0; j < (m.isInstancedMesh ? m.count : 1); j++) {
      if (m.isInstancedMesh) m.getMatrixAt(j, matrix);
      else matrix.identity();
      matrix.premultiply(m.matrixWorld);
      for (let i = 0; i < (index?.count ?? position.count); i += 3) {
        const tri = [];
        for (let k = i; k < i + 3; k++) {
          v.fromBufferAttribute(position, index?.getX(k) ?? k).applyMatrix4(
            matrix,
          );
          tri.push(...v.toArray().map((n) => Math.round(n * 64)));
        }
        result.push(tri.join(','));
      }
    }
  });
  return result.sort((a, b) => a.localeCompare(b));
}

await test('Main Street draws its route-aligned structure only with local streets and survives handoff once', (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'atlas-main-street-'));
  const id = 'main-street-science-world';
  const data = adaptSkyTrainStationFrame(
    validateRuntimeStation(
      JSON.parse(
        readFileSync('public/models/skytrain-stations/' + id + '.json'),
      ),
      id,
    ),
    validateSkyTrainRoutes(
      JSON.parse(readFileSync('public/models/skytrain-routes.json')),
    ),
  );
  const owner = new SkyTrainStationOwner(data, cityElevation, 'ultra', true);
  const city = {
    camera: new T.PerspectiveCamera(),
    scene: new T.Scene(),
    landmarks: new T.Group(),
    terrain: new T.Group(),
    detailedTrees: { trees: [] },
    siwashRock: { holder: new T.Group() },
    data: {
      buildingProfiles: new Map([
        ['osm-structure-303', { seed: 783 }],
        ['133436', { seed: 967 }],
      ]),
    },
    uniforms: {
      ...createSkyTrainGuidewayUniforms(),
      skyTrainReplacement: { value: new T.Vector4(-1, 0, 0, 0) },
      night: { value: 0 },
    },
    settings: { quality: 'ultra', trains: true },
  };
  const local = new RegionMeshes(city);
  t.after(() => {
    city.startupStation?.dispose();
    local.dispose();
    owner.dispose();
    rmSync(folder, { recursive: true });
  });
  const tile = { x: 1800, z: 1200 };
  const cells = { details: [tile], forests: new Map([['1800,1200', []]]) };
  saveRegions(
    folder,
    city,
    [],
    cells,
    readPositions,
    undefined,
    undefined,
    owner,
  );
  const compressed = readFileSync(join(folder, tile.region.file));
  assert(compressed.length < 32000);
  const packet = gunzipSync(compressed);
  const start = 4 + packet.readUInt32LE(0);
  const meta = JSON.parse(packet.toString('utf8', 4, start));
  const buffer = Uint8Array.from(packet.subarray(start)).buffer;
  assert.throws(
    () =>
      local.read(
        { ...meta, station: { ...meta.station, railY: NaN } },
        buffer,
        0,
      ),
    /Invalid Main Street/,
  );
  const { terrain, models } = local.read(meta, buffer, 0);
  const region = new T.Group(),
    preview = new T.Scene();
  region.position.set(tile.x, 0, tile.z);
  region.add(terrain, models);
  local.update(city.camera, false, [tile]);
  assert.equal(city.startupStation, undefined);
  preview.add(region);
  local.update(city.camera, false, []);
  assert.equal(city.startupStation, undefined);
  local.update(city.camera, false, [tile]);
  const station = city.startupStation;
  assert(station.visible);
  const mesh = station.children[0];
  const mark = 'atlas.startup-station-rendered';
  const draw = (material) =>
    mesh.onAfterRender(null, preview, city.camera, mesh.geometry, material);
  draw(null);
  assert.equal(performance.getEntriesByName(mark).length, 0);
  draw(mesh.material);
  draw(mesh.material);
  assert.equal(performance.getEntriesByName(mark).length, 1);
  assert.equal(city.uniforms.skyTrainReplacement.value.x, 783);
  assert.equal(city.uniforms.skyTrainGuidewayHeight.value.x, 967);
  const expected = triangles(owner.group);
  assert(expected.length > 2400);
  assert.deepEqual(triangles(preview), expected);
  city.settings.trains = false;
  local.update(city.camera, false, [tile]);
  assert.equal(station.visible, false);
  assert.equal(city.uniforms.skyTrainReplacement.value.x, -1);
  city.settings.trains = true;
  local.update(city.camera, false, [tile]);
  const released = [];
  for (const mesh of station.children)
    mesh.geometry.addEventListener('dispose', () => released.push(mesh));
  const count = station.children.length;
  city.scene.attach(station);
  local.release(terrain, models);
  assert.deepEqual(triangles(city.scene), expected);
  assert.equal(released.length, 0);
  station.setTrains(false);
  assert.equal(city.uniforms.skyTrainGuidewayHeight.value.x, -1);
  station.setTrains(true);
  const live = Object.assign(Object.create(SkyTrainWorldTravel.prototype), {
    city,
    stations: new Map(),
  });
  live.updateBuildingReplacement();
  assert.equal(city.startupStation, station);
  assert.equal(released.length, 0);
  live.stations.set(id, owner);
  city.scene.add(owner.group);
  live.updateBuildingReplacement();
  assert.equal(released.length, count);
  assert.equal(city.startupStation, undefined);
  assert.equal(city.uniforms.skyTrainReplacement.value.x, 783);
  assert.deepEqual(triangles(city.scene), expected);
});
