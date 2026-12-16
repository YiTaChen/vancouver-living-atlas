// Run against an isolated local production build. No engine mutation.
// node tools/check-district-streaming.mjs http://127.0.0.1:4173 ../reports [--tour|--slow|--all|--frames]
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
  frames = args.includes('--frames');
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
    const trace = (window.atlasFrameTrace = { max: 0, over250: 0, over500: 0 });
    let prior;
    const frame = () => {
      const now = performance.now();
      if (
        !document.hidden &&
        performance.getEntriesByName('atlas.overview-interactive').length
      ) {
        if (prior) {
          const gap = now - prior;
          trace.max = Math.max(trace.max, Math.round(gap));
          if (gap >= 250) trace.over250++;
          if (gap >= 500) trace.over500++;
        }
        prior = now;
      } else prior = undefined;
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
  if (!frames)
    await page.route('**/data/**', (route) => {
      const pathname = new URL(route.request().url()).pathname;
      if (pathname.startsWith('/data/startup/'))
        return route.continue().catch(() => {});
      // Leave GIS requests pending until this isolated page closes.
      held.add(pathname);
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
  if (!frames && !args.includes('--auto')) {
    await page.locator('[aria-controls="layers-panel"]').click();
    await page.locator('.quality-options label').nth(1).click();
    await page.locator('#layers-panel .settings-title button').click();
  }
  await cdp.send('Network.enable');
  if (!frames && !tour) {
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
      return {
        usableMs: delay('region-usable.'),
        fullMs: delay('region-ready.'),
        cells,
        frames: window.atlasFrameTrace,
        auto: marks
          .filter((m) => m.name.includes('auto-opening'))
          .map((m) => m.name),
        stations: marks.filter((m) => m.name.startsWith('atlas.station.'))
          .length,
        handoff: delay('city-submitted'),
      };
    });
  return { page, cdp, select, mark, read, errors, held };
}

async function visit(id) {
  const { page, select, mark, read, errors, held } = await open();
  try {
    if (id !== 'overview') await select(id);
    if (frames) {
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
      if (!slow) await mark('region-ready.', 25000);
      assert(
        held.has('/data/terrain.json') && held.has('/data/buildings.geojson'),
      );
    }
    const row = { id, ...(await read()), errors };
    console.log(JSON.stringify(row));
    fs.writeFileSync(
      path.join(dir, id + '.json'),
      JSON.stringify(row, null, 2),
    );
    assert.deepEqual(errors, []);
    if (!frames) assert.equal(row.handoff, null);
    else assert.equal(row.frames.over500, 0, 'visible RAF gap >= 500 ms');
  } finally {
    await page.close();
  }
}

async function repeat() {
  const { page, cdp, select, read, errors, held } = await open();
  const records = [];
  try {
    await cdp.send('Performance.enable');
    for (let lap = 1; lap <= 4; lap++) {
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
    assert(records.every((r) => !r.handoff));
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

try {
  if (tour) await repeat();
  else
    for (const id of args.includes('--all')
      ? views
      : slow
        ? ['downtown']
        : frames
          ? ['overview', 'siwash-rock', 'downtown']
          : ['siwash-rock', 'downtown', 'science'])
      await visit(id);
} finally {
  await browser.close();
}
