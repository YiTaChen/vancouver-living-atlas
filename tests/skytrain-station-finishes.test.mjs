import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { cityModule } from './helpers/city-modules.mjs';

const { SkyTrainStationOwner } = await import(cityModule('skytrain-stations'));
const { SKYTRAIN_STATIONS } = await import(cityModule('skytrain-network'));
const { applyStationFinish, buildCanadaPlatformLighting } = await import(
  cityModule('skytrain-station-finishes')
);
const load = (id) =>
  JSON.parse(readFileSync('public/models/skytrain-stations/' + id + '.json'));
const shader = (material) => {
  const program = { ...THREE.ShaderLib.standard, uniforms: {} };
  material.onBeforeCompile(program, {});
  return program;
};

test('all seven station owners share a single grain and contact texture across existing floor and edge batches', () => {
  for (const { id } of SKYTRAIN_STATIONS) {
    const data = load(id);
    const owner = new SkyTrainStationOwner(data, () => 13, 'balanced', true);
    const batches = owner.group.children.filter((mesh) =>
      mesh.material?.customProgramCacheKey().endsWith('|station-finish-v1'),
    );
    assert(batches.length > 2, id);
    const programs = batches.map((mesh) => shader(mesh.material));
    const textures = new Set(
      programs.map((s) => s.uniforms.uFinishGrain.value),
    );
    assert.equal(textures.size, 1);
    const [texture] = textures;
    assert(texture.isDataTexture);
    assert(texture.generateMipmaps);
    assert(texture.image.data.byteLength <= 128 * 1024);
    const kinds = programs.map((s) => s.uniforms.uFinishStyle.value.x);
    assert(kinds.includes(1), 'paving in ' + id);
    assert(kinds.includes(2), 'tactile safety edge in ' + id);
    for (const s of programs) {
      assert.match(s.vertexShader, /instanceMatrix \* vec4\(position/);
      assert.match(s.vertexShader, /vFinishPoint = position/);
      assert.match(s.fragmentShader, /#include <clipping_planes_fragment>/);
      assert.match(s.fragmentShader, /diffuseColor.rgb \*= finishScale/);
      assert.match(s.fragmentShader, /totalEmissiveRadiance \*= finishScale/);
      assert(s.uniforms.uFinishHall.value.toArray().every(Number.isFinite));
    }
    let disposals = 0;
    texture.addEventListener('dispose', () => disposals++);
    owner.dispose();
    owner.dispose();
    assert.equal(disposals, 1);
  }
});

test('the two Waterfront floors use their separate track axes, distinct tile modules and shared owner texture', () => {
  const data = load('waterfront');
  const resources = new Set();
  const make = (name) => {
    const mat = new THREE.MeshStandardMaterial();
    applyStationFinish(data, name, mat, resources);
    const { uniforms } = shader(mat);
    mat.dispose();
    return uniforms;
  };
  const expo = make('warmfloor');
  const canada = make('floor');
  assert.notDeepEqual(expo.uFinishStyle.value, canada.uFinishStyle.value);
  assert.equal(expo.uFinishGrain.value, canada.uFinishGrain.value);
  for (const [u, line] of [
    [expo, 'expo'],
    [canada, 'canada'],
  ]) {
    const { x, y, z, w } = u.uFinishAxes.value;
    const platform = data.platforms.find((p) => p.line === line);
    const floor = data.floors.find((f) => f.id === platform.surfaceId);
    for (const [px, , pz] of floor.vertices) {
      const across = (px - x) * z + (pz - y) * w;
      const along = (pz - y) * z - (px - x) * w;
      assert(Math.abs(across) <= platform.width / 2 + 0.001);
      assert(Math.abs(along) <= platform.length / 2 + 0.001);
    }
    assert.equal(u.uFinishDeck.value.x, platform.floorHeight);
  }
  for (const resource of resources) resource.dispose();
});

test('removing a lower Burrard bench changes only the contact shadow on that deck', () => {
  const data = load('burrard');
  const bake = () => {
    const material = new THREE.MeshStandardMaterial();
    const resources = new Set();
    applyStationFinish(data, 'floor', material, resources);
    const [map] = resources;
    const result = map.image.data;
    map.dispose();
    material.dispose();
    return result;
  };
  const original = bake();
  assert.deepEqual(original, bake());
  data.obstacles = data.obstacles.filter(
    (o) => !o.id.includes('burrard-lower-bench-'),
  );
  const reduced = bake();
  let changed = 0;
  for (let i = 0; i < original.length; i++) {
    if (original[i] === reduced[i]) continue;
    assert.equal(i % 4, 2);
    assert(original[i] < reduced[i]);
    changed++;
  }
  assert(changed > 10);
});

test('Canada Line suspended fittings respect the live shaft opening, train envelope and cutaway plane', () => {
  for (const { id } of SKYTRAIN_STATIONS) {
    const data = load(id);
    const plane = new THREE.Plane();
    const mesh = buildCanadaPlatformLighting(data, plane);
    if (id !== 'vancouver-city-centre' && id !== 'yaletown-roundhouse') {
      assert.equal(mesh, null);
      continue;
    }
    assert.equal(mesh.material.clippingPlanes[0], plane);
    assert.equal(mesh.userData.cameraCollision, false);
    assert.equal(mesh.userData.travelOcclusion, true);
    assert(mesh.geometry.index.count / 3 < 2000);
    const platform = data.platforms[0];
    const points = mesh.geometry.getAttribute('position');
    const indices = mesh.geometry.index;
    for (let i = 0; i < indices.count; i += 3) {
      const triangle = [0, 1, 2].map((v) =>
        new THREE.Vector3().fromBufferAttribute(points, indices.getX(i + v)),
      );
      const bounds = new THREE.Box3().setFromPoints(triangle);
      const low = bounds.min.y - platform.floorHeight;
      assert(low > 3.1, 'above passenger headroom');
      if (
        low < 4 &&
        bounds.max.x > -platform.width / 2 - 0.1 &&
        bounds.min.x < platform.width / 2 + 0.1
      ) {
        assert(
          bounds.min.x > -platform.width / 2 - 0.1 &&
            bounds.max.x < platform.width / 2 + 0.1,
        );
      }
      if (id === 'yaletown-roundhouse')
        assert(
          bounds.min.x > 1.86 || bounds.max.x < -1.86,
          'no arch or panel crosses the central stairwell',
        );
    }
    mesh.geometry.dispose();
    mesh.material.dispose();
  }
});

test('station finishes preserve pre-authored maps, transparent glazing and earlier compile hooks', () => {
  const station = load('vancouver-city-centre');
  const resources = new Set();
  const owned = new THREE.MeshStandardMaterial({ map: new THREE.Texture() });
  const glazing = new THREE.MeshStandardMaterial({
    transparent: true,
    opacity: 0.2,
  });
  applyStationFinish(station, 'floor', owned, resources);
  applyStationFinish(station, 'glass', glazing, resources);
  assert.equal(resources.size, 0);
  assert.equal(owned.map.isTexture, true);
  assert.equal(glazing.opacity, 0.2);
  let prior = 0;
  const untextured = new THREE.MeshStandardMaterial();
  untextured.onBeforeCompile = () => prior++;
  applyStationFinish(station, 'floor', untextured, resources);
  shader(untextured);
  assert.equal(prior, 1);
  for (const resource of [owned.map, owned, glazing, untextured, ...resources])
    resource.dispose();
});
