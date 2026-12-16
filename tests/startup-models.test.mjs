import test from 'node:test';
import assert from 'node:assert/strict';
import { cityModule } from './helpers/city-modules.mjs';
const { StartupModels } = await import(cityModule('startup-models'));
const flush = () => new Promise((resolve) => setImmediate(resolve));

await test('Waterfront prefetch keeps a progressing response past four seconds and gives the city the same bytes', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const city = new AbortController();
  const models = new StartupModels(city.signal);
  let input, signal;
  const stream = new ReadableStream({
    start(controller) {
      input = controller;
    },
  });
  const network = t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.match(url, /waterfront\.json$/);
    assert.equal(init.cache, 'no-cache');
    signal = init.signal;
    return new Response(stream);
  });
  models.warm('waterfront');
  await flush();
  for (const byte of [1, 2, 3]) {
    t.mock.timers.tick(3000);
    input.enqueue(Uint8Array.of(byte));
    await flush();
    assert(!signal.aborted);
  }
  input.close();
  models.warm('waterfront');
  assert.deepEqual(
    new Uint8Array(await models.take('waterfront')),
    Uint8Array.of(1, 2, 3),
  );
  assert.equal(network.mock.callCount(), 1);
  city.abort();
});
await test('a failed preview is retryable, and late cancellation cannot remove a new visit', async (t) => {
  const city = new AbortController();
  const models = new StartupModels(city.signal);
  const errors = Promise.withResolvers();
  let attempts = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    attempts++;
    if (attempts === 1) return new Response(null, { status: 404 });
    if (attempts === 2) return errors.promise;
    return new Response('ok');
  });
  models.warm('skytrain');
  await flush();
  models.warm('skytrain');
  models.cancel();
  models.warm('skytrain');
  errors.reject(new Error('cancelled'));
  await flush();
  assert.equal(attempts, 3);
  assert.equal(
    new TextDecoder().decode(await models.take('main-street-science-world')),
    'ok',
  );
  city.abort();
  models.warm('waterfront');
  assert.equal(attempts, 3);
});
