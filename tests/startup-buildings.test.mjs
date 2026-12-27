import assert from 'node:assert/strict';
import test from 'node:test';
import { requestBuildingPlan } from '../lib/city/startup-buildings.ts';

const input = { buildings: {}, beachCoast: {}, elevation: {} };
const plan = {
  attributes: { position: { array: new Float32Array([1, 2, 3]) } },
};

function setup(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const original = Object.getOwnPropertyDescriptor(globalThis, 'Worker');
  const workers = [];
  globalThis.Worker = class {
    terminations = 0;
    constructor() {
      workers.push(this);
    }
    postMessage(data) {
      this.input = data;
    }
    terminate() {
      this.terminations++;
    }
  };
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'Worker', original);
    else delete globalThis.Worker;
  });
  return { workers, controller: new AbortController() };
}

await test('a slow background job survives long road decode and returns its exact buffers', async (t) => {
  const { workers, controller } = setup(t);
  const job = requestBuildingPlan({ ...input, roads: {} }, controller.signal);
  const [worker] = workers;
  assert.deepEqual(worker.input, input);
  t.mock.timers.tick(8000);
  assert.equal(worker.terminations, 0);
  worker.onmessage({ data: plan });
  assert.equal(worker.terminations, 1);
  t.mock.timers.tick(8000);
  assert.equal(await job.wait(), plan);
});

await test('a worker still computing at demand can finish during its wait budget', async (t) => {
  const { workers, controller } = setup(t);
  const job = requestBuildingPlan(input, controller.signal);
  t.mock.timers.tick(6000);
  const result = job.wait();
  t.mock.timers.tick(4999);
  workers[0].onmessage({ data: plan });
  assert.equal(await result, plan);
  t.mock.timers.tick(10000);
  assert.equal(workers[0].terminations, 1);
});

await test('a hung worker gets one bounded wait, then falls back once and ignores late replies', async (t) => {
  const { workers, controller } = setup(t);
  const job = requestBuildingPlan(input, controller.signal);
  const result = job.wait();
  t.mock.timers.tick(4999);
  assert.equal(workers[0].terminations, 0);
  assert.equal(job.wait(), result);
  t.mock.timers.tick(1);
  assert.equal(await result, null);
  workers[0].onmessage({ data: plan });
  assert.equal(await job.wait(), null);
  assert.equal(workers[0].terminations, 1);
});

await test('an aborted engine cannot start a worker or reuse an old result', async (t) => {
  const { workers, controller } = setup(t);
  const { signal } = controller;
  const ready = requestBuildingPlan(input, signal);
  workers[0].onmessage({ data: plan });
  const pending = requestBuildingPlan(input, signal).wait();
  controller.abort();
  assert.equal(await pending, null);
  assert.equal(await ready.wait(), null);
  assert.equal(await requestBuildingPlan(input, signal).wait(), null);
  t.mock.timers.tick(10000);
  assert.deepEqual(
    workers.map((worker) => worker.terminations),
    [1, 1],
  );
});

await test('unsupported, blocked, and failed workers immediately select local geometry', async (t) => {
  const { workers, controller } = setup(t);
  const start = () => requestBuildingPlan(input, controller.signal).wait();
  const failed = start();
  const preventDefault = t.mock.fn();
  workers[0].onerror({ preventDefault });
  assert.equal(preventDefault.mock.callCount(), 1);
  assert.equal(await failed, null);
  const badReply = start();
  workers[1].onmessageerror();
  assert.equal(await badReply, null);
  globalThis.Worker.prototype.postMessage = () => {
    throw new DOMException('Invalid data', 'DataCloneError');
  };
  assert.equal(await start(), null);
  assert.deepEqual(
    workers.map((worker) => worker.terminations),
    [1, 1, 1],
  );
  globalThis.Worker = undefined;
  assert.equal(await start(), null);
});
