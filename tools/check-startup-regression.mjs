import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { cpus, loadavg } from 'node:os';
import { dirname, extname, join, relative, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { gzipSync } from 'node:zlib';
import { chromium } from 'playwright';
import { LAUNCH_OPTIONS } from './hosted-browser-qa.mjs';
import {
  metrics,
  report,
  schedule,
  seasons,
  validate,
} from './startup-regression.mjs';

const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.json': 'application/json',
  '.geojson': 'application/geo+json',
  '.bin': 'application/octet-stream',
  '.glb': 'model/gltf-binary',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain',
  '.mp3': 'audio/mpeg',
  '.ico': 'image/x-icon',
};

// Pay file I/O and compression costs once before launching either browser.
export function pack(root) {
  root = resolve(root);
  const files = new Map();
  for (const item of readdirSync(root, {
    recursive: true,
    withFileTypes: true,
  })) {
    const ext = extname(item.name);
    if (!item.isFile() || !types[ext]) continue;
    const file = join(item.parentPath, item.name);
    const name = '/' + relative(root, file).split(sep).join('/');
    const gzip = [
      '.html',
      '.txt',
      '.css',
      '.js',
      '.mjs',
      '.geojson',
      '.json',
      '.svg',
      '.glb',
    ].includes(ext);
    const raw = readFileSync(file);
    const body = gzip ? gzipSync(raw, { level: 6 }) : raw;
    const headers = {
      'Content-Type': types[ext],
      'Cache-Control': 'no-store',
      'Content-Length': body.length,
    };
    if (gzip) headers['Content-Encoding'] = 'gzip';
    files.set(name, { body, headers });
  }
  if (!files.has('/index.html'))
    throw Error('Expected built dist/client in ' + root);
  return files;
}

export function optionsFrom(args) {
  const strings = [
    'url',
    'runs',
    'pairs',
    'baseline',
    'candidate',
    'out',
    'season',
    'chrome',
  ];
  const { values: v } = parseArgs({
    args,
    options: {
      ...Object.fromEntries(strings.map((name) => [name, { type: 'string' }])),
      idle: { type: 'boolean', default: false },
      mobile: { type: 'boolean', default: false },
    },
  });
  if (v.url) {
    const url = new URL(v.url);
    if (
      url.protocol !== 'https:' ||
      url.href !== url.origin + '/' ||
      v.baseline ||
      v.candidate ||
      v.pairs
    )
      throw Error(
        'Use --url https://host/ [--runs 3] without build paths, credentials or query',
      );
    v.url = url.href;
  } else if (!v.baseline || !v.candidate || v.runs)
    throw Error(
      'Use --baseline OLD/dist/client --candidate NEW/dist/client [--pairs 5] or --url https://host/',
    );
  v.count = Number(v.url ? (v.runs ?? 3) : (v.pairs ?? 5));
  if (!Number.isInteger(v.count) || v.count < 1 || v.count > 30)
    throw Error('Use 1–30 pairs or runs');
  v.season ??= 'winter';
  if (!Object.hasOwn(seasons, v.season))
    throw Error('Unknown season. Use winter, still or sunny');
  v.out ??= 'outputs/startup-report.json';
  v.network = v.url
    ? null
    : {
        offline: false,
        latency: 35,
        downloadThroughput: 2_500_000,
        uploadThroughput: 1_000_000,
      };
  v.viewport = v.mobile
    ? { width: 390, height: 844 }
    : { width: 1280, height: 800 };
  return v;
}

function observe() {
  localStorage.setItem('vancouver-atlas-language', 'zh-Hant');
  performance.setResourceTimingBufferSize(3000);
  window.atlasIntervals = [];
  window.atlasLost = false;
  document.addEventListener(
    'webglcontextlost',
    () => {
      window.atlasLost = true;
    },
    true,
  );
  let previous;
  function sample() {
    const t = performance.now();
    if (previous != null) window.atlasIntervals.push([previous, t]);
    previous = t;
    requestAnimationFrame(sample);
  }
  requestAnimationFrame(sample);
}

