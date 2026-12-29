import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as T from 'three';
import { cityModule } from './helpers/city-modules.mjs';
const { indexStreets, districtAt, nearestStreet, festivalIntensity } =
  await import(cityModule('festival-districts'));
const { streets, streetLink } = await import(cityModule('festival-routes'));
const { focusChristmasView } = await import(cityModule('season-views'));
const { makeCanopy, linkLamps } = await import(cityModule('festival-canopy'));
const { makeSpill } = await import(cityModule('festival-spill'));
const { SnowCover } = await import(cityModule('snow-cover'));
const { makeShoppers } = await import(cityModule('festival-shoppers'));
const { project, lines } = await import(cityModule('geo'));
const roads = JSON.parse(
  readFileSync(new URL('../public/data/roads.geojson', import.meta.url)),
).features;
indexStreets(roads);

void test('the municipal grid keeps Water, Robson and shopping streets bright between junctions', () => {
  for (const [name, zone, length] of [
    ['WATER ST', 'gastown', 435],
    ['ROBSON ST', 'robson', 2380],
    ['MAINLAND ST', 'yaletown', 435],
  ]) {
    let metres = 0;
    for (const f of roads) {
      if (
        !f.properties.name?.endsWith(name) ||
        /lane/i.test(f.properties.class)
      )
        continue;
      for (const line of lines(f)) {
        for (let i = 1; i < line.length; i++) {
          const [x, z] = project(line[i - 1]),
            [u, v] = project(line[i]);
          const span = Math.hypot(x - u, z - v);
          for (let j = 0; j < span; j += 8) {
            const a = x + ((u - x) * j) / span,
              b = z + ((v - z) * j) / span;
            assert.equal(districtAt(a, b), zone, name);
            for (const k of [-10, 0, 10])
              assert.ok(
                festivalIntensity(
                  a + (k * (z - v)) / span,
                  b + (k * (u - x)) / span,
                ) > 0.97,
                name,
              );
          }
          metres += span;
        }
      }
    }
    assert.ok(metres > length, name + ' ' + metres);
  }
  assert.ok(festivalIntensity(-1110, -1780) < 0.25);
  assert.equal(nearestStreet(6800, 9000), null);
  for (const [name, [, x, z]] of Object.entries(streets)) {
    assert.ok(nearestStreet(x, z)?.distance < 5, name);
    assert.ok(festivalIntensity(x, z) >= 0.8, name);
  }
});

void test('all street links enter normal walk and drive navigation without resetting weather', () => {
  assert.equal(streetLink(new URLSearchParams('street=__proto__')), undefined);
  assert.equal(
    streetLink(new URLSearchParams('street=constructor')),
    undefined,
  );
  for (const name of Object.keys(streets))
    for (const trip of ['walk', 'drive']) {
      const link = streetLink(new URLSearchParams({ street: name, trip }));
      let start;
      const e = {
        season: { christmas: true, snow: false },
        settings: { mode: 'orbit', autoRotate: true },
        navigation: {
          mode: 'orbit',
          clearGround: () => true,
          groundHeight: () => 4.123,
          cameraView: { perspective: 'first' },
          update() {},
          startAt(mode, point) {
            start = { mode, point };
            return true;
          },
        },
        completeLocalMapTransition() {},
        applySettings(next) {
          this.settings = next;
        },
      };
      assert.ok(focusChristmasView(e, link));
      assert.equal(start.mode, trip);
      assert.equal(start.point.surface, 'ground');
      assert.ok(Number.isFinite(start.point.yaw));
      assert.equal(e.settings.mode, trip);
      assert.equal(e.settings.autoRotate, false);
      assert.deepEqual(e.season, { christmas: true, snow: false });
    }
});

