// Run against an isolated local production build. No engine mutation.
// node tools/check-district-streaming.mjs http://127.0.0.1:4173 ../reports [--tour|--slow|--all|--frames|--handoff-frames]
import { chromium } from 'playwright';
import { strict as assert } from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';

const [url, dir, ...args] = process.argv.slice(2);
assert(['localhost', '127.0.0.1'].includes(new URL(url).hostname));
assert(path.relative('.', dir).startsWith('..' + path.sep));
fs.mkdirSync(dir, { recursive: true });
const tour = args.includes('--tour'),
  slow = args.includes('--slow'),
  handoff = args.includes('--handoff-frames'),
  frames = handoff || args.includes('--frames'),
  quality =
    (frames && !handoff) || args.includes('--auto')
      ? 'auto'
      : args.includes('--balanced')
        ? 'balanced'
        : args.includes('--high')
          ? 'high'
          : 'ultra';
const browser = await chromium.launch({
  channel: 'chrome',
  args:
    process.platform === 'darwin' ? ['--enable-gpu', '--use-angle=metal'] : [],
});
const views = [
  'siwash-rock',
  'waterfront',
  'central-library',
  'science',
  'downtown',
  'skytrain',
  'marine',
  'canada',
  'brockton-point',
  'stanley',
  'bcplace',
  'prospect-point',
  'beaver-lake',
  'lookout',
  'harbour',
  'english',
  'railway',
  'falsecreek',
  'lions',
];

async function open() {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
    locale: 'en-CA',
    serviceWorkers: 'block',
  });
  const cdp = await page.context().newCDPSession(page);
  const errors = [],
    held = new Set();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 400));
  });
  await page.addInitScript(() => {
    const trace = (window.atlasFrameTrace = {
      max: 0,
      over250: 0,
      over500: 0,
      from: 0,
      to: 0,
    });
    let prior;
    const frame = () => {
      const now = performance.now();
      if (
        !document.hidden &&
        performance.getEntriesByName('atlas.overview-interactive').length
      ) {
        if (prior) {
          const gap = now - prior;
          if (gap > trace.to - trace.from) {
            trace.max = Math.round(gap);
            trace.from = prior;
            trace.to = now;
          }
          if (gap >= 250) trace.over250++;
          if (gap >= 500) trace.over500++;
        }
        prior = now;
      } else prior = undefined;
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
  const gate = handoff ? Promise.withResolvers() : null;
  if (!frames || gate)
    await page.route('**/data/**', async (route) => {
      const pathname = new URL(route.request().url()).pathname;
      if (pathname.startsWith('/data/startup/'))
        return route.continue().catch(() => {});
      held.add(pathname);
      // The handoff check releases GIS only after the selected view has
      // rendered. Other district checks keep it pending until page close.
      if (gate) {
        await gate.promise;
        await route.continue().catch(() => {});
      }
    });
  if (frames && args.includes('--half-cpu'))
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 2 });
  await page.goto(url, { waitUntil: 'commit' });
  const mark = (name, timeout = 35000) =>
    page.waitForFunction(
      (n) =>
        performance
          .getEntriesByType('mark')
          .some((m) => m.name.startsWith('atlas.' + n)),
      name,
      { timeout },
    );
  await mark('overview-interactive');
  if (quality !== 'auto') {
    await page.locator('[aria-controls="layers-panel"]').click();
    await page
      .locator('.quality-options label')
      .nth({ ultra: 1, high: 2, balanced: 3 }[quality])
      .click();
    await page.locator('#layers-panel .settings-title button').click();
  }
  await cdp.send('Network.enable');
  if (!frames && !tour && !args.includes('--local')) {
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 35,
      downloadThroughput: slow ? 125000 : 2500000,
      uploadThroughput: 1000000,
    });
  }
  const select = (id) =>
    page.locator('[data-view="' + id + '"]').click({ timeout: 6000 });
  const read = () =>
    page.evaluate(() => {
      const cells = (
        document.querySelector('canvas[data-graphics]')?.dataset.regions || ''
      )
        .split(',')
        .map(Number);
      const marks = performance.getEntriesByType('mark');
      const start =
        marks.find((m) => m.name.startsWith('atlas.select-view.'))?.startTime ??
        performance.getEntriesByName('atlas.overview-interactive')[0].startTime;
      const delay = (prefix) => {
        const mark = marks.find((m) => m.name.startsWith('atlas.' + prefix));
        return mark ? Math.round(mark.startTime - start) : null;
      };
      const coverage = marks.find((m) =>
        m.name.startsWith('atlas.view-ready.'),
      );
      // Resolve the phase after measurement so recording the maximum never
      // scans the mark timeline in the animation callback.
      const { from, to, ...gaps } = window.atlasFrameTrace;
      const phases = marks.filter((m) => m.name.startsWith('atlas.'));
      return {
        progress:
          document.querySelector('progress.city-progress')?.value ?? null,
        viewMs: delay('view-ready.'),
        coverage: coverage?.detail ?? null,
        landmarks: marks
          .filter((m) => /^atlas\.landmark-(medium|ultra)\./.test(m.name))
          .map((m) => m.name.slice(15)),
        maps: performance
          .getEntriesByType('resource')
          .filter((r) => r.name.includes('/data/startup/full-'))
          .map((r) => [
            r.name.split('/').at(-1).split('-')[1],
            r.encodedBodySize,
          ]),
        usableMs: delay('region-usable.'),
        fullMs: delay('region-ready.'),
        cells,
        frames: {
          ...gaps,
          startMs: Math.round(from - start),
          priorMark: phases.findLast((m) => m.startTime <= from)?.name,
          during: phases
            .filter((m) => m.startTime > from && m.startTime <= to)
            .map((m) => m.name),
          nextMark: phases.find((m) => m.startTime > to)?.name,
        },
        auto: marks
          .filter((m) => m.name.includes('auto-opening'))
          .map((m) => m.name),
        stations: marks.filter((m) => m.name.startsWith('atlas.station.'))
          .length,
        handoff: delay('city-submitted'),
        releasedMs: delay('test-release'),
      };
    });
  return { page, cdp, select, mark, read, errors, held, gate };
}

