// Separate from all timing runs. Pin just the snow and water uniforms, then
// compare native canvas pixels immediately after each falling-snow draw.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { chromium } from 'playwright';
import { pack } from './check-startup-regression.mjs';
import { LAUNCH_OPTIONS } from './hosted-browser-qa.mjs';

function compareDraws() {
  const gl = WebGL2RenderingContext.prototype;
  // oxlint-disable-next-line typescript/unbound-method -- Each native call below explicitly binds its WebGL context.
  const { getUniformLocation, uniform1f, drawArrays, blitFramebuffer } = gl;
  const clocks = new WeakSet();
  const snow = new WeakSet();
  gl.getUniformLocation = function (program, name) {
    const location = getUniformLocation.call(this, program, name);
    if (location && (name === 'seconds' || name === 'uWaveTime'))
      clocks.add(location);
    if (location && name === 'shelter') snow.add(program);
    return location;
  };
  gl.uniform1f = function (location, value) {
    uniform1f.call(this, location, clocks.has(location) ? 3 : value);
  };
  let reference;
  const result = (window.panorama = { restores: 0, samples: [] });
  gl.blitFramebuffer = function (...args) {
    blitFramebuffer.apply(this, args);
    if (
      args[2] === this.drawingBufferWidth &&
      args[8] === (this.COLOR_BUFFER_BIT | this.DEPTH_BUFFER_BIT) &&
      this.getParameter(this.READ_FRAMEBUFFER_BINDING) &&
      !this.getParameter(this.DRAW_FRAMEBUFFER_BINDING)
    )
      result.restores++;
  };
  gl.drawArrays = function (mode, first, count) {
    drawArrays.call(this, mode, first, count);
    if (
      mode !== this.POINTS ||
      !snow.has(this.getParameter(this.CURRENT_PROGRAM)) ||
      this.getParameter(this.DRAW_FRAMEBUFFER_BINDING) ||
      (reference && result.restores < 2) ||
      result.samples.length >= 3
    )
      return;
    const w = this.drawingBufferWidth,
      h = this.drawingBufferHeight;
    const rgba = new Uint8Array(w * h * 4);
    this.readPixels(0, 0, w, h, this.RGBA, this.UNSIGNED_BYTE, rgba);
    if (!reference) {
      reference = rgba;
      result.first = { w, h, count, restores: result.restores };
      return;
    }
    let changed = 0;
    for (let i = 0; i < rgba.length; i += 4) {
      if (
        reference[i] !== rgba[i] ||
        reference[i + 1] !== rgba[i + 1] ||
        reference[i + 2] !== rgba[i + 2] ||
        reference[i + 3] !== rgba[i + 3]
      )
        changed++;
    }
    result.samples.push({ w, h, count, changed, restores: result.restores });
  };
}

const files = pack(process.argv[2] ?? 'dist/client');
const server = createServer((req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  // Hold the main city so even fast machines present several overview frames.
  if (path === '/data/buildings.geojson') return;
  const hit = files.get(path === '/' ? '/index.html' : path);
  if (!hit) return res.writeHead(404).end();
  res.writeHead(200, hit.headers).end(hit.body);
});
const browser = await chromium.launch({ ...LAUNCH_OPTIONS, headless: true });
try {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
  });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' || /GL_INVALID/.test(m.text()))
      errors.push(m.text());
  });
  await page.addInitScript(compareDraws);
  await page.goto('http://127.0.0.1:' + server.address().port + '/', {
    waitUntil: 'domcontentloaded',
  });
  await page.waitForFunction(() => window.panorama.samples.length === 3, null, {
    timeout: 45000,
  });
  const { first, samples } = await page.evaluate(() => window.panorama);
  console.log({ first, samples });
  assert.deepEqual(errors, []);
  assert.equal(first.restores, 0);
  assert(first.count > 0 && first.w > 0 && first.h > 0);
  for (const [i, s] of samples.entries()) {
    assert(s.restores >= i + 2);
    assert.deepEqual([s.w, s.h, s.count], [first.w, first.h, first.count]);
    assert.equal(
      s.changed,
      0,
      'Restored panorama differs from direct rendering',
    );
  }
} finally {
  await browser.close();
  server.closeAllConnections();
  server.close();
}
