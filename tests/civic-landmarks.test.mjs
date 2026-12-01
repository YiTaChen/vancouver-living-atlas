import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { cityModule } from './helpers/city-modules.mjs';
import {
  assertFiniteGroup,
  assertLOD,
  assertPlacement,
  disposeGroup,
  geometryDigest,
} from './helpers/landmark-test-utils.mjs';

const { CIVIC_LANDMARK_SITES, CIVIC_LANDMARK_STRUCTURES } = await import(
  cityModule('civic-landmark-sites')
);
const { replacedBuilding } = await import(cityModule('replaced-buildings'));
const { createWorkerLandmark } = await import(
  cityModule('landmark-worker-factories')
);
const { packLandmark, unpackLandmark } = await import(
  cityModule('landmark-geometry-packet.js')
);
const { LandmarkDetail } = await import(cityModule('landmark-detail'));
const { project, rings } = await import(cityModule('geo'));

const buildings = JSON.parse(
  readFileSync(
    new URL('../public/data/buildings.geojson', import.meta.url),
    'utf8',
  ),
).features;
const libraryRetailIds = [157726, 161758, 161759, 161760];
const expected = [
  {
    id: 'central-library',
    structure: 'osm-structure-193',
    count: 8,
    height: 86,
  },
  { id: 'sun-tower', structure: 'osm-structure-195', count: 3, height: 82 },
  { id: 'hotel-europe', structure: 'osm-structure-23', count: 4, height: 25 },
];

test('replace the 19 mapped parts of the three sites and keep both Europe Hotel Annex parts', () => {
  assert.deepEqual(
    [...CIVIC_LANDMARK_STRUCTURES].sort(),
    expected.map((s) => s.structure).sort(),
  );
  for (const { id, structure, count } of expected) {
    const parts = buildings.filter(
      (f) => f.properties.structureId === structure,
    );
    assert.equal(parts.length, count, id);
    assert.equal(CIVIC_LANDMARK_SITES[id].structure, structure);
    assert.ok(
      parts.every((f) => replacedBuilding(f.properties)),
      id,
    );
  }
  const retail = buildings.filter((f) => f.properties.buildingId === 144133);
  assert.deepEqual(retail.map((f) => f.properties.id).sort(), libraryRetailIds);
  assert.ok(retail.every((f) => replacedBuilding(f.properties)));
  assert.equal(
    replacedBuilding({ ...retail[0].properties, id: 999999 }),
    false,
  );
  const annex = buildings.filter(
    (f) => f.properties.name === 'Europe Hotel Annex',
  );
  assert.equal(annex.length, 2);
  assert.ok(annex.every((f) => !replacedBuilding(f.properties)));
});

// Undo the placed model's rotation to compare both LODs with the independent
// footprint survey, including the library's office end and the hotel's narrow tip.
function surveyBounds(plan, structure) {
  const { lon, lat, yaw } = plan.placement;
  const [originX, originZ] = project([lon, lat]);
  const result = new THREE.Box2();
  for (const feature of buildings.filter(
    (f) =>
      f.properties.structureId === structure ||
      (plan.kind === 'central-library' &&
        libraryRetailIds.includes(f.properties.id)),
  )) {
    for (const [outer] of rings(feature)) {
      for (const coord of outer) {
        const [x, z] = project(coord);
        const dx = x - originX,
          dz = z - originZ;
        result.expandByPoint(
          new THREE.Vector2(
            Math.cos(yaw) * dx - Math.sin(yaw) * dz,
            Math.sin(yaw) * dx + Math.cos(yaw) * dz,
          ),
        );
      }
    }
  }
  return result;
}

function hitDistance(group, origin, direction) {
  return (
    new THREE.Raycaster(
      new THREE.Vector3(...origin),
      new THREE.Vector3(...direction),
    ).intersectObject(group, true)[0]?.distance ?? Infinity
  );
}
function checkSilhouette(id, group) {
  if (id === 'sun-tower') {
    // See through the lantern at head height; its near pillar must remain solid.
    assert.equal(hitDistance(group, [0, 78.5, -40], [0, 0, 1]), Infinity);
    assert.ok(hitDistance(group, [1.9, 78.5, -40], [0, 0, 1]) < 40);
    // Three metres back from each facade, the glazed opening must be visible
    // near the sill and at eye height, including the low apron on Pender.
    const entryY = CIVIC_LANDMARK_SITES[id].placement.baseY;
    for (const [x, z, inwardX, inwardZ, pavementY] of [
      [-21.07556, 5.95463, 0.71917, 0.69483, 11.95], // Beatty storefront
      [-3.31695, -11.19311, 0.25018, 0.9682, 11.17], // Corner entrance
      [17.19521, -6.39715, -0.2877, 0.95772, 8.72], // Pender storefront
    ]) {
      for (const h of [0.85, 1.6]) {
        const depth = hitDistance(
          group,
          [x, pavementY + h - entryY, z],
          [inwardX, 0, inwardZ],
        );
        assert.ok(
          depth > 2.78 && depth < 2.88,
          `Surface-height probe hits the opening at ${depth} m`,
        );
      }
    }
  } else if (id === 'hotel-europe') {
    // At the third floor, the Maple Tree Square tip is substantially narrower
    // than the Water Street end. A bounding-box extrusion must fail.
    const thickness = (x) =>
      100 -
      hitDistance(group, [x, 12, -50], [0, 0, 1]) -
      hitDistance(group, [x, 12, 50], [0, 0, -1]);
    assert.ok(thickness(-18) > 2 && thickness(-18) < 6);
    assert.ok(thickness(18) > 12);
  } else {
    // From the northwest end see through the open top loggia to the book block.
    const opening = hitDistance(group, [-70, 34.8, -5], [1, 0, 0]);
    const cornice = hitDistance(group, [-70, 39.1, -5], [1, 0, 0]);
    assert.ok(Number.isFinite(opening) && Number.isFinite(cornice));
    assert.ok(opening - cornice > 10);
  }
}

