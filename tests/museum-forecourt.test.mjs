import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { cityModule } from './helpers/city-modules.mjs';

const { StreetNavigation } = await import(cityModule('navigation'));
const { PublicInteriors } = await import(cityModule('interiors'));
const { project, rings } = await import(cityModule('geo'));
const { CIVIC_LANDMARK_SITES } = await import(
  cityModule('civic-landmark-sites')
);
const {
  MUSEUM_FORECOURT: layout,
  museumDeckLocalY,
  museumForecourtPickPositions,
} = await import(cityModule('museum-forecourt'));
const { createMuseumOfVancouver } = await import(
  cityModule('assets/civic-museum-of-vancouver')
);
const site = CIVIC_LANDMARK_SITES['museum-of-vancouver'];
const [ox, oz] = project([site.placement.lon, site.placement.lat]);
const survey = JSON.parse(
  readFileSync(new URL('../public/data/buildings.geojson', import.meta.url)),
)
  .features.filter(
    (f) =>
      site.structures.includes(f.properties.structureId) ||
      site.surveyParts.includes(f.properties.id),
  )
  .flatMap((f) => rings(f).map((p) => p.map((r) => r.map(project))));
const world = (r, a, side = 0) => [
  ox + r * Math.cos(a) - side * Math.sin(a),
  oz + r * Math.sin(a) + side * Math.cos(a),
];
function fixture() {
  const e = {
    settings: { buildings: true },
    elevation: () => 9.4,
    data: {},
    onLand: () => true,
  };
  e.interiors = Object.assign(Object.create(PublicInteriors.prototype), {
    e,
    sites: [],
    waterfrontAuthority: null,
  });
  const n = Object.assign(Object.create(StreetNavigation.prototype), {
    e,
    collisions: new Map(),
    mode: 'walk',
    surface: 'ground',
    position: new THREE.Vector3(),
    reachableDeck: () => undefined,
    groundSurface: { sample: () => 9.4 },
  });
  for (let x = Math.floor((ox - 60) / 80); x <= Math.floor((ox + 60) / 80); x++)
    for (
      let z = Math.floor((oz - 60) / 80);
      z <= Math.floor((oz + 60) / 80);
      z++
    )
      n.collisions.set(x + ',' + z, survey);
  return { e, n };
}

test('both footbridges admit a walk from the plaza to the actual closed glass doors and back', () => {
  const { e, n } = fixture();
  for (const path of layout.bridges) {
    const { angle, approachEnd } = path;
    const start = world(approachEnd + 0.7, angle);
    n.position.set(start[0], 9.4, start[1]);
    const go = (r) => {
      const [x, z] = world(r, angle);
      n.move(x - n.position.x, z - n.position.z);
      assert.ok(
        Math.hypot(n.position.x - x, n.position.z - z) < 1e-4,
        'blocked before radius ' + r,
      );
      if (r >= layout.deckInner && r < approachEnd)
        assert.ok(
          Math.abs(
            n.walkingHeight() -
              site.placement.baseY -
              museumDeckLocalY(r, path) -
              0.02,
          ) < 1e-5,
        );
    };
    for (const r of [approachEnd - 0.2, 28, 25.6, 20, 15, 13.6, 12.65]) go(r);
    const door = world(11.6, angle);
    n.move(door[0] - n.position.x, door[1] - n.position.z);
    assert.ok(
      Math.hypot(n.position.x - ox, n.position.z - oz) >
        layout.glassRadius + 0.29,
    );
    for (const r of [14.6, 20, 25.5, approachEnd - 0.2, approachEnd + 0.7])
      go(r);
    assert.equal(n.clearGround(...world(18, angle), 'drive'), false);
    assert.equal(
      n.clearGround(...world(18, angle, 1.23), 'walk'),
      false,
      'rail',
    );
  }
  for (const p of [world(20, 1.7), [ox - 3.7, oz + 19.93], world(11, 1.7)])
    assert.equal(n.clearGround(...p, 'walk'), false);
  const [x, z] = world(16, layout.bridges[0].angle);
  assert.equal(n.clearGround(x, z, 'walk'), true);
  e.settings.buildings = false;
  assert.equal(n.clearGround(x, z, 'walk'), false, 'ordinary survey footprint');
  assert.equal(e.interiors.height(x, z), undefined);
  assert.equal(e.interiors.clear(ox + 350, oz + 300, 'walk'), undefined);
});

test('map picking and shoe-height collision follow the top triangles of both visual LODs', () => {
  const { e } = fixture(),
    geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(museumForecourtPickPositions(), 3),
  );
  const proxy = new THREE.Mesh(geometry);
  proxy.updateMatrixWorld(true);
  const ray = new THREE.Raycaster();
  try {
    for (const detail of [false, true]) {
      const model = createMuseumOfVancouver(detail);
      model.position.set(ox, site.placement.baseY, oz);
      model.updateMatrixWorld(true);
      try {
        for (const path of layout.bridges)
          for (const r of [13.5, 15.5, 22, 25.9, path.approachEnd - 0.3]) {
            const [x, z] = world(r, path.angle);
            ray.set(
              new THREE.Vector3(x, site.placement.baseY + 2.7, z),
              new THREE.Vector3(0, -1, 0),
            );
            const surfaces = ray.intersectObject(model, true),
              drawn = surfaces[0],
              picked = ray.intersectObject(proxy)[0];
            assert.ok(drawn && picked, 'missing deck pick at ' + r);
            assert.ok(
              surfaces.some(
                (hit) => Math.abs(hit.point.y - picked.point.y) < 0.002,
              ),
              'ray intersects the actual deck slab',
            );
            // Near the outer paving joint the independently graded stone court
            // overlaps the last metre of the ramp by a few centimetres.
            const topTolerance = r > path.approachEnd - 1 ? 0.06 : 0.016;
            assert.ok(
              Math.abs(drawn.point.y - picked.point.y) < topTolerance,
              `LOD ${detail}, radius ${r}: ${drawn.point.y} vs ${picked.point.y}`,
            );
            assert.ok(
              Math.abs(e.interiors.height(x, z) - picked.point.y) < 0.001,
            );
          }
        const [x, z] = world(20, 1.56);
        ray.set(
          new THREE.Vector3(x, site.placement.baseY + 5, z),
          new THREE.Vector3(0, -1, 0),
        );
        assert.ok(ray.intersectObject(proxy).length);
        assert.equal(e.interiors.clear(x, z, 'walk'), false);
      } finally {
        model.traverse((o) => {
          o.geometry?.dispose();
          o.material?.dispose();
        });
      }
    }
  } finally {
    geometry.dispose();
    proxy.material.dispose();
  }
});
