import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { splitDistrict, writePack } from '../tools/startup-pack.mjs';
import { cityModule } from './helpers/city-modules.mjs';

const { readPack } = await import(cityModule('startup-cache'));
const { StartupInputs } = await import(cityModule('startup-inputs'));
const { StartupShortcuts } = await import(cityModule('startup-shortcuts'));
const bytes = gzipSync(Uint8Array.of(2, 0, 0, 0, 123, 125));
const sha = createHash('sha256').update(bytes).digest('hex');
const part = (file) => ({ file, sha });

function districtFixture(t) {
  const folder = mkdtempSync(join(tmpdir(), 'atlas-packet-'));
  t.after(() => rmSync(folder, { recursive: true }));
  const read = (file) => readFileSync(join(folder, file));
  const body = createHash('shake256', { outputLength: 700 * 1024 })
    .update('district')
    .digest();
  const full = writePack(folder, 'detail-12', { x: 600 }, [body]);
  const tile = splitDistrict(folder, 'detail-12', full);
  const files = [tile, ...tile.split.tail].map(({ file }) => file);
  assert.equal(files.length, 4);
  assert(files.every((file) => read(file).length <= 192 * 1024));
  assert.deepEqual(Buffer.concat(files.map(read)), read(full.file));
  return { tile, body, files, read };
}

await test('large districts retry only a corrupt fragment and verify the original stream in order', async (t) => {
  const { tile, body, files, read } = districtFixture(t);
  const signal = new AbortController().signal;
  const requests = [];
  let active = 0;
  let peak = 0;
  let corrupt = true;
  t.mock.method(globalThis, 'fetch', async (url, { cache, priority }) => {
    const file = url.split('/').at(-1);
    requests.push([file, cache]);
    assert.equal(priority, 'high');
    peak = Math.max(peak, ++active);
    await new Promise(setImmediate);
    active--;
    return new Response(corrupt && file === files[2] ? 'stale' : read(file));
  });
  await assert.rejects(readPack(tile, signal, true), /Stale startup section/);
  corrupt = false;
  const packet = await readPack(tile, signal, true);
  assert.equal(peak, 2);
  assert.deepEqual(requests, [
    ...files.map((file) => [file, 'default']),
    [files[2], 'reload'], // one repair while the foreground slot is held
    [files[2], 'reload'], // subsequent attempt after district backoff
  ]);
  assert.deepEqual(packet.meta, { x: 600 });
  assert.deepEqual(Buffer.from(packet.buffer), body);
  tile.split.tail.reverse();
  await assert.rejects(readPack(tile, signal, true), /fragment order/);
});

await test('a selected shortcut promotes remaining fragments in place without restarting the prediction', async (t) => {
  const { tile, files, read } = districtFixture(t);
  const walk = { ...tile, x: 1200, z: 0 };
  const shortcuts = new StartupShortcuts([walk], {
    background: (run) => run(),
  });
  t.after(() => shortcuts.dispose());
  const first = Promise.withResolvers();
  const started = Promise.withResolvers();
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, { priority }) => {
    const file = url.split('/').at(-1);
    requests.push([file, priority]);
    if (requests.length === 1) {
      started.resolve();
      await first.promise;
    }
    return new Response(read(file));
  });
  shortcuts.interactive();
  shortcuts.start(Promise.resolve());
  await started.promise;
  shortcuts.select('walk');
  const selected = shortcuts.read(walk, new AbortController().signal);
  first.resolve();
  await selected;
  assert.deepEqual(requests, [
    [files[0], 'low'],
    ...files.slice(1).map((file) => [file, 'high']),
  ]);
});

await test('cancelling a serial prediction preserves verified fragments for the next selection', async (t) => {
  const { tile, body, files, read } = districtFixture(t);
  const prediction = new AbortController();
  const blocked = Promise.withResolvers();
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, { signal, priority }) => {
    const file = url.split('/').at(-1);
    requests.push([file, priority]);
    if (requests.length === 2) {
      blocked.resolve();
      await new Promise((_, reject) =>
        signal.addEventListener('abort', () => reject(signal.reason)),
      );
    }
    return new Response(read(file));
  });
  const pending = readPack(tile, prediction.signal);
  await blocked.promise;
  prediction.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  const packet = await readPack(tile, new AbortController().signal, true);
  assert.deepEqual(Buffer.from(packet.buffer), body);
  assert.deepEqual(requests, [
    [files[0], 'low'],
    [files[1], 'low'],
    ...files.slice(1).map((file) => [file, 'high']),
  ]);
});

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

await test('a transient bad fragment recovers without releasing the foreground slot', async (t) => {
  const { tile, body, files, read } = districtFixture(t);
  const last = files.at(-1);
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, { cache, priority }) => {
    const file = url.split('/').at(-1);
    requests.push([file, cache]);
    assert.equal(priority, 'high');
    return new Response(
      file === last && cache === 'default' ? 'bad' : read(file),
    );
  });
  const packet = await readPack(tile, new AbortController().signal, true);
  assert.deepEqual(Buffer.from(packet.buffer), body);
  assert.deepEqual(requests, [
    ...files.map((f) => [f, 'default']),
    [last, 'reload'],
  ]);
});
