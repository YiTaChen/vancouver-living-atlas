import { readFileSync } from 'node:fs';
import { cityElevation } from './helpers/city-elevation.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { cityModule } from './helpers/city-modules.mjs';

const { TowerRelief } = await import(cityModule('tower-relief'));
const { facadeTemplates } = await import(cityModule('facade-profile'));
const condo = { ...facadeTemplates[3], seed: 77, wallColor: 0x808080 };
const office = { ...facadeTemplates[4], seed: 35, wallColor: 0x708090 };
const rectangle = (key, x, z, width, depth, h, min = 0) => ({
  key,
  source: {},
  h,
  min,
  center: [x + width / 2, z + depth / 2],
  polygon: [
    [
      [x, z],
      [x + width, z],
      [x + width, z + depth],
      [x, z + depth],
    ],
  ],
});
const build = (parts) =>
  new TowerRelief(
    parts,
    new Map(parts.map((p) => [p.key, p.key === 'office' ? office : condo])),
    new Map(parts.map((p) => [p.key, 8])),
  );
function instances(root) {
  const result = [],
    matrix = new THREE.Matrix4();
  for (const mesh of root.children) {
    assert.ok(mesh.isInstancedMesh && mesh.userData.appearanceOnly);
    assert.ok(mesh.instanceColor.array.every(Number.isFinite));
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, matrix);
      assert.ok(matrix.determinant() > 0);
      const box = new THREE.Box3(
        new THREE.Vector3(-0.5, -0.5, -0.5),
        new THREE.Vector3(0.5, 0.5, 0.5),
      ).applyMatrix4(matrix);
      assert.ok(mesh.boundingBox.containsBox(box));
      result.push({ deck: mesh.geometry.attributes.uv.getX(0) === 1, box });
    }
  }
  return result;
}

test('balcony returns meet the surveyed body, keep the window phase and clear adjoining podiums', () => {
  const home = rectangle('apartment', 0, 0, 30, 22, 80, 10);
  const podium = rectangle('podium', 0, -8, 30, 8, 23);
  const custom = {
    ...rectangle('custom', 80, 0, 12, 12, 80),
    tower: 'bayshore',
  };
  const raw = JSON.stringify([home, podium, custom]);
  const t = build([home, podium, custom]);
  try {
    assert.equal(t.replaces(home.source), true);
    assert.equal(t.replaces(podium.source), false);
    assert.equal(t.replaces(custom.source), false);
    assert.equal(JSON.stringify([home, podium, custom]), raw);
    const boxes = instances(t.root);
    const decks = boxes.filter((o) => o.deck);
    assert.ok(decks.length > 24);
    let front = 0,
      rest = 0;
    for (const {
      deck,
      box: { min, max },
    } of boxes) {
      assert.ok(min.y >= 18 && max.y <= 88);
      assert.ok(min.x >= -2.3 && max.x <= 32.3);
      if (!deck) continue;
      const row = (min.y + 0.13 - 8 - condo.groundStoreyM) / condo.storeyM;
      assert.ok(Math.abs(Math.round(row) - row) < 1e-4);
      if (min.z < -0.3) {
        front++;
        assert.ok(min.y > 31);
        assert.ok(max.z > 0 && max.z < 0.05);
      } else if (min.y < 31) rest++;
    }
    assert.ok(front && rest);
  } finally {
    t.dispose();
  }
});

test('feed ordinary towers through a bounded batch and switch ranges without replacing buffers', () => {
  const parts = [
    rectangle('office', 50, 0, 32, 24, 120),
    rectangle('apartment', 0, 0, 36, 22, 96),
  ];
  const t = build(parts);
  const scene = new THREE.Scene();
  scene.add(t.root);
  assert.equal(t.root.children.length, 2);
  const batches = t.root.children.slice();
  const arrays = batches.map((b) => b.instanceMatrix.array);
  const count = (distance, q, active = true) => {
    t.update(new THREE.Vector3(24, 80, -distance), q, active);
    return batches.reduce(
      (n, b) => n + (b.visible && t.root.visible ? b.count : 0),
      0,
    );
  };
  const near = count(30, 'balanced'),
    skyline = count(950, 'balanced');
  assert.ok(near > skyline && skyline > 0);
  assert.equal(count(1700, 'balanced'), 0);
  assert.ok(count(1700, 'ultra') > 0);
  assert.equal(count(30, 'high', false), 0);
  assert.equal(count(30, 'balanced'), near);
  for (const [i, b] of batches.entries())
    assert.equal(b.instanceMatrix.array, arrays[i]);
  const resources = new Set(
    batches.flatMap((b) => [b, b.geometry, b.material]),
  );
  let releases = 0;
  for (const r of resources) r.addEventListener('dispose', () => releases++);
  t.dispose();
  t.dispose();
  assert.equal(releases, resources.size);
  assert.equal(scene.children.length, 0);
});

