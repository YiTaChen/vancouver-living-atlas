import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import * as T from 'three';
import ts from 'typescript';
import { cityModule } from './helpers/city-modules.mjs';

const { SnowCover } = await import(cityModule('snow-cover'));
const { focusChristmasView } = await import(cityModule('season-views'));
const { project } = await import(cityModule('geo'));

// Exercise the production scene transfer with real Three objects, without
// requiring a renderer, remote requests or browser input in the Node suite.
const ast = ts.createSourceFile(
  'engine.ts',
  readFileSync(new URL('../lib/city/engine.ts', import.meta.url), 'utf8'),
  ts.ScriptTarget.Latest,
  true,
);
const engine = ast.statements.find(
  (n) => ts.isClassDeclaration(n) && n.name.text === 'CityEngine',
);
const methods = engine.members
  .filter((n) =>
    ['setSeason', 'renderSeason', 'moveSeasonLayers'].includes(
      n.name?.getText(ast),
    ),
  )
  .map((n) => n.getText(ast));
const source = ts.transpileModule(
  'export class Layers {' + methods.join('\n') + '}',
  {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
    },
  },
).outputText;
const imports = [
  ['Snowfall', 'snowfall'],
  ['ChristmasLayer', 'christmas'],
  ['SnowTracks', 'snow-tracks'],
]
  .map(
    ([name, file]) => 'import {' + name + '} from "' + cityModule(file) + '";',
  )
  .join('\n');
const { Layers } = await import(
  'data:text/javascript;base64,' +
    Buffer.from(imports + '\n' + source).toString('base64')
);

void test('early street, city travel, day/night and every camera keep one weather state and the same live marks', (t) => {
  const city = Object.assign(new Layers(), {
    season: { snow: true, christmas: true, snowfall: 63, accumulation: 88 },
    uniforms: { night: { value: 0 } },
    settings: { mode: 'orbit', buildings: true, quality: 'balanced' },
    scene: new T.Scene(),
    camera: new T.PerspectiveCamera(),
    renderer: { shadowMap: {}, domElement: { height: 800 } },
    snowCover: new SnowCover(),
    updateLighting() {},
  });
  t.after(() => {
    city.christmas?.dispose();
    city.snowCover.dispose();
    city.snowfall?.dispose();
    city.snowTracks?.dispose();
  });
  const scene = new T.Scene();
  city.renderSeason(scene, 100);
  assert.equal(city.snowTracks, undefined);
  const walk = {
    settings: { mode: 'walk' },
    camera: new T.PerspectiveCamera(),
    navigation: {
      mode: 'walk',
      position: new T.Vector3(),
      walker: { group: new T.Group() },
      yaw: 0,
      keys: new Set(),
      groundHeight: () => 0,
      clearGround: () => true,
    },
  };
  city.renderSeason(scene, 200, walk);
  walk.navigation.walker.group.position.z = 1;
  city.renderSeason(scene, 400, walk);
  const group = city.christmas.group,
    flakes = city.snowfall.flakes,
    prints = city.snowTracks.mesh;
  const count = prints.geometry.drawRange.count;
  assert.ok(count > 0);
  for (const obj of [group, flakes, prints]) assert.equal(obj.parent, scene);
  city.navigation = walk.navigation;
  city.moveSeasonLayers(city.scene);
  assert.equal(scene.children.length, 0);
  city.uniforms.night.value = 1;
  let time = 500;
  for (const mode of [
    'drive',
    'boat',
    'flight',
    'tesla',
    'rocket',
    'orbit',
    'walk',
  ]) {
    city.settings.mode = mode;
    city.renderSeason(city.scene, (time += 100));
    assert.equal(city.snowCover.depth.value, 0.88);
    assert.equal(city.snowCover.night.value, 1);
    assert.equal(city.christmas.group, group);
    assert.equal(city.snowfall.flakes, flakes);
    assert.equal(city.snowTracks.mesh, prints);
    assert.equal(prints.geometry.drawRange.count, count);
    for (const item of [group, flakes, prints])
      assert.equal(item.parent, city.scene);
  }
  city.setSeason({ ...city.season, snowfall: 0 });
  city.renderSeason(city.scene, (time += 80000));
  assert.equal(flakes.visible, false);
  assert.equal(prints.geometry.drawRange.count, count);
  city.setSeason({ ...city.season, snow: false });
  city.renderSeason(city.scene, (time += 100));
  assert.equal(city.snowCover.depth.value, 0);
  assert.equal(prints.geometry.drawRange.count, 0);
  assert.equal(group.parent, city.scene);
  city.setSeason({
    ...city.season,
    christmas: false,
    snow: true,
    snowfall: 48,
  });
  city.renderSeason(city.scene, time + 100);
  assert.equal(group.parent, null);
  assert.equal(flakes.visible, true);
  assert.equal(city.snowCover.depth.value, 0.88);
});

void test('festive shortcuts preserve time, frame the subject and respect the orbit minimum without interrupting a trip', () => {
  let view;
  const city = {
    camera: new T.PerspectiveCamera(42, 1.6),
    settings: { mode: 'orbit' },
    season: { christmas: true },
    navigation: { mode: 'orbit' },
    controls: {
      minDistance: 28,
      autoRotate: true,
      enableDamping: true,
      update() {},
    },
    completeLocalMapTransition() {},
    elevation: () => 3,
    renderer: { shadowMap: {} },
    fly(v) {
      view = v;
    },
    clock: { hour: 21 },
  };
  for (const [site, x, z] of [
    ['stag', 733, -344],
    ['gallery', 582.071, 311.071],
  ]) {
    assert.ok(focusChristmasView(city, site));
    const [tx, tz] = project(view.coord);
    const distance =
      (x - tx) * Math.sin(view.azimuth) + (z - tz) * Math.cos(view.azimuth);
    assert.ok(
      Math.abs(
        (x - tx) * Math.cos(view.azimuth) - (z - tz) * Math.sin(view.azimuth),
      ) < 0.01,
    );
    assert.ok(distance < view.distance && view.distance >= 28);
    assert.equal(city.controls.enableDamping, true);
    assert.equal(city.controls.autoRotate, false);
    assert.equal(city.clock.hour, 21);
  }
  city.settings.mode = 'drive';
  assert.equal(focusChristmasView(city, 'stag'), undefined);
});
