import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { cityModule } from './helpers/city-modules.mjs';
import { cityElevation } from './helpers/city-elevation.mjs';

const { project, inPolygon } = await import(cityModule('geo'));
const { lakeSurfaces } = await import(cityModule('water-world'));
const {
  finishBeaverLakeSurface,
  createBeaverLakePlants,
  BEAVER_LAKE_ARRIVAL,
  BEAVER_LODGE_FOOTPRINT,
} = await import(cityModule('beaver-lake-wetland'));
const { addSiwashLookout, inTrailLookoutClearing, SIWASH_LOOKOUT_PATH } =
  await import(cityModule('stanley-trail-lookouts'));
const { StanleyParkObstacleIndex } = await import(
  cityModule('stanley-park-obstacles')
);
const data = (name) =>
  JSON.parse(readFileSync('public/data/' + name + '.geojson'));
const lake = lakeSurfaces(data('context'), cityElevation).find(
  (x) => x.name === 'Beaver Lake',
);

test('Beaver Lake retains its mapped water and levels while the Ravine Trail opens onto the lodge and a low-cost marsh', () => {
  const water = new THREE.Mesh(
    new THREE.BufferGeometry(),
    new THREE.MeshStandardMaterial(),
  );
  const coords = lake.polygon[0].flatMap(([x, z]) => [x, lake.level, z]);
  water.geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(coords, 3),
  );
  finishBeaverLakeSurface(water, lake);
  const tex = water.material.map.image,
    uv = water.geometry.getAttribute('uv');
  assert.equal(tex.width, 256);
  assert.equal(tex.height, 256);
  assert.equal(tex.data.byteLength, 256 * 256 * 4);
  assert.equal(uv.count, coords.length / 3);
  assert.deepEqual(
    Array.from(water.geometry.getAttribute('position').array),
    Array.from(Float32Array.from(coords)),
  );
  for (const u of uv.array) assert.ok(u >= -0.00001 && u <= 1.00001);
  const wetland = createBeaverLakePlants(lake, data('paths'), cityElevation);
  const plantPos = wetland.levels[0].object.geometry.getAttribute('position');
  const triangles = wetland.levels[0].object.geometry.index.count / 3;
  assert.ok(
    triangles < 8000 && triangles > 500,
    `near triangles: ${triangles}`,
  );
  assert.ok(plantPos.count < triangles * 2.5);
  assert.equal(wetland.levels[1].object.children.length, 0);
  assert.ok(wetland.levels[1].distance <= 400);
  assert.equal(wetland.position.y, lake.level);
  assert.ok(BEAVER_LODGE_FOOTPRINT[0].every((p) => inPolygon(p, lake.polygon)));
  const traveller = project(BEAVER_LAKE_ARRIVAL);
  assert.ok(!inPolygon(traveller, lake.polygon));
  assert.ok(inTrailLookoutClearing(...traveller, 0));
  assert.ok(!inTrailLookoutClearing(traveller[0] + 50, traveller[1], 8));
});

test('Siwash apron joins the actual gravel floor and the front iron railing leaves the entrance and lower coast open', () => {
  const path = data('paths').features.find(
    (f) => f.properties.id === SIWASH_LOOKOUT_PATH,
  );
  const [x, z] = project(path.geometry.coordinates.at(-1));
  function geometry(vertices) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    g.computeVertexNormals();
    return g;
  }
  const terrain = new THREE.Group(),
    roads = new THREE.Group();
  const pathMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(30, 30).rotateX(-Math.PI / 2).translate(x, 18, z),
    new THREE.MeshBasicMaterial(),
  );
  const props = { terrain, roads, geometry, elevation: () => 16.2, data: {} };
  addSiwashLookout(props, pathMesh);
  const apron = roads.children[0];
  assert.ok(apron.userData.walkSurface);
  assert.ok(Math.abs(apron.position.y - 18) < 0.05);
  assert.equal(props.data.stanleyParkObstacles.length, 12);
  const index = new StanleyParkObstacleIndex(props.data.stanleyParkObstacles);
  assert.ok(!index.blocked(x, z, () => 18, 1.65));
  for (const barrier of props.data.stanleyParkObstacles) {
    const [a, b, c, d] = barrier.ring,
      centre = [(a[0] + c[0]) / 2, (b[1] + d[1]) / 2];
    assert.ok(index.blocked(...centre, () => 18, 1.65));
    assert.ok(!index.blocked(...centre, () => 3, 1.65));
  }
  // The stock DEM here may put the source ribbon well below the surface the
  // walker can select. Both the apron and the rail must follow the same layer.
  const buried = pathMesh.clone();
  buried.position.y = -5.6;
  buried.updateMatrixWorld();
  const lowerProps = {
    ...props,
    terrain: new THREE.Group(),
    roads: new THREE.Group(),
    data: {},
  };
  addSiwashLookout(lowerProps, buried);
  assert.ok(Math.abs(lowerProps.roads.children[0].position.y - 16.2) < 0.05);
  const land = pathMesh.clone();
  land.position.y = -0.9;
  land.userData.walkSurface = true;
  land.updateMatrixWorld();
  const layered = {
    ...props,
    terrain: new THREE.Group(),
    roads: new THREE.Group(),
    data: {},
  };
  layered.terrain.add(land);
  addSiwashLookout(layered, buried);
  assert.ok(Math.abs(layered.roads.children[0].position.y - 17.1) < 0.05);
  assert.ok(inTrailLookoutClearing(x, z, 1));
  assert.ok(!inTrailLookoutClearing(x + 90, z - 20, 4));
});
