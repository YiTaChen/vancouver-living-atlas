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

test('replace the 15 mapped parts of the three civic buildings and keep both Europe Hotel Annex parts', () => {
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
    (f) => f.properties.structureId === structure,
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
      assert.equal(
        Math.min(...parts.map((f) => f.properties.base)),
        plan.placement.baseY,
      );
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
