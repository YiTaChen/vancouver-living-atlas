import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as T from 'three';
import { cityModule } from './helpers/city-modules.mjs';

const { makeStreetTrees } = await import(cityModule('festival-trees'));
const { indexStreets, districtAt, festivalIntensity } = await import(
  cityModule('festival-districts')
);
const { project } = await import(cityModule('geo'));
const { createCanopyGeometry } = await import(cityModule('assets/tree-canopy'));
const { createTreeGeometry } = await import(cityModule('assets/tree-geometry'));
const data = (name) =>
  JSON.parse(
    readFileSync(new URL('../public/data/' + name, import.meta.url), 'utf8'),
  );
const survey = data('trees.json');
indexStreets(data('roads.geojson').features);
const surveyed = survey.trees.map((t, seed) => {
  const [x, z] = project(t);
  return {
    x,
    z,
    seed,
    y: 12,
    h: Math.max(5, Math.min(26, t[2])),
    conifer: false,
    variant: 0,
  };
});
const location = (district) =>
  surveyed.find(
    (t) =>
      districtAt(t.x, t.z) === district && festivalIntensity(t.x, t.z) === 1,
  );
const placement = (t) =>
  new T.Matrix4().makeScale(t.h, t.h, t.h).setPosition(t.x, t.y, t.z);
function fixture(trees) {
  const camera = new T.PerspectiveCamera();
  const t = trees[0];
  camera.position.set(t.x, t.y + 1.7, t.z + 3);
  const canopy = new T.InstancedMesh(
    createCanopyGeometry(false),
    new T.MeshBasicMaterial(),
    trees.length,
  );
  const forest = trees.map((t, index) => ({
    ...t,
    slots: [{ mesh: canopy, index, matrix: placement(t) }],
  }));
  trees.forEach((t, i) => canopy.setMatrixAt(i, placement(t)));
  const broken = new Set();
  const engine = {
    data: { trees: survey },
    detailedTrees: { trees: forest, hidden: new Set(), pools: [] },
    renderer: { domElement: { height: 1000 } },
    vegetation: new T.Group(),
    settings: { trees: true, quality: 'balanced' },
    snowCover: { night: { value: 1 } },
    vehicleImpacts: { revision: 0, isBroken: (id) => broken.has(id) },
  };
  const layer = makeStreetTrees(engine);
  const points = () =>
    layer.group.children.filter((o) => o.isPoints && o.visible);
  return { camera, engine, layer, points, broken };
}

void test('festival trees follow the survey, lighting districts, tree setting, distance and damage', () => {
  const gastown = location('gastown'),
    robson = location('robson');
  const f = fixture([gastown, robson]);
  const { layer, engine, camera, points, broken } = f;
  const { lit } = layer;
  layer.update(camera);
  assert.deepEqual(lit, [engine.detailedTrees.trees[0]]);
  assert.ok(layer.group.userData.sheltered);
  const { geometry: g, material } = points()[0];
  assert.ok(g.isInstancedBufferGeometry);
  assert.equal(g.instanceCount, 1);
  const { tree, position, warm } = g.attributes;
  assert.ok(position.count > 300);
  assert.equal(tree.getX(0), Math.fround(gastown.x));
  assert.equal(tree.getY(0), gastown.y);
  assert.equal(tree.getW(0), Math.fround(gastown.h));
  assert.equal(material.uniforms.night, engine.snowCover.night);
  const amber = warm.getY(0);
  const version = tree.version;
  layer.update(camera);
  assert.equal(tree.version, version);
  engine.settings.trees = false;
  layer.update(camera);
  assert.equal(layer.group.visible, false);
  assert.equal(lit.length, 0);
  engine.settings.trees = true;
  layer.update(camera);
  assert.equal(lit.length, 1);
  broken.add('tree:0');
  engine.vehicleImpacts.revision++;
  layer.update(camera);
  assert.equal(points().length, 0);
  assert.equal(lit.length, 0);
  camera.position.set(robson.x, 13, robson.z);
  layer.update(camera);
  assert.equal(points().length, 1);
  assert.equal(layer.lit, lit);
  assert.deepEqual(lit, [engine.detailedTrees.trees[1]]);
  assert.ok(warm.getY(0) > amber);
  camera.position.y += 520;
  layer.update(camera);
  assert.equal(points().length, 0);
  layer.dispose();
  layer.update(camera);
  assert.equal(lit.length, 0);
  assert.equal(layer.group.children.length, 0);
});

void test('active tree detail swaps move lights onto the original trunk and limbs', () => {
  const t = location('gastown');
  const { engine, camera, layer, points } = fixture([t]);
  layer.update(camera);
  const base = points()[0];
  const forest = engine.detailedTrees;
  for (const level of ['medium', 'ultra']) {
    const { trunk, foliage } = createTreeGeometry(false, 1, level);
    const mesh = new T.InstancedMesh(trunk, new T.MeshBasicMaterial(), 1);
    mesh.setMatrixAt(0, placement(t));
    const leaves = mesh.clone();
    leaves.geometry = foliage;
    forest.pools = [{ trunk: mesh, foliage: leaves }];
    forest.hidden = new Set(forest.trees);
    layer.update(camera);
    assert.equal(points().length, 1);
    assert.equal(base.visible, false);
    const p = points()[0].geometry.attributes.position;
    assert.ok(p.count > 500 && p.count < 3000);
    assert.ok(p.array.every(Number.isFinite));
    let limbs = 0;
    for (let i = 0; i < p.count; i++) {
      if (Math.hypot(p.getX(i), p.getZ(i)) > 0.08) limbs++;
    }
    assert.ok(limbs > 45);
    mesh.dispose();
    mesh.material.dispose();
    trunk.dispose();
    foliage.dispose();
  }
  forest.hidden = new Set();
  const slot = forest.trees[0].slots[0];
  slot.mesh.setMatrixAt(0, slot.matrix);
  layer.update(camera);
  assert.ok(points()[0] === base);
  layer.dispose();
});

