import assert from 'node:assert/strict';
import test from 'node:test';
import { cityModule } from './helpers/city-modules.mjs';

const { readSeasonSettings, saveSeasonSettings } = await import(
  cityModule('season-settings')
);

function browser(t) {
  const storage = new Map();
  const page = {
    location: new URL('https://example.org/atlas?quality=high#park'),
    history: {
      state: { id: 19 },
      replaceState(state, _, url) {
        assert.deepEqual(state, this.state);
        page.location = new URL(url);
      },
    },
    localStorage: {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
    },
  };
  globalThis.window = page;
  t.after(() => {
    delete globalThis.window;
  });
  return page;
}

const defaults = {
  snow: true,
  christmas: true,
  snowfall: 60,
  accumulation: 78,
};

test('all four layer combinations and independent snow amounts survive reloads and later visits', (t) => {
  assert.deepEqual(readSeasonSettings(), defaults);
  const page = browser(t);
  assert.deepEqual(readSeasonSettings(), defaults);
  for (const snow of [false, true]) {
    for (const christmas of [false, true]) {
      const settings = { snow, christmas, snowfall: 0, accumulation: 100 };
      saveSeasonSettings(settings);
      const { searchParams, hash } = page.location;
      assert.equal(searchParams.get('quality'), 'high');
      assert.equal(hash, '#park');
      assert.equal(searchParams.get('snow'), snow ? '1' : '0');
      assert.equal(searchParams.get('christmas'), christmas ? '1' : '0');
      assert.equal(searchParams.get('snowfall'), '0');
      assert.equal(searchParams.get('accumulation'), '100');
      assert.deepEqual(readSeasonSettings(), settings);
      page.location.search = '?quality=high';
      assert.deepEqual(readSeasonSettings(), settings);
    }
  }
});

test('a shared link overrides only valid flags and percentages without changing stored choices', (t) => {
  const page = browser(t);
  const saved = {
    snow: false,
    christmas: false,
    snowfall: 12,
    accumulation: 47,
  };
  saveSeasonSettings(saved);
  page.location.search = '?snow=1&christmas=bad&snowfall=1.5&accumulation=101';
  assert.deepEqual(readSeasonSettings(), { ...saved, snow: true });
  page.location.search = '?christmas=1&snowfall=100&accumulation=0';
  assert.deepEqual(readSeasonSettings(), {
    ...saved,
    christmas: true,
    snowfall: 100,
    accumulation: 0,
  });
  page.location.search = '';
  assert.deepEqual(readSeasonSettings(), saved);
});

test('season changes work with private storage or history blocked', (t) => {
  const page = browser(t);
  Object.defineProperty(page, 'localStorage', {
    get() {
      throw new Error('disabled');
    },
  });
  const settings = { ...defaults, christmas: false };
  saveSeasonSettings(settings);
  assert.deepEqual(readSeasonSettings(), settings);
  page.history.replaceState = () => {
    throw new Error('disabled');
  };
  assert.doesNotThrow(() => saveSeasonSettings(defaults));
});
