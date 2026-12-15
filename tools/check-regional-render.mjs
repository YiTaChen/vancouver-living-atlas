// With a baked build running locally:
// ATLAS_REGION_ARTIFACTS=/tmp/atlas-region node tools/check-regional-render.mjs http://127.0.0.1:3000
// --early holds all raw GIS; --coast-first avoids prewarming another location.
// ATLAS_REGION_QUALITY defaults to high. Optional PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
// and ATLAS_REGION_MAX_MAE (0–255).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const url = process.argv[2];
assert(['localhost', '127.0.0.1'].includes(new URL(url).hostname));
const dir = process.env.ATLAS_REGION_ARTIFACTS;
assert(
  dir,
  'Set ATLAS_REGION_ARTIFACTS to an output directory outside the repo',
);
assert(path.relative('.', dir).startsWith('..' + path.sep));
fs.mkdirSync(dir, { recursive: true });
const output = (file) => path.join(dir, file);
const { details } = JSON.parse(
  fs.readFileSync('.cache/city-startup.json', 'utf8'),
);
const fileAt = (x, z) =>
  details.find((d) => d.x === x && d.z === z).region.file;
const brockton = fileAt(600, -1800);
const siwash = fileAt(-1800, -2400);
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  channel:
    !process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH &&
    process.platform === 'darwin'
      ? 'chrome'
      : undefined,
  args:
    process.platform === 'darwin' ? ['--enable-gpu', '--use-angle=metal'] : [],
});
const page = await browser.newPage({
  viewport: { width: 1280, height: 800 },
  locale: 'en-CA',
});
const results = { errors: [], requests: [], marks: [] };
page.on('pageerror', (e) => results.errors.push(e.message));
page.on('console', (m) => {
  if (m.type() === 'error') results.errors.push(m.text().slice(0, 1000));
});
const gate = Promise.withResolvers();

let brocktonRequests = 0;
const mark = (name, timeout = 30000) =>
  page.waitForFunction(
    (n) => performance.getEntriesByName(n).length,
    'atlas.' + name,
    { timeout },
  );
const click = (id) => page.locator('[data-view="' + id + '"]').click();
async function visit(id, file) {
  await click(id);
  await mark('detail-rendered.' + id);
  await mark('region-rendered.' + file);
  await mark('region-lit.' + file);
  await mark('region-ready.' + file);
  await page
    .locator('[data-city-preview] .selected[data-view="' + id + '"]')
    .waitFor();
}
async function shot(name) {
  // Leave the layout and renderer intact. Exclude labels, HUD and loading bar.
  return page.locator('canvas[data-graphics]').screenshot({
    path: output(name + '.png'),
    style:
      'body * { visibility: hidden !important } body canvas[data-graphics] { visibility: visible !important }',
  });
}

// Decode actual screenshots offscreen. No readbacks from the live WebGL canvas.
async function compare([before, after]) {
  const decode = (data) =>
    createImageBitmap(
      new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], {
        type: 'image/png',
      }),
    );
  const a = await decode(before),
    b = await decode(after);
  const { width, height } = a;
  if (b.width !== width || b.height !== height)
    throw Error('Canvas resized during handoff');
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const read = (bitmap) => {
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
    const data = ctx.getImageData(0, 0, width, height).data;
    if (!data.some((v, i) => v !== data[i % 4])) throw Error('Uniform frame');
    return data;
  };
  const first = read(a),
    last = read(b);
  const diff = ctx.createImageData(width, height);
  let total = 0,
    center = 0,
    centerCount = 0,
    rock = 0,
    rockCount = 0,
    shore = 0,
    shoreCount = 0,
    changed = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const offset = (y * width + x) * 4;
      let delta = 0;
      for (let c = offset; c < offset + 3; c++) {
        const d = Math.abs(first[c] - last[c]);
        delta += d;
        diff.data[c] = d * 4;
      }
      diff.data[offset + 3] = 255;
      total += delta;
      if (delta / 3 > 16) changed++;
      // Fixed Siwash viewpoint. The rectangle is inside the stone pillar
      // at all three LODs; the top quarter contains the forest and paths.
      if (
        x >= width * 0.48 &&
        x < width * 0.52 &&
        y >= height * 0.43 &&
        y < height * 0.59
      ) {
        rock += delta;
        rockCount++;
      }
      if (y < height * 0.25) {
        shore += delta;
        shoreCount++;
      }
      if (
        x >= width / 4 &&
        x < width * 0.75 &&
        y >= height / 4 &&
        y < height * 0.75
      ) {
        center += delta;
        centerCount++;
      }
    }
  }
  ctx.putImageData(diff, 0, 0);
  return {
    width,
    height,
    mae: total / (width * height * 3),
    centerMae: center / (centerCount * 3),
    rockMae: rock / (rockCount * 3),
    shoreMae: shore / (shoreCount * 3),
    percentAbove16: (changed * 100) / (width * height),
    png: canvas.toDataURL().split(',')[1],
  };
}

