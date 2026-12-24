import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { cityModule } from './helpers/city-modules.mjs';

const { makeFixtures } = await import(cityModule('festival-fixtures'));
const { placeStreetLamp, streetLampInstances } = await import(
  cityModule('street-fixtures')
);

function street(poles) {
  const { lamps, lightCaps } = streetLampInstances(poles.length);
  const obj = new T.Object3D();
  poles.forEach(([x, z, yaw = 0], i) =>
    placeStreetLamp(lamps, lightCaps, obj, i, x, 6, z, yaw),
  );
  const camera = new T.PerspectiveCamera(56, 1.8, 0.1, 5000);
  const e = {
    camera,
    scene: new T.Scene(),
    traffic: { lampPoles: lamps },
    roads: new T.Group(),
    renderer: { domElement: { height: 800 } },
    snowCover: { night: { value: 1 } },
    uniforms: { time: { value: 60 } },
  };
  e.roads.add(lamps, lightCaps);
  const art = makeFixtures(e);
  e.scene.add(e.roads, art.group);
  const halo = art.group.children.find((c) => c.isPoints);
  const visible = () =>
    art.group.children.filter((c) => c.visible && c.isInstancedMesh);
  return { e, camera, art, lamps, halo, visible };
}

void test('District decorations match each street lamp’s position and heading', () => {
  const { art, camera, e, lamps, visible, halo } = street([
    [1410, 210, 0.82],
    [15, -60, -1.1],
    [1740, 501],
    [540, 570],
  ]);
  const original = lamps.instanceMatrix.array.slice();
  assert.ok(art.group.userData.sheltered);
  const expected = ['Gastown', 'Vine', 'Silk', 'Jewel'];
  for (let i = 0; i < expected.length; i++) {
    const pose = new T.Matrix4();
    lamps.getMatrixAt(i, pose);
    camera.position.setFromMatrixPosition(pose).add(new T.Vector3(0, 1.78, 14));
    art.update(camera);
    assert.equal(visible().length, 1);
    const [mesh] = visible();
    assert.equal(mesh.count, 1);
    assert.match(mesh.name, new RegExp(expected[i]));
    const display = new T.Matrix4();
    mesh.getMatrixAt(0, display);
    assert.ok(display.equals(pose));
    const { position, color, lightLevel } = mesh.geometry.attributes;
    assert.equal(position.count, color.count);
    assert.equal(position.count, lightLevel.count);
    assert.ok(position.array.every(Number.isFinite));
    const { radius, tint } = halo.geometry.attributes;
    const lights = halo.geometry.drawRange.count;
    assert.ok(lights > 70 && lights <= 160);
    assert.equal(halo.material.uniforms.uNight, e.snowCover.night);
    const glass = [];
    for (let j = 0; j < lights; j++)
      if (radius.getX(j) > 0.67)
        glass.push(new T.Color().fromBufferAttribute(tint, j));
    if (i === 0) assert.equal(glass.filter((c) => c.r > 0.94).length, 9);
    if (i === 1) {
      assert.equal(glass.filter((c) => c.b > c.g && c.b > c.r).length, 3);
      assert.equal(glass.filter((c) => c.g > c.b && c.g > c.r).length, 2);
    }
    const version = mesh.instanceMatrix.version;
    e.snowCover.night.value = 0;
    e.renderer.domElement.height = 940;
    art.update(camera);
    assert.equal(mesh.instanceMatrix.version, version);
    assert.equal(halo.material.uniforms.uHeight.value, 940);
  }
  assert.deepEqual(lamps.instanceMatrix.array, original);
  art.dispose();
});

void test('A crash removes the lights on just that pole even with a stationary camera', () => {
  const { art, camera, e, lamps, visible, halo } = street([
    [1350, 200],
    [1350, 180],
  ]);
  camera.position.set(1350, 8, 222);
  art.update(camera);
  const [mesh] = visible();
  assert.equal(mesh.count, 2);
  const total = halo.geometry.drawRange.count;
  lamps.setMatrixAt(0, new T.Matrix4().makeScale(0, 0, 0));
  lamps.instanceMatrix.needsUpdate = true;
  art.update(camera);
  assert.equal(mesh.count, 1);
  assert.equal(mesh.instanceMatrix.array[14], 180);
  assert.equal(halo.geometry.drawRange.count, total / 2);
  for (const target of [e.roads, lamps]) {
    target.visible = false;
    art.update(camera);
    assert.equal(mesh.visible, false);
    assert.equal(halo.visible, false);
    target.visible = true;
    art.update(camera);
    assert.equal(mesh.count, 1);
    assert.ok(halo.visible);
  }
  e.traffic = undefined;
  art.update(camera);
  assert.equal(art.group.visible, false);
  assert.equal(halo.geometry.drawRange.count, 0);
  art.dispose();
});

void test('The nearest visible lamps win over remote ones and the overview stays clear', () => {
  const poles = Array.from({ length: 64 }, (_, i) => [1370, 148 + i * 1.5]);
  const { art, camera, lamps, halo, visible } = street(poles);
  camera.position.set(1370, 10, 265);
  art.update(camera);
  const [mesh] = visible();
  assert.ok(mesh.count > 0 && mesh.count <= 24);
  assert.equal(mesh.instanceMatrix.array[14], poles.at(-1)[1]);
  assert.ok(
    halo.geometry.drawRange.count <= halo.geometry.attributes.position.count,
  );
  camera.rotation.y = Math.PI;
  art.update(camera);
  assert.equal(visible().length, 0);
  camera.rotation.y = 0;
  art.update(camera);
  assert.equal(visible().length, 1);
  camera.position.y = 1700;
  art.update(camera);
  assert.equal(visible().length, 0);
  assert.equal(halo.visible, false);
  const resources = [
    mesh,
    mesh.geometry,
    mesh.material,
    halo.geometry,
    halo.material,
  ];
  let releases = 0;
  for (const r of resources) r.addEventListener('dispose', () => releases++);
  art.dispose();
  art.dispose();
  art.update(camera);
  assert.equal(releases, resources.length);
  assert.equal(art.group.children.length, 0);
  assert.ok(lamps.parent);
});
