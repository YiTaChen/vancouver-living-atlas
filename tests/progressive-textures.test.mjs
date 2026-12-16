import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import sharp from 'sharp';
import {
  bakeFullTextures,
  bakeNearTextures,
} from '../tools/bake-near-textures.mjs';
import { cityModule } from './helpers/city-modules.mjs';

const { getCityMaterialLibrary } = await import(cityModule('material-library'));
const { preloadTreeTextures } = await import(
  cityModule('progressive-textures')
);
const { DetailedTrees } = await import(cityModule('detailed-trees'));

await test('first-level maps fit the transfer budget and preserve the leaf cutout and independent data channels', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'atlas-near-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await writeFile(join(dir, 'near-bark-0000000000000000.webp'), '');
  await writeFile(join(dir, 'district.bin'), '');
  const files = await bakeNearTextures(dir);
  assert.deepEqual(
    new Set(await readdir(dir)),
    new Set([...Object.values(files), 'district.bin']),
  );
  assert.deepEqual(Object.keys(files).sort(), [
    'bark',
    'color',
    'leaf',
    'normal',
    'orm',
  ]);
  let bytes = 0;
  for (const [key, file] of Object.entries(files)) {
    const data = await readFile(join(dir, file));
    const hash = createHash('sha256').update(data).digest('hex').slice(0, 16);
    assert.equal(file, `near-${key}-${hash}.webp`);
    bytes += data.length;
    const { width, height, format } = await sharp(data).metadata();
    assert.equal(format, 'webp');
    assert.equal(width, height * (key === 'leaf' || key === 'bark' ? 1 : 2));
    if (key === 'normal' || key === 'orm') {
      const reference = await sharp(`public/materials/city/${key}.png`)
        .resize(width)
        .raw()
        .toBuffer();
      assert.deepEqual(await sharp(data).raw().toBuffer(), reference);
    }
    if (key === 'leaf') {
      const before = await sharp('public/textures/trees/leaf-atlas.png')
        .resize(width)
        .raw()
        .toBuffer();
      const after = await sharp(data).raw().toBuffer();
      // The leaf & shadow shaders derive alpha as 1 - min(linearRGB).
      // Their 0.4 alpha test corresponds to an sRGB byte threshold of 203.
      const covered = (pixels, i) =>
        Math.min(pixels[i], pixels[i + 1], pixels[i + 2]) <= 203;
      let flipped = 0;
      for (let i = 0; i < before.length; i += 3)
        if (covered(before, i) !== covered(after, i)) flipped++;
      assert(flipped / (width * height) < 0.005);
    }
  }
  assert(
    bytes <= 500000,
    'texture payload alone uses at most 200 ms at 20 Mbps',
  );
});

await test('full WebPs preserve every source channel, dimension and leaf matte sample', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'atlas-full-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const near = 'near-leaf-0000000000000000.webp';
  await writeFile(join(dir, near), '');
  await writeFile(join(dir, 'full-leaf-0000000000000000.webp'), '');
  const files = await bakeFullTextures(dir);
  const sources = {
    color: 'materials/city/color.png',
    normal: 'materials/city/normal.png',
    orm: 'materials/city/orm.png',
    leaf: 'textures/trees/leaf-atlas.png',
    bark: 'textures/trees/bark-albedo.png',
  };
  assert.deepEqual(Object.keys(files).sort(), Object.keys(sources).sort());
  assert.deepEqual(
    new Set(await readdir(dir)),
    new Set([near, ...Object.values(files)]),
  );
  let pngBytes = 0;
  let webpBytes = 0;
  for (const [key, file] of Object.entries(files)) {
    const png = await readFile(join('public', sources[key]));
    const webp = await readFile(join(dir, file));
    pngBytes += png.length;
    webpBytes += webp.length;
    const hash = createHash('sha256').update(webp).digest('hex').slice(0, 16);
    assert.equal(file, `full-${key}-${hash}.webp`);
    assert.equal(webp.toString('ascii', 12, 16), 'VP8L');
    const original = await sharp(png).metadata();
    const full = await sharp(webp).metadata();
    for (const field of ['width', 'height', 'channels', 'depth', 'hasAlpha'])
      assert.equal(full[field], original[field], `${key} ${field}`);
    const before = await sharp(png).raw().toBuffer();
    const after = await sharp(webp).raw().toBuffer();
    // Includes each normal axis, ORM component and every RGB value used
    // to derive the leaf's alpha in both the colour and shadow passes.
    assert(after.equals(before), `${key} must be byte-exact after decoding`);
  }
  assert(
    webpBytes < pngBytes * 0.75,
    'save at least a quarter of the full payload',
  );
});

