import test from 'node:test';
import assert from 'node:assert/strict';
import {
  Scene,
  Group,
  Color,
  PerspectiveCamera,
  MeshBasicMaterial,
  LessDepth,
  LessEqualDepth,
} from 'three';
import { StartupPanorama } from '../lib/city/startup-panorama.ts';

function fixture() {
  const scene = new Scene();
  const water = new MeshBasicMaterial();
  const camera = new PerspectiveCamera();
  const sky = (scene.background = new Color(0x95a5b3));
  const [base, sea, lights, snow, hidden] = Array.from(
    { length: 5 },
    () => new Group(),
  );
  hidden.visible = false;
  scene.add(sea, base, lights, snow, hidden);
  const calls = [];
  const bound = {};
  const gl = {
    drawingBufferWidth: 1280,
    drawingBufferHeight: 800,
    DEPTH_BITS: 1,
    RENDERBUFFER_BINDING: 2,
    READ_FRAMEBUFFER: 3,
    DRAW_FRAMEBUFFER: 4,
    COLOR_BUFFER_BIT: 8,
    DEPTH_BUFFER_BIT: 16,
    NEAREST: 10,
    FRAMEBUFFER_COMPLETE: 5,
    NO_ERROR: 0,
    getContextAttributes: () => ({ depth: true }),
    getParameter: (key) => (key === 1 ? 24 : null),
    createFramebuffer: () => ({}),
    createRenderbuffer: () => ({}),
    checkFramebufferStatus: () => 5,
    getError: () => 0,
    bindFramebuffer(target, object) {
      bound[target] = object;
    },
    bindRenderbuffer() {},
    renderbufferStorage() {},
    framebufferRenderbuffer() {},
    deleteFramebuffer() {
      calls.push('release');
    },
    deleteRenderbuffer() {
      calls.push('free');
    },
    blitFramebuffer(...args) {
      const { drawingBufferWidth: w, drawingBufferHeight: h } = this;
      assert.deepEqual(args, [0, 0, w, h, 0, 0, w, h, 8 | 16, 10]);
      assert.notEqual(!!bound[3], !!bound[4]);
      calls.push(bound[3] ? 'restore' : 'save');
    },
  };
  const renderer = {
    autoClear: true,
    getContext: () => gl,
    getRenderTarget: () => null,
    getScissorTest: () => false,
    clear: () => calls.push('clear'),
    render(root, view) {
      assert.equal(water.depthFunc, base.visible ? LessEqualDepth : LessDepth);
      assert.equal(root, scene);
      assert.equal(view, camera);
      assert.equal(hidden.visible, false);
      assert.equal(this.autoClear, base.visible);
      assert.equal(scene.background, base.visible ? sky : null);
      for (const layer of [sea, lights, snow])
        assert.equal(layer.visible, !base.visible);
      calls.push(base.visible ? 'city' : 'animation');
    },
  };
  const cache = new StartupPanorama();
  return {
    gl,
    calls,
    cache,
    renderer,
    draw: () => cache.draw(renderer, scene, camera, base, water),
    check: () => {
      assert.equal(water.depthFunc, LessEqualDepth);
      assert.equal(scene.background, sky);
      assert.equal(renderer.autoClear, true);
      assert.equal(hidden.visible, false);
      for (const layer of [base, sea, lights, snow])
        assert.equal(layer.visible, true);
      assert(!bound[3] && !bound[4]);
    },
  };
}

test('only the static city is reused, keeping live water, Christmas lights, snow and native depth', () => {
  const { draw, cache, calls, check, gl } = fixture();
  assert(draw());
  assert(draw());
  cache.invalidate();
  assert(draw());
  check();
  assert.deepEqual(calls, [
    'city',
    'save',
    'restore',
    'animation',
    'clear',
    'restore',
    'animation',
    'city',
    'save',
    'animation',
  ]);
  gl.drawingBufferWidth = 900;
  assert(draw());
  assert.deepEqual(calls.slice(-7), [
    'free',
    'free',
    'release',
    'city',
    'save',
    'restore',
    'animation',
  ]);
  cache.dispose();
  cache.dispose();
  assert.equal(calls.filter((x) => x === 'release').length, 2);
  check();
});

test('unsupported depth blit, large buffers and scratch passes keep the original full draw', () => {
  const { renderer, gl, draw, check, calls } = fixture();
  renderer.getRenderTarget = () => ({});
  assert.equal(draw(), false);
  renderer.getRenderTarget = () => null;
  gl.drawingBufferWidth = 8000;
  assert.equal(draw(), false);
  gl.drawingBufferWidth = 1280;
  assert.deepEqual(calls, []);
  gl.getError = () => 1282;
  assert.equal(draw(), false);
  assert.equal(draw(), false);
  assert.deepEqual(calls, ['city', 'save', 'free', 'free', 'release']);
  check();
});

test('an interrupted static or animation pass restores all renderer and scene state', () => {
  const { renderer, draw, check } = fixture();
  const original = renderer.render.bind(renderer);
  renderer.render = () => {
    throw Error('interrupted');
  };
  assert.throws(draw, /interrupted/);
  check();
  renderer.render = original;
  assert(draw());
  renderer.render = () => {
    throw Error('interrupted');
  };
  assert.throws(draw, /interrupted/);
  check();
});
