import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { cityModule } from './helpers/city-modules.mjs';
const { HolidayMusic, winterAlbum } = await import(cityModule('holiday-music'));

function rig() {
  const events = [];
  let creates = 0;
  const audio = {
    currentTime: 0,
    volume: 1,
    ended: false,
    paused: true,
    preload: 'auto',
    set src(url) {
      events.push(url);
      this.currentTime = 0;
      this.ended = false;
    },
    play() {
      events.push('play');
      this.paused = false;
      return Promise.resolve();
    },
    pause() {
      this.paused = true;
      this.onpause?.();
    },
    load() {
      events.push('load');
    },
    removeAttribute(name) {
      events.push('release ' + name);
    },
  };
  const player = new HolidayMusic(() => {
    creates++;
    return audio;
  });
  return {
    events,
    audio,
    player,
    get creates() {
      return creates;
    },
  };
}
void test('opening and changing settings never loads music; play streams just one local track', async () => {
  const r = rig(),
    { player, audio, events } = r;
  assert.equal(player.snapshot().requested, false);
  player.setPageActive(false);
  player.setPageActive(true);
  player.setVolume(0.19);
  player.next();
  assert.equal(r.creates, 0);
  let updates = 0;
  const leave = player.subscribe(() => updates++);
  const start = player.play();
  assert.deepEqual(events, [winterAlbum[1].url, 'play']);
  await start;
  assert.equal(audio.volume, 0.19);
  assert.equal(player.snapshot().status, 'playing');
  leave();
  const snapshot = updates;
  audio.currentTime = 32.74;
  audio.ontimeupdate();
  assert.equal(updates, snapshot);
  assert.equal(player.snapshot().seconds, 32);
  assert.equal(audio.paused, false);
  player.pause();
  player.setPageActive(false);
  player.setPageActive(true);
  assert.equal(player.snapshot().requested, false);
  assert.equal(audio.paused, true);
  await player.play();
  assert.equal(audio.currentTime, 32.74);
  assert.equal(r.creates, 1);
  player.dispose();
});
void test('two songs alternate on natural end without stacking media, and mute is independent', async () => {
  const r = rig(),
    { player, audio } = r;
  await player.play();
  player.setVolume(0);
  assert.equal(audio.volume, 0);
  for (let i = 0; i < 4; i++) {
    audio.ended = true;
    audio.onended();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(player.snapshot().track, (i + 1) % 2);
    assert.equal(audio.volume, 0);
    assert.equal(player.snapshot().status, 'playing');
  }
  player.setVolume(0.65);
  player.setVolume(NaN);
  assert.equal(audio.volume, 0.65);
  player.setPageActive(false);
  assert.equal(audio.paused, true);
  assert.equal(player.snapshot().requested, true);
  player.setPageActive(true);
  assert.equal(audio.paused, false);
  assert.equal(r.creates, 1);
  player.dispose();
  player.dispose();
  await player.play();
  assert.deepEqual(r.events.slice(-2), ['release src', 'load']);
  assert.equal(r.events.filter((e) => e === 'load').length, 1);
});
void test('superseded promises do not turn music back on after manual pause, next, hide, or shutdown', async () => {
  for (const action of ['pause', 'hide', 'destroy', 'next']) {
    const { player, audio } = rig();
    let reject;
    audio.play = () =>
      new Promise((_, bad) => {
        reject = bad;
      });
    const old = player.play();
    audio.play = () => Promise.resolve();
    if (action === 'pause') player.pause();
    if (action === 'hide') player.setPageActive(false);
    if (action === 'destroy') player.dispose();
    if (action === 'next') player.next();
    reject(new Error('interrupted'));
    await old;
    if (action === 'next') assert.equal(player.snapshot().track, 1);
    else assert.equal(audio.paused, true);
    assert.notEqual(player.snapshot().status, 'error');
    player.dispose();
  }
});
void test('blocked playback stays silent and a later gesture can retry', async () => {
  const { player, audio } = rig();
  const saved = audio.play.bind(audio);
  audio.play = () => Promise.reject(new Error('blocked'));
  await player.play();
  assert.equal(player.snapshot().status, 'error');
  assert.equal(player.snapshot().requested, false);
  audio.play = saved;
  await player.play();
  assert.equal(player.snapshot().status, 'playing');
  audio.error = { code: 2 };
  audio.onerror();
  assert.equal(player.snapshot().status, 'error');
  player.dispose();
});
void test('packaged track bytes match the reviewed local masters in the rights record', () => {
  const record = readFileSync('docs/WINTER_MUSIC.md', 'utf8');
  for (const { url } of winterAlbum) {
    assert.match(url, /^\/audio\/winter\/[a-z-]+\.mp3$/i);
    const file = readFileSync('public' + url);
    assert.ok(file.length > 100000 && file.length < 2500000);
    assert.ok(record.includes(createHash('sha256').update(file).digest('hex')));
    assert.ok(record.includes(url.split('/').at(-1)));
  }
});
