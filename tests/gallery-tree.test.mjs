import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { cityModule } from './helpers/city-modules.mjs';

const { festivalFir, festivalFirSteps, FestivalLights } = await import(
  cityModule('gallery-tree')
);

function release(group) {
  for (const child of group.children) {
    child.geometry.dispose();
    child.material.map?.dispose();
    child.material.dispose();
  }
}

function assertSample(attribute, index, expected) {
  for (const [i, value] of expected.entries())
    assert.ok(Math.abs(attribute.array[index * 3 + i] - value) < 1e-5);
}

test('the Gallery fir can pause between batches and still produces the complete seeded model', () => {
  const night = { value: 0 },
    snow = { value: 0 },
    seconds = { value: 0 },
    screen = { value: 810 };
  for (const [main, neighbourhood, expected] of [
    [true, false, [832, 21600, 11608, 112901]],
    [false, false, [832, 4800, 256, 4534]],
    [false, true, [832, 4800, 14400]],
  ]) {
    const args = [main, night, snow, seconds, screen, neighbourhood];
    const work = festivalFirSteps(...args);
    let step = work.next(),
      yields = 0;
    while (!step.done) {
      assert.equal(step.value, undefined);
      yields++;
      step = work.next();
    }
    if (main) assert.ok(yields >= 20);
    const actual = step.value,
      reference = festivalFir(...args);
    try {
      assert.deepEqual(
        actual.children.map((m) => m.geometry.attributes.position.count),
        expected,
      );
      actual.children.forEach(({ geometry }, i) => {
        const original = reference.children[i].geometry;
        assert.deepEqual(geometry.index?.array, original.index?.array);
        for (const [name, attr] of Object.entries(original.attributes))
          assert.deepEqual(geometry.attributes[name].array, attr.array);
      });
      const tips = actual.children[1],
        lamps = actual.children.at(-1);
      const shader = {
        uniforms: {},
        fragmentShader: '#include <color_fragment>',
      };
      tips.material.onBeforeCompile(shader);
      assert.equal(shader.uniforms.dusting, snow);
      assert.equal(lamps.material.uniforms.night, night);
      assert.equal(lamps.material.uniforms.screen, screen);
      assert.equal(lamps.material.uniforms.seconds, seconds);
      if (main) {
        // Frozen samples of the original display straddle bulb batches and
        // the transition from individual bulbs to the snowflake frames.
        const { position, tint, pulse } = lamps.geometry.attributes;
        assertSample(position, 4999, [1.421977, 8.900574, 4.045933]);
        assertSample(position, 5000, [6.38724, 1.443133, 2.368985]);
        assertSample(pulse, 99999, [4.540294, 0.938434, 0.26]);
        assertSample(pulse, 100000, [5.602909, -10, 0]);
        assertSample(tint, 112900, [0.552011, 0.846873, 1]);
        assertSample(
          tips.geometry.attributes.normal,
          21599,
          [-0.016045, 0.997733, 0.065356],
        );
        assert.ok(lamps.geometry.boundingSphere);
        const cancelled = festivalFirSteps(...args);
        for (let i = 0; i < yields - 1; i++)
          assert.equal(cancelled.next().done, false);
        cancelled.return();
        assert.deepEqual(cancelled.next(), { done: true, value: undefined });
      }
    } finally {
      release(actual);
      release(reference);
    }
  }
});

test('shared festival strings grow without drawing extra bulbs or losing colours', () => {
  const leds = new FestivalLights(2);
  for (let i = 0; i < 13; i++)
    leds.add(i, 1, -i, i % 2 ? 0xff0000 : 0x00ff00, 2, 0.12);
  const pts = leds.points({ value: 1 }, { value: 0 }, { value: 720 });
  try {
    const { position, tint, pulse } = pts.geometry.attributes;
    for (const a of [position, tint, pulse]) assert.equal(a.count, 13);
    for (let i = 0; i < 13; i++) {
      assertSample(position, i, [i, 1, -i]);
      assertSample(tint, i, i % 2 ? [1, 0, 0] : [0, 1, 0]);
      assert.equal(pulse.getY(i), 2);
    }
  } finally {
    pts.geometry.dispose();
    pts.material.dispose();
  }
});
