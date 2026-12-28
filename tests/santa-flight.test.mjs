import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { cityModule } from './helpers/city-modules.mjs';
const { deliveryRoute, journey, stopSeconds, flyPast } = await import(
  cityModule('santa-route')
);
const { makeSanta, giftPose } = await import(cityModule('santa-flight'));

const site = (x = 0, y = 36, z = 0, yaw = 0) => ({ x, y, z, yaw });
function finish(steps) {
  for (;;) {
    const r = steps.next();
    if (r.done) return r.value;
  }
}
const core = {
  sites: [site(), site(210, 48)],
  height: (x) => (Math.abs(x - 210) < 23 ? 48 : 36),
  intact: () => true,
};
const approx = (x, y) => assert.ok(Math.abs(x - y) < 1e-5, x + ' != ' + y);
void test('a smooth second hop leaves both roof centres at rest and holds each delivery', () => {
  const legs = finish(deliveryRoute(core, site(), [], () => 0.1, true));
  assert.equal(legs.length, 3);
  let time = 0;
  for (const leg of legs) {
    if (!leg.start.air) {
      const p = leg.at(0);
      approx(p.y, leg.start.y);
      approx(p.x, leg.start.x);
      approx(p.z, leg.start.z);
      approx(p.flight, 0);
    }
    for (let j = 0; j <= 160; j++) {
      const p = leg.at(j / 160);
      assert.ok(p.y + 0.001 >= core.height(p.x, p.z));
      assert.ok(Number.isFinite(p.bank + p.pitch + p.yaw));
    }
    time += leg.duration;
    if (!leg.end.air) {
      const a = journey(legs, time + 0.1),
        b = journey(legs, time + stopSeconds - 0.01);
      assert.deepEqual(a.pose, b.pose);
      approx(a.pose.flight, 0);
      approx(a.pose.y, leg.end.y);
      approx(a.pose.pitch, 0);
      approx(a.pose.x, leg.end.x);
      approx(a.pose.z, leg.end.z);
      time += stopSeconds;
    }
  }
  assert.equal(journey(legs, time + 0.01), undefined);
});

void test('a hop between unequal roofs flies as soon as the team clears the lower deck', () => {
  for (const [from, to, u] of [
    [10, 53, 0.18],
    [53, 10, 0.82],
  ]) {
    const roofs = {
      sites: [site(0, from), site(210, to)],
      height: (x) =>
        Math.abs(x - 210) < 23 ? to : Math.abs(x) < 23 ? from : 0,
      intact: () => true,
    };
    const legs = finish(deliveryRoute(roofs, site(), [], () => 0.1, true));
    assert.equal(legs.length, 3);
    const hop = legs[1];
    const pose = hop.at(u);
    assert.ok(pose.y > 20 && pose.y < 53);
    assert.equal(pose.flight, 1);
    assert.ok(pose.pitch * (to - from) > 0);
    approx(hop.at(0).flight, 0);
    approx(hop.at(1).flight, 0);
  }
});

void test('a visit avoids old deliveries and inaccessible roofs, a flyby stays clear of the skyline', () => {
  const remaining = finish(
    deliveryRoute(core, site(), [site()], () => 0.03, true),
  );
  approx(remaining[0].end.x, 210);
  const blocked = finish(
    deliveryRoute({ ...core, height: () => 221 }, site(), [], () => 0.18),
  );
  assert.equal(blocked.length, 1);
  assert.ok(blocked[0].end.air);
  assert.ok(blocked[0].at(0.7).y > 225);
  const past = flyPast(site(), core, () => 0.5);
  assert.ok(past[0].start.air && past[0].end.air);
  assert.notEqual(past[0].at(0.5).yaw, blocked[0].at(0.5).yaw);
});

