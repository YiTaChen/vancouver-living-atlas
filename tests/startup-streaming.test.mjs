import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { cityModule } from './helpers/city-modules.mjs';

const { DistrictFocus } = await import(cityModule('startup-focus'));
const { DistrictLayer, visibleStreetSlots } = await import(
  cityModule('startup-residency')
);
const { DistrictMask } = await import(cityModule('startup-mask'));
const { StartupShortcuts } = await import(cityModule('startup-shortcuts'));
const { transfer } = await import(cityModule('startup-transfer'));
const cells = Array.from({ length: 30 }, (_, i) => ({ x: i * 600, z: 0 }));
const [first, second, third] = cells;

await test('wide viewpoints can request non-adjacent cells and anticipate the next edge', () => {
  const focus = new DistrictFocus(cells);
  const all = focus.plan(first, 0, first, first, () => true, [], 12);
  assert.equal(all.length, 12);
  assert.equal(all.at(-1), cells[11]);
  focus.plan(first, 100, { x: 220, z: 0 }, first, () => false, [], 4);
  assert.deepEqual(
    focus.plan(first, 200, { x: 248, z: 0 }, first, () => false, [], 4),
    [first],
  );
  assert.deepEqual(focus.prefetch, [second]);
  assert.deepEqual(
    focus.plan(third, 250, third, third, () => false, [], 4),
    [third],
  );
  assert.deepEqual(focus.prefetch, []);
});

await test('fallback masking is independent for terrain, exact street grid and complete building owners', () => {
  const mask = new DistrictMask(cells);
  mask.update([first], [second]);
  const data = mask.texture.image.data;
  assert.equal(data[4 * (8 + 16 * 8)], 255);
  assert.equal(data[4 * (8 + 16 * 8) + 1], 0);
  assert.equal(data[4 * (9 + 16 * 8) + 1], 255);
  assert.equal(data[4 + 2], 0);
  assert.equal(data[8 + 2], 255);
  mask.update([], []);
  assert(data.every((v) => v === 0));
  mask.texture.dispose();
});

await test('an in-flight edge promotes in place, survives a held replacement, and evicts old GPU owners once', async () => {
  const hold = Promise.withResolvers();
  const released = new Set(),
    drawn = new Set(),
    calls = [];
  const layer = new DistrictLayer(
    8,
    async (d) => {
      calls.push(d);
      if (d === second) await hold.promise;
      return d;
    },
    (v, show) => (show ? drawn.add(v) : drawn.delete(v)),
    (v) => {
      assert(!released.has(v));
      released.add(v);
      drawn.delete(v);
    },
    () => {},
  );
  const signal = new AbortController().signal;
  await layer.select(first, signal);
  layer.show([first]);
  const published = [];
  layer.fill([first, second], 0, () => published.push('fill'));
  const pending = layer
    .select(second, signal)
    .then(() => published.push('select'));
  layer.show([second]);
  assert(drawn.has(first));
  await assert.rejects(layer.select(first, AbortSignal.abort()), {
    name: 'AbortError',
  });
  hold.resolve();
  await pending;
  assert.deepEqual(calls, [first, second]);
  assert.deepEqual(published, ['select']);
  for (const c of cells.slice(2)) {
    await layer.select(c, signal);
    layer.show([c]);
    assert(drawn.has(c) && layer.size <= 8 && drawn.size <= 3);
  }
  assert.equal(released.size, cells.length - 8);
  layer.dispose();
  assert.equal(released.size, cells.length);
  assert.equal(drawn.size, 0);
});

