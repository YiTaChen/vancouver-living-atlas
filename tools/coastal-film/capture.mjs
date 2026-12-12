// node tools/coastal-film/capture.mjs path/to/raw.mp4
// Start the local development game first. Optional env: PORT, FFMPEG, QUALITY.
// This is an offline camera operator for the game's inspection build. All
// geometry, lighting, weather, LOD, animation and rendering come from Atlas.
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { shots, frame } from './views.mjs';

const output = process.argv[2];
assert(output, 'Specify a new output .mp4 path');
const env = process.env;
const mode = env.QUALITY || 'ultra',
  fps = 24,
  count = 108;
const tmp = env.STILLS;
if (tmp) mkdirSync(tmp, { recursive: true });
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  chromiumSandbox: true,
});
let enc;
try {
  const ratio = mode === 'ultra' ? 1.5 : 1;
  const page = await browser.newPage({
    viewport: { width: 1920 / ratio, height: 900 / ratio },
    deviceScaleFactor: 1,
  });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') {
      console.error(m.text().slice(0, 260));
      errors.push(m.text());
    }
  });
  await page.goto('http://127.0.0.1:' + (env.PORT || 3000) + '/?inspect', {
    waitUntil: 'domcontentloaded',
    timeout: 120000,
  });
  await page.waitForFunction(() => window.__atlas?.renderReady, null, {
    timeout: 240000,
  });
  await page.evaluate(() => {
    const e = window.__atlas;
    e.weather.setMode('clear');
    e.setClock({ hour: 16.35, running: false });
  });
  await page.evaluate(
    () =>
      new Promise((done) =>
        requestAnimationFrame(() => requestAnimationFrame(() => done(true))),
      ),
  );
  const origin = await page.evaluate((quality) => {
    const e = window.__atlas;
    cancelAnimationFrame(e.raf);
    e.applySettings({
      ...e.settings,
      qualityMode: 'manual',
      quality,
      mode: 'orbit',
      autoRotate: false,
      labels: false,
    });
    e.transition = null;
    e.controls.enableDamping = false;
    e.controls.maxPolarAngle = Math.PI;
    e.controls.minDistance = 0.01;
    e.resizeQuality();
    for (let i = 0; i < 650; i++) e.weather.state.update('clear', 0.25);
    e.weather.surfaces.update(e.weather.state);
    e.events.holiday = false;
    e.events.resetTimebase();
    e.events.schedule.show = null;
    return {
      time: e.lastTime,
      quality: e.settings.quality,
      ratio: e.renderer.getPixelRatio(),
    };
  }, mode);
  console.log('ready', mode, origin);
  enc = spawn(
    env.FFMPEG || 'ffmpeg',
    [
      '-loglevel',
      'error',
      '-n',
      '-f',
      'image2pipe',
      '-framerate',
      String(fps),
      '-vcodec',
      'mjpeg',
      '-i',
      '-',
      '-an',
      '-c:v',
      'libx264',
      '-threads',
      '4',
      '-vf',
      'scale=out_range=tv:out_color_matrix=bt709,format=yuv420p',
      '-colorspace',
      'bt709',
      '-color_range',
      'tv',
      '-crf',
      '14',
      '-preset',
      'veryfast',
      '-movflags',
      '+faststart',
      output,
    ],
    { stdio: ['pipe', 'inherit', 'inherit'] },
  );
  const closed = once(enc, 'close');
  let step = 0;
  for (const [j, shot] of shots.entries()) {
    console.log(new Date().toISOString(), shot[0]);
    for (let k = -12; k < count; k++) {
      const { hour, pose } = frame(shot, Math.max(0, k) / (count - 1));
      const data = await page.evaluate(
        ({ k, hour, pose, at, quality }) => {
          const e = window.__atlas;
          cancelAnimationFrame(e.raf);
          if (
            e.settings.quality !== quality ||
            e.settings.qualityMode !== 'manual'
          ) {
            e.applySettings({
              ...e.settings,
              qualityMode: 'manual',
              quality,
              mode: 'orbit',
              autoRotate: false,
              labels: false,
            });
            e.resizeQuality();
          }
          if (k === -12) {
            e.setClock({ hour, running: false });
            e.renderer.shadowMap.needsUpdate = true;
            e.events.schedule.show = null;
            e.events.resetTimebase();
          }
          const [x, y, z, a, b, c, fov] = pose;
          e.camera.fov = fov;
          e.camera.updateProjectionMatrix();
          e.camera.position.set(x, y, z);
          e.controls.target.set(a, b, c);
          e.camera.lookAt(e.controls.target);
          e.camera.updateMatrixWorld(true);
          e.animate(at);
          cancelAnimationFrame(e.raf);
          if (k < 0) return null;
          const view = e.renderer.domElement;
          if (view.width !== 1920 || view.height !== 900)
            throw new Error(
              'Unexpected render size ' + view.width + 'x' + view.height,
            );
          if (e.contextLost || e.disposed) throw new Error('Lost Atlas');
          return view.toDataURL('image/jpeg', 0.98).split(',')[1];
        },
        {
          k,
          hour,
          pose,
          quality: mode,
          at: origin.time + (1000 * ++step) / fps,
        },
      );
      if (!data) continue;
      if (errors.length) throw Error(errors[0]);
      const jpg = Buffer.from(data, 'base64');
      if (tmp && [0, 27, 54, 81, 107].includes(k))
        writeFileSync(tmp + '/' + j + '-' + k + '.jpg', jpg);
      if (!enc.stdin.write(jpg)) await once(enc.stdin, 'drain');
    }
  }
  enc.stdin.end();
  const [status] = await closed;
  assert.equal(status, 0);
  assert.deepEqual(errors, []);
  console.log('Finished', shots.length * count, 'frames');
} finally {
  enc?.stdin.end();
  await browser.close();
}
