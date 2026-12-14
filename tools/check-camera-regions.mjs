// Run against a baked production build. Intercept only HTTP responses, never
// set the camera, mesh state, queue or performance marks from the test.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const [url, dir] = process.argv.slice(2);
if (!['localhost', '127.0.0.1'].includes(new URL(url).hostname))
  throw Error('Local URL required');
fs.mkdirSync(dir, { recursive: true });
const { details } = JSON.parse(
  fs.readFileSync('.cache/city-startup.json', 'utf8'),
);
const at = (x, z) => details.find((c) => c.x === x && c.z === z);
const a = at(-1800, -2400),
  b = at(600, -1800),
  downtown = at(600, 600);
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-gpu', '--use-angle=metal'],
});
const page = await browser.newPage({
  viewport: { width: 1280, height: 800 },
  locale: 'en-CA',
});
const minimap = process.argv.includes('--minimap');
const early = process.argv.includes('--early');
const network = process.argv.includes('--limited')
  ? {
      offline: false,
      latency: 35,
      downloadThroughput: 2500000,
      uploadThroughput: 1000000,
    }
  : null;
const errors = [],
  log = [],
  gate = Promise.withResolvers(),
  bulk = Promise.withResolvers();
const started = new Map(
  [a.file, a.region.file].map((f) => [f, Promise.withResolvers()]),
);
let corrupt = true,
  hold = true,
  blocked = false;
const mark = (name, timeout = 6000) =>
  page.waitForFunction((n) => performance.getEntriesByName(n).length, name, {
    timeout,
  });
const shot = (name) =>
  page.screenshot({ path: dir + '/' + name + '.jpg', quality: 94 });
const click = (id) =>
  page.locator('[data-view="' + id + '"]').click({ timeout: 4000 });
