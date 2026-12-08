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

const { CIVIC_LANDMARK_SITES } = await import(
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
const site = CIVIC_LANDMARK_SITES['central-library'];
const plan = {
  schema: 1,
  kind: 'central-library',
  sourceRevision: 'test-library-site',
  placement: site.placement,
};
const buildings = JSON.parse(
  readFileSync(new URL('../public/data/buildings.geojson', import.meta.url)),
).features;
const towerAndLibrary = buildings.filter(
  (f) => f.properties.structureId === 'osm-structure-193',
);
const retail = buildings.filter((f) => f.properties.buildingId === 144133);

test('the library exterior replaces its surveyed building and four retail parts', () => {
  assert.equal(site.structure, 'osm-structure-193');
  assert.equal(towerAndLibrary.length, 8);
  assert.deepEqual(
    retail.map((f) => f.properties.id).sort(),
    [157726, 161758, 161759, 161760],
  );
  assert.ok(
    [...towerAndLibrary, ...retail].every((f) =>
      replacedBuilding(f.properties),
    ),
  );
  assert.equal(
    replacedBuilding({ ...retail[0].properties, id: 999999 }),
    false,
  );
  assert.equal(
    Math.min(...towerAndLibrary.map((f) => f.properties.base)),
    site.placement.baseY,
  );
});

function surveyedBounds() {
  const { lon, lat, yaw } = site.placement;
  const [x0, z0] = project([lon, lat]);
  const bounds = new THREE.Box2();
  for (const feature of [...towerAndLibrary, ...retail]) {
    for (const [outer] of rings(feature)) {
      for (const coord of outer) {
        const [x, z] = project(coord);
        const dx = x - x0,
          dz = z - z0;
        bounds.expandByPoint(
          new THREE.Vector2(
            Math.cos(yaw) * dx - Math.sin(yaw) * dz,
            Math.sin(yaw) * dx + Math.cos(yaw) * dz,
          ),
        );
      }
    }
  }
  return bounds;
}

test('both library exterior LODs survive worker transport and preserve the open loggia and survey envelope', async () => {
  const bounds = surveyedBounds();
  let mediumTriangles = 0;
  for (const detailed of [false, true]) {
    const group = createWorkerLandmark(detailed, plan);
    const checksum = geometryDigest(group);
    const { packet, transfer } = packLandmark(THREE, group);
    const decoded = unpackLandmark(
      THREE,
      structuredClone(packet, { transfer }),
    );
    try {
      assert.equal(geometryDigest(decoded), checksum);
      assertPlacement(decoded, plan.placement);
      const box = assertFiniteGroup(decoded);
      for (const [actual, surveyed] of [
        [box.min.x, bounds.min.x],
        [box.max.x, bounds.max.x],
        [box.min.z, bounds.min.y],
        [box.max.z, bounds.max.y],
      ]) {
        assert.ok(Math.abs(actual - surveyed) < 1.8);
      }
      assert.ok(Math.abs(box.max.y - 86) < 1);
      const meshes = [];
      decoded.traverse((obj) => {
        if (obj.isMesh) meshes.push(obj);
      });
      assert.equal(meshes.length, 1);
      const { material, geometry } = meshes[0];
      assert.equal(material.vertexColors, true);
      assert.ok(
        !Array.isArray(material) &&
          Object.values(material).every((v) => !v?.isTexture),
      );
      const triangles =
        (geometry.index?.count ?? geometry.getAttribute('position').count) / 3;
      if (detailed) assert.ok(triangles > mediumTriangles && triangles < 15000);
      else {
        assert.ok(triangles > 0 && triangles < 10500);
        mediumTriangles = triangles;
      }
      const fromWest = (height) =>
        new THREE.Raycaster(
          new THREE.Vector3(-70, height, -5),
          new THREE.Vector3(1, 0, 0),
        ).intersectObject(decoded, true)[0]?.distance;
      assert.ok(fromWest(34.8) - fromWest(39.1) > 10);
    } finally {
      disposeGroup(decoded);
      disposeGroup(group);
    }
  }
  await assertLOD(LandmarkDetail, createWorkerLandmark, plan);
});

test('the library requests street detail within 440 metres and keeps the exterior through the hysteresis band', () => {
  assert.equal(site.detailDistance, 440);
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
        assert.equal(kind, 'central-library');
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
    site.detailDistance,
  );
  try {
    const move = (distance) => {
      lod.bounds.getCenter(engine.camera.position);
      engine.camera.position.x = lod.bounds.max.x + distance;
      lod.update();
    };
    move(441);
    assert.equal(requests, 0);
    move(439);
    assert.equal(requests, 1);
    move(475);
    assert.equal(cancels, 0);
    move(498);
    assert.equal(cancels, 1);
    engine.settings.quality = 'balanced';
    move(0);
    assert.equal(requests, 1);
  } finally {
    lod.disposePending();
    disposeGroup(lod.holder);
  }
});
