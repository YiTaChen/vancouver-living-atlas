import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { Scene } from 'three';
import { cityModule } from './helpers/city-modules.mjs';

const { BayFireworks } = await import(cityModule('bay-fireworks'));
const { scoreFor, groundEffect, randomSource } = await import(
  cityModule('bay-score')
);
const { EventSchedule, BURSTS, parseProgramme } = await import(
  cityModule('city-events-state')
);

const presets = ['bay', 'phoenix', 'gold'];
function showFor(name) {
  const schedule = new EventSchedule(randomSource(1123));
  assert.ok(schedule.replay(1, 22, name));
  return schedule.show;
}

function signature(show, selection) {
  const fx = new BayFireworks(show, selection);
  try {
    const data = fx.dots.geometry.getAttribute('position').data.array;
    assert.ok(data.length && data.every(Number.isFinite));
    return createHash('sha256').update(data).digest('hex');
  } finally {
    fx.dispose();
  }
}

await test('each festival score has a repeatable arrangement and a distinct multi-level finale', () => {
  const finales = new Set();
  for (const name of presets) {
    const show = showFor(name);
    const cues = scoreFor(show);
    assert.deepEqual(cues, scoreFor(showFor(name)));
    for (const [i, cue] of cues.entries()) {
      assert.ok(
        cue.time >= (cues[i - 1]?.time ?? 0) && cue.time < show.duration,
      );
      assert.ok(cue.size > 0 && BURSTS.includes(cue.kind));
    }
    const end = cues.filter((c) => c.time >= show.duration - 10);
    assert.ok(end.some((c) => groundEffect(c.kind)));
    assert.ok(end.some((c) => c.y > 0 && c.y < 150));
    assert.ok(end.some((c) => c.y > 180));
    finales.add(end.map((c) => c.kind).join(','));
  }
  assert.equal(finales.size, presets.length);
});

await test('each effect can run alone, and the Studio sequence plays in order in the city', () => {
  const show = showFor('bay');
  assert.equal(BURSTS.length, 14);
  const signatures = new Set();
  for (const kind of BURSTS) {
    const cues = scoreFor(show, kind);
    assert.ok(cues.length && cues.every((c) => c.kind === kind));
    signatures.add(signature(show, kind));
  }
  assert.equal(signatures.size, BURSTS.length);
  const effects = ['fan', 'brocade', 'fan', 'ring'];
  const imported = parseProgramme(
    JSON.stringify({ ...show, version: 1, effects }),
  );
  assert.ok(imported);
  const kinds = scoreFor(imported).map((c) => c.kind);
  const runs = kinds.filter((k, i) => k !== kinds[i - 1]);
  assert.deepEqual(runs.slice(0, effects.length), effects);
  assert.deepEqual(scoreFor(imported), scoreFor(show, effects));
  assert.equal(signature(imported), signature(show, effects));
});

await test('saved random shows reproduce the same cues and spark trajectories after another draw', () => {
  const schedule = new EventSchedule(randomSource(115));
  assert.ok(schedule.start(2, 22));
  const first = schedule.show;
  const file = JSON.stringify({ ...first, version: 1, effects: [] });
  assert.ok(schedule.replay(2, 22, 'random'));
  assert.notDeepEqual(scoreFor(schedule.show), scoreFor(first));
  const imported = parseProgramme(file);
  assert.ok(imported && schedule.replay(2, 22, imported));
  assert.deepEqual(scoreFor(schedule.show), scoreFor(first));
  assert.equal(signature(schedule.show), signature(first));
});

await test('playback seeks within one bounded static buffer, stops drawing at the end and releases resources', () => {
  for (const name of [...presets, 'random']) {
    const show = showFor(name);
    const scene = new Scene();
    const fx = new BayFireworks(show);
    scene.add(fx.dots);
    const { geometry, material } = fx.dots;
    const stream = geometry.getAttribute('position').data;
    const { array, version } = stream;
    assert.ok(
      array.byteLength <= 32 * 1024 * 1024 && array.every(Number.isFinite),
      name,
    );
    for (const attribute of Object.values(geometry.attributes))
      assert.equal(attribute.data, stream);
    const seek = (time) => {
      show.elapsed = time;
      fx.update(1.5);
      return { ...geometry.drawRange };
    };
    const early = seek(3);
    assert.ok(early.count > 0);
    let peak = 0;
    for (let t = 0; t < show.duration; t += 0.1) {
      const { start, count } = seek(t);
      assert.ok(start >= 0 && count >= 0 && start + count <= stream.count);
      peak = Math.max(peak, count);
    }
    assert.ok(peak > 0 && peak < stream.count && peak <= 120000, name);
    assert.equal(seek(show.duration).count, 0);
    assert.deepEqual(seek(3), early);
    assert.equal(material.uniforms.seconds.value, 3);
    assert.equal(material.uniforms.pixelRatio.value, 1.5);
    assert.equal(geometry.getAttribute('position').data.array, array);
    assert.equal(stream.version, version);
    const released = new Set();
    for (const resource of [geometry, material])
      resource.addEventListener('dispose', () => released.add(resource));
    fx.dispose();
    assert.equal(released.size, 2);
    assert.equal(fx.dots.parent, null);
  }
});
