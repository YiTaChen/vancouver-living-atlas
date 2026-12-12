import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Scene } from 'three';
import { cityModule } from './helpers/city-modules.mjs';

const { BayFireworks } = await import(cityModule('bay-fireworks'));
const { FestivalStage } = await import(cityModule('bay-stage-view'));
const { PAD_X, PAD_Y, BARGE_WIDTH } = await import(cityModule('bay-stage'));
const { makeSparks, STRIDE } = await import(cityModule('bay-sparks'));
const { groundEffect, scoreFor } = await import(cityModule('bay-score'));
const { EventSchedule, BURSTS } = await import(cityModule('city-events-state'));

function phoenix() {
  const schedule = new EventSchedule();
  assert.ok(schedule.replay(1, 22, 'phoenix'));
  return schedule.show;
}

await test('all effects start on deck, with aerial trails meeting the original bloom in 3D', () => {
  const show = phoenix();
  const flash = 3,
    mist = 4,
    ripple = 5,
    pearl = 6;
  for (const kind of BURSTS) {
    const sample = scoreFor(show, kind)[0];
    for (const [x, mark] of [
      [-230, 0],
      [0, 4],
      [230, 8],
    ]) {
      const cue = { ...sample, x, y: 155, time: 0 };
      const { data, pages } = makeSparks([cue], show.seed);
      assert.equal(pages[0].mark, mark);
      assert.equal(pages[0].colour, cue.colour);
      const origin = new Float32Array([PAD_X[mark], PAD_Y, 0]);
      let lift, bloom;
      for (let i = 0; i < data.length; i += STRIDE) {
        const point = data.subarray(i, i + STRIDE);
        const style = point[13];
        if (style === ripple) {
          assert.ok(point[2] > BARGE_WIDTH / 2);
          continue;
        }
        if (style === pearl && point[6] === 0) lift = point;
        if (style === flash && point[6] > 0) bloom = point;
        if (style !== mist && (groundEffect(kind) || point[6] === 0))
          assert.deepEqual(point.subarray(0, 3), origin, kind);
      }
      if (groundEffect(kind)) continue;
      assert.ok(lift && bloom, kind);
      const life = lift[7],
        drag = lift[8],
        fall = lift[9];
      const k = (1 - Math.exp(-drag * life)) / drag;
      assert.equal(life, bloom[6]);
      assert.equal(bloom[0], x);
      assert.equal(bloom[1], cue.y);
      for (let axis = 0; axis < 3; axis++) {
        const end =
          lift[axis] + lift[axis + 3] * k - (axis === 1 ? fall * life ** 2 : 0);
        assert.ok(Math.abs(end - bloom[axis]) < 0.001, kind);
      }
    }
  }
});

await test('deck light follows the score through seeks, end of show and disposal', () => {
  const scene = new Scene();
  const stage = new FestivalStage();
  const fx = new BayFireworks(phoenix());
  scene.add(stage.root, fx.dots);
  assert.ok(stage.root.position.equals(fx.dots.position));
  assert.ok(stage.root.quaternion.equals(fx.dots.quaternion));
  const sheet = stage.root.children.find((m) => m.material?.uniforms?.uPulse);
  const u = sheet.material.uniforms;
  const seek = (t) => {
    fx.show.elapsed = t;
    fx.update(1);
    stage.update(fx, 1);
    assert.equal(u.uSeconds.value, t);
    return u.uPulse.value.map((c) => c.toArray());
  };
  const dark = PAD_X.map(() => [0, 0, 0]);
  const sequence = seek(40.7);
  assert.ok(sequence.every((c) => c[0] > 0));
  assert.deepEqual(seek(fx.show.duration), dark);
  assert.deepEqual(seek(40.7), sequence);
  stage.update(null, 0, 100);
  assert.deepEqual(
    u.uPulse.value.map((c) => c.toArray()),
    dark,
  );
  assert.equal(u.uNight.value, 0);
  assert.equal(u.uSeconds.value, 100);
  let releases = 0;
  for (const resource of [sheet.material, sheet.geometry])
    resource.addEventListener('dispose', () => releases++);
  fx.dispose();
  stage.dispose();
  stage.dispose();
  assert.equal(releases, 2);
  assert.equal(scene.children.length, 0);
});
