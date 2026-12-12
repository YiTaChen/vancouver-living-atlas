import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { cityModule } from './helpers/city-modules.mjs';

const { roadWearBaker } = await import(cityModule('road-wear'));
const { WeatherSurfaces } = await import(cityModule('weather-surfaces'));
const { cityGroundMaterial } = await import(
  cityModule('city-surface-material')
);
const { getCityMaterialLibrary } = await import(cityModule('material-library'));
const { buildRoadGraph } = await import(cityModule('road-graph'));

const street = (id, points) => ({
  id,
  name: id,
  width: 10,
  roadClass: 'Residential',
  points,
});
const graph = buildRoadGraph([
  street('main', [
    [-80, 0],
    [0, 0],
    [80, 0],
  ]),
  street('cross', [
    [0, 0],
    [0, 80],
  ]),
]);

function pavement(positions) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(positions, 3),
  );
  return geometry;
}

test('signed road coordinates interpolate across opposing lanes, turn with the road and taper at junctions', () => {
  const bake = roadWearBaker(graph);
  for (const vertical of [true, false]) {
    const positions = [
      [12, -5],
      [12, 5],
      [0, 0],
    ].flatMap(([along, across]) =>
      vertical ? [across, 1, along] : [along, 1, across],
    );
    const geometry = pavement(positions);
    const wear = bake(geometry);
    assert(wear.array instanceof Int16Array);
    assert.equal(wear.count, 3);
    assert.equal(Math.abs(wear.getX(0)) / 512, 5);
    assert.equal(wear.getX(0) + wear.getX(1), 0);
    assert.equal(wear.getY(0) / 512, 5);
    assert.equal(Math.min(wear.getZ(0), wear.getW(0)) / 512, 7);
    assert(Math.min(wear.getZ(2), wear.getW(2)) < 0);
    assert.deepEqual(Array.from(geometry.attributes.position.array), positions);
    geometry.dispose();
  }
  const remote = pavement([50, 0, 50, 51, 0, 50, 51, 0, 51]);
  assert(bake(remote).array.every((v) => v === 0));
  remote.dispose();
});

test('pavement grain is shared across weather modes, preserves material atlas hooks and leaves brickwork free of concrete joints', (t) => {
  t.mock.method(
    THREE.TextureLoader.prototype,
    'load',
    () => new THREE.Texture(),
  );
  const city = {
    scene: new THREE.Scene(),
    terrain: new THREE.Group(),
    roads: new THREE.Group(),
    roadMaterials: new Map(),
    extraTextures: new Set(),
    data: { roadGraph: graph },
    settings: { trees: true, buildings: true },
    uniforms: { night: { value: 0 }, skyHorizon: { value: new THREE.Color() } },
  };
  const library = getCityMaterialLibrary(city);
  const road = cityGroundMaterial(library, 7),
    walk = cityGroundMaterial(library, 2),
    brick = cityGroundMaterial(library, 5);
  city.roadMaterials.set('asphalt-fine', road);
  city.roadMaterials.set('sidewalk-concrete', walk);
  const asphalt = new THREE.Mesh(
    pavement([12, 1, -5, 12, 1, 5, 4, 1, 0]),
    road,
  );
  asphalt.userData.asphaltSurface = true;
  const heritage = new THREE.Mesh(new THREE.PlaneGeometry(), brick);
  heritage.name = 'Water Street brick footways 0,0';
  city.roads.add(asphalt, heritage);
  const original = road.onBeforeCompile;
  const weather = new WeatherSurfaces(city);
  const compile = (material) => {
    const { vertexShader, fragmentShader } = THREE.ShaderLib.standard;
    const shader = { vertexShader, fragmentShader, uniforms: {} };
    material.onBeforeCompile(shader);
    return shader;
  };
  const shader = compile(road),
    sidewalk = compile(walk),
    paving = compile(brick);
  const tile = shader.uniforms.uAtlasGrain.value;
  assert.equal(shader.uniforms.uCityColor.value, library.color);
  assert.equal(sidewalk.uniforms.uAtlasGrain.value, tile);
  assert.equal(paving.uniforms.uAtlasGrain.value, tile);
  assert(tile.generateMipmaps);
  assert.match(shader.vertexShader, /aRoadWear/);
  assert.doesNotMatch(paving.vertexShader, /aRoadWear/);
  assert.match(sidewalk.fragmentShader, /wxSlab/);
  assert.doesNotMatch(paving.fragmentShader, /wxSlab/);
  const wear = asphalt.geometry.attributes.aRoadWear;
  for (const [snow, wetness] of [
    [1, 0],
    [0, 0],
    [0.5, 0.5],
    [0, 1],
  ]) {
    weather.update({ snow, wetness, mountainSnow: 0 });
    assert.equal(shader.uniforms.uAtlasWeather.value.x, snow);
    assert.equal(shader.uniforms.uAtlasWeather.value.y, wetness);
    assert.equal(asphalt.geometry.attributes.aRoadWear, wear);
  }
  let released = false;
  tile.addEventListener('dispose', () => {
    released = true;
  });
  weather.dispose();
  assert(released);
  assert.equal(road.onBeforeCompile, original);
  assert.equal(asphalt.geometry.attributes.aRoadWear, undefined);
  for (const item of [
    road,
    walk,
    brick,
    asphalt.geometry,
    heritage.geometry,
    ...city.extraTextures,
  ])
    item.dispose();
});

test('compatibility shading retains street bounce without allocating lane coordinates', () => {
  const surface = new THREE.MeshStandardMaterial();
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(), surface);
  mesh.userData.asphaltSurface = true;
  const roads = new THREE.Group();
  roads.add(mesh);
  const city = {
    compatibleGraphics: true,
    scene: new THREE.Scene(),
    terrain: new THREE.Group(),
    roads,
    roadMaterials: new Map([['asphalt-fine', surface]]),
    data: { roadGraph: graph },
    uniforms: { skyHorizon: { value: new THREE.Color() } },
  };
  const weather = new WeatherSurfaces(city);
  const shader = { ...THREE.ShaderLib.standard, uniforms: {} };
  surface.onBeforeCompile(shader);
  assert.equal(mesh.geometry.getAttribute('aRoadWear'), undefined);
  assert.doesNotMatch(shader.vertexShader, /aRoadWear/);
  assert.match(
    shader.fragmentShader,
    /totalEmissiveRadiance\+=vec3\(0\.004,0\.006,0\.009\)\*wxNight/,
  );
  weather.dispose();
  surface.dispose();
  mesh.geometry.dispose();
});
