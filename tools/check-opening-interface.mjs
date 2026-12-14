// Exercise the real production controls with a slow world dependency. A fast
// splash, a second copy of the HUD, or a static screenshot must not pass.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { chromium } from 'playwright';

const [url, dir, ...cases] = process.argv.slice(2);
if (!['localhost', '127.0.0.1'].includes(new URL(url).hostname))
  throw Error('Use localhost');
fs.mkdirSync(dir, { recursive: true });
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-gpu', '--use-angle=metal'],
});
try {
  for (const mode of cases.length
    ? cases
    : ['desktop', 'narrow', 'phone', 'landscape', 'journal', 'interior']) {
    const mobile = ['phone', 'landscape', 'narrow'].includes(mode);
    const viewport = mobile
      ? mode === 'narrow'
        ? { width: 796, height: 668 }
        : mode === 'phone'
          ? { width: 390, height: 844 }
          : { width: 844, height: 390 }
      : { width: 1460, height: 780 };
    const page = await browser.newPage({
      viewport,
      isMobile: mobile,
      hasTouch: mobile,
      locale: 'en-CA',
    });
    const gate = Promise.withResolvers(),
      errors = [];
    let blocked = false;
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text().slice(0, 300));
    });
    await page.route('**/data/parks.geojson', async (r) => {
      blocked = true;
      await gate.promise;
      await r.continue().catch(() => {});
    });
    page.setDefaultTimeout(6500);
    const click = async (s) =>
      mobile ? page.locator(s).tap() : page.locator(s).click();
    const shot = async (name) =>
      page.screenshot({
        path: dir + '/' + mode + '-' + name + '.jpg',
        quality: 93,
      });
    const mark = async (name, timeout = 25000) =>
      page.waitForFunction(
        (n) => performance.getEntriesByName(n).length,
        name,
        { timeout },
      );
    const openLayers = async () => {
      if (mobile) await click('.mobile-actions button:nth-child(2)');
      await click('.nav-tools [aria-controls="layers-panel"]');
    };
    try {
      await page.goto(url, { waitUntil: 'commit', timeout: 30000 });
      await mark('atlas.overview-interactive');
      const selectors = [
        '.scene canvas',
        '.masthead',
        '.language-trigger',
        '.mode-switch',
        '.view-list',
        '.discovery-launch',
        '.hud-visibility-toggle',
        ...(mobile
          ? ['.mobile-zoom', '.mobile-actions']
          : [
              '.nav-tools',
              '.map-inset canvas',
              '.view-caption',
              '.scene-count',
              '.bottom-bar p',
              '.map-label:visible',
            ]),
      ];
      for (const s of selectors) await page.locator(s).first().waitFor();
      const nodes = await page
        .locator(
          '.masthead,.mode-switch,.map-inset canvas,.view-list,.scene canvas,.map-label',
        )
        .elementHandles();
      assert.equal(await page.locator('.view-button').count(), 20);
      assert.equal(await page.locator('.mode-pill').count(), 7);
      assert.equal(
        await page
          .locator('.overview-controls,.loading-overlay,.mode-switch :disabled')
          .count(),
        0,
      );
      assert.equal(
        await page
          .locator('.touch-shortcuts,.opening-shortcuts,[data-quick]')
          .count(),
        0,
      );
      if (!mobile || viewport.width > 640) {
        const boxes = await Promise.all(
          ['.mode-switch', '.discovery-launch', '.explore-panel'].map((s) =>
            page.locator(s).boundingBox(),
          ),
        );
        const explore = boxes[2];
        assert(
          explore.width <= 220 && explore.height <= 250,
          'Explore should leave the city in view ' + JSON.stringify(explore),
        );
        // With persistent scrollbars the label may wrap, but the index must not.
        assert(
          await page
            .locator('.view-number')
            .evaluateAll((numbers) =>
              numbers.every(
                (n) =>
                  n.clientHeight < 2 * parseFloat(getComputedStyle(n).fontSize),
              ),
            ),
          'Keep the two-digit indices on one line',
        );
        const visibleRows = await page
          .locator('.view-list')
          .evaluate((list) => {
            const frame = list.getBoundingClientRect();
            return [...list.querySelectorAll('.view-button')].filter(
              (button) => {
                const row = button.getBoundingClientRect();
                return row.top >= frame.top && row.bottom <= frame.bottom;
              },
            ).length;
          });
        assert(visibleRows >= (mode === 'landscape' ? 3 : mobile ? 4 : 5));
        for (const [i, a] of boxes.entries())
          for (const b of boxes.slice(i + 1))
            assert(
              a.x + a.width <= b.x ||
                b.x + b.width <= a.x ||
                a.y + a.height <= b.y ||
                b.y + b.height <= a.y,
              'Overlapping opening controls ' + JSON.stringify(boxes),
            );
      }
      let baseCounts;
      if (!mobile) {
        const counts = await page
          .locator('.scene-count span')
          .allTextContents();
        baseCounts = counts.slice(0, 2);
        assert(
          counts.slice(0, 2).every((v) => /[1-9]/.test(v)),
          counts,
        );
      }
      await shot('opening');
      if (mode === 'desktop' || mobile) {
        if (!mobile || mode === 'narrow') {
          await click('[data-view=lions]');
          await click('#panel-toggle-explore');
          await page.locator('.view-list').waitFor({ state: 'hidden' });
          await click('#panel-toggle-explore');
          await page.waitForSelector('[data-view=lions].selected');
          await click('.tour-toggle');
          await page.waitForSelector('[data-view=overview].selected');
          await page.waitForFunction(
            () => document.querySelector('.view-list').scrollTop === 0,
          );
          await click('.tour-toggle.active');
        }
        await click('.hud-visibility-toggle');
        await page.locator('.mode-switch').waitFor({ state: 'hidden' });
        await click('.hud-visibility-toggle');
        await click('.language-trigger');
        await click('[role=option][lang=zh-Hant]');
        await page.waitForSelector('html[lang=zh-Hant]');
        await click('.language-trigger');
        await click('[role=option][lang=en]');
        await click(
          mobile
            ? '.mobile-zoom button:first-child'
            : '.nav-tools button[aria-label="Zoom in"]',
        );
        if (mobile) await click('.mobile-actions button:first-child');
        await click('.map-inset canvas');
        await mark('atlas.view-rendered.camera');
        await click('[data-view=waterfront]');
        await mark('atlas.detail-rendered.waterfront');
        if (!mobile) {
          const detailCounts = await page
            .locator('.scene-count span')
            .allTextContents();
          assert.notDeepEqual(
            detailCounts.slice(0, 2),
            baseCounts,
            'Selected district did not contribute any visible scenery',
          );
        }
        await click(mobile ? '.mobile-clock' : '.nav-tools .clock-tool');
        await click('.time-presets button:last-child');
        await page.waitForFunction(() =>
          document.querySelector('#time-panel').textContent.includes('22:'),
        );
        await click('#time-panel .settings-title button');
        await openLayers();
        const layer = page
          .locator('#layers-panel > .layer-row [role=switch]')
          .first();
        await layer.click();
        assert.equal(await layer.getAttribute('aria-checked'), 'false');
        await layer.click();
        await click('#layers-panel .settings-title button');
        await click('[data-start=seaplane]');
        await click('[data-aircraft=helicopter]');
        assert.equal(await page.locator('[data-quick]').count(), 1);
        assert.equal(
          await page.locator('.opening-status [data-quick=helicopter]').count(),
          1,
        );
        await shot('flight');
        await click('[data-trip-cancel]');
        await click('[data-view=overview]');
        await mark('atlas.view-rendered.overview');
      }
      if (!mobile) {
        await click('.discovery-launch');
        await click('.discovery-route:nth-child(2) .discovery-primary');
        await mark('atlas.view-rendered.gastown');
        await page.waitForSelector('.opening-status');
        if (mode !== 'journal') {
          await click('[data-view=central-library]');
          await click('.library-visit-action');
          await page.waitForSelector('.opening-status');
          await openLayers();
          await click('.rail-actions button:has-text("SkyTrain")');
          await mark('atlas.view-rendered.skytrain');
          if (mode === 'interior') {
            await openLayers();
            await click('.rail-actions button:has-text("Waterfront")');
          } else {
            await click('[data-view=science]');
            await mark('atlas.view-rendered.science');
            assert.equal(await page.locator('.opening-status').count(), 0);
          }
        }
      }
      assert.deepEqual(errors, []);
      assert(blocked, 'Test did not hold the world dependency');
      assert.equal(await page.locator('[data-city-preview]').count(), 1);
      gate.resolve();
      await mark('atlas.city-submitted', 90000);
      if (mode === 'journal' || mode === 'interior')
        await page.waitForSelector('main[data-travel-mode=walk]');
      else {
        if (mode === 'desktop')
          await page.waitForSelector(
            '.view-button.selected[data-view=science]',
          );
        for (const el of nodes)
          assert(
            await el.evaluate((e) => e.isConnected),
            'Replaced a standard control at handoff',
          );
        assert.equal(await page.locator('.map-label').count(), 18);
      }
      await shot('ready');
      assert.deepEqual(errors, []);
      console.log(mode, 'OK');
    } catch (e) {
      console.error(mode, errors.slice(0, 5), e.message.slice(0, 800));
      process.exitCode = 1;
      await shot('failed').catch(() => {});
    } finally {
      gate.resolve();
      await page.close();
    }
  }
} finally {
  await browser.close();
}
