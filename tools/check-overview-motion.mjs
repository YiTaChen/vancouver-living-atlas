// Measure camera matrices actually sent to WebGL, independently of engine marks.
// To compare versions use the same browser, screen, link and input sequence.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
const [url, file, mode = 'motion'] = process.argv.slice(2);
if (!['localhost', '127.0.0.1'].includes(new URL(url).hostname))
  throw Error('Use a local build');
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-gpu', '--use-angle=metal'],
});
const page = await browser.newPage({
  viewport: { width: 1280, height: 800 },
  locale: 'en-CA',
});
const result = { mode, browser: browser.version(), errors: [] };
page.on('pageerror', (e) => result.errors.push(e.message));
try {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 35,
    downloadThroughput: 2500000,
    uploadThroughput: 1000000,
  });
  await page.addInitScript(() => {
    const log = (window.motionLog = {
      frames: [],
      camera: [],
      events: [],
      start: 0,
    });
    new MutationObserver(() => {
      if (!log.start && document.querySelector('[data-city-preview]'))
        log.start = performance.now();
    }).observe(document, { attributes: true, childList: true, subtree: true });
    let sampled = false;
    const tick = () => {
      sampled = false;
      log.frames.push(performance.now());
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    const gl = WebGL2RenderingContext.prototype,
      // oxlint-disable-next-line typescript/unbound-method -- forwarded with original WebGL receiver
      loc = gl.getUniformLocation,
      // oxlint-disable-next-line typescript/unbound-method -- forwarded with original WebGL receiver
      matrix = gl.uniformMatrix4fv;
    const views = new WeakSet();
    let last = '';
    gl.getUniformLocation = function (program, name) {
      const v = loc.call(this, program, name);
      if (name === 'modelViewMatrix' && v) views.add(v);
      return v;
    };
    gl.uniformMatrix4fv = function (location, transpose, values, ...args) {
      if (!sampled && views.has(location)) {
        sampled = true;
        const key = [
          values[0],
          values[1],
          values[2],
          values[12],
          values[13],
          values[14],
        ].join(',');
        if (key !== last) {
          last = key;
          log.camera.push(performance.now());
        }
      }
      return matrix.call(this, location, transpose, values, ...args);
    };
    for (const type of ['pointerdown', 'pointermove', 'wheel', 'pointerup'])
      window.addEventListener(
        type,
        (e) => {
          if (e.isTrusted && (e.type !== 'pointermove' || e.buttons))
            log.events.push([
              performance.now(),
              e.type,
              e.buttons,
              e.target.tagName,
            ]);
        },
        { passive: true, capture: true },
      );
  });
  const response = await page.goto(url, { waitUntil: 'commit' });
  if (!response?.ok()) throw Error('Local preview unavailable');
  await page.mouse.move(620, 350);
  await page.evaluate(
    () =>
      new Promise((r, reject) => {
        setTimeout(() => reject(Error('No panorama')), 45000);
        const watch = () =>
          window.motionLog.start ? r() : requestAnimationFrame(watch);
        watch();
      }),
  );
  const now = () => page.evaluate(() => performance.now());
  const spans = [];
  const start = Date.now();
  for (const [gesture, button, duration] of [
    ['rotate', 'left', 8000],
    ['pan', 'right', 6800],
    ['zoom', null, 6100],
  ]) {
    const from =
      button === 'left'
        ? await page.evaluate(() => window.motionLog.start)
        : await now();
    if (button) await page.mouse.down({ button });
    const t = Date.now();
    do {
      const dt = Date.now() - t + 28;
      if (button)
        await page.mouse.move(
          620 + 145 * Math.sin(dt / 770),
          350 + 55 * Math.sin(dt / 575),
        );
      else await page.mouse.wheel(0, Math.floor(dt / 1050) % 2 ? 30 : -30);
      await sleep(20);
    } while (Date.now() - t < duration);
    if (button) await page.mouse.up({ button });
    spans.push({ gesture, from, to: await now() });
  }
  result.duration = Date.now() - start;
  result.active = await page.locator('[data-city-preview]').count();
  result.raw = await page.evaluate(() => window.motionLog);
  const { camera, frames, events, start: shown } = result.raw;
  const input = events.find(
    (e) => e[1] === 'pointermove' || e[1] === 'wheel',
  )?.[0];
  result.shown = shown;
  result.inputAfterShow = input - shown;
  result.response = camera.find((t) => t >= input) - input;
  const stats = (a, from, to) => {
    const entries = a.filter((t) => t >= from && t <= to);
    const gaps = [...entries, to]
      .map((t, i) => t - (i ? entries[i - 1] : from))
      .sort((a, b) => a - b);
    return {
      count: entries.length,
      max: Math.round(gaps.at(-1)),
      p95: Math.round(gaps[Math.floor(0.95 * gaps.length)]),
    };
  };
  result.phases = spans.map(({ gesture, from, to }) => ({
    gesture,
    from,
    to,
    frames: stats(frames, from, to),
    camera: stats(camera, from, to),
    events: stats(
      events.map((e) => e[0]),
      from,
      to,
    ),
  }));
  await page.waitForFunction(
    () => !document.querySelector('[data-city-preview]'),
    null,
    { timeout: 75000 },
  );
  result.marks = await page.evaluate(() =>
    performance
      .getEntriesByType('mark')
      .filter((r) => r.name.startsWith('atlas.'))
      .map((r) => [r.name, Math.round(r.startTime)]),
  );
  result.resources = await page.evaluate(() =>
    performance
      .getEntriesByType('resource')
      .map((r) => [
        new URL(r.name).pathname,
        r.startTime,
        r.responseEnd,
        r.transferSize,
      ]),
  );
  result.bytesAtShow = result.resources.reduce(
    (n, [, , end, size]) => n + (end > 0 && end <= shown ? size : 0),
    0,
  );
  console.log(
    JSON.stringify({ ...result, raw: undefined, resources: undefined }),
  );
  if (
    !Number.isFinite(result.response) ||
    result.response > 150 ||
    result.errors.length ||
    result.phases.some((p) => p.camera.max > 200 || p.camera.count < 50)
  )
    process.exitCode = 1;
} finally {
  fs.writeFileSync(file, JSON.stringify(result));
  await browser.close();
}