async function visit(id) {
  const { page, select, mark, read, errors, held, gate } = await open();
  try {
    if (id !== 'overview') await select(id);
    if (frames) {
      if (gate) {
        await mark('view-ready.' + id, 40000);
        await page.waitForTimeout(860);
        const before = await read();
        assert(
          held.has('/data/terrain.json') && held.has('/data/buildings.geojson'),
        );
        assert.equal(before.progress, 3);
        assert.equal(before.handoff, null);
        assert(before.coverage.cells > 0 && before.coverage.cells <= 16);
        if (quality !== 'auto') assert.equal(before.coverage.quality, quality);
        await page.evaluate(() => {
          performance.mark('atlas.test-release');
        });
        gate.resolve();
      }
      await mark('city-submitted', 110000);
      // Slow devices can finish their last station well after a fixed window.
      await page.waitForFunction(
        () =>
          performance
            .getEntriesByType('mark')
            .filter((m) => m.name.startsWith('atlas.station.')).length >= 7,
        undefined,
        { timeout: 45000 },
      );
      await page.waitForTimeout(1800);
    } else {
      await mark('region-usable.', slow ? 55000 : 12000);
      if (!slow) {
        await mark('region-ready.', 25000);
        await mark('view-ready.' + id, 40000);
      }
      assert(
        held.has('/data/terrain.json') && held.has('/data/buildings.geojson'),
      );
    }
    const row = { id, quality, ...(await read()), errors };
    console.log(JSON.stringify(row));
    fs.writeFileSync(
      path.join(dir, id + '.json'),
      JSON.stringify(row, null, 2),
    );
    assert.deepEqual(errors, []);
    if (!frames) {
      assert.equal(row.handoff, null);
      assert.equal(row.progress, 3);
      if (!slow) {
        assert(row.viewMs >= row.fullMs && row.fullMs >= row.usableMs);
        assert(row.coverage.cells > 0 && row.coverage.cells <= 16);
        if (quality !== 'auto') assert.equal(row.coverage.quality, quality);
        assert(row.cells[3] <= 20 && row.cells[4] <= 20);
      }
    } else {
      if (gate)
        assert(row.viewMs < row.releasedMs && row.releasedMs < row.handoff);
      assert.equal(row.frames.over500, 0, 'visible RAF gap >= 500 ms');
    }
  } finally {
    gate?.resolve();
    await page.close();
  }
}