try {
  await page.route('**/data/**', async (route) => {
    const file = path.basename(new URL(route.request().url()).pathname);
    results.requests.push(file);
    if (
      file === 'parks.geojson' ||
      (process.argv.includes('--early') &&
        !new URL(route.request().url()).pathname.includes('/data/startup/'))
    ) {
      await gate.promise;
    }
    if (file === brockton && ++brocktonRequests === 1)
      return route.fulfill({ status: 200, body: 'invalid region' });
    await route.continue().catch(() => {}); // Superseded prefetches can be cancelled.
  });
  await Promise.all([
    page.waitForRequest('**/data/parks.geojson', { timeout: 60000 }),
    page.goto(url, { waitUntil: 'commit' }),
  ]);
  await mark('overview-interactive', 60000);

  const quality = process.env.ATLAS_REGION_QUALITY ?? 'high';
  const option = ['auto', 'ultra', 'high', 'balanced'].indexOf(quality);
  assert(option >= 0);
  results.quality = quality;
  if (option) {
    await page.locator('[aria-controls="layers-panel"]').click();
    await page.locator('.quality-options label').nth(option).click();
    await page.locator('#layers-panel .settings-title button').click();
  }
  // Freeze the accelerated daylight cycle via the normal UI. Waves still move.
  await page.locator('.clock-tool').click();
  await page.getByRole('switch', { name: 'Let time flow' }).click();
  await page.locator('.clock-tool.fixed').waitFor();
  await page.locator('.time-presets button').nth(1).click();
  await page.locator('#time-panel .settings-title button').click();
  const time = page.locator('.clock-tool.fixed .clock-tool-time');
  assert.equal(await time.textContent(), '15:00');

  if (!process.argv.includes('--coast-first')) {
    await click('brockton-point');
    await mark('region-fallback.' + brockton);
    await mark('detail-rendered.brockton-point');
    await shot('brockton-fallback');
    assert.equal(
      await page.evaluate(
        (f) => performance.getEntriesByName('atlas.region-lit.' + f).length,
        brockton,
      ),
      0,
    );
    await visit('brockton-point', brockton);
    assert.equal(brocktonRequests, 2);
    await shot('brockton-recovered');
  }
  await visit('siwash-rock', siwash);
  results.ready = await page.evaluate(
    (file) =>
      performance.getEntriesByName('atlas.region-ready.' + file).at(-1).detail,
    siwash,
  );
  if (option) assert.equal(results.ready.quality, quality);
  if (quality === 'high' || quality === 'ultra')
    assert(results.ready.texturedTrees > 0);
  // Neighbour prefetch runs after the first painted primary. Leave GIS blocked.
  await page.waitForTimeout(900);
  const before = await shot('siwash-before');
  results.releaseMs = await page.evaluate(() => performance.now());
  assert.equal(
    await page.evaluate(
      () => performance.getEntriesByName('atlas.city-submitted').length,
    ),
    0,
  );
  gate.resolve();
  await mark('city-submitted', 150000);
  await page.locator('[data-city-preview]').waitFor({ state: 'detached' });
  await page.locator('.selected[data-view="siwash-rock"]').waitFor();
  assert.equal(await time.textContent(), '15:00');
  await page.waitForTimeout(850);
  const after = await shot('siwash-after');
  const { png, ...metrics } = await page.evaluate(
    compare,
    [before, after].map((b) => b.toString('base64')),
  );
  fs.writeFileSync(output('siwash-diff-4x.png'), Buffer.from(png, 'base64'));
  results.metrics = metrics;
  console.log(metrics);
  assert.deepEqual(results.errors, []);
  // Water and sky are animated. Independently guard the near rock and shore.
  assert(metrics.rockMae < 5, 'Siwash Rock material changed during handoff');
  assert(
    metrics.shoreMae < 12,
    'Coastal lighting or vegetation changed during handoff',
  );
  if (process.env.ATLAS_REGION_MAX_MAE)
    assert(
      metrics.mae <= Number(process.env.ATLAS_REGION_MAX_MAE),
      'Handoff exceeded the configured RGB error budget',
    );
} finally {
  gate.resolve();
  results.marks = await page
    .evaluate(() =>
      performance
        .getEntriesByType('mark')
        .filter((m) =>
          /^atlas\.(select-view|region-|detail-|overview-|city-submitted)/.test(
            m.name,
          ),
        )
        .map((m) => [m.name, m.startTime, m.detail]),
    )
    .catch(() => []);
  fs.writeFileSync(output('results.json'), JSON.stringify(results, null, 2));
  await browser.close();
}
