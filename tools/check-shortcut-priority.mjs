// Test against a local production build. Only exercise visible buttons and
// browser input, never mutate the engine or fabricate a completion mark.
import { chromium } from 'playwright';
import { strict as assert } from 'node:assert';
import fs from 'node:fs';
const [url, dir, ...cases] = process.argv.slice(2);
if (!['127.0.0.1', 'localhost'].includes(new URL(url).hostname))
  throw Error('Local URL required');
fs.mkdirSync(dir, { recursive: true });
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-gpu', '--use-angle=metal'],
});
const failures = [];
for (const scenario of cases.length
  ? cases
  : [
      'gate',
      'covered',
      'cold',
      'warm',
      'switch',
      'tools',
      'mobile',
      'handoff',
      'rocket',
      'tesla',
    ]) {
  const gated = scenario === 'gate' || scenario === 'covered';
  const mobile = scenario === 'mobile',
    page = await browser.newPage({
      viewport: mobile
        ? { width: 390, height: 844 }
        : { width: 1280, height: 800 },
      locale: 'en-CA',
      isMobile: mobile,
      hasTouch: mobile,
    });
  const record = {
    scenario,
    chrome: browser.version(),
    errors: [],
    requests: [],
    responses: [],
    trips: [],
  };
  const hold = Promise.withResolvers(),
    fly = Promise.withResolvers(),
    blocked = Promise.withResolvers();
  const save = (name) =>
    page.screenshot({
      path: dir + '/' + scenario + '-' + name + '.jpg',
      quality: 90,
      timeout: 8000,
    });
  const tap = async (selector) =>
    mobile
      ? page.locator(selector).tap({ timeout: 4500 })
      : page.locator(selector).click({ timeout: 4500 });
  const marks = () =>
    page.evaluate(() =>
      performance
        .getEntriesByType('mark')
        .filter((m) => m.name.startsWith('atlas.'))
        .map((m) => [m.name, m.startTime]),
    );
  const mark = async (name, timeout = 7000) =>
    page.waitForFunction(
      (n) => !!performance.getEntriesByName(n).length,
      name,
      { timeout },
    );
  const waitWarm = () =>
    page.waitForFunction(
      () =>
        performance
          .getEntriesByType('mark')
          .filter((m) => m.name.startsWith('atlas.shortcut-cached.')).length ===
        4,
      null,
      { timeout: 12000 },
    );
  const focus = async (id) => {
    await page.locator('[data-view="' + id + '"]').click({ timeout: 3500 });
    await mark('atlas.view-rendered.' + id);
    assert.equal(
      await page.locator('main').getAttribute('data-opening-phase'),
      'map',
    );
    assert.equal(await page.locator('canvas[data-trip-position]').count(), 0);
  };
  const chooseMode = async (mode) => {
    await tap(
      '[data-start=' + (mode === 'helicopter' ? 'seaplane' : mode) + ']',
    );
    if (mode === 'helicopter') await tap('[data-aircraft=helicopter]');
    assert.equal(await page.locator('[data-quick]').count(), 1);
  };
  const trip = async (id) => {
    await chooseMode(id);
    await tap('[data-quick=' + id + ']');
    await page.waitForFunction(
      (id) => {
        const go = performance.getEntriesByName('atlas.shortcut.' + id).at(-1);
        return (
          go &&
          performance.getEntriesByName('atlas.playable.' + id).at(-1)
            ?.startTime >= go.startTime &&
          document.querySelector('canvas[data-trip-position]')
        );
      },
      id,
      { timeout: 7000 },
    );
    const data = await page.evaluate((id) => {
      const last = (n) =>
        performance.getEntriesByName('atlas.' + n + '.' + id).at(-1)?.startTime;
      return {
        id,
        coords: document.querySelector('canvas[data-trip-position]').dataset
          .tripPosition,
        start: last('shortcut'),
        elapsed: last('playable') - last('shortcut'),
        mode: document.querySelector('main').dataset.travelMode,
      };
    }, id);
    record.trips.push(data);
    assert.equal(
      data.mode,
      ['seaplane', 'helicopter'].includes(id) ? 'flight' : id,
    );
  };
  page.on('pageerror', (e) => {
    if (record.errors.length < 6) record.errors.push(e.message);
  });
  page.on('request', (r) => {
    if (r.url().includes('/data/startup/detail-'))
      record.requests.push(r.url().split('/').at(-1));
  });
  page.on('response', (r) => {
    if (r.url().includes('/data/startup/detail-'))
      record.responses.push(r.url().split('/').at(-1));
  });
  try {
    await page.addInitScript(() => {
      window.selections = [];
      new MutationObserver((_, watch) => {
        const main = document.querySelector('[data-city-preview]');
        if (!main) return;
        window.mountedAt = performance.now();
        watch.disconnect();
      }).observe(document, {
        attributes: true,
        attributeFilter: ['data-city-preview'],
        childList: true,
        subtree: true,
      });
      for (const type of ['pointerdown', 'pointerup', 'click', 'change'])
        addEventListener(
          type,
          (e) => {
            const b = e.target.closest('button,select');
            if (b)
              window.selections.push([
                type,
                performance.now(),
                e.isTrusted,
                b.dataset.quick ??
                  b.dataset.start ??
                  b.dataset.earlyTool ??
                  b.value,
              ]);
          },
          true,
        );
    });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 35,
      downloadThroughput: 2500000,
      uploadThroughput: 1000000,
    });
    // Normal cold and warm runs use the complete production request graph.
    // Only the isolation and handoff tests hold the full scene back.
    if (scenario !== 'cold' && scenario !== 'warm')
      await page.route('**/data/parks.geojson', async (r) => {
        await hold.promise;
        await r.continue().catch(() => {});
      });
    if (scenario === 'switch') {
      await page.route('**/data/startup/travel-air-*', async (r) => {
        await fly.promise;
        await r.continue().catch(() => {});
      });
      let first = true;
      await page.route('**/data/startup/detail-14-*', async (r) => {
        if (first) {
          first = false;
          blocked.resolve();
          await fly.promise;
        }
        await r.continue().catch(() => {});
      });
    }
    await page.goto(url, { waitUntil: 'commit' });
    const cover = gated
      ? await page.addStyleTag({
          content:
            scenario === 'gate'
              ? '[data-city-preview] canvas {display:none!important}'
              : '[data-city-preview]::after {content:"";display:block;position:fixed;inset:0;background:#234;z-index:9999;pointer-events:auto}',
        })
      : null;
    await page.waitForSelector('[data-city-preview] .mode-switch', {
      timeout: 22000,
    });
    if (cover) {
      await page.waitForFunction(() =>
        performance
          .getEntriesByType('resource')
          .some((r) => r.name.endsWith('/buildings.geojson')),
      );
      await page.waitForTimeout(550);
      assert.equal(
        record.requests.length,
        0,
        'a shortcut was requested with the canvas hidden',
      );
      assert.equal(
        (await marks()).some(([n]) => n === 'atlas.overview-interactive'),
        false,
      );
      record.blockedRequests = record.requests.slice();
      record.revealedAt = await cover.evaluate((el) => {
        el.remove();
        return performance.now();
      });
    }
    if (scenario === 'cold') {
      await trip('drive');
      await trip('boat');
      await focus('waterfront');
      await mark('atlas.detail-rendered.waterfront');
    } else if (scenario === 'switch') {
      await Promise.race([
        blocked.promise,
        page.waitForTimeout(6500).then(() => {
          throw Error('first speculative request not observed');
        }),
      ]);
      await chooseMode('helicopter');
      await tap('[data-quick=helicopter]');
      await chooseMode('boat');
      await tap('[data-quick=boat]');
      await mark('atlas.playable.boat');
      await mark('atlas.detail-rendered.boat');
      await focus('science');
      await mark('atlas.detail-rendered.science');
      record.beforeRelease = await marks();
      fly.resolve();
      await waitWarm();
      assert(!(await marks()).some(([n]) => n === 'atlas.playable.helicopter'));
      assert.equal(
        await page.locator('.view-button.selected').getAttribute('data-view'),
        'science',
      );
    } else if (scenario === 'tools') {
      // Production chunks have content hashes, so hold all newly requested
      // script resources starting immediately before the first tool click.
      record.heldScripts = [];
      await page.route('**/*.js*', async (r) => {
        if (r.request().resourceType() === 'script') {
          record.heldScripts.push(new URL(r.request().url()).pathname);
          blocked.resolve();
          await fly.promise;
        }
        await r.continue().catch(() => {});
      });
      await tap('[data-early-tool=rocket]');
      await mark('atlas.request-tool.rocket');
      await Promise.race([
        blocked.promise,
        page.waitForTimeout(3000).then(() => {
          throw Error('no optional script download blocked');
        }),
      ]);
      await tap('[data-early-tool=tesla]');
      await mark('atlas.request-tool.tesla');
      await trip('walk');
      await focus('waterfront');
      await mark('atlas.detail-rendered.waterfront');
      record.beforeRelease = await marks();
      assert(
        !record.beforeRelease.some(([n]) =>
          n.startsWith('atlas.module-ready.'),
        ),
      );
      fly.resolve();
      await page.waitForTimeout(500);
      assert.equal(
        await page.locator('.view-button.selected').getAttribute('data-view'),
        'waterfront',
      );
      assert.equal(await page.locator('[data-early-tool].active').count(), 0);
    } else if (scenario === 'tesla') {
      await tap('[data-early-tool=tesla]');
      await mark('atlas.module-ready.tesla');
      hold.resolve();
      await page.waitForSelector('main[data-travel-mode=tesla]', {
        timeout: 65000,
      });
      await page
        .locator('[data-trip-view]')
        .selectOption('waterfront', { timeout: 8000 });
      await mark('atlas.trip-view.waterfront');
      await page.waitForSelector('main[data-travel-mode=orbit]');
    } else if (scenario === 'rocket') {
      await tap('[data-early-tool=rocket]');
      await mark('atlas.module-ready.rocket');
      assert.equal(
        await page
          .locator('[data-early-tool=rocket]')
          .getAttribute('aria-pressed'),
        'true',
      );
      hold.resolve();
      await page.waitForSelector('[data-rocket-kind]', { timeout: 65000 });
      await save('choices');
    } else {
      await waitWarm();
      record.before = record.requests.slice();
      assert.deepEqual(
        record.before.map((n) => Number(n.split('-')[1])),
        [14, 10, 47, 21],
      );
      if (
        scenario === 'warm' ||
        scenario === 'mobile' ||
        scenario === 'handoff'
      ) {
        await mark('atlas.travel-warm');
        await save('overview');
        assert.equal(await page.locator('[data-quick]').count(), 0);
        const modeBar = await page.locator('.mode-switch').boundingBox();
        for (const id of ['walk', 'drive', 'boat', 'seaplane', 'helicopter']) {
          await trip(id);
          await mark('atlas.detail-rendered.' + id);
          assert.deepEqual(
            await page.locator('.mode-switch').boundingBox(),
            modeBar,
            'Mode selector moved',
          );
          assert.equal(await page.locator('[data-quick]').count(), 0);
        }
        assert.deepEqual(
          record.requests,
          record.before,
          'a warm shortcut refetched a district',
        );
        await tap('[data-start=walk]');
        await mark('atlas.armed.walk');
        await focus('overview');
        await trip('drive');
        await save('drive');
        if (scenario === 'handoff' || scenario === 'mobile') {
          hold.resolve();
          await page.waitForSelector('[data-trip-view]', { timeout: 65000 });
          assert.equal(
            await page.locator('main').getAttribute('data-travel-mode'),
            'drive',
          );
          await save('full');
          await page
            .locator('[data-trip-view]')
            .selectOption('waterfront', { timeout: 9000 });
          await mark('atlas.trip-view.waterfront');
          await page.waitForSelector('main[data-travel-mode=orbit]');
          await page.waitForTimeout(400);
          await save('waterfront');
        }
      }
    }
    await mark('atlas.overview-interactive');
    assert.deepEqual(record.errors, []);
  } catch (e) {
    record.failure = e.message.slice(0, 440);
    failures.push(scenario);
    await save('error').catch(() => {});
  } finally {
    record.marks = await marks();
    Object.assign(
      record,
      await page.evaluate(() => ({
        mounted: window.mountedAt,
        inputs: window.selections,
        detail: performance
          .getEntriesByType('resource')
          .filter((r) => r.name.includes('/data/startup/detail-'))
          .map((r) => [
            r.name.split('/').at(-1),
            r.startTime,
            r.responseEnd,
            r.encodedBodySize,
          ]),
        viewport: [innerWidth, document.body.scrollWidth],
      })),
    );
    const ready = record.marks.find(
      ([n]) => n === 'atlas.overview-interactive',
    )?.[1];
    const first = record.marks.find(([n]) =>
      n.startsWith('atlas.shortcut-prefetch.'),
    )?.[1];
    if (
      !record.failure &&
      (!(ready >= record.mounted) ||
        (first != null && first < ready) ||
        record.viewport[0] !== record.viewport[1])
    ) {
      record.failure = 'paint/order/viewport assertion failed';
      failures.push(scenario);
    }
    if (
      record.detail.some(([, start]) => start < ready) ||
      (gated && !(ready >= record.revealedAt))
    ) {
      record.failure = 'district network activity before interactive';
      failures.push(scenario);
    }
    fs.writeFileSync(
      dir + '/' + scenario + '.json',
      JSON.stringify(record, null, 2),
    );
    console.log(
      scenario,
      record.failure ?? 'OK',
      record.trips.map((t) => [t.id, Math.round(t.elapsed)]),
      record.errors,
    );
    hold.resolve();
    fly.resolve();
    await page.close();
  }
}
await browser.close();
assert.deepEqual(failures, []);
