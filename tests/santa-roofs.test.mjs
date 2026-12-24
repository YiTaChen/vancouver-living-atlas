import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import * as T from 'three';
import { cityModule } from './helpers/city-modules.mjs';
import { cityElevation } from './helpers/city-elevation.mjs';

const { makeRoofMap, roofMapSteps } = await import(cityModule('santa-roofs'));
const { architectureWork, roofBoxFits } = await import(
  cityModule('architecture-plan')
);
const { planBuildingBodies } = await import(cityModule('building-bodies'));
const { GroundSurfaceIndex } = await import(cityModule('ground-surface'));
const { project, rings } = await import(cityModule('geo'));

function box(x, z, w, d, yaw = 0) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  return [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([i, j]) => [
    x + (i * w * c + j * d * s) * 0.5,
    z + (j * d * c - i * w * s) * 0.5,
  ]);
}
function roof(key, maxY, ...polygon) {
  const xs = polygon[0].map((q) => q[0]),
    zs = polygon[0].map((q) => q[1]);
  return {
    key,
    polygon,
    minY: 2,
    maxY,
    bounds: {
      minX: Math.min(...xs),
      minZ: Math.min(...zs),
      maxX: Math.max(...xs),
      maxZ: Math.max(...zs),
    },
  };
}
function host(...parts) {
  return {
    data: { rocketBuildingParts: parts, buildingRoofs: new Map() },
    settings: { buildings: true },
  };
}

void test('height queries cover the horizontal disc including corners and holes', () => {
  const e = host(
    roof('court', 40, box(-48, 48, 60, 60), box(-48, 48, 20, 20)),
    roof('infill', 14, box(-48, 48, 12, 12)),
    roof('tower', 123, box(100, 0, 16, 16, Math.PI / 4)),
    roof('thin', 88, box(75, 75, 0.2, 4, 0.29)),
  );
  const map = makeRoofMap(e);
  assert.equal(map.height(-48, 48, 0), 14);
  assert.equal(map.height(-48, 48, 9.99), 14);
  assert.equal(map.height(-48, 48, 10), 40);
  assert.equal(map.height(-48, 39, 1), 40);
  assert.equal(map.height(110, 10, 0), 0);
  assert.equal(map.height(110, 10, 6), 0);
  assert.equal(map.height(110, 10, 6.15), 123);
  assert.equal(map.height(75, 70, 3.2), 88);
  assert.equal(map.height(-1300, -1400, 50), 0);
  assert.equal(map.height(0, 0, 1e12), 123);
});

void test('a slit through the pad, a courtyard, a gable or an overhead obstruction vetoes landing', () => {
  const slab = box(0, 0, 16, 9);
  const clear = roof('clear', 18, slab);
  assert.equal(makeRoofMap(host(clear)).sites.length, 1);
  const notch = [
    [-8, -4.5],
    [-3, -4.5],
    [-3, -1],
    [-2.98, -1],
    [-2.98, -4.5],
    [8, -4.5],
    [8, 4.5],
    [-8, 4.5],
  ];
  for (const source of [
    host(roof('notch', 18, notch)),
    host(roof('well', 18, slab, box(2, 2, 0.1, 0.1))),
    host(clear, roof('wall', 48, box(-4, -1, 0.02, 0.6))),
    host(roof('osm-structure-215', 18, slab)),
    host(roof('narrow', 18, box(0, 0, 48, 7.1))),
  ])
    assert.equal(makeRoofMap(source).sites.length, 0);
  const pitched = host(clear);
  pitched.data.buildingRoofs.set(clear.key, { kind: 'representative-gable' });
  assert.equal(makeRoofMap(pitched).sites.length, 0);
  const landmark = host(clear);
  landmark.landmarkDetails = [
    { bounds: new T.Box3(new T.Vector3(1, 0, -1), new T.Vector3(3, 91, 1)) },
  ];
  const custom = makeRoofMap(landmark);
  assert.equal(custom.sites.length, 0);
  assert.equal(custom.height(2, 0, 0), 91);
  const bridge = host(clear);
  bridge.data.flightBridgeVolumes = [
    {
      min: [-4, -1, -180],
      max: [4, 1, 180],
      matrix: new T.Matrix4()
        .makeRotationY(Math.PI / 4)
        .setPosition(0, 39, 0)
        .toArray(),
    },
  ];
  const crossing = makeRoofMap(bridge);
  assert.equal(crossing.sites.length, 0);
  assert.equal(crossing.height(52, 52, 0.2), 40);
  assert.equal(crossing.height(52, -52, 0.2), 0);
});

