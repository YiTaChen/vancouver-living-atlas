import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { cityModule } from './helpers/city-modules.mjs';

const { installAtmosphereSky, applyAtmosphereSky, sampleAtmosphere } =
  await import(cityModule('atmosphere'));
const { makeContext } = await import(cityModule('context'));
const { project } = await import(cityModule('geo'));
const { WeatherSurfaces } = await import(cityModule('weather-surfaces'));
const { WEATHER_KINDS } = await import(cityModule('weather-policy'));

const source = (name) =>
  JSON.parse(
    readFileSync(new URL('../public/data/' + name, import.meta.url), 'utf8'),
  );

test('the sky reuses a deterministic filtered density tile across weather changes and releases it with its material', () => {
  const a = new Sky(),
    b = new Sky();
  installAtmosphereSky(a);
  installAtmosphereSky(b);
  const tile = a.material.uniforms.atlasCloudBank.value;
  assert.notEqual(tile, b.material.uniforms.atlasCloudBank.value);
  assert.deepEqual(
    tile.image.data,
    b.material.uniforms.atlasCloudBank.value.image.data,
  );
  assert.equal(tile.format, THREE.RGFormat);
  assert.equal(tile.wrapS, THREE.RepeatWrapping);
  assert.equal(tile.wrapT, THREE.RepeatWrapping);
  assert.equal(tile.minFilter, THREE.LinearMipmapLinearFilter);
  assert.ok(tile.generateMipmaps);
  assert.ok(tile.image.data.byteLength <= 128 * 1024);
  const version = tile.version;
  let released = 0;
  tile.addEventListener('dispose', () => released++);
  for (const kind of WEATHER_KINDS) {
    installAtmosphereSky(a);
    applyAtmosphereSky(
      a,
      sampleAtmosphere(17, kind === 'clear' ? 'clear' : 'overcast', kind),
    );
    assert.equal(a.material.uniforms.atlasCloudBank.value, tile);
    assert.equal(tile.version, version);
  }
  a.material.dispose();
  a.geometry.dispose();
  assert.equal(released, 1);
  b.material.dispose();
  b.geometry.dispose();
});

test('regional shoreline follows the mapped edge without folds, keeps the city seam fixed and shares the sky and weather', () => {
  const sky = new Sky();
  installAtmosphereSky(sky);
  const city = {
    sky,
    scene: new THREE.Scene(),
    terrain: new THREE.Group(),
    roads: new THREE.Group(),
    roadMaterials: new Map(),
    data: {
      contextTerrain: source('context-terrain.json'),
      'context-land': source('context-land.geojson'),
    },
    uniforms: {
      skyHorizon: { value: new THREE.Color() },
      skyZenith: { value: new THREE.Color() },
      night: { value: 0 },
    },
    onLand: () => false,
    elevation: () => 0,
    geometry: (positions, normals, colours) => {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute(
        'position',
        new THREE.Float32BufferAttribute(positions, 3),
      );
      geometry.setAttribute(
        'normal',
        new THREE.Float32BufferAttribute(normals, 3),
      );
      geometry.setAttribute(
        'color',
        new THREE.Float32BufferAttribute(colours, 3),
      );
      return geometry;
    },
  };
  makeContext(city);
  assert.equal(city.scene.children.length, 1);
  const range = city.scene.children[0];
  const weather = new WeatherSurfaces(city);
  const [xmin, zmax] = project([-123.165, 49.267]),
    [xmax, zmin] = project([-123.095, 49.315]);
  const {
    position,
    normal,
    aRegionalCoast: offset,
  } = range.geometry.attributes;
  try {
    assert.equal(position.count, offset.count);
    assert.equal(normal.count, offset.count);
    assert.ok(offset.array instanceof Int8Array);
    let displaced = 0,
      sloped = 0;
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i),
        z = position.getZ(i);
      const up = normal.getY(i);
      if (!(up > 0 && up <= 1)) assert.fail('invalid relief normal');
      if (up < 0.995 && z < -3900) sloped++;
      if (!offset.getY(i)) continue;
      assert.ok(
        x < xmin - 0.01 ||
          x > xmax + 0.01 ||
          z < zmin - 0.01 ||
          z > zmax + 0.01,
      );
      assert.ok(Math.hypot(offset.getX(i), offset.getZ(i)) < 34);
      displaced++;
    }
    assert.ok(displaced > 1000 && displaced < position.count * 0.02);
    assert.ok(sloped > 1000);
    const x = (i) => position.getX(i) + offset.getX(i);
    const z = (i) => position.getZ(i) + offset.getZ(i);
    for (let i = 0; i < position.count; i += 3) {
      const area =
        (x(i + 1) - x(i)) * (z(i + 2) - z(i)) -
        (z(i + 1) - z(i)) * (x(i + 2) - x(i));
      if (!(area < 0))
        assert.fail('folded regional shoreline triangle ' + i / 3);
    }
    const shader = { ...THREE.ShaderLib.standard, uniforms: {} };
    range.material.onBeforeCompile(shader);
    assert.equal(
      shader.uniforms.uRangeGrain,
      sky.material.uniforms.atlasCloudBank,
    );
    assert.equal(shader.uniforms.uRangeNight, city.uniforms.night);
    assert.equal(shader.uniforms.uRangeHorizon, city.uniforms.skyHorizon);
    assert.equal(shader.uniforms.uRangeZenith, city.uniforms.skyZenith);
    assert.ok(shader.uniforms.uAtlasWeather);
    assert.ok(shader.vertexShader.includes('attribute vec3 aRegionalCoast'));
    const snow = shader.fragmentShader.indexOf('float wxCoverage=');
    const ice = shader.fragmentShader.indexOf('float ice =');
    assert.ok(snow > 0 && ice > snow);
  } finally {
    weather.dispose();
    range.geometry.dispose();
    range.material.dispose();
    sky.material.dispose();
    sky.geometry.dispose();
  }
});
