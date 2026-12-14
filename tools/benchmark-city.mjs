// Standalone production diagnostic. One new Chrome process per cold + revisit pair.
import { chromium } from 'playwright';
import fs from 'node:fs';
const [url, log, n = '10'] = process.argv.slice(2);
for (let run = 1; run <= Number(n); run++) {
  const browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--enable-gpu', '--use-angle=metal'],
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 1280, height: 800 },
      deviceScaleFactor: 1,
      locale: 'en-CA',
      timezoneId: 'America/Vancouver',
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text().slice(0, 250));
    });
    await page.addInitScript(() => {
      const log = (window.report = { long: [], gaps: [], events: [] });
      let prev = 0,
        seen = false;
      new PerformanceObserver((list) =>
        list
          .getEntries()
          .forEach((e) =>
            log.long.push([Math.round(e.startTime), Math.round(e.duration)]),
          ),
      ).observe({ type: 'longtask', buffered: true });
      const mo = new MutationObserver(() => {
        if (document.querySelector('.loading-overlay')) seen = true;
        else if (seen && !log.visible) {
          log.visible = performance.now();
          requestAnimationFrame(function f(t) {
            if (prev && t - prev > 200)
              log.gaps.push([Math.round(prev), Math.round(t - prev)]);
            prev = t;
            requestAnimationFrame(f);
          });
        }
        if (log.visible && !document.querySelector('[data-city-preview]')) {
          log.ready = performance.now();
          mo.disconnect();
        }
      });
      mo.observe(document, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['data-city-preview'],
      });
      for (const key of ['wheel', 'pointerdown', 'pointermove'])
        addEventListener(
          key,
          (e) => {
            if (e.isTrusted && log.events.length < 12)
              log.events.push([key, performance.now()]);
          },
          { capture: true, passive: true },
        );
    });
    for (const kind of ['cold', 'warm']) {
      errors.length = 0;
      if (kind === 'cold') await page.goto(url, { waitUntil: 'commit' });
      else await page.reload({ waitUntil: 'commit' });
      await page.waitForFunction(() => window.report.visible > 0, null, {
        timeout: 125000,
      });
      await page.mouse.move(710, 410);
      await page.mouse.wheel(0, -200);
      await page.waitForFunction(() => window.report.ready > 0, null, {
        timeout: 125000,
      });
      await page.waitForTimeout(1100);
      const result = await page.evaluate(() => ({
        ...window.report,
        marks: performance
          .getEntriesByType('mark')
          .filter((e) => e.name.startsWith('atlas.'))
          .map((e) => [e.name, Math.round(e.startTime)]),
        transfer: performance
          .getEntriesByType('resource')
          .filter((e) => e.responseEnd <= window.report.ready)
          .reduce((s, e) => s + e.transferSize, 0),
        heap: performance.memory?.usedJSHeapSize,
        text: document.body.innerText.slice(-360),
      }));
      fs.appendFileSync(
        log,
        JSON.stringify({
          run,
          kind,
          url,
          browser: browser.version(),
          ...result,
          errors,
        }) + '\n',
      );
      console.log(
        run,
        kind,
        Math.round(result.visible),
        Math.round(result.ready),
        result.marks,
        errors.slice(0, 1),
      );
    }
  } finally {
    await browser.close();
  }
}
