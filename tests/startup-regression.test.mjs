import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { optionsFrom, pack } from '../tools/check-startup-regression.mjs';
import {
  metrics,
  report,
  schedule,
  seasons,
  validate,
} from '../tools/startup-regression.mjs';

const opts = optionsFrom(['--baseline', 'old', '--candidate', 'new']);
function sample(target) {
  return {
    ...target,
    chrome: 'stable',
    indexHash: target.build,
    graphics: { active: true, renderer: 'GPU', mode: 'hdr' },
    errors: [],
    issues: [],
    controls: {
      switches: ['true', 'true'],
      amounts: ['60', '78'],
      streets: 12,
    },
    marks: {
      'overview-interactive': 2000,
      'first-input': 2100,
      'camera-response': 2120,
      'cache-installed': 5600,
      'building-worker': 5800,
      'placement-created': 8800,
      'city-staging': 9400,
      'city-staged': 9700,
      'city-submitted': 10000,
    },
    handoffGap: 100,
    transferBytes: 9000000,
  };
}
test('default alternates cold paired builds with an unmodified winter URL', () => {
  assert.deepEqual(schedule(2, false), [
    { build: 'baseline', pair: 1 },
    { build: 'candidate', pair: 1 },
    { build: 'candidate', pair: 2 },
    { build: 'baseline', pair: 2 },
  ]);
  assert.equal(opts.count, 5);
  assert.equal(opts.network.downloadThroughput, 2500000);
  assert.equal(opts.network.latency, 35);
  assert.equal(seasons[opts.season].query, '');
  const live = optionsFrom([
    '--url',
    'https://example.org',
    '--idle',
    '--mobile',
  ]);
  assert.equal(live.network, null);
  assert.equal(live.count, 3);
  assert.equal(live.viewport.width, 390);
  assert.equal(live.idle, true);
  for (const args of [
    [],
    ['--url', 'http://example.org'],
    ['--url', 'https://example.org/?snow=0'],
    ['--url', 'https://example.org', '--pairs', '5'],
    ['--url', 'https://example.org', '--runs', '0'],
    ['--url', 'https://example.org', '--season', 'unknown'],
  ])
    assert.throws(() => optionsFrom(args));
});

test('served local builds use identical compression and never follow symlinks', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'atlas-perf-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  assert.throws(() => pack(root), /Expected built/);
  writeFileSync(join(root, 'index.html'), 'Hello');
  writeFileSync(join(root, 'packet.bin'), 'data');
  symlinkSync(join(root, 'index.html'), join(root, 'other.html'));
  const files = pack(root);
  assert.equal(files.size, 2);
  assert.equal(gunzipSync(files.get('/index.html').body).toString(), 'Hello');
  assert.equal(files.get('/packet.bin').body.toString(), 'data');
  assert.equal(files.get('/packet.bin').headers['Cache-Control'], 'no-store');
});

test('winter measurements reject wrong weather, missing routes, errors, fallback and invalid marks', () => {
  const run = sample({ build: 'live', pair: 1 });
  assert.deepEqual(validate(run, opts), []);
  const wrong = [
    { controls: { ...run.controls, amounts: ['0', '78'] } },
    { controls: { ...run.controls, switches: ['true', 'false'] } },
    { controls: { ...run.controls, streets: 0 } },
    { errors: ['failed request'] },
    { graphics: { active: false } },
    { marks: { ...run.marks, 'source-fallback': 100 } },
    { marks: { ...run.marks, 'camera-response': 2001 } },
    { marks: { ...run.marks, 'city-submitted': NaN } },
    { handoffGap: 0 },
  ];
  for (const patch of wrong)
    assert.ok(validate({ ...run, ...patch }, opts).length);
  assert.deepEqual(
    validate({ ...run, ...wrong[0] }, { ...opts, season: 'still' }),
    [],
  );
  run.controls = { amounts: [], switches: ['false', 'false'], streets: 0 };
  assert.deepEqual(validate(run, { ...opts, season: 'sunny' }), []);
});