function browser(t, withFull = false) {
  const loads = [];
  class Image {
    set src(url) {
      this.url = url;
      loads.push(this);
    }
    removeAttribute(name) {
      assert.equal(name, 'src');
      this.aborted = true;
    }
    async decode() {
      if (this.corrupt) throw new Error('decode failed');
    }
  }
  const events = new EventTarget();
  const names = ['color', 'normal', 'orm', 'leaf', 'bark'];
  const globals = {
    Image,
    __CITY_PACK__: {
      nearTextures: Object.fromEntries(
        names.map((key) => [key, key + '.webp']),
      ),
      fullTextures: withFull
        ? Object.fromEntries(names.map((key) => [key, 'full-' + key + '.webp']))
        : undefined,
    },
    addEventListener: events.addEventListener.bind(events),
    removeEventListener: events.removeEventListener.bind(events),
  };
  for (const [key, value] of Object.entries(globals)) {
    const old = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value, configurable: true });
    t.after(() =>
      old
        ? Object.defineProperty(globalThis, key, old)
        : delete globalThis[key],
    );
  }
  const host = { extraTextures: new Set(), disposed: false };
  const release = () => {
    host.disposed = true;
    for (const texture of host.extraTextures) texture.dispose();
    host.extraTextures.clear();
  };
  t.after(release);
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'] });
  return { host, loads, release, events };
}

const decode = async (...images) => {
  for (const image of images) image.onload();
  await Promise.resolve();
};

await test('all PBR channels become usable before the original PNGs and upgrade in place', async (t) => {
  const { host, loads } = browser(t);
  const maps = getCityMaterialLibrary(host);
  assert.equal(getCityMaterialLibrary(host), maps);
  assert.deepEqual(
    loads.map((image) => image.url),
    ['color', 'normal', 'orm'].map((name) => '/data/startup/' + name + '.webp'),
  );
  assert(
    loads.every(
      (image) => image.fetchPriority === 'high' && image.decoding === 'async',
    ),
  );
  await decode(loads[0], loads[1]);
  assert.equal(maps.ready.value, 0);
  assert.equal(loads.length, 3);
  const orm = maps.orm;
  let released = 0;
  orm.addEventListener('dispose', () => released++);
  await decode(loads[2]);
  assert.equal(maps.ready.value, 1);
  assert.equal(maps.fullReady, false);
  assert.equal(orm.image, loads[2]);
  assert.equal(maps.color.colorSpace, THREE.SRGBColorSpace);
  assert.equal(maps.normal.colorSpace, THREE.NoColorSpace);
  assert.equal(orm.colorSpace, THREE.NoColorSpace);
  assert.equal(loads.length, 6);
  assert(
    loads
      .slice(3)
      .every(
        (image) =>
          image.fetchPriority === 'low' && image.url.includes('.png?v='),
      ),
  );
  await decode(loads[4], loads[3]);
  assert.equal(maps.fullReady, false);
  await decode(loads[5]);
  assert.equal(maps.fullReady, true);
  assert.equal(maps.orm, orm);
  assert.equal(orm.image, loads[5]);
  assert.equal(released, 1, 'the superseded GPU allocation was retired');
  assert.equal(host.extraTextures.size, 3);
});

