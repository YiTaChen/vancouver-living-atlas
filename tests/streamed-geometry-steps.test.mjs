import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { cityModule } from './helpers/city-modules.mjs';
import { cityElevation } from './helpers/city-elevation.mjs';
import { routes, ridePath, station } from './helpers/skytrain-geometry.mjs';

const { GroundSurfaceIndex } = await import(cityModule('ground-surface'));
const { buildRoadGraph } = await import(cityModule('road-graph'));
const { roadDecorations, roadDecorationSteps } = await import(
  cityModule('road-decorations')
);
const { TravelOcclusion } = await import(cityModule('travel-occlusion'));
const { SkyTrainRidePath } = await import(cityModule('skytrain-ride-path'));
const { stationRailEnvelope } = await import(
  cityModule('skytrain-station-rail-envelope')
);
const { SkyTrainStationOwner } = await import(cityModule('skytrain-stations'));

function collect(steps) {
  let turns = 0;
  for (;;) {
    const result = steps.next();
    if (result.done) return { turns, value: result.value };
    turns++;
  }
}

const floor = (width, length, subdivisions = 1) =>
  new THREE.Mesh(
    new THREE.PlaneGeometry(width, length, subdivisions, subdivisions).rotateX(
      -Math.PI / 2,
    ),
  );

await test('the road grid yields within a large draw and preserves exact edge and height queries', () => {
  const mesh = floor(180, 180, 140);
  mesh.rotation.y = 0.21;
  const options = { cacheEdgeTolerances: true };
  const original = new GroundSurfaceIndex([mesh], [], options);
  const { turns, value: staged } = collect(
    GroundSurfaceIndex.createSteps([mesh], [], { ...options, cellMetres: 16 }),
  );
  assert(turns > 10);
  assert.equal(staged.edgeCacheBytes, original.edgeCacheBytes);
  for (const x of [-96, -64, 0, 16, 32, 64, 96]) {
    for (const z of [-80, 0, 48, 80]) {
      assert.equal(staged.sample(x, z, 0), original.sample(x, z, 0));
      assert.equal(
        staged.coversSegment([x - 6, z], [x + 6, z], 0),
        original.coversSegment([x - 6, z], [x + 6, z], 0),
      );
    }
  }
});

await test('narrow triangle tips retain the original edge tolerance across a 16 m bin', () => {
  for (const boundary of [16, 64]) {
    const mesh = new THREE.Mesh(
      new THREE.BufferGeometry().setAttribute(
        'position',
        new THREE.Float32BufferAttribute(
          [
            boundary + 0.02,
            1,
            0,
            boundary + 8,
            1,
            0.005,
            boundary + 8,
            1,
            -0.005,
          ],
          3,
        ),
      ),
    );
    const expected = new GroundSurfaceIndex([mesh]).sample(
      boundary - 0.1,
      0,
      1,
    );
    const dense = new GroundSurfaceIndex([mesh], [], {
      cellMetres: 16,
      cacheEdgeTolerances: true,
    });
    assert.equal(expected, boundary === 16 ? 1 : undefined);
    assert.equal(dense.sample(boundary - 0.1, 0, 1), expected);
  }
});

await test('replacing station floors preserves continuous seams but retires old height and collision geometry', () => {
  const street = floor(8, 8),
    hall = floor(8, 8);
  street.position.x = -4;
  hall.position.x = 4;
  const permanent = new GroundSurfaceIndex([street]);
  const before = permanent.withLocalFloors([hall]);
  const bounds = new THREE.Box3(
    new THREE.Vector3(-5, -1, -1),
    new THREE.Vector3(5, 1, 1),
  );
  assert(before.coversSegment([-4, 0], [4, 0], 0));
  assert.equal(before.trianglesInBounds(bounds).length, 4);
  hall.position.y = 2;
  const changed = before.withLocalFloors([hall]);
  assert.equal(changed.sample(4, 0, 0), 2);
  assert.equal(changed.trianglesInBounds(bounds).length, 2);
  const retired = changed.withLocalFloors([]);
  assert.equal(retired.sample(4, 0, 0), undefined);
  assert.equal(retired.coversSegment([-4, 0], [4, 0], 0), false);
  assert.equal(retired.sample(-4, 0, 0), permanent.sample(-4, 0, 0));
});

