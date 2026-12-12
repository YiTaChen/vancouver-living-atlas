import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { cityModule } from './helpers/city-modules.mjs';

const { createTreeSurfaces } = await import(cityModule('tree-surface'));
const { createCanopyGeometry } = await import(cityModule('assets/tree-canopy'));
const { DetailedTrees } = await import(cityModule('detailed-trees'));
const host = () => ({
  vegetation: new THREE.Group(),
  extraTextures: new Set(),
  uniforms: { night: { value: 0 } },
  renderer: { capabilities: { getMaxAnisotropy: () => 4 }, shadowMap: {} },
});

test('paired canopy channels preserve two distinct, porous silhouettes and filtered edges', () => {
  const a = createTreeSurfaces(host()),
    b = createTreeSurfaces(host());
  const bytes = a.growth.image.data;
  assert.deepEqual(bytes, b.growth.image.data);
  const count = bytes.length / 4;
  let distinct = 0;
  for (const c of [0, 2]) {
    let opaque = 0,
      partial = 0;
    for (let i = c; i < bytes.length; i += 4) {
      const alpha = bytes[i];
      assert.ok(bytes[i + 1] <= alpha, 'light cannot leak beyond coverage');
      if (alpha > 127) opaque++;
      if (alpha > 0 && alpha < 255) partial++;
      if (!c && alpha > 127 !== bytes[i + 2] > 127) distinct++;
    }
    assert.ok(opaque > count * 0.24 && opaque < count * 0.64);
    assert.ok(partial > count * 0.07);
  }
  assert.ok(distinct > count * 0.14);
  for (const model of [a, b])
    for (const resource of Object.values(model)) resource.dispose();
});

test('lower foliage detail keeps primary attachment sites and only drops subsidiary sprays', () => {
  function roots(detail) {
    const geometry = createCanopyGeometry(false, detail);
    const { position: p, aSprig: uv } = geometry.attributes;
    const result = [];
    for (let i = 0; i < p.count; i += 6) {
      if (uv.getX(i) < 0) continue;
      const root = new THREE.Vector3().fromBufferAttribute(p, i);
      root.lerp(new THREE.Vector3().fromBufferAttribute(p, i + 1), 0.5);
      result.push(root);
    }
    geometry.dispose();
    return result;
  }
  const near = roots('medium'),
    far = roots('distant');
  assert.ok(far.length >= 24 && near.length > far.length);
  for (const p of far) assert.ok(near.some((q) => q.distanceTo(p) < 0.003));
});

test('the high-detail colour and depth shaders borrow the original branch atlas', (t) => {
  const city = host();
  const { crown, depth, trunk, growth } = createTreeSurfaces(city);
  t.mock.method(
    THREE.TextureLoader.prototype,
    'load',
    () => new THREE.Texture(),
  );
  const trees = new DetailedTrees(city, [], growth);
  trees.initialize();
  assert.equal(city.extraTextures.size, 3, 'growth, leaf and bark only');
  const shaders = [trees.materials.leaf, trees.materials.depth].map(
    (material, i) => {
      const shader = {
        ...(i ? THREE.ShaderLib.depth : THREE.ShaderLib.standard),
        uniforms: {},
      };
      material.onBeforeCompile(shader);
      assert.equal(shader.uniforms.uTreeSprigs.value, growth);
      return shader;
    },
  );
  const mask = (shader) =>
    shader.fragmentShader.match(
      /vec2 cell = vSprigCell[^]*?diffuseColor.a \*= coverage;/,
    )?.[0];
  assert.ok(mask(shaders[0]));
  assert.equal(mask(shaders[1]), mask(shaders[0]));
  trees.dispose();
  for (const resource of [crown, depth, trunk, ...city.extraTextures])
    resource.dispose();
});
