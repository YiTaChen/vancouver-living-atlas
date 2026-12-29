import assert from 'node:assert/strict';
import test from 'node:test';
import { cityModule } from './helpers/city-modules.mjs';

const { AutoSceneMemory } = await import(cityModule('auto-scene-memory'));
const low = { quality: 'balanced', resolutionScale: 0.65 };
const high = { quality: 'high', resolutionScale: 1 };
const gallery = 'orbit:gallery:-12,6/winter|night=1';
const day = 86_400_000;

function storage(raw = null) {
  return {
    writes: 0,
    raw,
    getItem() {
      return this.raw;
    },
    setItem(key, value) {
      this.raw = value;
      this.writes++;
    },
  };
}

test('scene hints are immediate, coalesced off the frame and safe to flush on shutdown', (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 10 * day });
  const store = storage();
  const memory = new AutoSceneMemory(store);
  const input = { ...high, extra: 'do not save' };
  memory.remember(gallery, input);
  input.quality = 'ultra';
  memory.read(gallery).quality = 'balanced';
  assert.deepEqual(memory.read(gallery), high);
  memory.remember('drive', high);
  memory.remember('drive', low);
  assert.equal(store.writes, 0);
  t.mock.timers.tick(2000);
  assert.equal(store.writes, 1);
  assert.ok(!store.raw.includes('extra'));
  const reloaded = new AutoSceneMemory(store);
  assert.deepEqual(reloaded.read(gallery), high);
  assert.deepEqual(reloaded.read('drive'), low);
  reloaded.remember('drive', low);
  reloaded.flush();
  assert.equal(store.writes, 1);
  reloaded.remember('drive', high);
  reloaded.flush();
  t.mock.timers.tick(2000);
  assert.equal(store.writes, 2);
  assert.deepEqual(new AutoSceneMemory(store).read('drive'), high);
});

test('retains 48 recently visited scenes without extending stale measurements', (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 10 * day });
  const store = storage();
  const memory = new AutoSceneMemory(store);
  for (let i = 0; i < 48; i++) memory.remember('scene:' + i, low);
  memory.flush();
  t.mock.timers.tick(day);
  memory.read('scene:0');
  memory.remember('scene:48', high);
  memory.flush();
  for (const cache of [memory, new AutoSceneMemory(store)]) {
    assert.deepEqual(cache.read('scene:0'), low);
    assert.equal(cache.read('scene:1'), undefined);
    assert.deepEqual(cache.read('scene:48'), high);
  }
  t.mock.timers.tick(6 * day);
  assert.equal(memory.read('scene:0'), undefined);
  const reloaded = new AutoSceneMemory(store);
  assert.equal(reloaded.read('scene:0'), undefined);
  assert.deepEqual(reloaded.read('scene:48'), high);
});

test('rejects invalid tiers, keys, timestamps and incompatible or damaged data', () => {
  const now = Date.now();
  const entry = { ...high, key: 'orbit', sampled: now, used: now };
  const valid = { version: 1, entries: [entry] };
  for (const raw of [
    '{',
    '[]',
    JSON.stringify({ ...valid, version: 2 }),
    JSON.stringify({ ...valid, entries: Array(49).fill(entry) }),
    ...[
      { quality: 'ultra' },
      { resolutionScale: '1' },
      { resolutionScale: 0.64 },
      { sampled: now + day, used: now + day },
      { used: now - 1 },
    ].map((p) => JSON.stringify({ ...valid, entries: [{ ...entry, ...p }] })),
  ])
    assert.equal(new AutoSceneMemory(storage(raw)).read('orbit'), undefined);
  const store = storage('{');
  const memory = new AutoSceneMemory(store);
  for (const key of [
    '__proto__',
    'constructor',
    'prototype',
    '',
    'x'.repeat(193),
  ]) {
    memory.remember(key, high);
    assert.equal(memory.read(key), undefined);
  }
  memory.remember('orbit', { quality: 'ultra', resolutionScale: 1 });
  assert.equal(memory.read('orbit'), undefined);
  memory.remember('orbit', high);
  memory.flush();
  assert.deepEqual(new AutoSceneMemory(store).read('orbit'), high);
});

test('merges newer hints from another tab and preserves the session without storage', (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: day });
  const store = storage();
  const a = new AutoSceneMemory(store);
  a.remember(gallery, low);
  a.flush();
  const b = new AutoSceneMemory(store);
  t.mock.timers.tick(20);
  a.remember('walk', low);
  a.remember(gallery, high);
  a.flush();
  b.remember('drive', low);
  b.flush();
  const loaded = new AutoSceneMemory(store);
  assert.deepEqual(loaded.read(gallery), high);
  assert.deepEqual(loaded.read('walk'), low);
  assert.deepEqual(loaded.read('drive'), low);
  const blocked = () => {
    throw new Error('disabled');
  };
  globalThis.window = {
    get localStorage() {
      return blocked();
    },
  };
  t.after(() => {
    delete globalThis.window;
  });
  for (const backend of [
    null,
    undefined,
    { getItem: blocked, setItem: blocked },
    { getItem: () => null, setItem: blocked },
  ]) {
    const memory = new AutoSceneMemory(backend);
    memory.remember(gallery, high);
    memory.flush();
    assert.deepEqual(memory.read(gallery), high);
  }
});
