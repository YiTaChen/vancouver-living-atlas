import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { cityModule } from './helpers/city-modules.mjs';

const { RocketEffects } = await import(cityModule('rocket-effects'));
const { createRocket } = await import(cityModule('rocket-state'));
const { scaffoldSite } = await import(cityModule('rocket-repair-crews'));

const bounds = { minX: -6, maxX: 6, minZ: 3, maxZ: 11 };
const ring = [
  [-6, 3],
  [6, 3],
  [6, 11],
  [-6, 11],
];
const matrix = (mesh, index = 0) => {
  const m = new THREE.Matrix4();
  mesh.getMatrixAt(index, m);
  return m;
};
function district(ignition = true) {
  const scene = new THREE.Scene(),
    camera = new THREE.PerspectiveCamera(),
    geometry = new THREE.BoxGeometry(12, 9, 8)
      .toNonIndexed()
      .translate(0, 4.5, 7),
    n = geometry.attributes.position.count;
  geometry.setAttribute(
    'color',
    new THREE.Float32BufferAttribute(Array(n * 3).fill(0.8), 3),
  );
  const body = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({ vertexColors: true }),
  );
  const part = {
    key: 'shop',
    polygon: [ring],
    bounds,
    center: [0, 7],
    minY: 0,
    maxY: 9,
    start: 0,
    count: n,
  };
  scene.add(body);
  const group = new THREE.Group(),
    trees = new THREE.InstancedMesh(
      new THREE.ConeGeometry(2, 12),
      new THREE.MeshStandardMaterial(),
      2,
    ),
    traffic = new THREE.InstancedMesh(
      new THREE.BoxGeometry(),
      new THREE.MeshStandardMaterial(),
      1,
    );
  scene.add(group, traffic);
  group.add(trees);
  trees.setMatrixAt(0, new THREE.Matrix4().makeTranslation(3, 6, -3));
  trees.setMatrixAt(1, new THREE.Matrix4().makeTranslation(500, 6, -3));
  traffic.setMatrixAt(0, new THREE.Matrix4().makeTranslation(4, 1, 1));
  const engine = {
    camera,
    scene,
    data: { rocketBuildingMesh: body, rocketBuildingParts: [part] },
    settings: { quality: 'balanced' },
    renderer: { shadowMap: {} },
    container: { clientHeight: 550 },
    traffic: { vehicleAssets: { group: traffic } },
    detailedTrees: {
      group,
      trees: [
        {
          x: 3,
          y: 0,
          z: -3,
          h: 12,
          slots: [{ mesh: trees, index: 0, matrix: matrix(trees) }],
        },
      ],
    },
  };
  const state = createRocket('large', 0, 0, 0);
  const fx = new RocketEffects(engine, state);
  const source = geometry.clone(),
    material = body.material;
  if (ignition) {
    state.phase = 'ignition';
    state.throttle = 1;
    for (let i = 0; i < 60; i++) fx.update(0.1, state);
    fx.beforeRender();
    fx.afterRender();
  }
  return {
    engine,
    scene,
    camera,
    body,
    material,
    source,
    geometry,
    trees,
    traffic,
    state,
    fx,
  };
}
function restored({ fx, geometry, body, material, source }) {
  assert.equal(fx.repairing, false);
  assert.equal(fx.repairFocus, null);
  assert.equal(fx.repairView, null);
  assert.equal(fx.damaged + fx.burning + fx.debris, 0);
  assert.equal(body.material, material);
  assert.equal(body.geometry, geometry);
  for (const attr of ['position', 'color'])
    assert.deepEqual(
      geometry.attributes[attr].array,
      source.attributes[attr].array,
    );
  assert.equal(
    fx.group.getObjectByName('Municipal rebuilding and replanting crews'),
    undefined,
  );
}

