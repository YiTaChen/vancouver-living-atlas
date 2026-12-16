// Local production build only. Use trusted desktop/touch input. No engine hooks.
import { chromium } from 'playwright';
import { strict as assert } from 'node:assert';
import fs from 'node:fs';
const [url, dir, ...options] = process.argv.slice(2);
const cold = options.includes('--cold');
const scenarios = options.filter((o) => o !== '--cold');
if (!['localhost', '127.0.0.1'].includes(new URL(url).hostname))
  throw Error('Use localhost');
fs.mkdirSync(dir, { recursive: true });
const targets = {
  walk: [510, 415],
  drive: [620, 452],
  boat: [495, 340],
  seaplane: [422, 290],
  helicopter: [610, 411],
};
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-gpu', '--use-angle=metal'],
});
const failures = [];
for (const scenario of scenarios.length
  ? scenarios
  : [
      ...Object.keys(targets),
      'fast',
      'invalid',
      'switch',
      'late',
      'touch',
      'carry',
    ]) {
  const mode =
    scenario === 'switch'
      ? 'boat'
      : scenario === 'late'
        ? 'drive'
        : scenario in targets
          ? scenario
          : 'walk';
  const touch = scenario === 'touch',
    drag = ['walk', 'boat', 'helicopter', 'fast'].includes(scenario);
  const [x, y] = targets[mode],
    fly = ['helicopter', 'seaplane'].includes(mode);
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
    hasTouch: touch,
    locale: 'en-CA',
  });
  const report = {
    scenario,
    mode,
    drag,
    touch,
    chrome: browser.version(),
    errors: [],
  };
  const hold = Promise.withResolvers();
  const capture = (name) =>
    page.screenshot({
      path: dir + '/' + scenario + '-' + name + '.jpg',
      quality: 86,
    });
  page.on('pageerror', (err) => {
    if (report.errors.length < 4) report.errors.push(err.message);
  });
  page.on('console', (m) => {
    if (m.type() === 'error' && report.errors.length < 4)
      report.errors.push(m.text().slice(0, 250));
  });
  await page.addInitScript(() => {
    window.testInputs = [];
    for (const event of ['pointerdown', 'pointerup', 'keydown', 'keyup'])
      window.addEventListener(
        event,
        (e) => {
          window.testInputs.push({
            t: performance.now(),
            event,
            x: e.clientX,
            y: e.clientY,
            btn: e.target.closest?.('button')?.dataset.start,
            trusted: e.isTrusted,
          });
        },
        true,
      );
  });
  const phase = (phase) =>
    page.waitForFunction(
      (v) => document.querySelector('main')?.dataset.openingPhase === v,
      phase,
      { timeout: 7000 },
    );
  const snapshot = () =>
    page.evaluate(() => {
      const canvas = document.querySelector('canvas[data-trip-position]');
      return {
        time: performance.now(),
        coords: canvas?.dataset.tripPosition?.split(',').map(Number),
        power: Number(canvas?.dataset.tripPower),
      };
    });
  try {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 35,
      downloadThroughput: 2500000,
      uploadThroughput: 1000000,
    });
    if (scenario === 'switch')
      await page.route('**/data/startup/travel-air-*', async (route) => {
        report.blockedAir = true;
        await hold.promise;
        await route.continue().catch(() => {});
      });
    if (scenario !== 'late')
      await page.route(
        cold ? /\/data\/(?!startup\/)/ : '**/data/parks.geojson',
        async (route) => {
          report.withheld = true;
          await hold.promise;
          await route.continue().catch(() => {});
        },
      );
    await page.goto(url, { waitUntil: 'commit' });
    await phase('map');
    if (scenario === 'late') await page.waitForTimeout(12000);
    if (scenario === 'switch' || mode === 'helicopter')
      await page.locator('[data-start=seaplane]').click();
    if (scenario === 'switch')
      await page.locator('[data-start=helicopter]').click();
    const button = page.locator('[data-start=' + mode + ']');
    const box = await button.boundingBox({ timeout: 3500 });
    if (touch) await button.tap();
    else {
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, {
        steps: 5,
      });
      await page.mouse.down();
      if (!drag) await page.mouse.up();
    }
    if (scenario !== 'fast') await page.waitForTimeout(660);
    if (scenario === 'invalid') {
      await page.mouse.click(495, 340);
      await phase('invalid');
      await capture('rejected');
      assert.equal((await snapshot()).coords, undefined);
    }
    if (touch) await page.touchscreen.tap(x, y);
    else {
      await page.mouse.move(x, y, { steps: scenario === 'fast' ? 1 : 12 });
      if (scenario !== 'fast') await page.waitForTimeout(260);
      if (drag) await page.mouse.up();
      else await page.mouse.click(x, y, { delay: 50 });
    }
    await phase('moving');
    await page.waitForSelector('canvas[data-trip-position]', { timeout: 2500 });
    report.start = await snapshot();
    if (cold && scenario !== 'late') {
      assert(
        await page.evaluate(
          () =>
            performance.getEntriesByName('atlas.travel-collision').length > 0,
        ),
      );
      assert.equal(
        await page.evaluate(
          () => performance.getEntriesByName('atlas.city-submitted').length,
        ),
        0,
      );
    }
    const key = fly ? 'r' : 'w';
    await page.keyboard.down(key);
    await page.waitForTimeout(1200);
    await page.keyboard.up(key);
    report.end = await snapshot();
    await capture('underway');
    const [lat, lon] = report.start.coords,
      [a, b] = report.end.coords;
    report.metres = Math.hypot((lat - a) * 111320, (lon - b) * 72700);
    if (fly) assert(report.end.power > report.start.power);
    else assert(report.metres > 0.1, 'No measurable movement');
    if (scenario !== 'late') assert(report.withheld);
    if (scenario === 'switch') assert(report.blockedAir);
    if (scenario === 'carry') {
      hold.resolve();
      await page.waitForFunction(
        () => !document.querySelector('[data-city-preview]'),
        null,
        { timeout: 70000 },
      );
      await page.waitForFunction(
        () => performance.getEntriesByName('atlas.station.waterfront').length,
        null,
        { timeout: 45000 },
      );
      report.finalMode = await page
        .locator('main')
        .getAttribute('data-travel-mode');
      assert.equal(report.finalMode, 'walk');
      report.final = (
        await page.locator('.mini-coordinates').first().textContent()
      )
        .split(',')
        .map(Number);
      report.offset = Math.hypot(
        (a - report.final[0]) * 111320,
        (b - report.final[1]) * 72700,
      );
      assert(report.offset < 2, 'Handoff moved more than two metres');
      await capture('complete');
    }
    assert.deepEqual(report.errors, []);
  } catch (e) {
    report.failure = e.message;
    failures.push(scenario);
    await capture('failed').catch(() => {});
  } finally {
    Object.assign(
      report,
      await page.evaluate(() => ({
        inputs: window.testInputs,
        marks: Object.fromEntries(
          performance
            .getEntriesByType('mark')
            .filter((m) => m.name.startsWith('atlas.'))
            .map((m) => [m.name, m.startTime]),
        ),
        resources: performance
          .getEntriesByType('resource')
          .filter((r) => r.name.includes('/data/'))
          .map((r) => [
            new URL(r.name).pathname,
            r.startTime,
            r.responseEnd,
            r.encodedBodySize,
          ]),
      })),
    );
    const marks = report.marks,
      armed = marks['atlas.armed.' + mode],
      play = marks['atlas.playable.' + mode],
      up = report.inputs.filter((i) => i.event === 'pointerup').at(-1)?.t;
    report.timing = {
      overview: marks['atlas.overview-submitted'],
      armMs: armed - marks['atlas.arm.' + mode],
      readyBeforeDrop: up - armed,
      dropToFrame: play - up,
      dropToDetail: marks['atlas.detail-rendered.' + mode] - up,
    };
    console.log(
      scenario,
      report.failure?.slice(0, 150) ?? 'OK',
      JSON.stringify(report.timing),
      report.metres,
    );
    fs.writeFileSync(
      dir + '/' + scenario + '.json',
      JSON.stringify(report, null, 2),
    );
    hold.resolve();
    await page.close();
  }
}
await browser.close();
assert.deepEqual(failures, []);