for (const { id, structure, height } of expected) {
  test(
    id +
      ' survives worker transport with one untextured draw and keeps its surveyed silhouette in both LODs',
    async () => {
      const plan = {
        schema: 1,
        kind: id,
        placement: CIVIC_LANDMARK_SITES[id].placement,
        sourceRevision: 'test-civic-site',
      };
      const bounds = surveyBounds(plan, structure);
      const parts = buildings.filter(
        (f) => f.properties.structureId === structure,
      );
      const surveyDatum = Math.min(...parts.map((f) => f.properties.base));
      if (id === 'sun-tower') {
        // Height at the corner threshold in the shipped Walk surface, between
        // the higher Beatty sidewalk and Pender's lower apron.
        assert.equal(surveyDatum, 7.55);
        assert.ok(Math.abs(plan.placement.baseY - 11.17) < 0.15);
      } else assert.equal(plan.placement.baseY, surveyDatum);
      let mediumTriangles = 0;
      for (const detailed of [false, true]) {
        const built = createWorkerLandmark(detailed, plan);
        const checksum = geometryDigest(built);
        const { packet, transfer } = packLandmark(THREE, built);
        const decoded = unpackLandmark(
          THREE,
          structuredClone(packet, { transfer }),
        );
        try {
          assert.equal(geometryDigest(decoded), checksum);
          assertPlacement(decoded, plan.placement);
          const box = assertFiniteGroup(decoded);
          for (const [actual, mapped] of [
            [box.min.x, bounds.min.x],
            [box.max.x, bounds.max.x],
            [box.min.z, bounds.min.y],
            [box.max.z, bounds.max.y],
          ]) {
            assert.ok(
              Math.abs(actual - mapped) < 1.8,
              `${id} footprint: ${actual} vs ${mapped}`,
            );
          }
          assert.ok(Math.abs(box.max.y - height) < 1, `${id} roof height`);
          const meshes = [];
          decoded.traverse((obj) => {
            if (obj.isMesh) meshes.push(obj);
          });
          assert.equal(meshes.length, 1);
          const mesh = meshes[0];
          assert.equal(mesh.material.vertexColors, true);
          assert.ok(!Array.isArray(mesh.material));
          assert.ok(Object.values(mesh.material).every((v) => !v?.isTexture));
          const triangles =
            (mesh.geometry.index?.count ??
              mesh.geometry.getAttribute('position').count) / 3;
          if (detailed)
            assert.ok(triangles > mediumTriangles && triangles < 15000);
          else {
            assert.ok(triangles > 0 && triangles < 10500);
            mediumTriangles = triangles;
          }
          checkSilhouette(id, decoded);
        } finally {
          disposeGroup(decoded);
          disposeGroup(built);
        }
      }
      await assertLOD(LandmarkDetail, createWorkerLandmark, plan);
    },
  );
}

test('Ultra requests civic detail inside each street-scale range and retains it across the hysteresis band', () => {
  for (const [id, site] of Object.entries(CIVIC_LANDMARK_SITES)) {
    const plan = {
      schema: 1,
      kind: id,
      placement: site.placement,
      sourceRevision: 'test-civic-distance',
    };
    const range = site.detailDistance;
    // Well inside the global Ultra range while outside each landmark's own cap.
    assert.ok(range > 0 && range < 500, id);
    let requests = 0,
      cancels = 0;
    const engine = {
      landmarks: new THREE.Group(),
      camera: new THREE.PerspectiveCamera(),
      uniforms: { night: { value: 0 } },
      data: {},
      renderer: { shadowMap: {} },
      settings: { quality: 'ultra', buildings: true },
      landmarkWorker: {
        request(kind, captured) {
          assert.equal(kind, id);
          assert.deepEqual(captured, plan);
          requests++;
          return {
            promise: new Promise(() => {}),
            cancel() {
              cancels++;
            },
          };
        },
      },
    };
    const lod = new LandmarkDetail(
      engine,
      (detail) => createWorkerLandmark(detail, plan),
      plan,
      range,
    );
    try {
      const move = (distance) => {
        lod.bounds.getCenter(engine.camera.position);
        engine.camera.position.x = lod.bounds.max.x + distance;
        lod.update();
      };
      move(range + 1);
      assert.equal(requests, 0, id);
      move(range - 1);
      assert.equal(requests, 1, id);
      move(range * 1.08);
      assert.equal(cancels, 0, id);
      move(range * 1.13);
      assert.equal(cancels, 1, id);
      move(range * 1.03);
      assert.equal(requests, 1, id);
      engine.settings.quality = 'balanced';
      move(0);
      assert.equal(requests, 1, id);
    } finally {
      lod.disposePending();
      disposeGroup(lod.holder);
    }
  }
});
