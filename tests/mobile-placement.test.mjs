import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { cityModule } from './helpers/city-modules.mjs';

const source = readFileSync(
  new URL('../components/mobile-placement.tsx', import.meta.url),
  'utf8',
);
const code = ts
  .transpileModule(source, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
      jsx: ts.JsxEmit.ReactJSX,
    },
  })
  .outputText.replace(/from ['"]([^'"]+)['"]/g, (_, id) => {
    const url = id.startsWith('@/lib/city/')
      ? cityModule(id.slice('@/lib/city/'.length))
      : import.meta.resolve(id);
    return `from '${url}'`;
  });
const { MobilePlacement } = await import(
  'data:text/javascript;base64,' + Buffer.from(code).toString('base64')
);

const cases = [
  ['walk', 'placementInvalid', 'WATER ST', 'Gastown'],
  ['drive', 'placementRoadRequired', 'ROBSON ST', 'Robson'],
  ['boat', 'placementWaterRequired', 'coal-harbour'],
];

test('mobile placement announces invalid ground and offers a localized way out in every locale', () => {
  for (const locale of [
    'en',
    'fr',
    'es',
    'zh-Hant',
    'zh-Hans',
    'de',
    'ja',
    'ko',
    'uk',
    'ru',
  ]) {
    const translations = JSON.parse(
      readFileSync(
        new URL(`../lib/i18n/${locale}.json`, import.meta.url),
        'utf8',
      ),
    );
    const tr = (key) => translations[key];
    for (const [mode, reason, , place] of cases) {
      const render = (result) =>
        renderToStaticMarkup(
          MobilePlacement({ mode, tr, preview: result ? { result } : null }),
        );
      const html = render({ valid: false, reason });
      assert.match(html, /<output aria-live="polite"/);
      assert(html.includes(tr(reason)), locale);
      assert(html.includes(tr('placementQuick')), locale);
      assert(html.includes(place ?? tr('coalHarbour')), locale);
      assert(html.includes(tr('cancelPlacement')), locale);
      assert(
        render({ valid: false, reason: 'placementOutside' }).includes(
          tr('placementOutside'),
        ),
      );
      assert(render({ valid: true }).includes(tr('placementReady')));
      const hint = {
        walk: 'placementWalkHint',
        drive: 'placementDriveHint',
        boat: 'placementBoatHint',
      }[mode];
      assert(render(null).includes(tr(hint)), locale);
    }
  }
});

test('quick start uses a mode-appropriate known location even after a rejected tap', () => {
  for (const [mode, reason, street] of cases) {
    const actions = [];
    const panel = MobilePlacement({
      mode,
      tr: (id) => id,
      preview: { result: { valid: false, reason } },
      onQuick: (value) => actions.push(value),
      onCancel: () => actions.push('cancel'),
    });
    const buttons = panel.props.children.filter(
      ({ type }) => type === 'button',
    );
    assert.equal(buttons.length, 2);
    buttons[0].props.onClick();
    assert.deepEqual(actions, [street]);
    buttons[1].props.onClick();
    assert.deepEqual(actions, [street, 'cancel']);
  }
});