void test('parcel starts at the mitten, falls under gravity, rebounds, then settles on the same roof', () => {
  const release = giftPose(0),
    high = giftPose(0.17),
    bounce = giftPose(1),
    end = giftPose(1.3);
  approx(release.x, 0.16);
  approx(release.y, 1.94);
  approx(release.z, 1.12);
  assert.ok(high.y > release.y && bounce.y > 0 && bounce.y < 0.1);
  approx(giftPose(0.89).y, 0);
  approx(end.y, 0);
  approx(end.pitch, 0);
  approx(end.roll, 0);
  assert.ok(end.z > 1.8 && end.z < 2.75);
  assert.deepEqual(giftPose(9), end);
});
void test('automatic flights leave the camera alone, explicit tracking yields to controls and gifts stay attached to real roofs', () => {
  const e = {
    camera: new T.PerspectiveCamera(42, 1.6, 2, 45000),
    controls: { target: new T.Vector3(), minDistance: 28, enabled: true },
    settings: { mode: 'drive', buildings: true },
    renderer: { compile() {}, domElement: { height: 900 } },
    snowCover: { night: { value: 1 } },
  };
  const ready = function* () {
    yield;
    return core;
  };
  const run = makeSanta(e, ready());
  const rig = run.group.children[0];
  const start = e.camera.position.set(6, 2, 3).clone();
  let seen = false;
  for (let i = 0; i < 480; i++) {
    run.update(0.1);
    if (rig.visible) seen = true;
    assert.deepEqual(e.camera.position, start);
  }
  assert.ok(seen);
  const gifts = () =>
    run.group.children.filter((c) => c.name === 'Ribboned parcel');
  e.settings.mode = 'orbit';
  const firstCount = gifts().length;
  run.watch();
  for (let i = 0; i < 8; i++) run.update(0.1);
  assert.ok(run.following && !e.camera.position.equals(start));
  e.camera.position.x += 4;
  const moved = e.camera.position.clone();
  run.update(0.1);
  assert.equal(run.following, false);
  for (let i = 0; i < 500; i++) run.update(0.1);
  assert.deepEqual(e.camera.position, moved);
  assert.ok(gifts().length > firstCount || firstCount === 2);
  for (const gift of gifts())
    assert.ok(
      Math.abs(gift.position.y - (gift.position.x > 100 ? 48 : 36)) < 0.05,
    );
  e.settings.buildings = false;
  run.update(0.1);
  assert.ok(gifts().every((g) => !g.visible));
  const scene = new T.Scene();
  scene.add(run.group);
  run.dispose();
  assert.equal(scene.children.length, 0);
});

void test('leaving follow does not restart the fade or bypass culling during a delivery', () => {
  const e = {
    camera: new T.PerspectiveCamera(42, 1.6, 2, 45000),
    controls: { target: new T.Vector3(), minDistance: 28, enabled: true },
    settings: { mode: 'orbit', buildings: true },
    renderer: { compile() {}, domElement: { height: 900 } },
    snowCover: { night: { value: 1 } },
  };
  const run = makeSanta(
    e,
    (function* () {
      yield;
      return { sites: [site()], height: () => 36, intact: () => true };
    })(),
  );
  const rig = run.group.getObjectByName('Santa and his sleigh team');
  const gift = () => run.group.getObjectByName('Ribboned parcel');
  run.watch();
  // Advance the same 1.2-second window at display cadence while the team builds.
  for (let i = 0; i < 72 && !rig.visible; i++) run.update(1 / 60);
  assert.ok(run.following && rig.visible);
  approx(rig.scale.x, 1);
  run.stopWatching();
  const eye = e.camera.position.clone();
  run.update(0.1);
  assert.deepEqual(e.camera.position, eye);
  approx(rig.scale.x, 1);
  e.camera.position.set(0, 48, 8);
  for (let i = 0; i < 200 && !gift(); i++) run.update(0.1);
  assert.ok(gift()?.visible);
  e.camera.position.x = 900;
  run.update(0.1);
  assert.equal(gift().visible, false);
  e.camera.position.x = 0;
  run.update(0.1);
  assert.equal(gift().visible, true);
  e.settings.buildings = false;
  run.update(0.1);
  assert.ok(!gift().visible && !rig.visible);
  e.settings.buildings = true;
  run.update(0.1);
  assert.ok(gift().visible);
  approx(gift().position.y, 36.018);
  run.dispose();
});