// Use the first occurrence of every milestone. Wait two frame callbacks after
// city submission so a slow final draw cannot vanish beyond the sampled window.
function snapshot() {
  const marks = {};
  for (const entry of performance.getEntriesByType('mark')) {
    if (entry.name.startsWith('atlas.'))
      marks[entry.name.slice(6)] ??= entry.startTime;
  }
  const city = marks['city-submitted'];
  // The previous release emitted city-staging AFTER shader linking. The
  // overlapping pipeline emits it BEFORE links have finished. Start at
  // placement-created so both windows cover the same work, including stalls
  // caused by a synchronous shader query before the old staging mark.
  const intervals = window.atlasIntervals.filter(
    ([, end]) => end >= marks['placement-created'],
  );
  const first = intervals.findIndex(([, end]) => end >= city);
  const handoffFrames = intervals
    .slice(0, first + 2)
    .map(([start, end]) => ({ start, end, duration: end - start }))
    .sort((a, b) => b.duration - a.duration)
    .slice(0, 5);
  const handoffGap = handoffFrames[0]?.duration ?? 0;
  const canvas = document.querySelector('.scene canvas');
  const gl = canvas?.getContext('webgl2');
  const dbg = gl?.getExtension('WEBGL_debug_renderer_info');
  const graphics = {
    renderer: dbg
      ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)
      : gl?.getParameter(gl.RENDERER),
    active: Boolean(
      gl &&
      !gl.isContextLost() &&
      !window.atlasLost &&
      canvas.width &&
      canvas.height,
    ),
    width: canvas?.width,
    height: canvas?.height,
    mode: canvas?.dataset.graphics,
    quality: canvas?.dataset.quality,
    qualityMode: canvas?.dataset.qualityMode,
  };
  const entries = performance
    .getEntriesByType('resource')
    .filter((e) => e.responseEnd <= city)
    .map((e) => ({
      path: new URL(e.name).pathname,
      start: e.startTime,
      end: e.responseEnd,
      bytes: e.transferSize,
    }));
  const nav = performance.getEntriesByType('navigation')[0];
  return {
    marks,
    graphics,
    handoffGap,
    handoffFrames,
    entries,
    ttfb: nav.responseStart,
    cityDetail: performance.getEntriesByName('atlas.city-submitted')[0]?.detail,
    transferBytes: entries.reduce((n, e) => n + e.bytes, nav.transferSize),
  };
}

async function drag(page, cdp, mobile) {
  // Let React remove the loading overlay. Time spent waiting for a real
  // pointer target remains in time-to-camera-response.
  const point = await page.waitForFunction(
    () => {
      const x = Math.round(innerWidth * 0.5);
      for (const fraction of [0.4, 0.5, 0.3, 0.6]) {
        const y = Math.round(innerHeight * fraction);
        if (document.elementFromPoint(x, y)?.matches('.scene canvas'))
          return { x, y };
      }
      return false;
    },
    null,
    { timeout: 5000 },
  );
  const { x, y } = await point.jsonValue();
  if (mobile) {
    const touch = (type, touchPoints) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
    await touch('touchStart', [{ x, y }]);
    await touch('touchMove', [{ x: x + 36, y: y + 19 }]);
    await touch('touchMove', [{ x: x + 73, y: y + 39 }]);
    await touch('touchEnd', []);
  } else {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 73, y + 39, { steps: 2 });
    await page.mouse.up();
  }
  await page.waitForFunction(
    () => performance.getEntriesByName('atlas.camera-response').length > 0,
    null,
    { timeout: 18000 },
  );
}

async function controls(page, mobile) {
  const button = page
    .locator('button[aria-controls="layers-panel"]:visible')
    .first();
  if (mobile && !(await button.isVisible()))
    await page.locator('button[aria-label="地圖工具"]:visible').first().tap();
  await button.click();
  const panel = page.locator('.season-controls');
  await panel.waitFor();
  return panel.evaluate((el) => ({
    switches: [...el.querySelectorAll('[role=switch]')].map((e) =>
      e.getAttribute('aria-checked'),
    ),
    amounts: [...el.querySelectorAll('input[type=range]')].map((e) => e.value),
    streets: el.querySelectorAll('.season-route option').length,
  }));
}

function hostLoad() {
  const cores = cpus();
  const total = cores
    .flatMap((c) => Object.values(c.times))
    .reduce((a, b) => a + b, 0);
  const idle = cores.reduce((n, c) => n + c.times.idle, 0);
  return { total, idle, average: loadavg()[0] };
}