void test('a dense street shares one capped instanced light batch and wire batch', () => {
  const t = location('robson');
  const { engine, camera, layer, points } = fixture(
    Array.from({ length: 100 }, (_, i) => ({
      ...t,
      x: t.x + (i % 10),
      z: t.z + Math.floor(i / 10),
    })),
  );
  layer.update(camera);
  assert.equal(points().length, 1);
  assert.equal(layer.group.children.length, 3);
  assert.equal(points()[0].geometry.instanceCount, 44);
  engine.settings.quality = 'ultra';
  layer.update(camera);
  assert.equal(points()[0].geometry.instanceCount, 72);
  layer.dispose();
});

void test('lights remain attached to the imported maple and alder after detail admission', async () => {
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const {
    extractMatureTree,
    withoutTreeTextureReferences,
    MATURE_TREE_SPECIES,
  } = await import(cityModule('assets/mature-trees'));
  const t = location('gastown');
  const { engine, camera, layer, points } = fixture([t]);
  const pool = new T.Group();
  pool.name = 'Blender mature trees: source-preserving near pool';
  engine.vegetation.add(pool);
  for (const species of MATURE_TREE_SPECIES) {
    const bytes = readFileSync(
      'public/models/blender/mature-trees/mature-' + species + '.lod0.glb',
    );
    const payload = withoutTreeTextureReferences(
      bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    );
    const gltf = await new GLTFLoader().parseAsync(payload, '');
    const parts = extractMatureTree(gltf.scene);
    const bark = new T.InstancedMesh(parts.bark, new T.MeshBasicMaterial(), 1);
    bark.setMatrixAt(0, placement(t));
    const leaves = bark.clone();
    leaves.geometry = parts.leaves;
    pool.add(bark, leaves);
    engine.detailedTrees.hidden = new Set(engine.detailedTrees.trees);
    layer.update(camera);
    const p = points()[0].geometry.attributes.position;
    assert.ok(p.count > 500 && p.count < 3000);
    const triangles = [];
    const idx = parts.bark.index,
      xyz = parts.bark.attributes.position;
    for (let i = 0; i < idx.count; i += 3)
      triangles.push(
        new T.Triangle().setFromAttributeAndIndices(
          xyz,
          idx.getX(i),
          idx.getX(i + 1),
          idx.getX(i + 2),
        ),
      );
    const v = new T.Vector3(),
      closest = new T.Vector3();
    let limbs = 0;
    for (let i = 0; i < points()[0].geometry.userData.barkBulbs; i += 7) {
      v.fromBufferAttribute(p, i);
      if (Math.hypot(v.x, v.z) > 0.065) limbs++;
      assert.ok(
        triangles.some(
          (triangle) =>
            triangle.closestPointToPoint(v, closest).distanceTo(v) < 0.0014,
        ),
      );
    }
    assert.ok(limbs > 5);
    pool.clear();
    bark.dispose();
    bark.material.dispose();
    for (const part of Object.values(parts)) part?.dispose();
  }
  layer.dispose();
});

void test('winter masks restore on exit, preserve conifers and never overwrite reassigned or damaged trees', () => {
  const t = location('gastown');
  const { layer, engine, camera, broken } = fixture([
    t,
    { ...t, x: t.x + 2, conifer: true },
  ]);
  const { mesh } = engine.detailedTrees.trees[0].slots[0];
  const read = (index) => {
    const m = new T.Matrix4();
    mesh.getMatrixAt(index, m);
    return m;
  };
  const original = read(0),
    conifer = read(1);
  layer.update(camera);
  assert.equal(read(0).elements[5], 0);
  assert.ok(read(1).equals(conifer));
  const wood = layer.group.getObjectByName('Winter branches');
  assert.equal(wood.count, 1);
  assert.equal(
    wood.geometry.attributes.position.array.every(Number.isFinite),
    true,
  );
  assert.ok(wood.geometry.index.count / 3 < 2500);
  layer.suspend();
  assert.ok(read(0).equals(original));
  layer.update(camera);
  camera.position.y += 300;
  layer.update(camera);
  assert.ok(read(0).equals(original));
  camera.position.y -= 300;
  layer.update(camera);
  const replacement = new T.Matrix4().makeTranslation(42, 17, -100);
  mesh.setMatrixAt(0, replacement);
  layer.suspend();
  assert.ok(read(0).equals(replacement));
  mesh.setMatrixAt(0, original);
  layer.update(camera);
  broken.add('tree:0');
  engine.vehicleImpacts.revision++;
  mesh.setMatrixAt(0, new T.Matrix4().makeScale(0, 0, 0));
  layer.update(camera);
  layer.dispose();
  assert.ok(read(0).equals(new T.Matrix4().makeScale(0, 0, 0)));
  assert.ok(read(1).equals(conifer));
});