void test('oriented pads retain their full span and the same choice independent of feature order', () => {
  const polygon = box(-37, 122, 19, 10, 0.687);
  const e = host(
    roof('angle', 22, polygon),
    roof('second', 73, box(86, -53, 24, 12, -1.02)),
  );
  const before = makeRoofMap(e);
  const after = makeRoofMap(host(...e.data.rocketBuildingParts.toReversed()));
  assert.deepEqual(before.sites, after.sites);
  assert.equal(before.sites.length, 2);
  const first = before.sites[0];
  assert.ok(Math.abs(Math.sin(first.yaw - 0.687)) < 1e-6);
  assert.ok(roofBoxFits([polygon], first.x, first.z, 13.2, 6.6, first.yaw));
  assert.equal(before.intact({ ...first, yaw: first.yaw + Math.PI }), true);
  assert.equal(before.intact({ ...first, x: first.x + 6 }), false);
  e.settings.buildings = false;
  assert.equal(before.intact(first), false);
});

void test('surveyed Gastown, Robson and downtown visits sit on real cap triangles and miss streamed roof plant', () => {
  // Include every part of a nearby structure, including those whose first
  // part outside the test area establishes the shared foundation.
  const anchors = [
    [1515, 166],
    [-86, -159.5],
    [578, 309],
  ];
  const features = JSON.parse(
    readFileSync('public/data/buildings.geojson', 'utf8'),
  ).features;
  const id = (f) =>
    String(
      f.properties.structureId ?? f.properties.buildingId ?? f.properties.id,
    );
  const selected = new Set();
  for (const f of features) {
    for (const poly of rings(f)) {
      const [x, z] = project(poly[0][0]);
      if (anchors.some(([a, b]) => Math.hypot(x - a, z - b) < 170))
        selected.add(id(f));
    }
  }
  const e = host();
  e.elevation = cityElevation;
  e.data.buildings = { features: features.filter((f) => selected.has(id(f))) };
  e.data.roadRelief = cityElevation;
  const plan = planBuildingBodies(e);
  const position = new T.BufferAttribute(plan.attributes.position.array, 3);
  const mesh = new T.Mesh(
    new T.BufferGeometry().setAttribute('position', position),
  );
  Object.assign(e.data, {
    rocketBuildingParts: plan.rocketParts,
    rocketBuildingMesh: mesh,
    buildingFoundations: plan.foundations,
    buildingProfiles: plan.profiles,
    buildingRoofs: plan.buildingRoofs,
  });
  const heights = new GroundSurfaceIndex([mesh]);
  const pending = roofMapSteps(e);
  let step = pending.next();
  while (!step.done) step = pending.next();
  const map = step.value;
  for (const [x, z] of anchors)
    assert.ok(
      map.sites.some((s) => Math.hypot(s.x - x, s.z - z) < 100),
      'local landing near ' + x + ', ' + z,
    );
  assert.ok(
    map.sites.some((p) => p.y - cityElevation(p.x, p.z) > 48),
    'tower',
  );
  assert.ok(
    map.sites.some((p) => p.y - cityElevation(p.x, p.z) < 24),
    'lower building',
  );
  let checked = 0;
  for (const site of map.sites) {
    const { x, y, z, yaw } = site,
      c = Math.cos(yaw),
      s = Math.sin(yaw);
    assert.ok(map.intact(site));
    assert.equal(map.height(x, z, 8.4), y);
    const owner = plan.rocketParts.find(
      (p) => p.maxY === y && roofBoxFits(p.polygon, x, z, 13.2, 6.6, yaw),
    );
    assert.ok(owner);
    assert.ok(!plan.buildingRoofs.has(owner.key));
    for (const u of [-6.6, 0, 6.6])
      for (const v of [-3.3, 0, 3.3]) {
        // The baked triangle sampler only looks within 4 m of its anchor.
        const hit = heights.sample(x + c * u + s * v, z - s * u + c * v, y);
        assert.ok(
          Math.abs(hit - y) < 0.003,
          'runner or parcel is not on the baked roof',
        );
      }
    const ground = plan.foundations.get(owner.key);
    for (const piece of architectureWork(
      [
        {
          key: owner.key,
          polygon: owner.polygon,
          profile: plan.profiles.get(owner.key),
          ground,
          minHeight: owner.minY - ground,
          height: y - ground,
          roof: true,
          roofExclusions: plan.rocketParts
            .filter((p) => p.key === owner.key && p.maxY > y + 0.05)
            .map((p) => p.polygon),
        },
      ],
      'roof',
    )) {
      if (!piece?.roofUnit) continue;
      checked++;
      const dx = piece.x - x,
        dz = piece.z - z;
      const u = Math.max(0, Math.abs(dx * c - dz * s) - 12),
        v = Math.max(0, Math.abs(dx * s + dz * c) - 3.3);
      assert.ok(Math.hypot(u, v) > Math.hypot(piece.width, piece.depth) / 2);
    }
    const top = owner.start + 1,
      oldY = position.getY(top);
    position.setY(top, oldY - 2);
    position.needsUpdate = true;
    assert.equal(map.intact(site), false);
    position.setY(top, oldY);
    position.needsUpdate = true;
    assert.equal(map.intact(site), true);
  }
  assert.ok(checked > 0);
  e.data.rocketBuildingMesh = undefined;
  assert.equal(map.intact(map.sites[0]), false);
  mesh.geometry.dispose();
  mesh.material.dispose();
});