await test('a first replacement draw overlaps the submitted owners, including on cache hits', async () => {
  const drawn = new Set();
  const layer = new DistrictLayer(
    5,
    async (cell) => cell,
    (cell, show) => (show ? drawn.add(cell) : drawn.delete(cell)),
    (cell) => assert(!drawn.has(cell), 'an attached owner was evicted'),
    () => {},
  );
  const signal = new AbortController().signal;
  await layer.select(first, signal);
  await layer.select(second, signal);
  layer.show([first]);
  layer.submitted();
  layer.show([second]);
  layer.show([second]);
  assert.deepEqual(
    drawn,
    new Set([first, second]),
    'waiting for a slow street material',
  );
  layer.submitted();
  layer.show([second]);
  assert.deepEqual(drawn, new Set([second]));
  for (let i = 2; i < cells.length; i++) {
    await layer.select(cells[i], signal);
    layer.show([cells[i]]);
    assert(drawn.has(cells[i - 1]) && drawn.has(cells[i]));
    assert(layer.size <= 5 && drawn.size <= 4);
    layer.submitted();
  }
  layer.show([]);
  layer.dispose();
  assert.equal(drawn.size, 0);
});

await test('forecasts use spare slots only, are never drawn early and promote without a second transfer', async () => {
  const gate = Promise.withResolvers();
  const calls = [];
  const layer = new DistrictLayer(
    4,
    async (cell, signal, urgent) => {
      calls.push([cell, urgent]);
      if (cell === third) await gate.promise;
      signal.throwIfAborted();
      return cell;
    },
    () => {},
    () => {},
    () => {},
  );
  const signal = new AbortController().signal;
  await layer.select(first, signal);
  layer.show([first]);
  const forecast = [second, third, cells[3]];
  const premature = () => assert.fail('published a prediction');
  layer.fill([first], 0, premature, forecast);
  await new Promise(setImmediate);
  assert.equal(layer.get(second), second);
  assert.deepEqual(layer.visible, [first]);
  assert(layer.covers([first]) && !layer.covers([second]));
  layer.fill([first], 1, premature, forecast);
  const promoted = layer.select(third, signal);
  gate.resolve();
  await promoted;
  layer.show([first, second, third]);
  layer.fill([first, second, third], 2, premature, [cells[3]]);
  assert.deepEqual(calls, [
    [first, true],
    [second, false],
    [third, false],
  ]);
  assert.equal(layer.spare, 0);
  assert(layer.latencyMs > 0);
  layer.dispose();
});

await test('a missing visible district cancels unrelated speculation and safely drops its late decode', async () => {
  const gate = Promise.withResolvers();
  let prediction;
  const released = [];
  const layer = new DistrictLayer(
    5,
    async (cell, signal) => {
      if (cell === second) {
        prediction = signal;
        await gate.promise;
      }
      return cell;
    },
    () => {},
    (cell) => released.push(cell),
    () => {},
  );
  await layer.select(first, new AbortController().signal);
  layer.show([first]);
  layer.fill([first], 0, () => assert.fail('published a stale forecast'), [
    second,
  ]);
  const visible = Promise.withResolvers();
  layer.fill([first, third], 1, visible.resolve, [second]);
  assert(prediction.aborted);
  assert.equal(await visible.promise, third);
  gate.resolve();
  await new Promise(setImmediate);
  assert.deepEqual(released, [second]);
  assert.equal(layer.get(second), undefined);
  layer.dispose();
});