test('repairs follow a real blast, relinquish traffic and grow the original tree in both LODs', () => {
  const d = district(),
    { scene, camera, fx, trees, geometry, traffic } = d;
  const healthy = matrix(trees),
    unaffected = matrix(trees, 1);
  const height = () =>
    Math.max(
      ...Array.from(geometry.attributes.position.array).filter(
        (_, i) => i % 3 === 1,
      ),
    );
  const collapsed = height();
  assert.ok(collapsed < 2);
  assert.ok(fx.burning > 0);
  fx.beforeRender();
  assert.equal(matrix(trees).determinant(), 0);
  assert.equal(fx.beginRepairs(), true);
  assert.equal(fx.beginRepairs(), true);
  assert.equal(fx.burning, 0);
  assert.deepEqual(matrix(trees), healthy);
  const crew = scene.getObjectByName(
    'Municipal rebuilding and replanting crews',
  );
  assert.equal(crew.children.length, 5);
  assert.ok(fx.repairFocus.distanceTo(new THREE.Vector3(0, 2.8, 1.9)) < 0.01);
  assert.ok(fx.repairView.z < 0);
  const freshActor = new THREE.Matrix4().makeTranslation(1, 1, 1);
  traffic.setMatrixAt(0, freshActor);
  const near = new THREE.InstancedMesh(trees.geometry, trees.material, 1);
  trees.parent.add(near);
  near.setMatrixAt(0, healthy);
  fx.update(12, null);
  fx.beforeRender();
  const sapling = matrix(trees),
    rebuilt = height();
  assert.ok(sapling.determinant() > 0 && sapling.determinant() < 0.5);
  assert.equal(sapling.elements[12], 3);
  assert.deepEqual(matrix(near), sapling);
  assert.deepEqual(matrix(trees, 1), unaffected);
  assert.deepEqual(matrix(traffic), freshActor);
  assert.ok(rebuilt > collapsed && rebuilt < 9);
  assert.ok(
    crew.children.every((m) => m.count > 0 && m.count < m.instanceMatrix.count),
  );
  const arms = crew.children[1].instanceMatrix.array.slice();
  fx.afterRender();
  assert.deepEqual(matrix(trees), healthy);
  assert.deepEqual(matrix(near), healthy);
  const recycled = new THREE.Matrix4().makeTranslation(200, 6, 10);
  near.setMatrixAt(0, recycled);
  fx.update(1, null);
  fx.beforeRender();
  assert.deepEqual(matrix(near), recycled);
  assert.notDeepEqual(crew.children[1].instanceMatrix.array, arms);
  fx.afterRender();
  camera.position.set(2500, 400, 300);
  fx.update(4, null);
  fx.beforeRender();
  assert.ok(crew.children.every((m) => !m.count && !m.visible));
  assert.ok(height() > rebuilt);
  fx.afterRender();
  fx.update(25, null);
  restored(d);
  assert.deepEqual(matrix(trees), healthy);
  assert.deepEqual(matrix(traffic), freshActor);
  fx.dispose();
});

test('no work after a clean mission; an interrupted rebuild retires all crew buffers and mesh overrides', () => {
  const clean = district(false);
  assert.equal(clean.fx.beginRepairs(), false);
  clean.fx.update(0.1, null);
  restored(clean);
  clean.fx.dispose();
  for (const action of ['dispose', 'reset']) {
    const d = district(),
      { fx, trees } = d;
    const healthy = matrix(trees);
    fx.beginRepairs();
    fx.update(7, null);
    fx.beforeRender();
    const crews = fx.group.getObjectByName(
      'Municipal rebuilding and replanting crews',
    );
    let freed = 0;
    for (const mesh of crews.children)
      mesh.addEventListener('dispose', () => freed++);
    fx[action]();
    assert.equal(freed, 5);
    assert.deepEqual(matrix(trees), healthy);
    restored(d);
    fx.dispose();
  }
});

test('scaffolding faces the actual street on either winding of a rotated facade', () => {
  for (const polygon of [
    [
      [0, 3],
      [8, 11],
      [0, 19],
      [-8, 11],
    ],
    [
      [-8, 11],
      [0, 19],
      [8, 11],
      [0, 3],
    ],
  ]) {
    const site = scaffoldSite(
      { polygon: [polygon], minY: 0, maxY: 12 },
      bounds,
      new THREE.Vector3(8, 0, 3),
      0,
      () => 0.12,
    );
    const focus = new THREE.Vector3(4, 0, 7);
    const base = new THREE.Vector3().setFromMatrixPosition(site.frame);
    assert.ok(base.distanceTo(focus) < 0.13);
    assert.equal(base.y, 0.12);
    const front = new THREE.Vector3(0, 0, -1).transformDirection(site.frame);
    assert.ok(front.x > 0.7 && front.z < -0.7);
  }
});

