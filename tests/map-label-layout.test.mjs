import test from 'node:test';
import assert from 'node:assert/strict';
import { OrthographicCamera, Vector3 } from 'three';
import { cityModule } from './helpers/city-modules.mjs';

const { MapLabelLayout } = await import(cityModule('map-label-layout'));

function fixture(t) {
  const observers = [];
  const frames = new Map();
  let reads = 0;
  const element = (x, y, width, height) => ({
    x,
    y,
    width,
    height,
    style: {},
    getBoundingClientRect() {
      reads++;
      return {
        x: this.x,
        y: this.y,
        width: this.width,
        height: this.height,
        get left() {
          return this.x;
        },
        get top() {
          return this.y;
        },
        get right() {
          return this.x + this.width;
        },
        get bottom() {
          return this.y + this.height;
        },
      };
    },
  });
  class Observer {
    constructor(callback) {
      this.notify = callback;
      observers.push(this);
    }
    observe() {}
    unobserve() {}
    disconnect() {
      this.closed = true;
    }
  }
  const globals = {
    ResizeObserver: Observer,
    MutationObserver: Observer,
    getComputedStyle: (el) => el.style,
    requestAnimationFrame(callback) {
      frames.set(1, callback);
      return 1;
    },
    cancelAnimationFrame: (id) => frames.delete(id),
  };
  for (const [key, value] of Object.entries(globals)) {
    const old = globalThis[key];
    globalThis[key] = value;
    t.after(() => {
      if (old === undefined) delete globalThis[key];
      else globalThis[key] = old;
    });
  }
  const panels = [];
  const host = element(80, 30, 1000, 600);
  host.parentElement = {
    querySelector: () => null,
    querySelectorAll: (selector) =>
      panels.filter((p) => selector.includes(p.selector)),
  };
  const camera = new OrthographicCamera(-500, 500, 300, -300, 1, 200);
  const labels = [];
  const layout = new MapLabelLayout();
  return {
    observers,
    frames,
    host,
    reads: () => reads,
    add(x, y, width, z = -50) {
      const button = element(0, 0, width, 30);
      button.parentElement = host;
      const label = {
        element: button,
        range: 1000,
        position: new Vector3(x, y, z),
      };
      labels.push(label);
      return label;
    },
    panel(selector, x, y, width, height) {
      const el = { ...element(x, y, width, height), selector };
      panels.push(el);
      return el;
    },
    draw: (enabled = true) => layout.update(labels, camera, enabled),
    visible: () => labels.map((l) => l.element.style.visibility !== 'hidden'),
    refresh() {
      for (const observer of observers) observer.notify();
      assert.equal(frames.size, 1);
      frames.get(1)();
      frames.clear();
    },
    dispose: () => layout.dispose(),
  };
}

test('overlapping destinations keep list order and can reappear as the view separates, without per-frame DOM reads', (t) => {
  const f = fixture(t);
  f.add(0, 0, 140);
  const waterfront = f.add(80, 0, 120);
  f.add(450, 100, 120); // Cut off by the right edge.
  f.add(-120, 280, 80); // Cut off by the top edge.
  f.add(-200, 0, 100, 5); // Behind the camera.
  f.add(-300, 0, 120).range = 200;
  f.draw();
  assert.deepEqual(f.visible(), [true, false, false, false, false, false]);
  const reads = f.reads();
  waterfront.position.x = 145;
  f.draw();
  assert.deepEqual(f.visible(), [true, true, false, false, false, false]);
  assert.equal(f.reads(), reads);
  waterfront.element.width = 180; // A wider translation.
  f.refresh();
  assert.equal(f.visible()[1], false);
  f.dispose();
});

test('field notes, controls and dock occlude labels on an idle map, including when returning from a hidden preview', (t) => {
  const f = fixture(t);
  f.add(-300, 0, 100);
  f.add(0, 0, 100);
  f.add(300, 0, 100);
  const notes = f.panel('.ui-chrome', 320, 300, 160, 50);
  const control = f.panel('.hud-visibility-toggle', 590, 310, 30, 30);
  const dock = f.panel('.hud-dock-rail', 870, 300, 40, 100);
  f.draw();
  assert.deepEqual(f.visible(), [false, false, false]);
  notes.width = control.width = 0;
  dock.style.visibility = 'hidden';
  f.refresh();
  assert.deepEqual(f.visible(), [true, true, true]);
  f.draw(false);
  assert.deepEqual(f.visible(), [false, false, false]);
  f.host.width = 0;
  f.draw();
  f.host.width = 1000;
  notes.width = 160;
  f.refresh();
  assert.deepEqual(f.visible(), [false, true, true]);
  f.observers[0].notify();
  f.dispose();
  assert.equal(f.frames.size, 0);
  assert(f.observers.every((observer) => observer.closed));
});
