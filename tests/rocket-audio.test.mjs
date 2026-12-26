import test from 'node:test';
import assert from 'node:assert/strict';
import { cityModule } from './helpers/city-modules.mjs';
const { RocketAudio, ENGINE_RATE, renderRocketAudio } = await import(
  cityModule('rocket-audio')
);

test('stereo engine render follows power, stays peak bounded, and locks to first combustion', () => {
  const frames = (n, power) => Array(n).fill(power);
  const burn = [...frames(24, 0.28), ...frames(144, 1), ...frames(48, 0)];
  const { left, right } = renderRocketAudio([...frames(12, 0), ...burn]);
  assert.equal(left.length, ENGINE_RATE * 9.5);
  assert.equal(right.length, left.length);
  const rms = (start, end) => {
    const chunk = left.subarray(start * ENGINE_RATE, end * ENGINE_RATE);
    return Math.sqrt(chunk.reduce((sum, x) => sum + x * x, 0) / chunk.length);
  };
  assert.equal(rms(0, 0.5), 0);
  assert.ok(rms(0.53, 0.66) > rms(1, 1.5), 'ignition transient');
  assert.ok(rms(3, 5) > 2 * rms(1, 1.5), 'burn layers respond to thrust');
  assert.ok(rms(9, 9.5) < 0.0002, 'tail dies away');
  assert.ok(left.some((x, i) => Math.abs(x - right[i]) > 0.01));
  for (const channel of [left, right])
    assert.ok(channel.every((x) => Math.abs(x) < 0.906));
  const cut = renderRocketAudio(burn);
  assert.deepEqual(cut.left, left.subarray(ENGINE_RATE * 0.5));
  assert.deepEqual(cut.right, right.subarray(ENGINE_RATE * 0.5));
});

test('Web Audio starts on demand, never re-ignites on unmute, and cancels pending work', (t) => {
  const callbacks = new Map(),
    nodes = [],
    params = [];
  let time = 0,
    closed = 0;
  t.mock.method(globalThis, 'setTimeout', (callback) => {
    const id = Symbol();
    callbacks.set(id, callback);
    return id;
  });
  t.mock.method(globalThis, 'clearTimeout', (id) => callbacks.delete(id));
  const previous = globalThis.AudioContext;
  t.after(() => {
    if (previous) globalThis.AudioContext = previous;
    else delete globalThis.AudioContext;
  });
  class MockContext {
    currentTime = 0;
    resume() {
      return Promise.resolve();
    }
    close() {
      closed++;
      return Promise.resolve();
    }
    createGain() {
      const gain = {
        setTargetAtTime(v, t, tc) {
          this.value = v;
          this.tc = tc;
        },
      };
      params.push(gain);
      return { gain, connect() {}, disconnect() {} };
    }
    createBuffer(channels, n, rate) {
      assert.equal(channels, 2);
      assert.equal(rate, 48000);
      return { getChannelData: () => new Float32Array(n) };
    }
    createBufferSource() {
      const source = {
        start() {
          this.started = true;
        },
        stop() {
          this.stopped = true;
        },
        disconnect() {
          this.gone = true;
        },
        connect(dst) {
          return dst;
        },
      };
      nodes.push(source);
      return source;
    }
  }
  globalThis.AudioContext = MockContext;
  const audio = new RocketAudio();
  audio.update(0, true);
  assert.equal(callbacks.size, 0);
  audio.start();
  audio.dispose();
  assert.equal(callbacks.size, 0);
  audio.start();
  audio.start();
  assert.equal(callbacks.size, 1);
  for (const [id, callback] of callbacks) {
    callbacks.delete(id);
    callback();
    assert.ok(++time < 50);
  }
  assert.equal(nodes.length, 3);
  assert.ok(nodes.every((source) => source.loop && !source.started));
  audio.update(1);
  assert.equal(nodes.length, 4);
  assert.ok(nodes.every((node) => node.started));
  audio.update(1, true);
  assert.ok(params.every((p) => p.value === 0 && p.tc < 0.01));
  assert.equal(nodes[3].gone, true);
  audio.update(1);
  assert.equal(nodes.length, 4);
  assert.ok(params.every((p) => p.value === 1));
  audio.update(0);
  audio.update(0.5);
  assert.equal(nodes.length, 5);
  audio.dispose();
  audio.dispose();
  assert.equal(closed, 2);
  assert.ok(nodes.every((source) => source.gone));
  assert.ok(nodes.slice(0, 3).every((source) => source.stopped));
});