await test('Ultra near trees use both first-level textures and retain their pools through original upgrades', async (t) => {
  const { host, loads } = browser(t, true);
  Object.assign(host, {
    settings: { quality: 'ultra', trees: true },
    camera: new THREE.PerspectiveCamera(),
    vegetation: new THREE.Group(),
    renderer: { shadowMap: {}, capabilities: { getMaxAnisotropy: () => 4 } },
    data: {},
    elevation: () => 0,
  });
  const preloaded = preloadTreeTextures(host);
  await decode(loads[0]);
  assert.equal(preloaded.usable, false);
  const detail = new DetailedTrees(host, [
    { x: 1, z: 1, h: 18, conifer: true, seed: 4 },
  ]);
  detail.update();
  assert.equal(detail.detailUsable, false);
  assert.equal(detail.hidden.size, 0);
  assert.equal(loads.length, 2);
  await decode(loads[1]);
  for (let i = 0; i < 12; i++) detail.update();
  assert.equal(detail.detailUsable, true);
  assert.equal(detail.detailReady, false);
  assert.equal(detail.hidden.size, 1);
  const [pool] = detail.pools;
  const { leaf, bark } = preloaded.textures;
  assert.equal(pool.foliage.material.map, leaf);
  assert.equal(pool.foliage.customDepthMaterial.map, leaf);
  assert.equal(pool.trunk.material.map, bark);
  assert.equal(bark.wrapT, THREE.RepeatWrapping);
  assert.equal(leaf.colorSpace, THREE.SRGBColorSpace);
  assert.deepEqual(
    loads.slice(2).map((image) => image.url),
    ['/data/startup/full-leaf.webp', '/data/startup/full-bark.webp'],
  );
  await decode(loads[3]);
  detail.update();
  assert.equal(detail.detailReady, false);
  await decode(loads[2]);
  detail.update();
  assert.equal(detail.detailReady, true);
  assert.equal(detail.pools[0], pool);
  assert.equal(leaf.image, loads[2]);
  assert.equal(bark.image, loads[3]);
  assert.equal(loads.length, 4);
  detail.dispose();
});

await test('a failed lossless map alone falls back to PNG and does not advance readiness early', async (t) => {
  const { host, loads } = browser(t, true);
  const maps = getCityMaterialLibrary(host);
  await decode(...loads);
  const [color, normal, orm] = loads.slice(3);
  assert.deepEqual(
    loads.slice(3).map((image) => image.url),
    ['color', 'normal', 'orm'].map(
      (key) => '/data/startup/full-' + key + '.webp',
    ),
  );
  assert(loads.slice(3).every((image) => image.fetchPriority === 'low'));
  normal.corrupt = true;
  await decode(color, normal, orm);
  assert.equal(maps.ready.value, 1);
  assert.equal(maps.fullReady, false);
  assert.equal(maps.color.image, color);
  assert.equal(maps.orm.image, orm);
  assert.equal(maps.normal.image, loads[1]);
  assert.equal(loads.length, 7);
  assert.match(loads[6].url, /normal\.png\?v=[0-9a-f]{12}$/);
  assert.equal(loads[6].fetchPriority, 'low');
  loads[6].onerror();
  t.mock.timers.tick(200);
  assert.equal(loads[7].url, loads[6].url + '&retry=1');
  await decode(loads[7]);
  assert.equal(maps.fullReady, true);
  assert.equal(maps.normal.image, loads[7]);
  assert.equal(maps.normal.colorSpace, THREE.NoColorSpace);
  assert.equal(host.extraTextures.size, 3);
});

await test('unsupported WebP skips the full WebP and a stalled upgrade cannot overwrite PNG recovery', async (t) => {
  const { host, loads } = browser(t, true);
  const trees = preloadTreeTextures(host);
  trees.requestOriginal('bark');
  loads[0].onerror();
  assert.equal(loads[2].url, '/textures/trees/leaf-atlas.png');
  assert.equal(loads[2].fetchPriority, 'high');
  await decode(loads[1], loads[2]);
  assert.equal(loads[3].url, '/data/startup/full-bark.webp');
  const late = loads[3].onload;
  t.mock.timers.tick(45000);
  assert.equal(loads[3].aborted, true);
  assert.equal(loads[4].url, '/textures/trees/bark-albedo.png');
  assert.equal(trees.full, false);
  await decode(loads[4]);
  late();
  await Promise.resolve();
  assert.equal(trees.full, true);
  assert.equal(trees.textures.bark.image, loads[4]);
  assert.equal(loads.length, 5);
});