await test('rapid returns, out-of-order decodes and clearing the destination never strand a new owner', async () => {
  const jobs = [],
    released = [];
  const layer = new DistrictLayer(
    5,
    async (cell, signal) => {
      const gate = Promise.withResolvers();
      const job = { cell, signal, gate };
      jobs.push(job);
      // A worker may still reply after its consumer cancelled.
      await gate.promise;
      return job;
    },
    () => {},
    (job) => released.push(job),
    () => {},
  );
  const queue = new (await import(cityModule('startup-queue'))).StartupQueue(
    new AbortController().signal,
  );
  const submitted = [];
  const choose = (cell) =>
    queue.prioritize(async (signal) => {
      try {
        await layer.select(cell, signal);
        layer.show([cell]);
        layer.submitted();
        submitted.push(cell);
      } catch (error) {
        assert(signal.aborted && error.name === 'AbortError');
      }
    });
  const initial = choose(first);
  jobs[0].gate.resolve();
  await initial;
  layer.fill([first], 0, () => assert.fail('published old forecast'), [second]);
  const old = choose(second);
  const next = choose(third);
  const replacement = choose(second);
  assert.equal(jobs.length, 4, 'first selection adopted its forecast');
  assert(jobs[1].signal.aborted && jobs[2].signal.aborted);
  assert(layer.covers([first]));
  jobs[1].gate.resolve();
  await old;
  assert(queue.selecting && !jobs[3].signal.aborted);
  jobs[3].gate.resolve();
  await replacement;
  jobs[2].gate.resolve();
  await next;
  assert(!queue.selecting && !queue.paused);
  assert.equal(layer.get(second), jobs[3]);
  assert.deepEqual(submitted, [first, second]);
  layer.fill([second], 1, () => assert.fail('published a cleared request'), [
    third,
  ]);
  layer.retain([]);
  layer.show([]);
  assert(jobs[4].signal.aborted);
  const fresh = choose(third);
  jobs[5].gate.resolve();
  await fresh;
  jobs[4].gate.resolve();
  await new Promise(setImmediate);
  assert(layer.covers([third]));
  assert.equal(layer.get(third), jobs[5]);
  assert.deepEqual(released, [jobs[1], jobs[2], jobs[4]]);
  layer.dispose();
  assert.equal(new Set(released).size, jobs.length);
  assert.equal(released.length, jobs.length);
});

await test('overlapping street packets requires fast measured loads, ample bandwidth and normal graphics', () => {
  const fast = { effectiveType: '4g', downlink: 10 };
  assert.equal(visibleStreetSlots(fast, false, 400), 2);
  assert.equal(visibleStreetSlots(undefined, false, 350), 2);
  assert.equal(visibleStreetSlots(undefined, false, 600), 1);
  assert.equal(visibleStreetSlots(fast, true, 100), 1);
  assert.equal(visibleStreetSlots(fast, false, 0), 1);
  assert.equal(visibleStreetSlots(fast, false, 1200), 1);
  for (const override of [
    { saveData: true },
    { downlink: 1 },
    { effectiveType: '3g' },
    { effectiveType: 'slow-2g' },
  ])
    assert.equal(visibleStreetSlots({ ...fast, ...override }, false, 100), 1);
});

await test('two visible streets overlap only after submission, refill on arrival and yield to a new selection', async () => {
  const jobs = [];
  const layer = new DistrictLayer(
    8,
    async (cell, signal) => {
      if (cell === first) return cell;
      const gate = Promise.withResolvers();
      jobs.push({ cell, signal, gate });
      await gate.promise;
      return cell;
    },
    () => {},
    () => {},
    () => {},
  );
  const signal = new AbortController().signal;
  await layer.select(first, signal);
  const visible = cells.slice(0, 4);
  const ready = [];
  const fill = () =>
    layer.fill(
      visible,
      0,
      (d) => {
        ready.push(d);
        layer.show(visible);
      },
      cells.slice(4, 7),
      2,
    );
  layer.show(visible);
  fill();
  assert.equal(
    jobs.length,
    1,
    'no overlap until the primary actually rendered',
  );
  layer.submitted();
  fill();
  fill();
  assert.deepEqual(
    jobs.map((j) => j.cell),
    [second, third],
  );
  jobs[1].gate.resolve();
  await new Promise(setImmediate);
  fill();
  assert.deepEqual(
    jobs.map((j) => j.cell),
    [second, third, cells[3]],
  );
  const selected = layer.select(cells[3], signal);
  assert(jobs[0].signal.aborted && !jobs[2].signal.aborted);
  for (const job of jobs) job.gate.resolve();
  await selected;
  assert.deepEqual(ready, [third]);
  assert.equal(layer.get(cells[3]), cells[3]);
  layer.show([cells[3]]);
  layer.submitted();
  layer.fill(
    [cells[3]],
    0,
    () => assert.fail('speculation published'),
    cells.slice(4, 7),
    2,
  );
  assert.equal(jobs.length, 4, 'predictions remain serial');
  jobs[3].gate.resolve();
  await new Promise(setImmediate);
  layer.dispose();
});

