// Keep real city data pending while visiting places through the normal UI.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { setTimeout as sleep } from 'node:timers/promises';
const [url, dir] = process.argv.slice(2);
if (!['localhost', '127.0.0.1'].includes(new URL(url).hostname))
  throw Error('Use localhost');
fs.mkdirSync(dir, { recursive: true });
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-gpu', '--use-angle=metal'],
});
const page = await browser.newPage({
  viewport: { width: 1280, height: 800 },
  locale: 'en-CA',
});
const record = { requests: [], errors: [], station: [], marks: [] };
const gate = () => Promise.withResolvers();
const first = gate(),
  firstStarted = gate(),
  slow = gate(),
  slowStarted = gate(),
  gis = gate();
page.on('request', (r) => {
  if (r.url().includes('/skytrain-stations/'))
    record.station.push(new URL(r.url()).pathname);
});
page.on('pageerror', (e) => record.errors.push(e.message));
page.on('console', (m) => {
  if (m.type() === 'error') record.errors.push(m.text().slice(0, 350));
});
const views = page.locator('.view-button[data-view]');
const focus = (id) => page.locator('[data-view="' + id + '"]').click();
const mark = async (name) =>
  page.waitForFunction((n) => performance.getEntriesByName(n).length, name, {
    timeout: 6000,
  });
const capture = (name) =>
  page.screenshot({ path: dir + '/' + name + '.jpg', quality: 92 });
try {
  // This fault injection targets the fourth *selected* district (English
  // Bay). Exercise Save-Data here to isolate it from optional prefetch.
  // check-shortcut-priority covers real speculation and its cancellation.
  await page.addInitScript(() => {
    Object.defineProperty(navigator.connection, 'saveData', { value: true });
  });
  let held = true,
    details = 0;
  await page.route('**/data/**', async (route) => {
    const name = new URL(route.request().url()).pathname;
    record.requests.push(name);
    if (name.includes('/detail-')) {
      details++;
      if (details === 1) {
        firstStarted.resolve();
        await first.promise;
      }
      if (details === 2) {
        slowStarted.resolve();
        await slow.promise;
      }
      if (details === 4)
        return route.fulfill({ status: 200, body: 'not a tile' });
    } else if (held && (name.endsWith('.json') || name.endsWith('.geojson')))
      await gis.promise;
    await route.continue().catch(() => {});
  });
  await page.goto(url, { waitUntil: 'commit' });
  await views.first().waitFor({ timeout: 25000 });
  const values = await views.evaluateAll((items) =>
    items.map((o) => o.dataset.view),
  );
  await focus('waterfront');
  await Promise.race([
    firstStarted.promise,
    sleep(3500).then(() => {
      throw Error('No detail request');
    }),
  ]);
  await capture('station-before');
  record.before = record.requests.slice();
  held = false;
  gis.resolve();
  await sleep(500);
  record.whilePaused = record.requests.slice();
  assert.deepEqual(
    record.before,
    record.whilePaused,
    'background requests started during focus',
  );
  first.resolve();
  await mark('atlas.detail-rendered.waterfront');
  await capture('station-after');
  await page.waitForFunction(
    () =>
      performance
        .getEntriesByType('resource')
        .some((r) => r.name.endsWith('/skytrain-stations/waterfront.json')),
    null,
    { timeout: 5000 },
  );
  await focus('downtown');
  await Promise.race([
    slowStarted.promise,
    sleep(3000).then(() => {
      throw Error('No second request');
    }),
  ]);
  await focus('science');
  await mark('atlas.detail-rendered.science');
  slow.resolve();
  await sleep(240);
  assert.equal(
    await page.evaluate(
      () =>
        performance.getEntriesByName('atlas.detail-rendered.downtown').length,
    ),
    0,
  );
  await focus('waterfront');
  await page.waitForFunction(
    () =>
      performance.getEntriesByName('atlas.detail-rendered.waterfront')
        .length === 2,
  );
  assert.equal(details, 3, 'duplicate network request');
  await focus('english');
  await mark('atlas.detail-fallback.english');
  await focus('overview');
  await page.mouse.move(650, 420);
  await page.mouse.wheel(0, -5750);
  await mark('atlas.detail-rendered.camera');
  record.visits = values;
  for (const id of values) {
    await focus(id);
    await sleep(80);
  }
  await focus('overview');
  for (const id of ['walk', 'drive', 'boat', 'seaplane', 'helicopter']) {
    if (id === 'helicopter')
      await page.locator('[data-start=seaplane]').click();
    const button = page.locator('[data-start=' + id + ']');
    await button.click();
    await page.locator('[data-suggested]').click();
    await mark('atlas.playable.' + id);
    await mark('atlas.detail-rendered.' + id);
    await page.locator('[data-trip-cancel]').click();
  }
  await page.waitForFunction(
    () => performance.getEntriesByName('atlas.city-submitted').length,
    null,
    { timeout: 65000 },
  );
  assert.equal(await page.locator('[data-city-preview]').count(), 0);
  await mark('atlas.station.waterfront');
  assert.equal(
    record.station.filter((n) => n.endsWith('/waterfront.json')).length,
    1,
  );
  assert.equal(
    await page.evaluate(() =>
      performance
        .getEntriesByType('mark')
        .some((m) => m.name.startsWith('atlas.shortcut-prefetch.')),
    ),
    false,
    'Save-Data must suppress speculative districts',
  );
  assert.deepEqual(record.errors, []);
} finally {
  first.resolve();
  slow.resolve();
  gis.resolve();
  record.marks = await page.evaluate(() =>
    performance
      .getEntriesByType('mark')
      .filter((m) => m.name.startsWith('atlas.'))
      .map((m) => [m.name, m.startTime]),
  );
  fs.writeFileSync(dir + '/log.json', JSON.stringify(record, null, 2));
  console.log(record.errors, record.marks);
  await browser.close();
}
