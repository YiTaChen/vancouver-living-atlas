// Run against a local production build. The only input path is Chromium's
// trusted mouse/keyboard or touch dispatch. No engine internals are mutated.
import { chromium } from 'playwright';
import fs from 'node:fs';
const [url, directory, ...selected] = process.argv.slice(2);
if (
  !url ||
  !directory ||
  !['127.0.0.1', 'localhost'].includes(new URL(url).hostname)
)
  throw Error('Pass a localhost build URL and output directory');
fs.mkdirSync(directory, { recursive: true });
const scenarios = selected.length
  ? selected
  : [
      'walk',
      'drive',
      'boat',
      'seaplane',
      'helicopter',
      'cancel',
      'drag',
      'mobile',
      'corrupt',
      'slow',
    ];
for (const scenario of scenarios) {
  const browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--enable-gpu', '--use-angle=metal'],
  });
  const mobile = scenario === 'mobile';
  const page = await browser.newPage({
    viewport: mobile
      ? { width: 390, height: 844 }
      : { width: 1280, height: 800 },
    deviceScaleFactor: 1,
    hasTouch: mobile,
    isMobile: mobile,
    locale: 'en-CA',
    timezoneId: 'America/Vancouver',
  });
  const record = { scenario, chrome: browser.version(), errors: [] };
  const capture = (tag) =>
    page.screenshot({
      path: directory + '/' + scenario + '-' + tag + '.jpg',
      quality: 84,
      timeout: 12000,
    });
  const snapshot = () =>
    page.evaluate(() => ({
      ms: Math.round(performance.now()),
      mode: document.querySelector('main')?.dataset.travelMode,
      coords: document.querySelector('.mini-coordinates')?.textContent,
      info: document.body.innerText.slice(-290),
    }));
  page.on('pageerror', (e) => record.errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') record.errors.push(m.text().slice(0, 200));
  });
  await page.addInitScript(() => {
    const log = (window.journey = {
      clicks: [],
      gaps: [],
      moves: 0,
      frames: 0,
    });
    let prev = 0;
    new MutationObserver((_, observer) => {
      if (document.querySelector('[data-city-preview]') && !log.visible) {
        log.visible = performance.now();
        requestAnimationFrame(function frame(t) {
          log.frames++;
          if (prev && t - prev > 200)
            log.gaps.push([Math.round(prev), Math.round(t - prev)]);
          prev = t;
          requestAnimationFrame(frame);
        });
      }
      if (log.visible && !document.querySelector('[data-city-preview]')) {
        log.ready = performance.now();
        observer.disconnect();
      }
    }).observe(document, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['data-city-preview'],
    });
    addEventListener(
      'click',
      (e) =>
        log.clicks.push([
          Math.round(performance.now()),
          e.isTrusted,
          e.target.closest('button,label')?.innerText?.slice(0, 44),
        ]),
      true,
    );
    addEventListener(
      'pointermove',
      (e) => {
        if (e.isTrusted && e.buttons) log.moves++;
      },
      { capture: true },
    );
  });
  try {
    if (scenario === 'corrupt')
      await page.route('**/data/startup/roads-0-*', (route) =>
        route.fulfill({ body: 'corrupt' }),
      );
    if (scenario === 'slow') {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Network.enable');
      await cdp.send('Network.emulateNetworkConditions', {
        offline: false,
        latency: 35,
        downloadThroughput: 2500000,
        uploadThroughput: 1000000,
      });
    }
    await page.goto(url, { waitUntil: 'commit' });
    await page.waitForFunction(() => window.journey.visible, null, {
      timeout: 60000,
    });
    const opening = Date.now();
    const travel = ['walk', 'drive', 'boat', 'seaplane', 'helicopter'].includes(
      scenario,
    );
    if (mobile) {
      await capture('overview');
      record.width = await page.evaluate(() => [
        innerWidth,
        document.body.scrollWidth,
        Array.from(document.querySelectorAll('[data-start]')).map(
          (el) => el.getBoundingClientRect().right,
        ),
      ]);
      await page.locator('[data-start=walk]').tap({ timeout: 7000 });
    } else if (scenario === 'cancel') {
      await page.locator('[data-start=walk]').click();
      await page.locator('[data-start=drive]').click();
      await page.locator('[data-trip-cancel]').click();
    } else {
      await page.mouse.move(720, 385, { steps: 5 });
      await page.mouse.down();
      const start = Date.now();
      record.dragAt = await page.evaluate(() => performance.now());
      do {
        const t = (Date.now() - start) / 1000;
        await page.mouse.move(
          720 + 95 * Math.sin(t * 3),
          385 + 25 * Math.sin(t * 4),
        );
        await page.waitForTimeout(16);
      } while (Date.now() - start < (scenario === 'drag' ? 5000 : 550));
      await page.mouse.up();
      record.dragEnd = await page.evaluate(() => performance.now());
      await page.mouse.wheel(0, -180);
      if (travel) {
        if (scenario === 'helicopter')
          await page.locator('[data-start=seaplane]').click();
        const pill = page.locator('[data-start=' + scenario + ']');
        const box = await pill.boundingBox({ timeout: 4000 });
        const x = box.x + box.width / 2,
          y = box.y + box.height / 2;
        await page.mouse.move(x, y, { steps: 15 });
        await page.waitForTimeout(Math.max(80, 3300 - (Date.now() - opening)));
        await page.mouse.click(x, y, { delay: 65 });
      }
    }
    if (mobile) await page.locator('[data-suggested]').tap();
    else if (travel) await page.locator('[data-suggested]').click();
    await page.waitForFunction(() => window.journey.ready, null, {
      timeout: 90000,
    });
    if (travel || mobile) {
      const expected = mobile
        ? 'walk'
        : ['seaplane', 'helicopter'].includes(scenario)
          ? 'flight'
          : scenario;
      await page.waitForSelector('main[data-travel-mode=' + expected + ']', {
        timeout: 10000,
      });
      // Wait for a new HUD sample. The first tick can still report the
      // previous overview coordinates while the station layer is mounting.
      await page.waitForTimeout(1400);
      await page.waitForFunction(
        () => {
          const label =
            document.querySelector('.mini-coordinates')?.textContent;
          return (
            label &&
            label.includes(',') &&
            !label.includes('49.28850, -123.13000')
          );
        },
        null,
        { timeout: 12000 },
      );
      record.spawn = await snapshot();
      const forward = expected === 'flight' ? 'r' : 'w';
      await page.keyboard.down(forward);
      await page.waitForTimeout(3300);
      await page.keyboard.up(forward);
      await page.waitForTimeout(950);
      record.after = await snapshot();
      if (expected === 'walk') {
        const [a, b] = record.spawn.coords.split(',').map(Number);
        const [x, z] = record.after.coords.split(',').map(Number);
        record.horizontalMetres = Math.hypot(
          (x - a) * 111320,
          (z - b) * 111320 * Math.cos((a * Math.PI) / 180),
        );
        if (!(record.horizontalMetres > 5))
          throw Error('Walk did not clear five metres');
      }
      await capture('travel');
      if (!mobile) {
        const options = page.locator('[aria-controls=travel-mode-options]');
        if (await options.isVisible()) await options.click();
        await page.locator('.mode-pill').first().click({ timeout: 5500 });
        await page.waitForSelector('main[data-travel-mode=orbit]', {
          timeout: 5500,
        });
      }
    } else await page.waitForTimeout(2200);
    record.end = await snapshot();
    if (!mobile && record.end.mode !== 'orbit')
      throw Error('Did not return to orbit');
  } catch (e) {
    record.errors.push(e.message.slice(0, 260));
    await capture('error').catch(() => {});
  } finally {
    const metrics = await page
      .evaluate(() => ({
        ...window.journey,
        marks: Object.fromEntries(
          performance
            .getEntriesByType('mark')
            .filter((m) => m.name.startsWith('atlas.'))
            .map((m) => [m.name, Math.round(m.startTime)]),
        ),
        packs: performance
          .getEntriesByType('resource')
          .filter((r) => r.name.includes('/data/startup/'))
          .map((r) => [
            r.name.split('/').pop(),
            Math.round(r.startTime),
            Math.round(r.responseEnd),
            r.transferSize,
          ]),
      }))
      .catch(() => ({}));
    Object.assign(record, metrics);
    fs.writeFileSync(
      directory + '/' + scenario + '.json',
      JSON.stringify(record, null, 2),
    );
    console.log(
      scenario,
      record.visible,
      record.ready,
      record.clicks,
      record.spawn?.coords,
      record.after?.coords,
      record.end?.mode,
      record.errors,
    );
    if (record.errors.length) process.exitCode = 1;
    await browser.close();
  }
}