void test('the portrait panorama keeps a distant wake without submitting the full caribou mesh or moving the view', () => {
  const e = {
    camera: new T.PerspectiveCamera(42, 0.46, 2, 45000),
    controls: { target: new T.Vector3(), minDistance: 28, enabled: true },
    settings: { mode: 'orbit', buildings: true },
    renderer: { compile() {}, domElement: { height: 844 } },
    snowCover: { night: { value: 1 } },
  };
  const start = e.camera.position.set(6280, 11500, 7630).clone();
  const run = makeSanta(
    e,
    (function* () {
      yield;
      return core;
    })(),
  );
  const rig = run.group.getObjectByName('Santa and his sleigh team');
  const wake = run.group.getObjectByName('Sleigh bells and stardust');
  for (let i = 0; i < 420; i++) {
    run.update(0.1);
    if (wake.visible && wake.geometry.drawRange.count > 2) break;
  }
  assert.deepEqual(e.camera.position, start);
  assert.ok(wake.visible && !rig.visible);
  assert.ok(wake.geometry.drawRange.count > 2);
  assert.ok(Number.isFinite(wake.geometry.attributes.position.getX(2)));
  run.dispose();
});

void test('the countdown stages a hidden team and queues its HDR programs only once before the first flight', (t) => {
  let now = 0;
  // Advance the budget clock so each update can admit just one construction step.
  t.mock.method(performance, 'now', () => (now += 10));
  t.mock.method(Math, 'random', () => 0.5);
  let queued;
  const previous = {},
    target = {};
  let bound = previous,
    compiledAt = 0,
    frame = 0;
  const e = {
    camera: new T.PerspectiveCamera(42, 1.6, 2, 45000),
    controls: { target: new T.Vector3(), minDistance: 28, enabled: true },
    settings: { mode: 'orbit', buildings: true },
    scene: new T.Scene(),
    composer: { readBuffer: target },
    landmarkWarmup: {
      prepare(proxies, signal, holder) {
        assert.equal(holder, run.group);
        assert.equal(proxies.parent, null);
        assert.equal(rig.visible, false);
        assert.equal(queued, undefined);
        assert.ok(frame > compiledAt);
        const shaders = new Set(proxies.children.map((o) => o.material));
        assert.equal(proxies.children.length, 5);
        assert.equal(shaders.size, 5);
        run.group.traverse((o) => {
          if (o.material) assert.ok(shaders.has(o.material));
        });
        queued = signal;
        return Promise.resolve();
      },
    },
    renderer: {
      domElement: { height: 900 },
      getRenderTarget: () => bound,
      setRenderTarget(value) {
        bound = value;
      },
      getActiveCubeFace: () => 0,
      getActiveMipmapLevel: () => 0,
      getClearColor: (c) => c,
      getClearAlpha: () => 1,
      setClearColor() {},
      xr: { enabled: false },
      info: { autoReset: true, render: {} },
      shadowMap: { enabled: false },
      compile(group, camera, scene) {
        assert.equal(compiledAt, 0);
        assert.equal(group, run.group);
        assert.equal(camera, e.camera);
        assert.equal(scene, e.scene);
        assert.equal(bound, target);
        assert.equal(team.children.length, 2);
        assert.equal(rig.visible, false);
        compiledAt = frame;
      },
    },
    snowCover: { night: { value: 1 } },
  };
  const ready = function* () {
    return core;
  };
  const run = makeSanta(e, ready());
  const rig = run.group.children[0],
    team = rig.children[0];
  for (frame = 1; frame <= 470; frame++) {
    run.update(0.05);
    assert.equal(bound, previous);
    assert.equal(rig.visible, false);
    if (frame < 380) assert.equal(team.children.length, 0);
  }
  assert.ok(compiledAt > 380 && compiledAt < 470);
  assert.equal(queued.aborted, false);
  for (let i = 0; i < 50 && !rig.visible; i++) run.update(0.05);
  assert.ok(rig.visible);
  assert.equal(queued.aborted, true);
  run.watch();
  for (let i = 0; i < 15; i++) run.update(0.05);
  assert.ok(rig.visible);
  run.dispose();

  const cancelled = makeSanta(e, ready());
  cancelled.watch();
  const pending = cancelled.group.children[0].children[0];
  for (let i = 0; i < 65 && !pending.children.length; i++)
    cancelled.update(0.05);
  assert.equal(pending.children.length, 1);
  cancelled.dispose();
  assert.equal(pending.children.length, 0);
});
