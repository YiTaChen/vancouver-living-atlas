// Realistic short pauses between mouse drags. Round trip includes Playwright
// dispatch from Node, the approach, button press and first pointer movement.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
const [url, file] = process.argv.slice(2);
if (!['127.0.0.1', 'localhost'].includes(new URL(url).hostname))
  throw Error('Use localhost');
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-gpu', '--use-angle=metal'],
});
const page = await browser.newPage({
  viewport: { width: 1280, height: 800 },
  locale: 'en-CA',
});
const report = { errors: [], runs: [] };
page.on('pageerror', (e) => report.errors.push(e.message));
try {
  await page.addInitScript(() => {
    window.framesLog = [];
    let last;
    function tick() {
      const time = performance.now();
      if (last && time - last > 90)
        window.framesLog.push([Math.round(last), Math.round(time - last)]);
      last = time;
      requestAnimationFrame(tick);
    }
    tick();
  });
  await page.goto(url, { waitUntil: 'commit' });
  await page.mouse.move(670, 412);
  await page.locator('[data-city-preview]').waitFor({ timeout: 20000 });
  const begin = Date.now();
  for (const pause of [
    0, 460, 720, 660, 980, 520, 930, 570, 1150, 550, 1000, 800, 950, 760, 520,
  ]) {
    await sleep(pause);
    const t = Date.now();
    await page.mouse.move(622, 423);
    await page.mouse.down();
    await page.mouse.move(648, 422);
    const pressed = Date.now();
    await page.mouse.move(738, 394, { steps: 18 });
    await page.mouse.up();
    const row = {
      pause,
      t: t - begin,
      delay: pressed - t,
      ms: Date.now() - t,
      preview: await page.locator('[data-city-preview]').count(),
    };
    report.runs.push(row);
    if (!row.preview) break;
  }
  await page.waitForFunction(
    () => !document.querySelector('[data-city-preview]'),
    null,
    { timeout: 65000 },
  );
  report.frames = await page.evaluate(() => window.framesLog);
  report.marks = await page.evaluate(() =>
    performance
      .getEntriesByType('mark')
      .filter((e) => e.name.startsWith('atlas.'))
      .map((e) => [e.name, Math.round(e.startTime)]),
  );
  if (
    report.errors.length ||
    report.runs.some((r) => r.delay > 200) ||
    !report.marks.some(([name]) => name === 'atlas.city-submitted')
  )
    process.exitCode = 1;
} finally {
  fs.writeFileSync(file, JSON.stringify(report));
  await browser.close();
}