function rig() {
  const lampPoles = new T.InstancedMesh(
    new T.BoxGeometry(),
    new T.MeshStandardMaterial(),
    3,
  );
  for (let i = 0; i < 3; i++)
    lampPoles.setMatrixAt(
      i,
      new T.Matrix4()
        .makeRotationY(Math.atan2(0.963, 0.268))
        .setPosition(1412.51 + 43.355 * i, 6, 186.72 + 12.055 * i),
    );
  return {
    traffic: { lampPoles },
    renderer: { domElement: { height: 800 } },
    roads: { visible: true },
    vegetation: { visible: true },
    data: {},
    navigation: { clearGround: () => true, groundHeight: () => 6.3 },
    snowCover: new SnowCover(),
    settings: { quality: 'balanced', trees: true, buildings: true },
  };
}
void test('catenaries join real poles and retire after impact, without crossing the travel lane at ground level', () => {
  const e = rig(),
    p = e.traffic.lampPoles;
  const { runs } = linkLamps(p);
  assert.equal(runs.filter((r) => !r.gateway).length, 2);
  assert.ok(runs.some((r) => r.gateway));
  const canopy = makeCanopy(e);
  const cam = new T.PerspectiveCamera();
  cam.position.set(1442, 8, 202);
  canopy.update(cam);
  const glints = canopy.group.children[0].geometry;
  const n = glints.drawRange.count;
  assert.ok(n > 500 && n < 20000);
  for (let t = 0; t < 100; t++)
    assert.ok(!canopy.blocked(1411 + 0.963 * t, 191.4 + 0.268 * t, 1.1));
  p.setMatrixAt(1, new T.Matrix4().makeScale(0, 0, 0));
  p.instanceMatrix.needsUpdate = true;
  canopy.update(cam);
  assert.ok(glints.drawRange.count < n);
  e.roads.visible = false;
  canopy.update(cam);
  assert.equal(canopy.group.visible, false);
  canopy.dispose();
  e.snowCover.dispose();
});

void test('street glow works on dry and snowy ground with bounded texture updates and releases on exit', () => {
  const e = rig(),
    layer = makeSpill(e),
    cam = new T.PerspectiveCamera();
  const { bounds, map } = e.snowCover.streetLight;
  e.snowCover.night.value = 1;
  cam.position.set(1413, 8, 190);
  layer.update(cam, true, []);
  assert.ok(map.value.image.data.some((n) => n > 0));
  const version = map.value.version;
  e.snowCover.depth.value = 1;
  layer.update(cam, true, []);
  assert.equal(map.value.version, version);
  layer.update(cam, false, []);
  assert.equal(bounds.value.w, 0);
  layer.dispose();
  assert.equal(map.value, null);
  e.snowCover.dispose();
});

void test('an empty canopy retires its spans without uploading empty buffers on every block', () => {
  const e = rig();
  const layer = makeCanopy(e);
  const cam = new T.PerspectiveCamera();
  cam.position.set(1442, 8, 202);
  layer.update(cam);
  const [lights, wires, mast] = layer.group.children;
  assert.ok(lights.geometry.drawRange.count > 0);
  const version = lights.geometry.attributes.position.version;
  cam.position.x += 500;
  layer.update(cam);
  assert.equal(lights.geometry.drawRange.count, 0);
  assert.equal(wires.geometry.drawRange.count, 0);
  assert.equal(mast.count, 0);
  cam.position.x += 10;
  layer.update(cam);
  assert.equal(lights.geometry.attributes.position.version, version);
  cam.position.x -= 510;
  layer.update(cam);
  assert.ok(lights.geometry.drawRange.count > 0);
  e.traffic.lampPoles.count = 0;
  layer.update(cam);
  assert.equal(lights.geometry.drawRange.count, 0);
  layer.dispose();
  e.snowCover.dispose();
});