await test('a corrupt preview bypasses to high priority PNG and lost upgrades keep the preview through backoff and reconnect', async (t) => {
  const { host, loads, events } = browser(t);
  const trees = preloadTreeTextures(host);
  trees.requestOriginal('bark');
  loads[0].corrupt = true;
  await decode(loads[0], loads[1]);
  assert.equal(trees.usable, false, 'bark alone must not reveal a tree');
  assert.equal(loads[2].url, '/textures/trees/leaf-atlas.png');
  assert.equal(loads[2].fetchPriority, 'high');
  await decode(loads[2]);
  assert.equal(trees.usable, true);
  assert.equal(loads[3].fetchPriority, 'low');
  loads[3].onerror();
  t.mock.timers.tick(199);
  assert.equal(loads.length, 4);
  t.mock.timers.tick(1);
  assert.match(loads[4].url, /\?retry=1$/);
  loads[4].onerror();
  t.mock.timers.tick(800);
  loads[5].onerror();
  assert.equal(preloadTreeTextures(host), trees);
  assert.equal(loads.length, 6);
  assert.equal(trees.usable, true);
  assert.equal(trees.full, false);
  assert.equal(trees.textures.bark.image, loads[1]);
  events.dispatchEvent(new Event('online'));
  assert.equal(loads.length, 7);
  await decode(loads[6]);
  assert.equal(trees.full, true);
  assert.equal(trees.textures.bark.image, loads[6]);
});

await test('a cache hit after a CDN failure can restart only failed maps on renewed demand', async (t) => {
  const { host, loads, events } = browser(t);
  const maps = getCityMaterialLibrary(host);
  await decode(...loads);
  await decode(loads[3], loads[4]);
  loads[5].onerror();
  t.mock.timers.tick(200);
  assert.match(loads[6].url, /orm\.png\?v=[0-9a-f]{12}&retry=1$/);
  loads[6].onerror();
  t.mock.timers.tick(800);
  loads[7].onerror();
  t.mock.timers.tick(10000);
  assert.equal(loads.length, 8, 'no background retry loop');
  assert.equal(getCityMaterialLibrary(host), maps);
  events.dispatchEvent(new Event('online'));
  assert.equal(loads.length, 9);
  await decode(loads[8]);
  assert.equal(maps.fullReady, true);
});

await test('a hung preview falls back and disposal cancels requests, retry timers and late decode callbacks', async (t) => {
  const { host, loads, release, events } = browser(t);
  const trees = preloadTreeTextures(host);
  const delayed = loads[0].onload;
  t.mock.timers.tick(4000);
  assert.equal(loads.length, 4);
  assert(loads.slice(0, 2).every((image) => image.aborted));
  assert(loads.slice(2).every((image) => image.fetchPriority === 'high'));
  delayed();
  loads[2].onerror();
  loads[3].onload();
  release();
  await Promise.resolve();
  events.dispatchEvent(new Event('online'));
  t.mock.timers.tick(60000);
  assert.equal(loads.length, 4);
  assert.equal(loads[3].aborted, true);
  assert.equal(trees.usable, false);
  assert.equal(trees.full, false);
  assert.equal(trees.textures.leaf.image, null);
  assert.equal(trees.textures.bark.image, null);
});

await test('overlapping selections reserve bandwidth until the last primary texture draw', async (t) => {
  const { host, loads } = browser(t);
  const { reservePrimaryTextures } = await import(
    cityModule('progressive-textures')
  );
  const a = reservePrimaryTextures(host);
  const b = reservePrimaryTextures(host);
  const maps = getCityMaterialLibrary(host);
  await decode(...loads);
  assert.equal(maps.ready.value, 1);
  assert.equal(loads.length, 3);
  a();
  a();
  assert.equal(loads.length, 3);
  b();
  assert.equal(loads.length, 6);
  await decode(...loads.slice(3));
  assert.equal(maps.fullReady, true);
});