test('worker timing distinguishes critical wait, overlap and recovery', () => {
  const rows = schedule(3, true).map(sample);
  Object.assign(rows[0].marks, {
    'building-worker-start': 500,
    'building-worker-wait': 5500,
    'building-worker-ready': 5700,
  });
  Object.assign(rows[1].marks, {
    'building-worker-start': 500,
    'building-worker-ready': 5200,
  });
  delete rows[2].marks['building-worker'];
  rows[2].marks['building-worker-timeout'] = 5770;
  const result = report(rows, { url: 'https://example.org/', count: 3 });
  assert.equal(result.status, 'observed');
  assert.equal(result.stats.live.workerElapsed.median, 4950);
  assert.equal(result.stats.live.workerBlocked.median, 100);
  assert.equal(result.stats.live.worker.count, 2);
  assert.equal(result.stats.live.workerOutcomes.timeout, 1);
  assert.equal(metrics(rows[0]).inputLatency, 20);
});

test('gate rejects both sustained and tail regressions without dropping outliers', () => {
  const rows = schedule(5, false).map(sample);
  assert.equal(report(rows, opts).status, 'passed');
  const candidates = rows.filter((r) => r.build === 'candidate');
  candidates[0].marks['city-submitted'] = 189000;
  let result = report(rows, opts);
  assert.equal(result.status, 'regressed');
  assert.equal(result.stats.candidate.city.median, 10000);
  assert.equal(result.stats.candidate.city.p90, 189000);
  assert.deepEqual(result.failures, ['city p90']);
  for (const row of candidates) {
    row.marks['city-submitted'] = 11000;
    row.marks['camera-response'] += 100;
  }
  result = report(rows, opts);
  assert.deepEqual(result.failures, ['inputLatency median', 'city median']);
  assert.equal(result.deltas.city.medianPercent, 10);
  assert.equal(report(rows.slice(0, 2), { ...opts, count: 1 }).status, 'smoke');
});
test('a single minute-long stall outside p90 still blocks the gate', () => {
  const rows = schedule(10, false).map(sample);
  rows.find((row) => row.build === 'candidate').marks['city-submitted'] =
    189000;
  const result = report(rows, { ...opts, count: 10 });
  assert.equal(result.stats.candidate.city.p90, 10000);
  assert.deepEqual(result.failures, ['city worst']);
});
test('a missing pair, failed run, changed GPU or mixed deployment cannot pass', () => {
  const rows = schedule(5, false).map(sample);
  assert.equal(report(rows.slice(1), opts).status, 'invalid');
  for (const patch of [
    { issues: ['bad request'] },
    { indexHash: 'replaced' },
    { graphics: { renderer: 'software' } },
    { chrome: 'other' },
  ]) {
    assert.equal(
      report([{ ...rows[0], ...patch }, ...rows.slice(1)], opts).status,
      'invalid',
    );
  }
});
test('idle control omits input metrics without fabricating a response', () => {
  const rows = schedule(5, false).map(sample);
  for (const run of rows) {
    delete run.marks['first-input'];
    delete run.marks['camera-response'];
    assert.ok(validate(run, opts).length);
    assert.deepEqual(validate(run, { ...opts, idle: true }), []);
  }
  const result = report(rows, { ...opts, idle: true });
  assert.equal(result.status, 'passed');
  assert.equal('camera' in result.stats.baseline, false);
});

test('the frame comparison requires a common starting point before shader linking', () => {
  const run = sample(schedule(1, false)[0]);
  delete run.marks['placement-created'];
  assert(
    validate(run, opts).includes('Missing or out-of-order placement-created'),
  );
  run.marks['placement-created'] = 9450;
  assert(validate(run, opts).includes('Missing or out-of-order city-staging'));
});
