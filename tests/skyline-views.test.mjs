import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { cityModule } from './helpers/city-modules.mjs';

const { openSkyline } = await import(cityModule('skyline-views'));

test('ordinary entries never replace arrival snow or the running city clock', () => {
  for (const key of [null, '', 'constructor', '__proto__', 'fake', 'Dusk'])
    assert.equal(openSkyline({}, key), false);
});

test('shared skyline links hand off to the ordinary camera and keep the quality budget', () => {
  for (const aspect of [0.46, 1.78]) {
    for (const key of ['dusk', 'north', 'lookout', 'harbour', 'night']) {
      let moved = 0;
      const city = {
        camera: { position: new Vector3(), aspect },
        controls: {
          target: new Vector3(),
          update() {
            moved++;
          },
        },
        settings: { quality: 'balanced', qualityMode: 'auto', labels: true },
        setClock(clock) {
          this.clock = clock;
        },
        setAtmosphere(mode) {
          this.mode = mode;
        },
        applySettings(settings) {
          this.settings = settings;
        },
      };
      assert(openSkyline(city, key));
      assert.equal(moved, 1);
      assert.equal(city.mode, 'clear');
      assert.equal(city.clock.running, false);
      assert(city.clock.hour > 16 && city.clock.hour < 22);
      assert.equal(city.settings.qualityMode, 'auto');
      assert.equal(city.settings.labels, false);
      assert(city.camera.position.distanceTo(city.controls.target) > 28);
      if (key === 'dusk' && aspect < 1)
        assert(
          city.controls.target.distanceTo(new Vector3(1155, 160, 150)) < 25,
        );
    }
  }
});