async function repeat() {
  const { page, cdp, select, read, errors, held } = await open();
  const records = [];
  try {
    await cdp.send('Performance.enable');
    for (let lap = 1; lap <= (args.includes('--extended') ? 10 : 4); lap++) {
      for (const id of views) {
        await select(id);
        await page.waitForFunction(
          (id) => {
            const start = performance
              .getEntriesByName('atlas.select-view.' + id)
              .at(-1)?.startTime;
            return performance
              .getEntriesByName('atlas.detail-rendered.' + id)
              .some((m) => m.startTime >= start);
          },
          id,
          { timeout: 8000 },
        );
        await page.waitForTimeout(240);
        const { cells } = await read();
        assert(
          cells.length === 7 && cells[3] <= 20 && cells[4] <= 20,
          'district cache exceeded',
        );
      }
      await page.waitForTimeout(1700);
      await cdp.send('HeapProfiler.collectGarbage');
      const { metrics } = await cdp.send('Performance.getMetrics');
      const heapMiB = Math.round(
        metrics.find((m) => m.name === 'JSHeapUsedSize').value / 1048576,
      );
      const { backingStorageSize } = await cdp.send('Runtime.getHeapUsage');
      const backingMiB = Math.round(backingStorageSize / 1048576);
      const row = { lap, heapMiB, backingMiB, ...(await read()) };
      records.push(row);
      console.log(JSON.stringify(row));
    }
    assert(held.has('/data/terrain.json'));
    assert.deepEqual(errors, []);
    assert(records.every((r) => !r.handoff && r.progress === 3));
    const first = records[1],
      last = records.at(-1);
    assert(last.heapMiB < first.heapMiB * 1.35 + 10);
    assert(last.backingMiB < first.backingMiB * 1.35 + 10);
    assert(
      last.cells[5] <= first.cells[5] * 1.25 + 20 &&
        last.cells[6] <= first.cells[6] + 6,
    );
  } finally {
    fs.writeFileSync(
      path.join(dir, 'tour.json'),
      JSON.stringify({ records, errors }, null, 2),
    );
    await page.close();
  }
}

// Put a real camera on each building. Some landmarks (notably Vancouver
// House) are beyond the Ultra range of all 19 default preset views.
async function landmarks() {
  assert.equal(quality, 'ultra');
  const { page, select, read, mark, held, errors } = await open();
  try {
    for (const id of ['science', 'canada', 'central-library', 'marine']) {
      await select(id);
      await mark('view-ready.' + id);
    }
    const canvas = page.locator('.mini-map-surface canvas');
    const box = await canvas.boundingBox();
    assert(box);
    const scale = Math.min((box.width - 16) / 5100, (box.height - 16) / 5350);
    await canvas.click({
      position: {
        x: box.width / 2 + (-220 + 140) * scale,
        y: box.height / 2 + (1232 + 555) * scale,
      },
    });
    await mark('view-ready.camera');
    const row = await read();
    const names = new Set(row.landmarks.filter((m) => m.startsWith('ultra.')));
    assert.deepEqual(
      names,
      new Set(
        [
          'bc-place',
          'canada',
          'central-library',
          'convention',
          'harbour',
          'marine',
          'science',
          'vancouver-house',
        ].map((id) => 'ultra.' + id),
      ),
    );
    assert.equal(row.progress, 3);
    assert(held.has('/data/terrain.json'));
    assert.equal(row.handoff, null);
    assert.deepEqual(errors, []);
    console.log(JSON.stringify(row));
    fs.writeFileSync(
      path.join(dir, 'landmarks.json'),
      JSON.stringify(row, null, 2),
    );
  } finally {
    await page.close();
  }
}

