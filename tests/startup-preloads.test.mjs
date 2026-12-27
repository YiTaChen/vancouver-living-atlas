import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { setImmediate as flush } from 'node:timers/promises';
import { overviewPreloads } from '../lib/city/startup-preloads.ts';
import { splitOverview, writePack } from '../tools/startup-pack.mjs';
import { cityModule } from './helpers/city-modules.mjs';

// Supply the same manifest object the engine gets from canStream().
const manifest = {};
globalThis.__CITY_PACK__ = manifest;
const { readPack } = await import(cityModule('startup-cache'));
delete globalThis.__CITY_PACK__;

function fixture(t, length = 1950 * 1024) {
  const folder = mkdtempSync(join(tmpdir(), 'atlas-overview-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const read = (url) => readFileSync(join(folder, url.split('/').at(-1)));
  const body = createHash('shake256', { outputLength: length })
    .update('opening camera')
    .digest();
  const full = writePack(folder, 'overview', { trees: 62 }, [body]);
  const overview = splitOverview(folder, full);
  manifest.overview = overview;
  const urls = overviewPreloads(overview);
  const load = (signal = new AbortController().signal) =>
    readPack(overview, signal);
  return { read, body, full, overview, urls, load };
}

await test('unbaked and small overviews need zero and one preload respectively', async (t) => {
  assert.deepEqual(overviewPreloads(null), []);
  const { full, overview, read, urls, load, body } = fixture(t, 1024);
  assert.equal(overview, full);
  assert.deepEqual(urls, ['/data/startup/' + full.file]);
  t.mock.method(globalThis, 'fetch', async (url) => new Response(read(url)));
  assert.deepEqual(Buffer.from((await load()).buffer), body);
});

await test('the four opening requests match the HTML, preserving the complete gzip and decoded geometry', async (t) => {
  const { read, body, full, urls, load } = fixture(t);
  assert.equal(new Set(urls).size, 4);
  assert(urls.every((url) => read(url).length <= 512 * 1024));
  assert.deepEqual(Buffer.concat(urls.map(read)), read(full.file));
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, { priority }) => {
    requests.push([url, priority]);
    await flush();
    return new Response(read(url));
  });
  const result = load();
  assert.deepEqual(
    requests,
    urls.map((url) => [url, 'high']),
  );
  const packet = await result;
  assert.deepEqual(packet.meta, { trees: 62 });
  assert.deepEqual(Buffer.from(packet.buffer), body);
  assert.equal(requests.length, 4);
});

await test('a larger future overview caps concurrency and repairs only a damaged fragment', async (t) => {
  const { read, body, overview, urls, load } = fixture(t, 2200 * 1024);
  assert.equal(urls.length, 4);
  const last = '/data/startup/' + overview.split.tail.at(-1).file;
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, { cache }) => {
    requests.push([url, cache]);
    await flush();
    return new Response(
      url === urls[1] && cache !== 'reload' ? 'stale' : read(url),
    );
  });
  const result = load();
  assert.deepEqual(
    requests,
    urls.map((url) => [url, 'default']),
  );
  assert.deepEqual(Buffer.from((await result).buffer), body);
  assert.deepEqual(requests.slice(4), [
    [urls[1], 'reload'],
    [last, 'default'],
  ]);
  overview.split.tail.reverse();
  await assert.rejects(load(), /fragment order/);
});

await test('slow opening transfers can keep making progress well beyond a district deadline', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { read, body, load } = fixture(t);
  const pending = [];
  t.mock.method(
    globalThis,
    'fetch',
    async (url, { signal }) =>
      new Response(
        new ReadableStream({
          start(stream) {
            pending.push({ stream, signal, bytes: read(url) });
          },
        }),
      ),
  );
  const result = load();
  await flush();
  for (let i = 0; i < 3; i++) {
    t.mock.timers.tick(12000);
    for (const { stream, signal, bytes } of pending) {
      assert.equal(signal.aborted, false);
      stream.enqueue(bytes.subarray(i * 128, (i + 1) * 128));
    }
    await flush();
  }
  for (const { stream, bytes } of pending) {
    stream.enqueue(bytes.subarray(384));
    stream.close();
  }
  assert.deepEqual(Buffer.from((await result).buffer), body);
  assert.equal(pending.length, 4);
});

await test('only the stalled fragment is retried, bypassing its original preload', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { urls, read, body, load } = fixture(t);
  const requests = [];
  let stalled;
  t.mock.method(
    globalThis,
    'fetch',
    async (url, { cache, priority, signal }) => {
      requests.push([url, cache, priority]);
      if (url === urls[2] && !stalled) {
        stalled = signal;
        return new Promise((_, reject) =>
          signal.addEventListener('abort', () => reject(signal.reason)),
        );
      }
      return new Response(read(url));
    },
  );
  const result = load();
  await flush();
  t.mock.timers.tick(14999);
  assert.equal(stalled.aborted, false);
  t.mock.timers.tick(1);
  assert.equal(stalled.aborted, true);
  await flush();
  t.mock.timers.tick(180);
  assert.deepEqual(Buffer.from((await result).buffer), body);
  assert.deepEqual(requests.slice(4), [[urls[2], 'reload', 'high']]);
});

await test('aborting startup cancels all in-flight overview fragments without retrying', async (t) => {
  const { load } = fixture(t);
  const controller = new AbortController();
  const signals = [];
  t.mock.method(globalThis, 'fetch', async (_, { signal }) => {
    signals.push(signal);
    return new Promise((_, reject) =>
      signal.addEventListener('abort', () => reject(signal.reason)),
    );
  });
  const result = load(controller.signal);
  controller.abort();
  await assert.rejects(result, { name: 'AbortError' });
  assert.equal(signals.length, 4);
  assert(signals.every((signal) => signal.aborted));
});
