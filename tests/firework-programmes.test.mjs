import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cityModule } from './helpers/city-modules.mjs';

const { EventSchedule, BURSTS, PROGRAMMES, parseProgramme, PROGRAMME_BYTES } =
  await import(cityModule('city-events-state'));

await test('named programmes replay from zero and do not consume the random stream', () => {
  const schedule = new EventSchedule(() => {
    throw Error('A fixed programme requested a random value');
  });
  const seeds = new Set();
  for (const name of PROGRAMMES.filter((value) => value !== 'random')) {
    assert.equal(schedule.replay(5, 22, name), true);
    const first = structuredClone(schedule.show);
    assert.equal(first.programme, name);
    assert.equal(first.duration, 54);
    assert.deepEqual(new Set(first.order), new Set(BURSTS));
    seeds.add(first.seed);
    schedule.update(15, 5, 23);
    assert.equal(schedule.show.elapsed, 15);
    assert.equal(schedule.start(5, 23, name), false);
    assert.equal(schedule.show.elapsed, 15);
    assert.equal(schedule.replay(5, 23, name), true);
    assert.deepEqual(schedule.show, first);
  }
  assert.equal(seeds.size, 3);
});

await test('a daylight replay leaves the running show untouched and never retriggers its night', () => {
  const schedule = new EventSchedule(() => 0.02);
  assert.equal(schedule.start(3, 5.49, 'phoenix'), true);
  schedule.update(31, 3, 9);
  const active = schedule.show;
  assert.equal(schedule.replay(3, 9, 'gold'), false);
  assert.equal(schedule.show, active);
  assert.equal(active.elapsed, 31);
  schedule.update(23, 3, 10);
  assert.equal(schedule.show, null);
  schedule.update(70, 3, 1);
  assert.equal(schedule.show, null);
  schedule.update(70, 3, 22);
  assert.equal(schedule.show.programme, 'random');
});

await test('explicit random replay shuffles the current programme without waiting for another night', () => {
  const schedule = new EventSchedule(() => 0.5);
  assert.equal(schedule.start(8, 20.5), true);
  schedule.update(3, 8, 21);
  const previous = schedule.show;
  assert.equal(schedule.replay(8, 21, 'random'), true);
  assert.notEqual(schedule.show, previous);
  assert.equal(schedule.show.elapsed, 0);
  assert.notEqual(schedule.show.order[0], previous.order[0]);
  assert.notEqual(schedule.show.palette, previous.palette);
  assert.deepEqual(new Set(schedule.show.order), new Set(BURSTS));
});

await test('all locales name each available programme and explain replays', async () => {
  const { winterText } = await import(cityModule('../i18n/winter'));
  const { LANGUAGES } = await import(cityModule('../i18n/index'));
  for (const { id } of LANGUAGES) {
    const labels = winterText(id);
    assert.ok(labels.programme.trim() && labels.replayHint.trim(), id);
    assert.ok(labels.loadProgramme.trim() && labels.programmeError.trim(), id);
    assert.deepEqual(Object.keys(labels.programmes), PROGRAMMES, id);
    const options = PROGRAMMES.map((key) => labels.programmes[key].trim());
    assert.ok(options.every(Boolean), id);
    assert.equal(new Set(options).size, PROGRAMMES.length, id);
  }
});

const mix = {
  version: 1,
  programme: 'bay',
  seed: 0xffffffff,
  duration: 54,
  palette: 4,
  order: [...BURSTS],
  effects: ['fan', 'brocade', 'fan'],
};

await test('Studio import keeps repeats but drops extra fields and starts every replay from zero', () => {
  const show = parseProgramme(
    JSON.stringify({ ...mix, elapsed: 23, extra: true }),
  );
  assert.deepEqual(show, {
    programme: mix.programme,
    duration: mix.duration,
    order: mix.order,
    palette: mix.palette,
    seed: mix.seed,
    effects: mix.effects,
    elapsed: 0,
  });
  const schedule = new EventSchedule();
  assert.ok(schedule.replay(1, 22, show));
  assert.notEqual(schedule.show, show);
  assert.notEqual(schedule.show.order, show.order);
  assert.notEqual(schedule.show.effects, show.effects);
  schedule.update(12, 1, 23);
  assert.equal(show.elapsed, 0);
  assert.ok(schedule.replay(1, 23, schedule.show));
  assert.deepEqual(schedule.show, show);
  for (const effects of [[], ['willow'], Array(14).fill('fan')]) {
    const imported = parseProgramme(JSON.stringify({ ...mix, effects }));
    assert.deepEqual(imported.effects, effects);
  }
});

await test('Studio import enforces v1 bounds on UTF-8 bytes, score, effect IDs and a complete permutation', () => {
  const valid = JSON.stringify(mix);
  assert.ok(parseProgramme(valid.padEnd(PROGRAMME_BYTES)));
  const padded = JSON.stringify({ ...mix, extra: '海'.repeat(6000) });
  assert.ok(padded.length < PROGRAMME_BYTES);
  for (const text of [
    valid.padEnd(PROGRAMME_BYTES + 1),
    padded,
    'null',
    '',
    '{',
    '[]',
  ])
    assert.equal(parseProgramme(text), null);
  for (const patch of [
    { version: 2 },
    { programme: 'other' },
    { programme: '__proto__' },
    { palette: -1 },
    { palette: 5 },
    { palette: 0.5 },
    { duration: 41 },
    { duration: 66 },
    { duration: '54' },
    { seed: -1 },
    { seed: 0x100000000 },
    { effects: undefined },
    { effects: null },
    { effects: Array(15).fill('ring') },
    { effects: ['missing'] },
    { effects: ['peony', {}] },
    { order: [] },
    { order: Array(BURSTS.length).fill('fan') },
  ])
    assert.equal(parseProgramme(JSON.stringify({ ...mix, ...patch })), null);
});