// Use the north-up overview inset's public CSS pixel scale. Aim near the
// tile centres so rounding on a small desktop inset cannot move a hit across a border.
async function pick(d, id) {
  if (!minimap) return click(id);
  const canvas = page.locator('.mini-map-surface canvas');
  const box = await canvas.boundingBox();
  assert(box);
  const scale = Math.min((box.width - 16) / 5100, (box.height - 16) / 5350);
  await canvas.click({
    position: {
      x: box.width / 2 + (d.x + 140) * scale,
      y: box.height / 2 + (d.z + 555) * scale,
    },
  });
}
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text().slice(0, 600));
});
const requests = [];
page.on('requestfailed', (req) => {
  if (req.url().includes('/data/startup/'))
    log.push(['cancel', req.url().split('/').pop()]);
});
try {
  if (network) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
    await cdp.send('Network.emulateNetworkConditions', network);
  }
  await page.route('**/data/**', async (route) => {
    const file = new URL(route.request().url()).pathname.split('/').pop();
    requests.push(file);
    if (corrupt && file === downtown.region.file) {
      corrupt = false;
      return route.fulfill({ status: 200, body: 'stale tile' });
    }
    if (
      file === 'parks.geojson' ||
      (early && (file === 'terrain.json' || file === 'buildings.geojson'))
    ) {
      blocked = true;
      await bulk.promise;
    }
    if (hold && started.has(file)) {
      started.get(file).resolve();
      await gate.promise;
    }
    await route.continue().catch(() => {});
  });
  await page.goto(url, { waitUntil: 'commit' });
  await mark('atlas.overview-interactive', 35000);
  if (!early)
    await page.waitForFunction(
      () =>
        performance
          .getEntriesByType('mark')
          .filter((m) => m.name.startsWith('atlas.shortcut-cached.')).length ===
        4,
      null,
      { timeout: 15000 },
    );
  if (!early) assert(blocked);
  assert(
    !requests.some((f) => f.startsWith('region-')),
    'opening panorama requested a local map',
  );
  await pick(a, 'siwash-rock');
  await Promise.all(
    Array.from(started.values(), (job) =>
      Promise.race([
        job.promise,
        new Promise((_, reject) =>
          setTimeout(() => reject(Error('No selected coastal packet')), 5000),
        ),
      ]),
    ),
  );
  await shot('a-held');
  await pick(b, 'brockton-point');
  await mark('atlas.region-rendered.' + b.region.file);
  await mark(
    minimap
      ? 'atlas.detail-rendered.camera'
      : 'atlas.detail-rendered.brockton-point',
  );
  assert.equal(await page.locator('[data-city-preview]').count(), 1);
  if (!minimap)
    assert.equal(
      await page.locator('.selected[data-view=brockton-point]').count(),
      1,
    );
  if (early) {
    assert(
      requests.includes('terrain.json') &&
        requests.includes('buildings.geojson'),
    );
    assert.deepEqual(
      requests.filter((f) => f.startsWith('detail-')),
      [a.file, b.file],
    );
  }
  await shot('b-before-a');
  hold = false;
  gate.resolve();
  await page.waitForTimeout(350);
  for (const file of started.keys())
    assert(
      log.some(([, name]) => name === file),
      'stale request still active: ' + file,
    );
  assert.equal(
    await page.evaluate(
      (file) =>
        performance.getEntriesByName('atlas.region-rendered.' + file).length,
      a.region.file,
    ),
    0,
  );
  assert.equal(
    await page.evaluate(
      (name) =>
        performance.getEntriesByName('atlas.detail-rendered.' + name).length,
      minimap ? 'camera' : 'siwash-rock',
    ),
    minimap ? 1 : 0,
  );
  await click('siwash-rock');
  await mark('atlas.region-rendered.' + a.region.file);
  await mark('atlas.detail-rendered.siwash-rock');
  await page.waitForTimeout(400);
  await shot('coast-no-city');
  assert.equal(await page.locator('[data-city-preview]').count(), 1);
  await click('brockton-point');
  await page.waitForFunction(
    (f) =>
      performance.getEntriesByName('atlas.region-rendered.' + f).length === 2,
    b.region.file,
    { timeout: 5000 },
  );
  assert.equal(
    requests.filter((f) => f === b.region.file).length,
    1,
    'revisited B should be cached',
  );
  // Reject a mismatched tile without delaying the road layer. An explicit
  // retry must reuse the road and fetch just the one missing region.
  await click('downtown');
  await mark('atlas.region-fallback.' + downtown.region.file);
  await mark('atlas.detail-rendered.downtown');
  await page.waitForTimeout(150);
  await click('downtown');
  await mark('atlas.region-rendered.' + downtown.region.file);
  assert.equal(requests.filter((f) => f === downtown.region.file).length, 2);
  assert.equal(requests.filter((f) => f === downtown.file).length, 1);
  await click('overview');
  await page.mouse.move(650, 390);
  const before = requests.length;
  const panStart = await page.evaluate(() => performance.now());
  await page.mouse.down({ button: 'right' });
  try {
    await page.mouse.move(844, 570, { steps: 20 });
    await page.waitForFunction(
      (start) =>
        performance
          .getEntriesByName('atlas.detail-rendered.camera')
          .some((m) => m.startTime > start),
      panStart,
      { timeout: 6000 },
    );
    assert(
      requests.slice(before).some((f) => f.startsWith('region-')),
      'no camera map request during a held pan',
    );
    await page.waitForFunction(
      (start) =>
        performance
          .getEntriesByType('mark')
          .some(
            (m) =>
              m.name.startsWith('atlas.region-rendered.') &&
              m.startTime > start,
          ),
      panStart,
      { timeout: 6000 },
    );
    await shot('pan-held');
  } finally {
    await page.mouse.up({ button: 'right' });
  }
  await click('overview');
  await click('siwash-rock');
  await page.waitForFunction(
    (f) =>
      performance.getEntriesByName('atlas.region-rendered.' + f).length === 2,
    a.region.file,
    { timeout: 5000 },
  );
  bulk.resolve();
  await mark('atlas.city-submitted', 90000);
  await page
    .locator('.selected[data-view=siwash-rock]')
    .waitFor({ timeout: 6000 });
  await shot('handoff');
  assert.deepEqual(errors, []);
} finally {
  gate.resolve();
  bulk.resolve();
  const marks = await page.evaluate(() =>
    performance
      .getEntriesByType('mark')
      .filter((m) =>
        /^atlas\.(select-view|region-|detail-|overview-interactive|city-submitted|first-input|camera-response)/.test(
          m.name,
        ),
      )
      .map((m) => [m.name, Math.round(m.startTime)]),
  );
  fs.writeFileSync(
    dir + '/results.json',
    JSON.stringify(
      { network, minimap, early, requests, log, errors, marks },
      null,
      2,
    ),
  );
  console.log({ log, errors, marks });
  await browser.close();
}