test('Ultra mature trees follow the same repairs without affecting a neighbouring tree 30 cm away', () => {
  const { scene, fx, trees } = district();
  const mature = new THREE.Group();
  mature.name = 'Blender mature trees: source-preserving near pool';
  scene.add(mature);
  const pool = new THREE.InstancedMesh(trees.geometry, trees.material, 2);
  mature.add(pool);
  pool.setMatrixAt(
    0,
    new THREE.Matrix4().makeScale(12, 12, 12).setPosition(3, 0, -3),
  );
  pool.setMatrixAt(
    1,
    new THREE.Matrix4().makeScale(13, 13, 13).setPosition(3, 0, -3.3),
  );
  const original = matrix(pool),
    neighbour = matrix(pool, 1);
  fx.beforeRender();
  assert.equal(matrix(pool).determinant(), 0);
  assert.deepEqual(matrix(pool, 1), neighbour);
  fx.afterRender();
  assert.deepEqual(matrix(pool), original);
  fx.beginRepairs();
  fx.update(9, null);
  fx.beforeRender();
  const sapling = matrix(pool);
  assert.ok(sapling.elements[5] > 0 && sapling.elements[5] < 2);
  assert.deepEqual(matrix(pool, 1), neighbour);
  fx.afterRender();
  assert.deepEqual(matrix(pool), original);
  fx.update(35, null);
  assert.deepEqual(matrix(pool), original);
  fx.dispose();
});

test('a local contact progressively restores both the wall and collision triangles, even with no clear opening view', () => {
  const d = district(false),
    { fx, state, body, engine, source } = d;
  engine.navigation = { clearGround: () => false };
  fx.receiveCollision(
    {
      source: 'building',
      point: { x: 0, y: 4, z: 3 },
      from: { x: 0, y: 4, z: 1 },
      to: { x: 0, y: 4, z: 3 },
      radius: 2,
      speed: 5,
      mass: 1800000,
      initialOverlap: true,
      bounds: { ...bounds, minY: 0, maxY: 9 },
      polygon: engine.data.rocketBuildingParts[0].polygon,
      normal: { x: 0, y: 0, z: -1 },
    },
    state,
    1 / 60,
  );
  fx.beforeRender();
  fx.afterRender();
  const triangles = source.attributes.position.array;
  const initial = fx.collisionSurface(body, triangles).triangles.slice();
  assert.notDeepEqual(initial, triangles);
  assert.ok(fx.beginRepairs());
  assert.equal(fx.repairFocus, null);
  assert.equal(fx.repairView, null);
  fx.update(8, null);
  fx.beforeRender();
  fx.afterRender();
  const partial = fx.collisionSurface(body, triangles).triangles;
  const distance = (values) =>
    values.reduce((sum, v, i) => sum + Math.abs(v - triangles[i]), 0);
  assert.ok(distance(partial) > 0 && distance(partial) < distance(initial));
  fx.update(34, null);
  restored(d);
  assert.equal(fx.collisionSurface(body, triangles), null);
  fx.dispose();
});

test('a tree-only repair keeps the camera above the orbit floor and lights the actual work site', () => {
  const { fx, engine, camera } = district(false);
  engine.elevation = () => 1;
  fx.trees[0].pressure = 1;
  assert(fx.beginRepairs());
  assert(fx.repairView.y >= 5);
  camera.position.copy(fx.repairView);
  fx.update(1, null);
  assert(fx.workLight.distanceTo(fx.repairFocus) < 3);
  camera.position.x += 75;
  fx.update(0.5, null);
  assert.equal(fx.workLight, null);
  fx.update(40, null);
  assert.equal(fx.workLight, null);
  assert.equal(fx.repairing, false);
  fx.dispose();
});