// Force a module download failure, four corrupt district replies, and
// both texture levels failing. No second click or simulated online event.
async function outage() {
  const { page, select, mark, read, errors, held } = await open();
  const count = { worker: 0, district: 0, full: 0, original: 0 };
  try {
    const folder = 'dist/client/_next/static/workers/';
    const worker = fs
      .readdirSync(folder)
      .find(
        (f) =>
          f.endsWith('.js') &&
          fs
            .readFileSync(folder + f, 'utf8')
            .includes('vancouver-landmarks-2026-09-06-v1'),
      );
    assert(worker);
    await page.route('**/workers/' + worker, (route) =>
      ++count.worker === 1 ? route.abort('failed') : route.continue(),
    );
    const { details } = JSON.parse(
      fs.readFileSync('.cache/city-startup.json', 'utf8'),
    );
    const tile = details.find((d) => d.x === 1800 && d.z === 1200);
    await page.route('**/data/startup/' + tile.region.file, (route) =>
      ++count.district <= 4
        ? route.fulfill({ body: 'damaged' })
        : route.continue(),
    );
    await page.route('**/data/startup/full-orm-*.webp', (route) => {
      count.full++;
      return route.fulfill({ contentType: 'image/webp', body: 'bad image' });
    });
    await page.route('**/materials/city/orm.png*', (route) =>
      ++count.original <= 3
        ? route.fulfill({ contentType: 'image/png', body: 'bad image' })
        : route.continue(),
    );
    await select('science');
    await mark('view-ready.science', 40000);
    const row = await read();
    assert.equal(row.progress, 3);
    assert.equal(row.handoff, null);
    assert(row.landmarks.includes('ultra.science'));
    assert(held.has('/data/terrain.json'));
    assert.deepEqual(count, { worker: 2, district: 5, full: 1, original: 4 });
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ count, row }));
    fs.writeFileSync(
      path.join(dir, 'outage.json'),
      JSON.stringify({ count, row }, null, 2),
    );
  } finally {
    await page.close();
  }
}

// Revisit a loaded view while a jump to a remote coast has both layers
// pending. Camera changes use the normal UI, including two presets sharing
// a tile. A cached return must not issue another district request.
async function continuity() {
  const { page, select, mark, read, errors, held } = await open();
  const { details } = JSON.parse(
    fs.readFileSync('.cache/city-startup.json', 'utf8'),
  );
  const cell = (x, z) => details.find((d) => d.x === x && d.z === z);
  const science = cell(1800, 1200),
    coast = cell(-1800, -2400);
  const pending = new Set([coast.file, coast.region.file]);
  const hits = {};
  const gate = Promise.withResolvers(),
    started = Promise.withResolvers();
  try {
    await page.route('**/data/startup/**', async (route) => {
      const file = new URL(route.request().url()).pathname.split('/').pop();
      hits[file] = (hits[file] || 0) + 1;
      if (pending.delete(file)) {
        if (!pending.size) started.resolve();
        await gate.promise;
      }
      await route.continue().catch(() => {});
    });
    await select('science');
    await mark('view-ready.science');
    await mark('landmark-ultra.science');
    await select('skytrain');
    await mark('view-ready.skytrain');
    await select('siwash-rock');
    await Promise.race([started.promise, page.waitForTimeout(5000)]);
    assert.equal(pending.size, 0);
    const interim = await read();
    assert(interim.cells[1] > 0 && interim.cells[2] > 0);
    await select('science');
    await page.waitForFunction(
      () =>
        performance.getEntriesByName('atlas.view-ready.science').length >= 2,
    );
    const backMs = await page.evaluate(() =>
      Math.round(
        performance.getEntriesByName('atlas.view-ready.science').at(-1)
          .startTime -
          performance.getEntriesByName('atlas.select-view.science').at(-1)
            .startTime,
      ),
    );
    gate.resolve();
    await page.waitForTimeout(600);
    const row = await read();
    assert.equal(hits[science.file], 1);
    assert.equal(hits[science.region.file], 1);
    assert(row.landmarks.includes('ultra.science'));
    assert.equal(row.progress, 3);
    assert(held.has('/data/terrain.json'));
    assert.equal(row.handoff, null);
    assert(await page.locator('.selected[data-view="science"]').isVisible());
    assert.deepEqual(errors, []);
    assert(backMs >= 0 && backMs < 500, 'cached return stalled');
    const report = { backMs, retained: interim.cells.slice(1, 3), hits, row };
    fs.writeFileSync(
      path.join(dir, 'continuity.json'),
      JSON.stringify(report, null, 2),
    );
    console.log(JSON.stringify(report));
  } finally {
    gate.resolve();
    await page.close();
  }
}

try {
  if (args.includes('--continuity')) await continuity();
  else if (args.includes('--landmarks')) await landmarks();
  else if (args.includes('--outage')) await outage();
  else if (tour) await repeat();
  else
    for (const id of args.includes('--all')
      ? views
      : slow
        ? ['downtown']
        : handoff
          ? ['downtown', 'siwash-rock']
          : frames
            ? ['overview', 'siwash-rock', 'downtown']
            : ['siwash-rock', 'downtown', 'science'])
      await visit(id);
} finally {
  await browser.close();
}
