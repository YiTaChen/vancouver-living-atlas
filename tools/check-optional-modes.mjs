// Production-only smoke test for lazy code, station publication and selector
// handoff. Stops at assembly readiness and returns to the map.
import { chromium } from 'playwright';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const [url, out] = process.argv.slice(2);
if (!url || !out || !['127.0.0.1', 'localhost'].includes(new URL(url).hostname))
  throw Error('Pass a local build URL and output folder');
fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-gpu', '--use-angle=metal'],
});
const p = await b.newPage({
  viewport: { width: 1280, height: 800 },
  locale: 'en-CA',
});
const log = { chrome: b.version(), trips: [], errors: [] };
p.on('pageerror', (e) => log.errors.push(e.message));
p.on('console', (m) => {
  if (m.type() === 'error') log.errors.push(m.text().slice(0, 200));
});
const now = () => p.evaluate(() => Math.round(performance.now()));
const snap = (label) =>
  p.screenshot({
    path: out + '/' + label + '.jpg',
    quality: 85,
    timeout: 15000,
  });
try {
  await p.goto(url, { waitUntil: 'commit' });
  await p.waitForSelector('[data-city-preview]', { timeout: 40000 });
  await snap('panorama');
  await p.waitForFunction(
    () => performance.getEntriesByName('atlas.city-submitted').length,
    null,
    { timeout: 80000 },
  );
  await p.waitForSelector('.rocket-mode-button', { timeout: 8000 });
  assert(
    await p.evaluate(
      () =>
        !performance.getEntriesByName('atlas.rocket.controller').length &&
        !performance.getEntriesByName('atlas.tesla.controller').length,
    ),
  );
  for (const kind of ['small', 'large', 'super-heavy']) {
    const trip = { kind, open: await now() };
    log.trips.push(trip);
    await p.locator('.rocket-mode-button').click({ timeout: 6000 });
    const option = p.locator('[data-rocket-kind="' + kind + '"]');
    await option.waitFor({ timeout: 7500 });
    trip.chooser = await now();
    await option.click();
    await p.waitForTimeout(530);
    await p.mouse.move(422, 442, { steps: 8 });
    await p.waitForTimeout(260);
    trip.placed = await now();
    await p.mouse.click(422, 442, { delay: 65 });
    await p.waitForSelector('main[data-travel-mode=rocket]', { timeout: 30000 });
    await p.waitForTimeout(1600);
    if (kind === 'small') await snap('construction');
    await p.waitForFunction(
      (index) =>
        performance.getEntriesByName('atlas.rocket.ready').length >= index,
      log.trips.length,
      { timeout: 65000 },
    );
    trip.times = await p.evaluate(() =>
      Object.fromEntries(
        ['building', 'systems', 'ready'].map((k) => [
          k,
          Math.round(
            performance.getEntriesByName('atlas.rocket.' + k).at(-1)?.startTime,
          ),
        ]),
      ),
    );
    console.log(trip);
    assert(
      trip.times.building <= trip.times.systems &&
        trip.times.systems <= trip.times.ready,
    );
    await p.keyboard.press('Escape');
    await p.waitForSelector('main[data-travel-mode=orbit]', { timeout: 5000 });
    await p.waitForTimeout(450);
  }
  await p
    .locator('.mode-pill')
    .filter({ hasText: 'Tesla' })
    .first()
    .click({ timeout: 4000 });
  await p.waitForSelector('main[data-travel-mode=tesla]', { timeout: 12000 });
  log.tesla = await now();
  await p.keyboard.press('Escape');
  await p.waitForSelector('main[data-travel-mode=orbit]', { timeout: 5000 });
  await p.waitForFunction(
    () =>
      performance
        .getEntriesByType('mark')
        .filter((m) => m.name.startsWith('atlas.station.')).length >= 7,
    null,
    { timeout: 30000 },
  );
} catch (e) {
  console.log(e.message.slice(0, 300));
  log.errors.push(e.message.slice(0, 350));
  await snap('failure').catch(() => {});
  process.exitCode = 1;
} finally {
  Object.assign(
    log,
    await p
      .evaluate(() => ({
        marks: performance
          .getEntriesByType('mark')
          .filter((m) => m.name.startsWith('atlas.'))
          .map((m) => [m.name, Math.round(m.startTime)]),
        chunks: performance
          .getEntriesByType('resource')
          .filter((r) => r.name.endsWith('.js'))
          .map((r) => [
            r.name.split('/').pop(),
            Math.round(r.startTime),
            Math.round(r.responseEnd),
            r.transferSize,
          ]),
      }))
      .catch(() => ({})),
  );
  console.log(log.marks, log.errors);
  fs.writeFileSync(out + '/optional.json', JSON.stringify(log, null, 2));
  await b.close();
}
