import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { cityModule } from './helpers/city-modules.mjs';

const { makeRoomAtlas } = await import(cityModule('room-atlas'));

test('non-browser builds get a disposable sRGB texel instead of a canvas dependency', () => {
  const texture = makeRoomAtlas();
  assert.ok(texture.isDataTexture);
  assert.equal(texture.image.width, 1);
  assert.equal(texture.image.height, 1);
  assert.equal(texture.image.data.length, 4);
  assert.equal(texture.colorSpace, THREE.SRGBColorSpace);
  texture.dispose();
});

test('interior cells count from bottom left, and retail starts after eight domestic and office views', () => {
  const gradients = { addColorStop() {} };
  const signs = new Map(),
    slots = [];
  let current = -1;
  const pen = new Proxy(
    {
      clip() {
        current++;
      },
      createLinearGradient: () => gradients,
      createRadialGradient: () => gradients,
      translate(x, y) {
        if (x % 320 === 0 && y % 240 === 0) slots.push([x, y]);
      },
      fillText(label) {
        if (!signs.has(current)) signs.set(current, label.replaceAll(' ', ''));
      },
    },
    { get: (obj, key) => obj[key] ?? (() => {}) },
  );
  const canvas = { getContext: () => pen };
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'document');
  try {
    Object.defineProperty(globalThis, 'document', {
      configurable: true,
      value: { createElement: () => canvas },
    });
    const texture = makeRoomAtlas();
    assert.ok(texture.isCanvasTexture);
    assert.equal(texture.colorSpace, THREE.SRGBColorSpace);
    assert.equal(texture.flipY, true);
    assert.equal(canvas.width, 1280);
    assert.equal(canvas.height, 960);
    assert.equal(current, 15);
    assert.deepEqual(
      slots,
      Array.from({ length: 16 }, (_, i) => [
        (i % 4) * 320,
        (3 - Math.floor(i / 4)) * 240,
      ]),
    );
    assert.deepEqual([...signs.keys()], [8, 9, 10, 11, 12, 13, 14, 15]);
    assert.equal(new Set(signs.values()).size, 8);
    texture.dispose();
  } finally {
    if (previous === undefined) delete globalThis.document;
    else Object.defineProperty(globalThis, 'document', previous);
  }
});
