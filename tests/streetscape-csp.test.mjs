import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setImmediate as nextTurn } from 'node:timers/promises';
import * as THREE from 'three';
import { cityModule } from './helpers/city-modules.mjs';

const { StreetscapeKit } = await import(cityModule('streetscape-kit'));

// In Chrome the bitmap loader fetches its object URLs. Production allows
// embedded PNGs as image sources, but only the GLBs as fetch requests.
async function exercise(t, failFirstImage) {
  const urls = new Map(),
    images = [],
    requests = [];
  let created = 0,
    revoked = 0;
  class ImageFixture extends EventTarget {
    set src(url) {
      const blob = urls.get(url);
      assert.equal(blob?.type, 'image/png');
      images.push(blob);
      const event = failFirstImage && images.length === 1 ? 'error' : 'load';
      queueMicrotask(() => this.dispatchEvent(new Event(event)));
    }
  }
  for (const [name, value] of Object.entries({
    self: globalThis,
    document: {
      createElementNS(_, tag) {
        assert.equal(tag, 'img');
        return new ImageFixture();
      },
    },
    createImageBitmap: () => assert.fail('Unexpected bitmap decoder'),
  })) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, value });
    t.after(() => {
      if (original) Object.defineProperty(globalThis, name, original);
      else Reflect.deleteProperty(globalThis, name);
    });
  }
  t.mock.method(URL, 'createObjectURL', (blob) => {
    const url = 'blob:https://atlas.invalid/streetscape-' + ++created;
    urls.set(url, blob);
    return url;
  });
  t.mock.method(URL, 'revokeObjectURL', (url) => {
    revoked++;
    assert(urls.delete(url));
  });
  t.mock.method(globalThis, 'fetch', async (url) => {
    const file = String(url).split('?')[0];
    requests.push(file);
    assert.match(
      file,
      /^\/models\/streetscape\/(heritage-shop-bay|modern-lobby-bay)\.lod[01]\.glb$/,
    );
    return new Response(readFileSync('public' + file));
  });

  const camera = new THREE.PerspectiveCamera();
  camera.position.set(0, 4, 5);
  const rows = [0, 1, 2, 3].map((id) => ({
    id,
    detailed: false,
    placement: {
      asset: id % 2 ? 'modern-lobby-bay' : 'heritage-shop-bay',
      x: id < 2 ? 0 : 65,
      y: 0,
      z: id,
      yaw: 0,
    },
    setDetailed(active) {
      this.detailed = active;
    },
  }));
  const kit = new StreetscapeKit(
    {
      camera,
      landmarks: new THREE.Group(),
      settings: { buildings: true, quality: 'high' },
      renderer: { shadowMap: { needsUpdate: false } },
      disposed: false,
    },
    rows,
  );
  t.after(() => kit.dispose());
  kit.update();
  for (let i = 0; i < 100 && kit.snapshot().loading; i++) await nextTurn();
  assert.equal(kit.snapshot().loading, false);
  for (let i = 0; i < 4; i++) kit.update();
  assert.equal(requests.length, 4);
  assert.equal(new Set(requests).size, 4);
  assert.equal(images.length, 12);
  assert.equal(created, 12);
  assert.equal(revoked, 12);
  assert.equal(urls.size, 0);
  return { kit, rows };
}

await test('both storefront LODs decode all embedded PBR images without fetching blob URLs', async (t) => {
  const { kit, rows } = await exercise(t, false);
  assert(rows.every((row) => row.detailed));
  assert.equal(kit.snapshot().lod0Bays, 2);
  const materials = new Set();
  kit.group.traverseVisible((mesh) => {
    if (mesh.isInstancedMesh && mesh.material.map) materials.add(mesh.material);
  });
  assert.equal(materials.size, 4);
  for (const m of materials) {
    assert.equal(m.map.colorSpace, THREE.SRGBColorSpace);
    for (const texture of [
      m.map,
      m.normalMap,
      m.roughnessMap,
      m.metalnessMap,
    ]) {
      assert(texture?.image);
      assert.equal(texture.flipY, false);
    }
  }
});

await test('one undecodable storefront PNG leaves every procedural frontage intact', async (t) => {
  const { kit, rows } = await exercise(t, true);
  assert.equal(kit.snapshot().failed, true);
  assert.equal(kit.snapshot().visibleBays, 0);
  assert(rows.every((row) => !row.detailed));
});