await test('a cancelled decoder cannot hold the replacement’s upgrades hostage', async (t) => {
  const { host, loads } = browser(t);
  const { reservePrimaryTextures } = await import(
    cityModule('progressive-textures')
  );
  const signal = new AbortController();
  const stale = reservePrimaryTextures(host, signal.signal);
  getCityMaterialLibrary(host);
  await decode(...loads);
  assert.equal(loads.length, 3);
  signal.abort();
  const current = reservePrimaryTextures(host);
  await Promise.resolve();
  assert.equal(loads.length, 3);
  current();
  assert.equal(loads.length, 6);
  stale();
  assert.equal(loads.length, 6);
});

await test('visible tree pixels drive independent leaf and bark upgrades across camera moves and the handoff', async (t) => {
  const { host, loads } = browser(t, true);
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 4000);
  camera.position.set(0, 11, 100);
  Object.assign(host, {
    settings: { quality: 'ultra', trees: true },
    camera,
    vegetation: new THREE.Group(),
    renderer: {
      domElement: { height: 1000 },
      shadowMap: {},
      capabilities: { getMaxAnisotropy: () => 4 },
    },
    data: {},
    elevation: () => 0,
  });
  const trees = [
    { x: 0, z: 0, h: 20, conifer: true, seed: 2 },
    { x: 0, z: 120, h: 20, conifer: true, seed: 3 },
  ];
  const detail = new DetailedTrees(host, trees);
  const maps = preloadTreeTextures(host);
  await decode(...loads);
  for (let i = 0; i < 12; i++) detail.update();
  assert.equal(loads.length, 2, 'the closer tree is behind the camera');
  assert.equal(maps.full, false);
  assert.equal(detail.detailReady, true);
  assert.equal(detail.textureLevel, 'near');
  camera.position.z = 42;
  detail.update();
  assert.equal(loads.length, 3);
  assert.match(loads[2].url, /full-leaf/);
  assert.equal(detail.detailReady, false);
  await decode(loads[2]);
  detail.update();
  assert.equal(detail.textureLevel, 'original-leaf');
  assert.equal(detail.detailReady, true);
  camera.position.z = 26; // below the spatial query's 18m movement threshold
  detail.update();
  assert.equal(loads.length, 4);
  assert.match(loads[3].url, /full-bark/);
  assert.equal(detail.detailReady, false);
  await decode(loads[3]);
  detail.update();
  assert.equal(detail.textureLevel, 'original');
  assert.equal(maps.full, true);
  camera.position.z = 100;
  detail.setRegion(new THREE.Group(), trees);
  detail.update(true, camera);
  detail.setRegion(null);
  assert.equal(detail.textureLevel, 'original');
  assert.equal(loads.length, 4);
  detail.dispose();
});

await test('leaving a close view before its first draw withdraws the queued originals without losing the shared preview', async (t) => {
  const { host, loads } = browser(t, true);
  const { reservePrimaryTextures } = await import(
    cityModule('progressive-textures')
  );
  const release = reservePrimaryTextures(host);
  const trees = preloadTreeTextures(host);
  trees.requestOriginal('leaf');
  trees.requestOriginal('bark');
  await decode(...loads);
  assert.equal(loads.length, 2);
  trees.requestOriginal('bark', false);
  release();
  assert.equal(loads.length, 3);
  assert.match(loads[2].url, /full-leaf/);
  await decode(loads[2]);
  assert.equal(trees.usable, true);
  assert.equal(trees.hasOriginal('bark'), false);
  trees.requestOriginal('bark');
  trees.requestOriginal('bark');
  assert.equal(loads.length, 4);
  await decode(loads[3]);
  assert.equal(trees.full, true);
});
