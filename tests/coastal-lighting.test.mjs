import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { cityModule } from './helpers/city-modules.mjs';

const { sampleAtmosphere, installAtmosphereSky, applyAtmosphereSky } =
  await import(cityModule('atmosphere'));
const { WEATHER_KINDS } = await import(cityModule('weather-policy'));
const { GROUND_GRID, makeGroundOcclusion } = await import(
  cityModule('ground-occlusion')
);
const { WeatherSurfaces } = await import(cityModule('weather-surfaces'));

test('all seven visible skies change at a fixed hour and share day/night timing', () => {
  const sky = new Sky(),
    profiles = new Set();
  installAtmosphereSky(sky);
  for (const kind of WEATHER_KINDS) {
    const family = kind === 'clear' ? 'clear' : 'overcast';
    const day = sampleAtmosphere(13.5, family, kind);
    applyAtmosphereSky(sky, day);
    const u = sky.material.uniforms;
    profiles.add(
      [
        u.cloudCoverage.value,
        u.cloudDensity.value,
        u.atlasZenith.value.getHex(),
      ].join('/'),
    );
    for (let hour = 0; hour < 24; hour += 0.25) {
      const state = sampleAtmosphere(hour, family, kind);
      assert.equal(state.night, sampleAtmosphere(hour).night);
      assert(state.ambientIntensity >= 0.6);
      assert(state.horizon.toArray().every(Number.isFinite));
      assert(state.zenith.toArray().every(Number.isFinite));
    }
    assert(day.ambientIntensity >= 1.8);
    assert.equal(day.night, 0);
    assert.equal(u.showSunDisc.value, false);
  }
  assert.equal(profiles.size, WEATHER_KINDS.length);
  const snow = sampleAtmosphere(13.5, 'overcast', 'snow');
  const gray = sampleAtmosphere(13.5, 'overcast', 'overcast');
  assert(snow.hemisphereGround.b > gray.hemisphereGround.b);
  sky.geometry.dispose();
  sky.material.dispose();
});

test('ground grid respects cutouts, city bounds, overlapping trees and separated visibility channels', () => {
  const size = 64,
    step = GROUND_GRID.span / size;
  const point = (x, z) => [GROUND_GRID.x + x * step, GROUND_GRID.z + z * step];
  const rect = (a, b, c, d) => [
    point(a, b),
    point(c, b),
    point(c, d),
    point(a, d),
  ];
  const [x, z] = point(15.5, 15.5),
    tree = { x, z, h: 14, conifer: false };
  const blocks = [
    { polygon: [rect(5, 5, 30, 30), rect(10, 10, 20, 20)] },
    { polygon: [rect(-1, -1, 3, 3)] },
  ];
  const map = makeGroundOcclusion(blocks, [tree, tree], size);
  const sample = (x, z) =>
    Array.from(
      map.image.data.subarray((z * size + x) * 2, (z * size + x) * 2 + 2),
    );
  assert.deepEqual(sample(0, 0), [255, 0]);
  assert.deepEqual(sample(63, 0), [0, 0]);
  assert.deepEqual(sample(8, 11), [255, 0]);
  assert.deepEqual(sample(11, 11), [0, 0]);
  assert.deepEqual(sample(15, 15), [0, 255]);
  assert(sample(16, 15)[1] > 0 && sample(16, 15)[1] < 255);
  assert(map.generateMipmaps);
  map.dispose();
});

test('pavement respects hidden layers, unlit lamps and detailed shadows without rebaking', () => {
  const asphalt = new THREE.MeshStandardMaterial();
  const batch = new THREE.InstancedMesh(new THREE.BoxGeometry(), asphalt, 2);
  batch.setMatrixAt(0, new THREE.Matrix4().makeTranslation(-4, 7, -28));
  batch.setMatrixAt(
    1,
    new THREE.Matrix4().makeScale(0, 0, 0).setPosition(4, 7, -16),
  );
  const city = {
    scene: new THREE.Scene(),
    roads: new THREE.Group(),
    terrain: new THREE.Group(),
    data: {},
    sun: new THREE.DirectionalLight(0xffffff, 2),
    settings: { quality: 'balanced', trees: true, buildings: true },
    roadMaterials: new Map([['asphalt-fine', asphalt]]),
    traffic: { lamps: batch },
    camera: new THREE.PerspectiveCamera(),
    uniforms: { night: { value: 0 }, skyHorizon: { value: new THREE.Color() } },
  };
  city.sun.position.set(1200, 2000, 3000);
  const weather = new WeatherSurfaces(city);
  const shader = { ...THREE.ShaderLib.standard, uniforms: {} };
  asphalt.onBeforeCompile(shader);
  const u = shader.uniforms,
    cover = u.uGroundCover.value;
  let disposed = 0;
  cover.addEventListener('dispose', () => disposed++);
  const step = () => weather.update({ wetness: 1, snow: 0, mountainSnow: 0 });
  step();
  assert.deepEqual(u.uCoverLayers.value.toArray(), [1, 1]);
  assert(u.uCoverSun.value.z > 0);
  city.settings.trees = false;
  city.settings.quality = 'high';
  step();
  assert.equal(u.uCoverSun.value.z, 0);
  assert.deepEqual(u.uCoverLayers.value.toArray(), [1, 0]);
  city.settings.buildings = false;
  city.uniforms.night.value = 1;
  step();
  assert.deepEqual(u.uCoverLayers.value.toArray(), [0, 0]);
  assert.deepEqual(
    u.uAtlasWetLights.value.filter((v) => v.w === 4).map((v) => v.toArray()),
    [[-4, 7, -28, 4]],
  );
  assert.equal(u.uGroundCover.value, cover);
  weather.dispose();
  assert.equal(disposed, 1);
  batch.geometry.dispose();
  batch.dispose();
  asphalt.dispose();
});
