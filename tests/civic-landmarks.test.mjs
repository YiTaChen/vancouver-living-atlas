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
    structures: ['osm-structure-193'],
    count: 8,
    height: 86,
  },
  { id: 'sun-tower', structures: ['osm-structure-195'], count: 3, height: 82 },
  {
    id: 'hotel-europe',
    structures: ['osm-structure-23'],
    count: 4,
    height: 25,
  },
  {
    id: 'fairmont-hotel',
    structures: ['osm-structure-44'],
    count: 10,
    height: 111,
    projections: { minZ: -3.0 }, // entry canopy
  },
  {
    id: 'art-gallery',
    structures: ['osm-structure-215'],
    count: 6,
    height: 30.75,
    projections: { maxX: 8.9 }, // West Georgia public steps
    extraParts: [160438],
  },
  {
    id: 'holy-rosary',
    structures: ['osm-structure-527'],
    count: 2,
    height: 66,
    extraParts: [161020, 161019, 161575],
  },
  {
    id: 'butterfly',
    structures: ['osm-structure-537'],
    count: 1,
    height: 178.6,
  },
  { id: 'qube', structures: ['osm-structure-212'], count: 1, height: 70 },
  {
    id: 'sylvia-hotel',
    structures: ['osm-structure-361'],
    count: 2,
    height: 31,
    streetDatum: 6.9,
    projections: { minZ: -2.38 },
  },
  {
    id: 'hotel-georgia',
    structures: ['osm-structure-189'],
    count: 2,
    height: 52,
    streetDatum: 29.3,
    projections: { minX: -3.1, maxZ: 2.75 },
  },
  {
    id: 'dominion-building',
    structures: ['osm-structure-226'],
    count: 3,
    height: 48,
    streetDatum: 13.9,
  },
  {
    id: 'museum-of-vancouver',
    structures: ['osm-structure-435', 'osm-structure-434', 'osm-structure-433'],
    count: 5,
    height: 25.16,
    streetDatum: 8.5,
    extraParts: [150082],
    projections: { maxZ: 5.9 }, // graded public apron beyond the building walls
  },
  {
    id: 'pacific-central',
    structures: [],
    count: 0,
    height: 23.51,
    streetDatum: 4.8,
    projections: { minX: -5.2 },
    extraParts: [168256, 168258, 168107, 168255, 168106, 168257, 170427],
  },
];