void test('tree light moves with the selected trees when detail changes under a stationary camera', () => {
  const e = rig();
  e.settings.buildings = e.roads.visible = false;
  e.snowCover.night.value = 1;
  const layer = makeSpill(e);
  const cam = new T.PerspectiveCamera();
  cam.position.set(1413, 8, 190);
  const lit = [{ x: 1413, y: 6, z: 190 }];
  const { map } = e.snowCover.streetLight;
  const sample = (dx) => map.value.image.data[(80 + dx + 80 * 160) * 4];
  layer.update(cam, true, lit);
  assert.ok(sample(0) > 0);
  lit[0] = { x: 1433, y: 6, z: 190 };
  layer.update(cam, true, lit);
  assert.equal(sample(0), 0);
  assert.ok(sample(20) > 0);
  const version = map.value.version;
  layer.update(cam, true, lit);
  assert.equal(map.value.version, version);
  lit.length = 0;
  layer.update(cam, true, lit);
  assert.equal(sample(20), 0);
  layer.dispose();
  e.snowCover.dispose();
});

void test('Johnston Street arch lighting follows the road layer independent of buildings', () => {
  const e = rig();
  e.settings.buildings = false;
  e.snowCover.night.value = 1;
  const layer = makeSpill(e);
  const cam = new T.PerspectiveCamera();
  cam.position.set(-556, 5, 1506);
  const { map } = e.snowCover.streetLight;
  const lit = () => map.value.image.data.some((n) => n > 0);
  layer.update(cam, true, []);
  assert.ok(lit());
  e.roads.visible = false;
  e.settings.buildings = true;
  layer.update(cam, true, []);
  assert.equal(lit(), false);
  layer.dispose();
  e.snowCover.dispose();
});

void test('Christmas window shoppers stay close to the display and respect building clearance and distance', () => {
  const e = rig(),
    layer = makeShoppers(e),
    cam = new T.PerspectiveCamera();
  cam.position.set(1420, 8, 194);
  const f = {
    x: 1428,
    z: 185,
    nx: -0.268,
    nz: 0.963,
    seed: 43,
    sill: 6.9,
    district: 'gastown',
    windowOffset: 0,
  };
  layer.update(cam, [f]);
  const shade = layer.group.children.at(-1);
  assert.ok(shade.count > 0);
  const m = new T.Matrix4();
  shade.getMatrixAt(0, m);
  assert.ok(Math.abs(m.elements[13] - 6.318) < 0.001);
  e.navigation.clearGround = () => false;
  layer.update(cam, [f]);
  assert.equal(shade.count, 0);
  e.navigation.clearGround = () => true;
  cam.position.x += 120;
  layer.update(cam, [f]);
  assert.equal(shade.count, 0);
  layer.dispose();
  e.snowCover.dispose();
});

void test('a quality change immediately caps shoppers on the same visible block', () => {
  const e = rig(),
    layer = makeShoppers(e),
    cam = new T.PerspectiveCamera();
  cam.position.set(1420, 8, 194);
  const selected = Array.from({ length: 9 }, (_, i) => ({
    x: 1428 + 0.963 * (i - 4) * 7,
    z: 185 + 0.268 * (i - 4) * 7,
    nx: -0.268,
    nz: 0.963,
    seed: 4,
    sill: 6.9,
    district: 'gastown',
    windowOffset: 0,
  }));
  const shade = layer.group.children.at(-1);
  e.settings.quality = 'high';
  layer.update(cam, selected);
  assert.ok(shade.count > 11);
  const staged = makeShoppers(e, true);
  staged.update(cam, []);
  assert.equal(staged.group.children.length, 0);
  for (let i = 0; i < 64 && !staged.group.children.length; i++)
    staged.update(cam, selected);
  assert.deepEqual(
    staged.group.children.map((m) => [m.name, m.count, m.instanceMatrix.array]),
    layer.group.children.map((m) => [m.name, m.count, m.instanceMatrix.array]),
  );
  e.settings.quality = 'balanced';
  layer.update(cam, selected);
  staged.update(cam, selected);
  assert.equal(shade.count, 11);
  assert.equal(staged.group.children.at(-1).count, 11);
  staged.dispose();
  const cancelled = makeShoppers(e, true);
  cancelled.update(cam, selected);
  cancelled.dispose();
  cancelled.update(cam, selected);
  assert.equal(cancelled.group.children.length, 0);
  layer.dispose();
  e.snowCover.dispose();
});
