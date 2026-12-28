import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { cityModule } from './helpers/city-modules.mjs';

const { streetMeshSteps } = await import(cityModule('street-meshes'));
const { teslaMeshSource } = await import(cityModule('tesla-city-world'));

function build(positions, topology) {
  const city = {
    roads: new THREE.Group(),
    geometry(vertices) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
      g.computeVertexNormals();
      return g;
    },
  };
  const steps = streetMeshSteps(
    city,
    positions,
    new THREE.MeshStandardMaterial(),
    'Lions Gate outer pedestrian railing',
    undefined,
    false,
    false,
    true,
    true,
    {},
    topology,
  );
  let turns = 0;
  for (const _ of steps) turns++;
  return { meshes: city.roads.children, turns };
}

function panel(x, bend = 0) {
  const a = [x, 1, 12],
    b = [x + 2, 1, 12],
    c = [x + 2, 2, 12],
    d = [x, 2, 12 + bend];
  return [...a, ...b, ...c, ...a, ...c, ...d];
}

test('rail indexing preserves flat faces, sharp folds, split cells and collision face IDs', () => {
  const positions = [...panel(20), ...panel(25, 0.125), ...panel(599)];
  const original = build(positions).meshes;
  const compact = build(positions, 'rail-quads').meshes;
  assert.equal(compact.length, 2);
  assert.equal(compact[0].geometry.attributes.position.count, 4 + 6 + 3);
  assert.ok(compact[0].geometry.index.array instanceof Uint16Array);
  assert.equal(compact[1].geometry.index, null);
  for (const [i, mesh] of compact.entries()) {
    const reference = original[i];
    const g = mesh.geometry.index
      ? mesh.geometry.toNonIndexed()
      : mesh.geometry;
    assert.deepEqual(
      g.attributes.position.array,
      reference.geometry.attributes.position.array,
    );
    assert.ok(
      g.attributes.normal.array.every(
        (v, j) => v === reference.geometry.attributes.normal.array[j],
      ),
    );
    assert.deepEqual(
      mesh.geometry.boundingSphere,
      reference.geometry.boundingSphere,
    );
    const faces = (m) => {
      const source = teslaMeshSource(m, 'guardrail:' + i, 'obstacle', false);
      return source.load(source.bounds);
    };
    assert.deepEqual(faces(mesh), faces(reference));
  }
});

test('dense railing cells yield during compaction and preserve high indices', () => {
  const panels = 17_000;
  const positions = [];
  for (let i = 0; i < panels; i++) positions.push(...panel(i / 100));
  const { meshes, turns } = build(positions, 'rail-quads');
  const g = meshes[0].geometry;
  assert.equal(g.attributes.position.count, 4 * panels);
  assert.equal(g.index.count, 6 * panels);
  assert.equal(g.index.array.at(-1), 4 * panels - 1);
  assert.ok(turns > Math.ceil((2 * panels) / 4096));
});
