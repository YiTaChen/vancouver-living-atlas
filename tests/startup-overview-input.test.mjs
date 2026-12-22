import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

// Exercise the production input handler and yield loop without bringing up WebGL.
const ast = ts.createSourceFile(
  'startup-overview.ts',
  readFileSync(
    new URL('../lib/city/startup-overview.ts', import.meta.url),
    'utf8',
  ),
  ts.ScriptTarget.Latest,
  true,
);
const overview = ast.statements.find(
  (node) => ts.isClassDeclaration(node) && node.name.text === 'StartupOverview',
);
const members = overview.members
  .filter((node) =>
    ['input', 'inputAt', 'resumeAt', 'held', 'yieldForInput'].includes(
      node.name?.getText(ast),
    ),
  )
  .map((node) => node.getText(ast));
const code = ts.transpileModule(
  `export function harness(performance, setTimeout) {
    return new class { ${members.join('\n')} };
  }`,
  {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
  },
).outputText;
const { harness } = await import(
  'data:text/javascript;base64,' + Buffer.from(code).toString('base64')
);

function fixture(onTick) {
  const canvas = {};
  let now = 0;
  const instance = harness({ now: () => now }, (resolve, ms) => {
    now += ms;
    assert(now < 12_000, 'loading starved');
    onTick(now, send, instance);
    resolve();
  });
  Object.assign(instance, {
    city: { renderer: { domElement: canvas } },
    queue: { paused: false },
    travel: { interacting: false },
    responded: true,
  });
  function send(type, buttons = 0, target = canvas) {
    instance.input({ type, isTrusted: true, pointerId: 1, target, buttons });
  }
  return {
    send,
    wait: async () => {
      await instance.yieldForInput();
      return now;
    },
  };
}

test('continuous hover over the canvas and controls cannot extend a real input pause', async () => {
  const { send, wait } = fixture((now, fire) => {
    if (now < 10_000) fire('pointermove', 0, now % 64 ? {} : undefined);
  });
  send('keydown');
  const elapsed = await wait();
  assert(elapsed >= 280 && elapsed < 312);
});

test('slow drag, release outside the canvas and wheel retain their full gesture grace periods', async () => {
  const { send, wait } = fixture((now, fire) => {
    if (now === 2048) fire('pointermove', 1);
    if (now === 4096) fire('pointerup', 0, {});
    if (now === 5120) fire('wheel');
  });
  send('pointerdown', 1);
  const elapsed = await wait();
  assert(elapsed >= 5120 + 1500 && elapsed < 5120 + 1532);
});

test('pointer cancellation releases the hold but does not interrupt opening travel', async () => {
  const { send, wait } = fixture((now, fire, instance) => {
    if (now === 64) fire('pointercancel');
    instance.travel.interacting = now < 4096;
  });
  send('pointerdown', 1);
  assert.equal(await wait(), 4096);
});
