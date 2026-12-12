import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { cityModule } from './helpers/city-modules.mjs';

const { createTreeSurfaces } = await import(cityModule('tree-surface'));
const { createTreeTrunkGeometry, createCanopyGeometry } = await import(
  cityModule('assets/tree-canopy')
);

test('street trees share one stable mip chain across lighting, weather and shadow passes', () => {
  const city = {
    extraTextures: new Set(),
    weather: null,
    uniforms: { night: { value: 0 } },
  };
  const { crown, depth, trunk } = createTreeSurfaces(city);
  const shaders = [crown, depth, trunk].map((material) => {
    const source =
      material === depth ? THREE.ShaderLib.depth : THREE.ShaderLib.standard;
    const shader = { ...source, uniforms: {} };
    material.onBeforeCompile(shader);
    assert.ok(shader.fragmentShader.includes('texture2D(uGrowth'));
    return shader;
  });
  assert.equal(city.extraTextures.size, 1);
  const [tile] = city.extraTextures;
  assert.equal(tile.generateMipmaps, true);
  assert.equal(tile.wrapS, THREE.RepeatWrapping);
  assert.equal(tile.wrapT, THREE.RepeatWrapping);
  assert.ok(tile.image.data.byteLength <= 65536);
  for (const { uniforms } of shaders)
    assert.equal(uniforms.uGrowth.value, tile);
  const { uniforms } = shaders[0];
  assert.equal(uniforms.uTreeSnow.value, 0);
  city.weather = { snowCover: 1, wetness: 0 };
  assert.equal(uniforms.uTreeSnow.value, 1);
  city.weather.snowCover = 0.22;
  city.weather.wetness = 0.91;
  city.uniforms.night.value = 0.66;
  assert.equal(uniforms.uTreeSnow.value, 0.22);
  assert.equal(uniforms.uTreeWet.value, 0.91);
  assert.equal(uniforms.uTreeNight.value, 0.66);
  for (const m of [crown, depth, trunk, tile]) m.dispose();
});

test('forks replace hidden caps in the existing 20-triangle trunk draw and stay inside clearance', () => {
  const stem = createTreeTrunkGeometry();
  assert.equal(stem.groups.length, 0);
  assert.ok(stem.index.count / 3 <= 20);
  const positions = stem.getAttribute('position');
  let forks = 0;
  for (let i = 0; i < positions.count; i++) {
    const radius = Math.hypot(positions.getX(i), positions.getZ(i));
    assert.ok(radius <= 0.285);
    if (radius > 0.1) forks++;
    if (positions.getY(i) < 0.27) assert.ok(radius <= 0.013001);
  }
  assert.ok(forks > 0);
  stem.dispose();
  for (const conifer of [true, false]) {
    const crown = createCanopyGeometry(conifer);
    const margin = crown.getAttribute('aTreeMargin');
    assert.equal(margin.count, crown.getAttribute('position').count);
    assert.equal(
      margin.array.some((v) => v === 1),
      conifer,
    );
    crown.dispose();
  }
});