test('replace only the surveyed landmark parts and retain adjoining buildings and station sheds', () => {
  assert.deepEqual(
    [...CIVIC_LANDMARK_STRUCTURES].sort(),
    expected.flatMap((s) => s.structures).sort(),
  );
  for (const { id, structures, count, extraParts = [] } of expected) {
    const parts = buildings.filter((f) =>
      structures.includes(f.properties.structureId),
    );
    assert.equal(parts.length, count, id);
    for (const partId of extraParts) {
      const feature = buildings.find((f) => f.properties.id === partId);
      assert.ok(
        feature && replacedBuilding(feature.properties),
        String(partId),
      );
    }
    assert.deepEqual(CIVIC_LANDMARK_SITES[id].structures, structures);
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
  for (const neighbor of [
    161865,
    160439,
    166989,
    168112,
    168262,
    'osm-structure-201-0',
  ]) {
    const f = buildings.find((feature) => feature.properties.id === neighbor);
    assert.ok(f && !replacedBuilding(f.properties));
  }
  assert.ok(
    buildings.some(
      (f) =>
        f.properties.buildingId === 145583 && !replacedBuilding(f.properties),
    ),
  );
  const annex = buildings.filter(
    (f) => f.properties.name === 'Europe Hotel Annex',
  );
  assert.equal(annex.length, 2);
  assert.ok(annex.every((f) => !replacedBuilding(f.properties)));
});

// Undo the placed model's rotation to compare both LODs with the independent
// footprint survey, including the library's office end and the hotel's narrow tip.
function surveyBounds(plan, structures, extraParts) {
  const { lon, lat, yaw } = plan.placement;
  const [originX, originZ] = project([lon, lat]);
  const result = new THREE.Box2();
  for (const feature of buildings.filter(
    (f) =>
      structures.includes(f.properties.structureId) ||
      extraParts.includes(f.properties.id) ||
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
  } else if (id === 'fairmont-hotel') {
    const canopy = hitDistance(group, [0, 4.3, -38], [0, 0, 1]);
    const arch = hitDistance(group, [0, 5.9, -38], [0, 0, 1]);
    assert.ok(arch > canopy + 2);
    assert.ok(hitDistance(group, [0, 115, 0], [0, -1, 0]) < 5);
  } else if (id === 'holy-rosary') {
    const tall = hitDistance(group, [3.75, 75, -19.09], [0, -1, 0]);
    const short = hitDistance(group, [-8.05, 75, -21.38], [0, -1, 0]);
    assert.ok(tall < 10 && short > 33 && short < 38);
  } else if (id === 'art-gallery') {
    assert.ok(
      hitDistance(group, [35, 9, 0], [-1, 0, 0]) >
        hitDistance(group, [35, 9, 2.38], [-1, 0, 0]) + 4,
    );
  } else if (id === 'butterfly') {
    // In the architect’s roof plan the taller pair is diagonally opposite.
    for (const [x, z, top] of [
      [-4.34, -12.83, 178.6],
      [9.8, 2.09, 175.5],
      [6.57, 12.74, 178.6],
      [-9.51, -3.17, 175.5],
    ]) {
      assert.ok(
        Math.abs(190 - hitDistance(group, [x, 190, z], [0, -1, 0]) - top) < 0.2,
      );
    }
  } else if (id === 'qube') {
    // A person can see across the plaza around the actual core; an upper
    // floor intersects that exact vertical line of sight.
    assert.equal(hitDistance(group, [12, 2, -45], [0, 0, 1]), Infinity);
    assert.ok(hitDistance(group, [12, 20, -45], [0, 0, 1]) < 30);
    assert.ok(hitDistance(group, [0, 2, -45], [0, 0, 1]) > 38);
  } else if (id === 'sylvia-hotel') {
    const canopy = (x) => hitDistance(group, [x, 8, -10.8], [0, -1, 0]);
    assert.ok(
      canopy(0.74) < 5 && canopy(4.8) > 6,
      'curved canopy over the Gilford Street door',
    );
  } else if (id === 'hotel-georgia') {
    const roof = (z) => hitDistance(group, [12, 60, z], [0, -1, 0]);
    assert.ok(
      roof(3) < 10 && roof(-15) > 55,
      'L-shaped historic wing leaves the courtyard open',
    );
  } else if (id === 'museum-of-vancouver') {
    const top = (radius) =>
      40 - hitDistance(group, [radius, 40, 0], [0, -1, 0]);
    assert.ok(
      top(0) > 24 && top(18) < 18 && top(18) > 14,
      'flared planetarium roof',
    );
  } else if (id === 'pacific-central') {
    const front = (y) => hitDistance(group, [-35, y, 0], [1, 0, 0]);
    assert.ok(
      front(12) - front(3.83) > 5,
      'recessed arch behind a projecting entrance canopy',
    );
  } else if (id === 'dominion-building') {
    const streetFace = (y) => hitDistance(group, [5.4, y, 50], [0, 0, -1]);
    assert.ok(
      streetFace(44.3) - streetFace(25) > 2.5,
      'receding mansard at the splayed corner',
    );
  } else if (id === 'central-library') {
    // From the northwest end see through the open top loggia to the book block.
    const opening = hitDistance(group, [-70, 34.8, -5], [1, 0, 0]);
    const cornice = hitDistance(group, [-70, 39.1, -5], [1, 0, 0]);
    assert.ok(Number.isFinite(opening) && Number.isFinite(cornice));
    assert.ok(opening - cornice > 10);
  }
}

for (const {
  id,
  structures,
  height,
  streetDatum,
  projections = {},
  extraParts = [],
} of expected) {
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
      const bounds = surveyBounds(plan, structures, extraParts);
      const parts = buildings.filter((f) =>
        structures.includes(f.properties.structureId),
      );
      const surveyDatum = Math.min(...parts.map((f) => f.properties.base));
      if (streetDatum !== undefined) {
        assert.equal(
          plan.placement.baseY,
          streetDatum,
          'exterior placement in the shipped city',
        );
      } else if (id === 'sun-tower') {
        // Height at the corner threshold in the shipped Walk surface, between
        // the higher Beatty sidewalk and Pender's lower apron.
        assert.equal(surveyDatum, 7.55);
        assert.ok(Math.abs(plan.placement.baseY - 11.17) < 0.15);
      } else if (id === 'qube') {
        // City volume base is 14.93; the exposed entry on the game's terrain meets 19.89.
        assert.equal(surveyDatum, 14.93);
        assert.equal(plan.placement.baseY, 19.89);
      } else if (
        id === 'butterfly' ||
        id === 'holy-rosary' ||
        id === 'art-gallery'
      ) {
        assert.ok(Math.abs(plan.placement.baseY - surveyDatum) < 1);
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
          if (id === 'qube') {
            assert.ok(Math.abs(bounds.getSize(new THREE.Vector2()).x - 11) < 1);
            assert.ok(Math.abs(box.max.x - 33.528 / 2) < 0.5);
            assert.ok(Math.abs(box.min.z + 33.528 / 2) < 0.5);
          } else
            for (const [actual, mapped] of [
              // Public entry canopies and stairs project beyond surveyed wall lines.
              [box.min.x, bounds.min.x + (projections.minX ?? 0)],
              [box.max.x, bounds.max.x + (projections.maxX ?? 0)],
              [box.min.z, bounds.min.y + (projections.minZ ?? 0)],
              [box.max.z, bounds.max.y + (projections.maxZ ?? 0)],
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

test('both gallery stair approaches follow their visible treads and exclude the walls and roof', async () => {
  const { createArtGallery, createGalleryApproachSurface } = await import(
    cityModule('assets/civic-art-gallery')
  );
  const { GroundSurfaceIndex, walkableGroundMeshes } = await import(
    cityModule('ground-surface')
  );
  const proxy = createGalleryApproachSurface();
  const building = createArtGallery(false);
  const index = new GroundSurfaceIndex(walkableGroundMeshes(proxy));
  try {
    assert.equal(proxy.visible, false);
    for (const [z, steps] of [
      [0, [29.9, 26, 24, 23, 22.2]],
      [3, [-29.0, -26, -24, -22, -21]],
    ]) {
      let last = -Infinity;
      for (const x of steps) {
        const floor = index.sample(x, z, 2);
        assert.ok(Number.isFinite(floor) && floor > last);
        assert.ok(
          Math.abs(
            hitDistance(building, [x, floor + 0.1, z], [0, -1, 0]) - 0.1,
          ) < 0.003,
        );
        last = floor;
      }
    }
    assert.equal(index.sample(0, 0, 2), undefined);
  } finally {
    disposeGroup(building);
    proxy.geometry.dispose();
    proxy.material.dispose();
  }
});
