import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { cityModule } from './helpers/city-modules.mjs';

const { readPack } = await import(cityModule('startup-cache'));
const { StartupInputs } = await import(cityModule('startup-inputs'));
const bytes = gzipSync(Uint8Array.of(2, 0, 0, 0, 123, 125));
const sha = createHash('sha256').update(bytes).digest('hex');
const part = (file) => ({ file, sha });

await test('an invalid cached HTTP 200 is bypassed until a verified replacement arrives', async (t) => {
  const signal = new AbortController().signal;
  const tile = part('tile');
  const modes = [];
  t.mock.method(globalThis, 'fetch', async (_url, { cache }) => {
    modes.push(cache);
    return new Response(modes.length === 1 ? 'stale' : bytes);
  });
  await assert.rejects(readPack(tile, signal), /Stale startup section/);
  await readPack(part('other'), signal);
  await readPack(tile, signal);
  await readPack(tile, signal);
  assert.deepEqual(modes, ['default', 'default', 'reload', 'default']);
});

await test('a slow collision fallback stops when shared GIS wins without interrupting other layers', async (t) => {
  const life = new AbortController();
  const shared = Promise.withResolvers();
  const started = Promise.withResolvers();
  const queue = { background: (run) => run() };
  let downloads = 0;
  t.mock.method(globalThis, 'fetch', async (url, { signal }) => {
    if (!url.endsWith('/collision')) return new Response(bytes);
    downloads++;
    started.resolve(signal);
    await new Promise((_, reject) =>
      signal.addEventListener('abort', () => reject(signal.reason), {
        once: true,
      }),
    );
  });
  const inputs = new StartupInputs(
    {
      water: part('water'),
      roads: part('roads'),
      air: part('air'),
      collision: part('collision'),
    },
    life.signal,
    shared.promise,
    queue,
    () => true,
  );
  const moving = inputs.prepare(false, false);
  const signal = await started.promise;
  assert.equal(signal.aborted, false);
  shared.resolve();
  const data = await moving;
  assert.equal(signal.aborted, true);
  assert.equal(life.signal.aborted, false);
  assert.equal(data.collision, undefined);
  assert.deepEqual(data.roads, {});
  assert.deepEqual((await inputs.prepare(true, false)).air, {});
  assert.equal(downloads, 1);
});
