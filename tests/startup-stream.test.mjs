import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate as next } from 'node:timers/promises';
import { cityModule } from './helpers/city-modules.mjs';
import { packPositions } from '../tools/startup-vertices.mjs';
const { StartupQueue } = await import(cityModule('startup-queue'));
const { readPositions } = await import(cityModule('startup-vertices'));
const { finishSteps, runSteps } = await import(cityModule('startup-steps'));

test('direct focus bypasses an occupied pool and holds new work until rendered', async () => {
  const abort = new AbortController(),
    q = new StartupQueue(abort.signal, 1);
  const pending = Promise.withResolvers(),
    district = Promise.withResolvers(),
    log = [];
  const a = q.background(async () => {
    log.push('active');
    return pending.promise;
  });
  const b = q.background(async () => {
    log.push('next');
  });
  await next();
  const c = q.prioritize(async () => {
    log.push('focus');
    await district.promise;
    log.push('draw');
  });
  pending.resolve();
  await a;
  assert.deepEqual(log, ['active', 'focus']);
  district.resolve();
  await Promise.all([c, b]);
  assert.deepEqual(log, ['active', 'focus', 'draw', 'next']);
});
test('late completion of a superseded view cannot unpause its replacement', async () => {
  const q = new StartupQueue(new AbortController().signal);
  const a = Promise.withResolvers(),
    b = Promise.withResolvers();
  let old,
    started = false;
  const first = q.prioritize(async (signal) => {
    old = signal;
    await a.promise;
  });
  const work = q.background(async () => {
    started = true;
  });
  const second = q.prioritize(async () => b.promise);
  assert(old.aborted);
  a.resolve();
  await first;
  await next();
  assert(!started);
  assert(q.paused);
  b.resolve();
  await Promise.all([second, work]);
  assert(started);
});
test('optional error releases the queue, cancellation aborts, teardown drains without new I/O', async () => {
  const abort = new AbortController(),
    q = new StartupQueue(abort.signal);
  await assert.rejects(
    q.prioritize(async () => {
      throw Error('stale');
    }),
    /stale/,
  );
  assert.equal(await q.background(async () => 1), 1);
  const hold = () =>
    q.prioritize(
      (signal) => new Promise((r) => signal.addEventListener('abort', r)),
    );
  const one = hold();
  q.cancel();
  await one;
  const two = hold();
  const task = q.background(async () => {
    throw Error('must not run');
  });
  abort.abort();
  await Promise.all([two, assert.rejects(task, { name: 'AbortError' })]);
  assert(!q.paused);
});
test('signed vertex wrap, backward references and repeated edges round-trip', () => {
  const xyz = [
    -32767, 0, 32767, 32767, -20, -32767, -32767, 0, 32767, 4096, 133, 7,
  ];
  for (let i = 0; i < 70000; i++)
    xyz.push(i % 32600, i >> 8, i % 2 ? 200 : -200);
  xyz.push(...xyz.slice(0, 6));
  const { bytes, unique } = packPositions(xyz, readPositions);
  const data = new Uint8Array(bytes.length + 5);
  data.set(bytes, 5);
  const { coords, indices, next } = readPositions(
    data.buffer,
    5,
    xyz.length / 3,
    unique,
  );
  assert.equal(next, data.length);
  assert.equal(indices.at(-2), 0);
  assert.equal(indices.at(-1), 1);
  assert.equal(coords[2 * unique], 32767);
});
test('late work has the same result as a synchronous bake, with cleanup on cancellation', async () => {
  function* plan() {
    yield;
    yield;
    return 42;
  }
  assert.equal(await runSteps(plan(), async () => true), finishSteps(plan()));
  let cleaned = false;
  function* costly() {
    try {
      const now = performance.now();
      while (performance.now() - now < 10) {}
      yield;
      throw Error('ran after disposal');
    } finally {
      cleaned = true;
    }
  }
  await runSteps(costly(), async () => false);
  assert(cleaned);
});