function presetReader(t) {
  const bytes = gzipSync(Uint8Array.of(2, 0, 0, 0, 123, 125, 42));
  const sha = createHash('sha256').update(bytes).digest('hex');
  const walk = { ...third, file: 'walk.bin', sha };
  const drive = { ...second, file: 'drive.bin', sha };
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, { signal, priority }) => {
    const gate = Promise.withResolvers();
    requests.push({ url, signal, priority, finish: gate.resolve });
    // An aborted transfer can settle after a replacement has started.
    await gate.promise;
    return new Response(bytes);
  });
  let lane;
  const shortcuts = new StartupShortcuts([walk, drive], {
    paused: false,
    background: (run) => (lane = run()),
  });
  shortcuts.interactive();
  t.after(() => shortcuts.dispose());
  return { shortcuts, requests, walk, drive, lane: () => lane };
}

await test('a slow preset district is skipped by prediction and reused by a shortcut', async (t) => {
  const { shortcuts, requests, walk, lane } = presetReader(t);
  let now = 0;
  t.mock.method(performance, 'now', () => now);
  const signal = new AbortController().signal;
  const first = shortcuts.read(walk, signal);
  now += 1200;
  shortcuts.start(Promise.resolve());
  await new Promise(setImmediate);
  assert.deepEqual(
    requests.map(({ url, priority }) => [url, priority]),
    [
      ['/data/startup/walk.bin', 'high'],
      ['/data/startup/drive.bin', 'low'],
    ],
  );
  requests[1].finish();
  await lane();
  shortcuts.select('walk');
  assert.equal(requests.length, 2);
  requests[0].finish();
  const loaded = await first;
  assert.equal(await shortcuts.read(walk, signal), loaded);
  assert.equal(requests.length, 2);
});

await test('a cancelled preset cannot erase a replacement or abort its other reader', async (t) => {
  const { shortcuts, requests, walk } = presetReader(t);
  const old = new AbortController();
  const stale = shortcuts.read(walk, old.signal, false);
  old.abort();
  assert(requests[0].signal.aborted);
  const edge = new AbortController();
  const pending = shortcuts.read(walk, edge.signal, false);
  requests[0].finish();
  await assert.rejects(stale, { name: 'AbortError' });
  const selected = shortcuts.read(walk, new AbortController().signal);
  edge.abort();
  assert.equal(requests.length, 2);
  assert(!requests[1].signal.aborted);
  requests[1].finish();
  await assert.rejects(pending, { name: 'AbortError' });
  assert.deepEqual([...new Uint8Array((await selected).buffer)], [42]);
});

await test('a shortcut prediction can still be cancelled and the new selection joins its high priority transfer', async (t) => {
  const { shortcuts, requests, drive } = presetReader(t);
  shortcuts.select('walk');
  shortcuts.select('drive');
  const stale = new AbortController();
  const cancelled = shortcuts.read(drive, stale.signal);
  stale.abort();
  const read = shortcuts.read(drive, new AbortController().signal);
  assert.equal(requests.length, 2);
  assert(requests[0].signal.aborted);
  assert.equal(requests[1].priority, 'high');
  assert(!requests[1].signal.aborted);
  for (const request of requests) request.finish();
  await assert.rejects(cancelled, { name: 'AbortError' });
  await read;
});

await test('a failed foreground can recover on a later frame without another selection', async () => {
  let attempts = 0;
  const layer = new DistrictLayer(
    5,
    async (d) => {
      if (++attempts === 1) throw Error('stale');
      return d;
    },
    () => {},
    () => {},
    () => {},
  );
  await assert.rejects(layer.select(first, new AbortController().signal));
  layer.fill([first], performance.now(), () =>
    assert.fail('unexpected immediate retry'),
  );
  assert.equal(attempts, 1);
  const done = Promise.withResolvers();
  layer.fill([first], performance.now() + 1000, done.resolve);
  assert.equal(await done.promise, first);
  layer.dispose();
});