async function measure(target, url, options) {
  const run = {
    ...target,
    started: new Date().toISOString(),
    errors: [],
    warnings: [],
  };
  const { errors, warnings } = run;
  let browser, page;
  try {
    browser = await chromium.launch({
      ...LAUNCH_OPTIONS,
      headless: true,
      ...(options.chrome
        ? { channel: undefined, executablePath: options.chrome }
        : {}),
    });
    run.chrome = browser.version();
    page = await browser.newPage({
      viewport: options.viewport,
      locale: 'zh-TW',
      hasTouch: options.mobile,
      isMobile: options.mobile,
      serviceWorkers: 'block',
    });
    page.setDefaultTimeout(18000);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
    if (options.network)
      await cdp.send('Network.emulateNetworkConditions', options.network);
    await page.addInitScript(observe);
    page.on('pageerror', (e) => errors.push(e.message.slice(0, 300)));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text().slice(0, 300));
      if (m.type() === 'warning' && warnings.length < 30)
        warnings.push(m.text().slice(0, 300));
    });
    page.on('response', (r) => {
      if (r.status() >= 400)
        errors.push(r.status() + ' ' + new URL(r.url()).pathname);
    });
    page.on('requestfailed', (r) => {
      const msg = r.failure()?.errorText;
      if (msg !== 'net::ERR_ABORTED')
        errors.push(msg + ' ' + new URL(r.url()).pathname);
    });
    const before = hostLoad();
    const response = await page.goto(url, {
      waitUntil: 'domcontentloaded',
      timeout: 90000,
    });
    if (response.status() !== 200 || response.url() !== url)
      throw Error('Unexpected document or redirect');
    await page.waitForFunction(
      () =>
        performance.getEntriesByName('atlas.overview-interactive').length > 0,
      null,
      { timeout: 90000 },
    );
    if (!options.idle) await drag(page, cdp, options.mobile);
    await page.waitForFunction(
      () => performance.getEntriesByName('atlas.city-submitted').length > 0,
      null,
      { polling: 250, timeout: 320000 },
    );
    await page.evaluate(
      () =>
        new Promise((done) =>
          requestAnimationFrame(() => requestAnimationFrame(() => done(true))),
        ),
    );
    Object.assign(run, await page.evaluate(snapshot));
    const after = hostLoad();
    run.host = {
      loadStart: before.average,
      loadEnd: after.average,
      busyPercent:
        after.total > before.total
          ? 100 *
            (1 - (after.idle - before.idle) / (after.total - before.total))
          : null,
    };
    run.lastModified = response.headers()['last-modified'];
    run.indexHash = createHash('sha256')
      .update(await response.body())
      .digest('hex');
    run.controls = await controls(page, options.mobile);
  } catch (err) {
    errors.push(err.message.slice(0, 500));
    if (page && !run.marks) {
      try {
        Object.assign(run, await page.evaluate(snapshot));
      } catch {
        /* A crashed tab may have no recoverable measurements. */
      }
    }
  } finally {
    await browser?.close();
  }
  run.issues = validate(run, options);
  return run;
}

async function main(options) {
  mkdirSync(dirname(options.out), { recursive: true });
  let server, active;
  const runs = [];
  const builds = {};
  let origin = options.url;
  if (!origin) {
    for (const build of ['baseline', 'candidate'])
      builds[build] = pack(options[build]);
    server = createServer((req, res) => {
      const path = new URL(req.url, 'http://localhost').pathname;
      const hit = active?.get(path === '/' ? '/index.html' : path);
      if (!hit || req.method !== 'GET') return res.writeHead(404).end();
      res.writeHead(200, hit.headers).end(hit.body);
    });
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    origin = 'http://127.0.0.1:' + server.address().port + '/';
  }
  const save = (summary) =>
    writeFileSync(
      options.out,
      JSON.stringify({ options, runs, summary }, null, 2) + '\n',
    );
  try {
    for (const target of schedule(options.count, Boolean(options.url))) {
      active = builds[target.build];
      console.log(
        new Date().toISOString(),
        target.build,
        target.pair,
        options.season,
      );
      const run = await measure(
        target,
        origin + seasons[options.season].query,
        options,
      );
      runs.push(run);
      save({ status: 'incomplete' });
      if (run.issues.length) {
        console.error(run.issues);
        break;
      }
      console.log(metrics(run));
    }
    const summary = report(runs, options);
    save(summary);
    console.log(JSON.stringify(summary, null, 2), options.out);
    if (['invalid', 'regressed'].includes(summary.status)) process.exitCode = 1;
  } finally {
    server?.close();
  }
}

if (import.meta.main) await main(optionsFrom(process.argv.slice(2)));
