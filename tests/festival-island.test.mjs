import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as T from 'three';
import { cityModule } from './helpers/city-modules.mjs';

const { makeIsland } = await import(cityModule('festival-island'));
const { inPolygon, rings, project } = await import(cityModule('geo'));
const read = (path) =>
  JSON.parse(readFileSync(new URL('../' + path, import.meta.url), 'utf8'));
const bridge = read('public/data/bridges.json').mainSpines.find(
  (s) => s.kind === 'granville',
);
const buildings = read('public/data/buildings.geojson');
const landmarks = read('lib/city/landmark-footprints.json');
const footprints = [];
for (const f of [...buildings.features, ...landmarks.features]) {
  if ((f.properties.minHeight || 0) > 4) continue;
  for (const r of rings(f)) {
    const poly = r.map((q) => q.map(project));
    if (poly[0].some(([x, z]) => x > -700 && x < -335 && z > 1300 && z < 1750))
      footprints.push(poly);
  }
}
function scene() {
  const camera = new T.PerspectiveCamera(58, 1.9, 0.1, 2000);
  camera.position.set(-556 - 0.768 * 4.4, 5.2, 1506 + 0.641 * 4.4);
  camera.lookAt(camera.position.x + 64.1, 9, camera.position.z + 76.8);
  return {
    camera,
    roads: { visible: true },
    renderer: { domElement: { height: 1080 } },
    data: {
      bridgeSurfaces: [
        {
          a: project(bridge.start),
          b: project(bridge.end),
          h0: bridge.estimatedDeckM + 1.95,
          h1: bridge.estimatedDeckM + 1.95,
          width: 24,
        },
      ],
    },
    snowCover: { night: { value: 1 } },
    navigation: {
      clearGround: (x, z) => !footprints.some((p) => inPolygon([x, z], p)),
      groundHeight: (x) => 3.5 + 0.002 * (x + 556),
    },
  };
}

void test('Johnston Street arches clear the road and attach to unoccupied ground', () => {
  const e = scene();
  const display = makeIsland(e);
  display.update(e.camera);
  const { group } = display;
  assert.ok(group.userData.sheltered);
  assert.ok(group.visible);
  assert.equal(group.children.length, 5);
  const posts = group.getObjectByName('Bronze standards');
  assert.ok(posts.count > 6);
  const pose = new T.Matrix4(),
    p = new T.Vector3();
  for (let i = 0; i < posts.count; i++) {
    posts.getMatrixAt(i, pose);
    const { x, y, z } = p.setFromMatrixPosition(pose);
    const t = 0.641 * (x + 556) + 0.768 * (z - 1506);
    const k = -0.768 * (x + 556) + 0.641 * (z - 1506);
    assert.ok(Math.abs(k - (0.318 + 0.0054 * t)) > 3.95);
    assert.ok(t < 50 || t > 85);
    assert.ok(e.navigation.clearGround(x, z));
    assert.ok(Math.abs(y - e.navigation.groundHeight(x, z)) < 0.001);
    assert.ok(display.blocked(x, z, 0.35));
  }
  for (let t = -64; t < 200; t++) {
    const k = 0.318 + 0.0054 * t;
    assert.equal(
      display.blocked(
        -556 + 0.641 * t - 0.768 * k,
        1506 + 0.768 * t + 0.641 * k,
        3,
      ),
      false,
    );
    assert.equal(
      display.blocked(
        -556 + 0.641 * t - 0.768 * 4.4,
        1506 + 0.768 * t + 0.641 * 4.4,
        0.35,
      ),
      false,
    );
  }
  for (const m of group.children.filter(
    (c) => c.isInstancedMesh && c !== posts,
  )) {
    assert.ok(m.count > 1);
    m.geometry.computeBoundingBox();
    for (let i = 0; i < m.count; i++) {
      m.getMatrixAt(i, pose);
      const bounds = m.geometry.boundingBox.clone().applyMatrix4(pose);
      assert.ok(bounds.min.y - e.navigation.groundHeight(bounds.max.x) > 5);
    }
  }
  const halo = group.children.find((m) => m.isPoints);
  assert.equal(halo.material.uniforms.uNight, e.snowCover.night);
  assert.ok(halo.geometry.drawRange.count > 2000);
  assert.ok(
    halo.geometry.drawRange.count <= halo.geometry.attributes.position.count,
  );
  const previous = posts.instanceMatrix.version;
  display.update(e.camera);
  assert.equal(posts.instanceMatrix.version, previous);
  e.camera.position.y = 120;
  display.update(e.camera);
  assert.equal(group.visible, false);
  display.dispose();
  assert.equal(group.children.length, 0);
});

void test('A low bridge or closed road suppresses the display without invisible barriers', () => {
  const e = scene();
  e.data.bridgeSurfaces = [
    { a: [-650, 1390], b: [-380, 1715], width: 48, h0: 10, h1: 10 },
  ];
  const display = makeIsland(e);
  display.update(e.camera);
  assert.ok(display.group.children.every((c) => !c.visible));
  display.dispose();
  const city = scene();
  const tunnel = makeIsland(city);
  tunnel.update(city.camera);
  const p =
    tunnel.group.getObjectByName('Bronze standards').instanceMatrix.array;
  city.roads.visible = false;
  tunnel.update(city.camera);
  assert.equal(tunnel.group.visible, false);
  assert.equal(tunnel.blocked(p[12], p[14], 0.3), false);
  tunnel.dispose();
  city.roads.visible = true;
  tunnel.update(city.camera);
  assert.equal(tunnel.blocked(p[12], p[14], 0.3), false);
  assert.equal(tunnel.group.children.length, 0);
});
