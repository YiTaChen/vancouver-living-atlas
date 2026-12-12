import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cityModule } from './helpers/city-modules.mjs';
const { EventSchedule, BURSTS } = await import(cityModule('city-events-state'));
const { BayFireworks } = await import(cityModule('bay-fireworks'));
const { PursuitState, readGarage } = await import(cityModule('pursuit-state'));

test('one random opportunity per night, only starts after dark, keeps playing through dawn', () => {
  const schedule = new EventSchedule(() => 0.1);
  assert.equal(schedule.start(0, 15), false);
  schedule.update(600, 0, 15);
  assert.equal(schedule.show, null);
  schedule.update(3, 0, 23);
  assert.equal(schedule.show, null);
  schedule.update(4, 1, 1);
  const a = schedule.show;
  assert.ok(a.duration >= 42);
  assert.equal(new Set(a.order).size, BURSTS.length);
  schedule.update(30, 1, 10);
  assert.equal(schedule.show, a);
  assert.equal(a.elapsed, 30);
  schedule.update(35, 1, 10);
  assert.equal(schedule.show, null);
  schedule.update(61, 1, 3);
  assert.equal(schedule.show, null);
  schedule.update(12, 1, 21);
  assert.notEqual(schedule.show.order[0], a.order[0]);
  assert.notEqual(schedule.show.palette, a.palette);
  const skip = new EventSchedule(() => 0.95);
  skip.update(99, 0, 21);
  skip.update(99, 1, 2);
  assert.equal(skip.show, null);
});
test('one fireworks mesh draws a bounded active window and frees its geometry', () => {
  const schedule = new EventSchedule(() => 0.5);
  assert.ok(schedule.start(0, 22));
  const s = schedule.show;
  const fx = new BayFireworks(s);
  const g = fx.dots.geometry;
  const sum = g.getAttribute('position').count;
  assert.ok(sum > 2000);
  for (let t = 0; t < 40; t += 0.25) {
    s.elapsed = t;
    fx.update(1);
    const { start, count } = g.drawRange;
    assert.ok(count > 0 && count < sum && start + count <= sum);
  }
  let disposed = 0;
  g.addEventListener('dispose', () => disposed++);
  fx.dots.material.addEventListener('dispose', () => disposed++);
  fx.dispose();
  assert.equal(disposed, 2);
});
test('police challenge has hysteresis, non-instant wins and a three star ceiling', () => {
  const p = new PursuitState();
  for (let i = 0; i < 475; i++) p.tick(0.1, 20, 50, 0, true);
  assert.equal(p.stars, 3);
  assert.equal(p.heat, 100);
  p.tick(0.1, 41, 50, 0, true);
  p.tick(0.1, 30, 50, 0, true);
  assert.equal(p.separated, true);
  p.tick(0.1, 26, 50, 0, true);
  assert.equal(p.separated, false);
  for (let i = 0; i < 50; i++) p.tick(0.1, 95, 100, 0, true);
  assert.equal(p.result, 'active');
  for (let i = 0; i < 50; i++) p.tick(0.1, 95, 100, 0, true);
  assert.equal(p.result, 'escaped');
});
test('arrest, wreck, fast travel and bad input do not award a car', () => {
  const a = new PursuitState();
  for (let i = 0; i < 120; i++) a.tick(0.1, 10, 1, 0, true);
  assert.equal(a.result, 'caught');
  const b = new PursuitState();
  for (let i = 0; i < 20; i++) b.tick(0.1, 10, 1, 0.2, true);
  assert.equal(b.durability, 80);
  assert.equal(b.tick(0.1, 10, 1, 1.1, true), 'wrecked');
  assert.equal(new PursuitState().tick(0.1, 100, 100, 0, false), 'abandoned');
  assert.equal(new PursuitState().tick(0.1, NaN, 50, 0, true), 'abandoned');
});
test('garage rejects unknown models, corrupt data and invalid paints, keeping only the latest paint', () => {
  const allowed = ['van', 'coupe'];
  assert.deepEqual(readGarage('{', allowed), []);
  assert.deepEqual(
    readGarage(
      JSON.stringify({ v: 2, cars: [{ id: 'van', paint: 12 }] }),
      allowed,
    ),
    [],
  );
  const cars = [
    { id: 'van', paint: 0 },
    { id: 'van', paint: 1 },
    { id: 'coupe', paint: -1 },
    { id: 'patrol', paint: 0 },
    { id: 'coupe', paint: 1e12 },
  ];
  assert.deepEqual(readGarage(JSON.stringify({ v: 1, cars }), allowed), [
    { id: 'van', paint: 1 },
  ]);
});
