import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';
import { cityModule } from './helpers/city-modules.mjs';

const { DistrictRenderer } = await import(
  cityModule('startup-district-render')
);
const { roadMaterialsForCity } = await import(cityModule('road-surfaces'));
const { TravelOcclusion } = await import(cityModule('travel-occlusion'));

function shaderFor(material) {
  const { vertexShader, fragmentShader } = T.ShaderLib.standard;
  const shader = { vertexShader, fragmentShader, uniforms: {} };
  material.onBeforeCompile(shader);
  return shader;
}

await test('city road cutaways keep the active deck and district shader keys stable while sharing atlas textures', (t) => {
  const load = t.mock.method(
    T.TextureLoader.prototype,
    'load',
    () => new T.Texture(),
  );
  const city = {
    clock: { hour: 22 },
    uniforms: { night: { value: 1 } },
    roadMaterials: new Map(),
    extraTextures: new Set(),
  };
  const preview = new DistrictRenderer(city);
  const asphalt = preview.roadMaterial('asphalt-fine');
  const sidewalk = preview.roadMaterial('sidewalk-concrete');
  const decks = [asphalt, sidewalk];
  const keys = decks.map((m) => m.customProgramCacheKey());
  assert.notEqual(keys[0], keys[1]);
  for (const key of keys) assert.match(key, /atlas-night-street/);
  assert.equal(city.roadMaterials.size, 0);

  const triangle = () =>
    new T.BufferGeometry().setAttribute(
      'position',
      new T.Float32BufferAttribute([0, 0, 0, 0, 0, 4, 4, 0, 0], 3),
    );
  const part = { x: 0, z: 0, file: 'roads' };
  const names = [
    'asphalt',
    'sidewalk',
    'curb',
    'brick-asphalt',
    'brick-sidewalk',
  ];
  const view = preview.read(
    {
      meta: { ...part, buildings: 0, meshes: names.map((name) => ({ name })) },
    },
    part,
    names.map((name) => ({ name, geometry: triangle() })),
  );
  assert.equal(view.group.getObjectByName('asphalt').material, asphalt);
  assert.equal(view.group.getObjectByName('sidewalk').material, sidewalk);
  assert.equal(view.group.getObjectByName('curb').material, sidewalk);
  assert.equal(city.roadMaterials.size, 0);

  const { material } = roadMaterialsForCity(city);
  const full = [material('asphalt-fine'), material('sidewalk-concrete')];
  const roads = new T.Group();
  for (const surface of full) {
    const mesh = new T.Mesh(triangle(), surface);
    mesh.userData.walkSurface = true;
    roads.add(mesh);
  }
  const occlusion = new TravelOcclusion([roads], [], [roads]);
  t.after(() => {
    occlusion.dispose();
    roads.children.forEach((mesh) => mesh.geometry.dispose());
    full.forEach((m) => m.dispose());
    city.extraTextures.forEach((texture) => texture.dispose());
  });
  assert.equal(load.mock.callCount(), 3);
  for (const [i, deck] of decks.entries()) {
    assert.notEqual(deck, full[i]);
    assert.equal(deck.customProgramCacheKey(), keys[i]);
    const local = shaderFor(deck);
    const live = shaderFor(full[i]);
    assert.doesNotMatch(local.vertexShader, /vTravelTerrainSurface/);
    assert.match(live.vertexShader, /vTravelTerrainSurface/);
    for (const key of ['uCityColor', 'uCityNormal', 'uCityORM']) {
      assert(local.uniforms[key].value.isTexture);
      assert.equal(local.uniforms[key].value, live.uniforms[key].value);
    }
  }
  const disposed = [];
  for (const item of [...decks, ...full, ...city.extraTextures])
    item.addEventListener('dispose', () => disposed.push(item));
  preview.release(view);
  assert.equal(disposed.length, 0);
  preview.dispose();
  assert.deepEqual(disposed, decks);
  assert.equal(material('asphalt-fine'), full[0]);
  assert.equal(material('sidewalk-concrete'), full[1]);
});