await test('road paint and lamps match synchronous geometry across multiple batches', () => {
  const graph = buildRoadGraph([
    {
      id: 'test',
      name: 'test',
      roadClass: 'Arterial',
      width: 18,
      points: [
        [0, -1800],
        [0, 1800],
      ],
      crossingEligible: true,
    },
  ]);
  const makeCity = () => {
    const roads = new THREE.Group(),
      mesh = floor(18, 3600);
    mesh.userData.asphaltSurface = true;
    roads.add(mesh);
    return {
      roads,
      data: { roadRelief: () => 0, waterPolys: [] },
      geometry(positions) {
        return new THREE.BufferGeometry().setAttribute(
          'position',
          new THREE.Float32BufferAttribute(positions, 3),
        );
      },
      elevation: () => 0,
      onLand: () => true,
      waterWorld: { solidAt: () => false },
    };
  };
  const live = makeCity(),
    bake = makeCity();
  const { turns, value } = collect(roadDecorationSteps(live, graph));
  assert(turns > 8);
  assert(value.length > 32);
  assert(live.data.streetGeometry.paintTriangles > 128);
  assert.deepEqual(value, roadDecorations(bake, graph));
  assert.deepEqual(live.data.streetGeometry, bake.data.streetGeometry);
  const drawn = (city) =>
    city.roads.children.map((m) => [
      m.name,
      m.geometry.getAttribute('position').array,
    ]);
  assert.deepEqual(drawn(live), drawn(bake));
});

await test('cancelled city occluder setup restores material hooks and removes listeners before a retry', () => {
  const root = new THREE.Group(),
    first = new THREE.Mesh(new THREE.BoxGeometry()),
    merged = floor(80, 80, 140);
  root.add(first, merged);
  const original = first.material.customProgramCacheKey();
  const steps = TravelOcclusion.createSteps([root]);
  assert.equal(steps.next().done, false);
  assert.notEqual(first.material.customProgramCacheKey(), original);
  assert.equal(merged.geometry.getAttribute('aTravelOccluderMin'), undefined);
  steps.return();
  assert.equal(first.material.customProgramCacheKey(), original);
  const late = new THREE.Mesh(new THREE.BoxGeometry());
  root.add(late);
  assert.equal(late.geometry.getAttribute('aTravelOccluderMin'), undefined);
  const { turns, value } = collect(TravelOcclusion.createSteps([root]));
  assert(turns > 4);
  assert.equal(value.snapshot().meshCount, 3);
  assert.equal(value.snapshot().pieceCount, 3);
  value.dispose();
});

await test('incremental SkyTrain clearance and station geometry are identical to their synchronous versions', () => {
  const segment = routes.segments.find(
    (s) => s.from === 'waterfront' && s.lineId === 'expo',
  );
  const original = ridePath(segment);
  const { turns, value } = collect(
    SkyTrainRidePath.createSteps(
      routes,
      segment.lineId,
      segment.from,
      segment.to,
      original.start,
      original.end,
      cityElevation,
      [segment.from, segment.to]
        .map((id) =>
          stationRailEnvelope(
            station(id),
            segment.lineId,
            segment.direction,
            cityElevation,
          ),
        )
        .filter(Boolean),
    ),
  );
  assert(turns > 10);
  assert.equal(value.length, original.length);
  assert.deepEqual(value.terrainProfile, original.terrainProfile);
  assert.deepEqual(value.sample(0.5), original.sample(0.5));

  const data = station('waterfront');
  const synced = new SkyTrainStationOwner(
    data,
    cityElevation,
    'balanced',
    true,
  );
  const staged = collect(
    SkyTrainStationOwner.createSteps(data, cityElevation, 'balanced'),
  );
  try {
    assert(staged.turns > 10);
    assert.deepEqual(staged.value.stats(), synced.stats());
    assert.deepEqual(staged.value.streetEntrances(), synced.streetEntrances());
    const meshes = (owner) =>
      owner.group.children.map((mesh) => [
        mesh.name,
        mesh.count,
        mesh.instanceMatrix?.array,
        mesh.geometry?.attributes.position?.array,
      ]);
    assert.deepEqual(meshes(staged.value), meshes(synced));
  } finally {
    staged.value.dispose();
    synced.dispose();
  }
});

await test('cancelling a partially built station releases its owner exactly once', (t) => {
  const release = t.mock.method(SkyTrainStationOwner.prototype, 'dispose');
  const build = SkyTrainStationOwner.createSteps(
    station('waterfront'),
    cityElevation,
    'balanced',
  );
  for (let i = 0; i < 8; i++) assert.equal(build.next().done, false);
  build.return();
  assert.equal(release.mock.callCount(), 1);
  const owner = release.mock.calls[0].this;
  assert.equal(owner.stats().disposed, true);
  assert.equal(owner.group.children.length, 0);
  assert.equal(owner.resources.size, 0);
});