await test('slow progress extends the idle timeout, transient HTTP errors retry and abort releases waiting work', async () => {
  let count = 0;
  const signal = new AbortController().signal;
  const result = await transfer('/test', signal, true, 250, async () => {
    if (++count === 1) return new Response('', { status: 503 });
    return new Response(
      new ReadableStream({
        async start(controller) {
          for (let i = 0; i < 5; i++) {
            await new Promise((resolve) => setTimeout(resolve, 75));
            controller.enqueue(Uint8Array.of(i));
          }
          controller.close();
        },
      }),
    );
  });
  assert.deepEqual([...new Uint8Array(result)], [0, 1, 2, 3, 4]);
  assert.equal(count, 2);
  const cancel = new AbortController();
  const pending = transfer(
    '/test',
    cancel.signal,
    true,
    400,
    async () => new Response('', { status: 503 }),
  );
  setTimeout(() => cancel.abort(), 5);
  await assert.rejects(pending, { name: 'AbortError' });
});

await test('a slow selection releases background slots but a new selection can still cancel it', async () => {
  const { StartupQueue } = await import(cityModule('startup-queue'));
  const queue = new StartupQueue(new AbortController().signal);
  const held = Promise.withResolvers();
  let operation;
  const foreground = queue.prioritize(async (signal) => {
    operation = signal;
    await held.promise;
  }, 20);
  assert(queue.paused);
  assert.equal(await queue.background(async () => 42), 42);
  assert(!queue.paused && queue.selecting && !operation.aborted);
  await queue.prioritize(async () => {});
  assert(operation.aborted);
  held.resolve();
  await foreground;
  assert(!queue.paused && !queue.selecting);
});

await test('a full-sized placeholder set does not signal completion, even with the destination cached', async () => {
  const layer = new DistrictLayer(
    8,
    async (d) => ({ d, ready: d !== third }),
    () => {},
    () => {},
    () => {},
  );
  const signal = new AbortController().signal;
  for (const cell of [first, second, third]) await layer.select(cell, signal);
  layer.show([first, second]);
  const wanted = [second, third];
  assert.equal(layer.visible.length, wanted.length);
  assert(!layer.covers(wanted));
  layer.show(wanted);
  assert(layer.covers(wanted));
  assert(!layer.covers(wanted, (v) => v.ready));
  layer.get(third).ready = true;
  assert(layer.covers(wanted, (v) => v.ready));
  layer.show([cells[3]]);
  assert(
    layer.covers(wanted),
    'old draws survive a shrinking viewport until the new tile arrives',
  );
  layer.dispose();
});

await test('a stationary district can recover from repeated failures, after backoff or reconnection', async () => {
  for (const reconnect of [false, true]) {
    let attempts = 0;
    const layer = new DistrictLayer(
      8,
      async () => {
        if (++attempts <= 4) throw Error('temporary outage');
        return first;
      },
      () => {},
      () => {},
      () => {},
    );
    await assert.rejects(layer.select(first, new AbortController().signal));
    for (let i = 0; i < 3; i++) {
      layer.fill([first], performance.now() + 35000, () =>
        assert.fail('unverified response published'),
      );
      await new Promise(setImmediate);
    }
    layer.fill([first], performance.now(), () =>
      assert.fail('immediate retry'),
    );
    assert.equal(attempts, 4);
    if (reconnect) layer.reconnect();
    const drawn = [];
    layer.fill([first], performance.now() + (reconnect ? 0 : 35000), (d) =>
      drawn.push(d),
    );
    await new Promise(setImmediate);
    assert.deepEqual(drawn, [first]);
    layer.dispose();
  }
});