test('real survey batches retain the station opening and stay bounded at the harbour', async (t) => {
  const { createBuildingBodies } = await import(cityModule('building-bodies'));
  const buildings = JSON.parse(
    readFileSync('public/data/buildings.geojson', 'utf8'),
  );
  const host = {
    data: { buildings, roadRelief: () => 5.4 },
    elevation: cityElevation,
    stats: {},
    uniforms: { night: { value: 0 } },
    buildings: new THREE.Group(),
    extraTextures: new Set(),
    renderer: { shadowMap: {} },
    camera: { position: new THREE.Vector3(130, 95, -800) },
    settings: { quality: 'balanced', mode: 'orbit', buildings: true },
    geometry(positions) {
      return new THREE.BufferGeometry().setAttribute(
        'position',
        new THREE.Float32BufferAttribute(positions, 3),
      );
    },
  };
  t.mock.method(
    THREE.TextureLoader.prototype,
    'load',
    () => new THREE.Texture(),
  );
  createBuildingBodies(host);
  try {
    const { relief } = host.facadeDetails;
    const sources = buildings.features
      .map((f) => f.properties)
      .filter((p) => relief.replaces(p));
    const structures = new Set(
      sources.map((p) => String(p.structureId ?? p.buildingId ?? p.id)),
    );
    assert.ok(structures.size >= 500);
    assert.ok(!structures.has('133436'));
    const batches = relief.root.children;
    const shader = {
      uniforms: {},
      vertexShader: THREE.ShaderLib.standard.vertexShader,
      fragmentShader: THREE.ShaderLib.standard.fragmentShader,
    };
    batches[0].material.onBeforeCompile(shader);
    assert.equal(shader.uniforms.uTerraceNight, host.uniforms.night);
    assert.match(shader.fragmentShader, /totalEmissiveRadiance\+=coveLight/);
    assert.ok(batches.length < 110);
    let bytes = 0,
      terraces = 0,
      lit = 0;
    for (const mesh of batches) {
      const g = mesh.geometry;
      bytes +=
        mesh.instanceMatrix.array.byteLength +
        mesh.instanceColor.array.byteLength +
        g.attributes.aCove.array.byteLength;
      if (g.attributes.uv.getX(0)) terraces += mesh.count;
      for (const n of g.attributes.aCove.array) lit += n;
    }
    assert.ok(bytes < 6 * 1024 * 1024);
    assert.ok(terraces > 5000 && lit > 0 && lit < terraces);
    host.facadeDetails.update();
    const camera = new THREE.PerspectiveCamera(47, 16 / 9, 0.25, 35000);
    camera.position.copy(host.camera.position);
    camera.lookAt(340, 72, -175);
    camera.updateMatrixWorld();
    const frustum = new THREE.Frustum().setFromProjectionMatrix(
      new THREE.Matrix4().multiplyMatrices(
        camera.projectionMatrix,
        camera.matrixWorldInverse,
      ),
    );
    const visible = batches.filter(
      (b) => b.visible && frustum.intersectsObject(b),
    );
    assert.ok(visible.length > 0 && visible.length <= 36);
    const triangles = visible.reduce(
      (sum, b) => sum + (b.count * b.geometry.drawRange.count) / 3,
      0,
    );
    assert.ok(triangles < 290000);
    t.diagnostic(
      `${structures.size} structure keys, ${sources.length} source features, ${terraces} terraces, ${lit} cove runs, ${bytes} instance bytes. Harbour frustum ${visible.length} draws, ${triangles} triangles.`,
    );
    host.settings.mode = 'rocket';
    host.facadeDetails.update();
    assert.equal(relief.root.visible, false);
  } finally {
    host.facadeDetails.dispose();
    host.data.rocketBuildingMesh.material.dispose();
    host.data.rocketBuildingMesh.geometry.dispose();
    for (const texture of host.extraTextures) texture.dispose();
  }
});
