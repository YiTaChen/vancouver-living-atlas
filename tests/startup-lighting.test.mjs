import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { cityModule } from './helpers/city-modules.mjs';

const { StartupLighting } = await import(cityModule('startup-lighting'));

function setup() {
  const scene = new T.Scene(),
    local = new T.Scene();
  const camera = new T.PerspectiveCamera();
  const opening = new T.Mesh();
  local.add(opening);
  scene.environment = new T.Texture();
  scene.background = new T.Color(0x335577);
  scene.fog = new T.FogExp2(0x335577);
  const water = new T.Mesh(),
    sky = new T.Mesh(),
    group = new T.Group();
  const sun = new T.DirectionalLight(),
    ambient = new T.HemisphereLight(),
    patch = new T.Mesh();
  const resources = [water, sky, group, sun, sun.target, ambient, patch];
  scene.add(...resources);
  const city = {
    scene,
    camera,
    water,
    sky,
    sun,
    ambient,
    skyEffects: { group, update() {} },
    clock: { hour: 10, calendarDay: 1 },
    renderer: { shadowMap: { enabled: true, needsUpdate: false } },
    sailingWaves: {
      patch,
      update(world) {
        this.world = world;
      },
    },
    settings: { quality: 'balanced' },
    controls: { target: new T.Vector3() },
    uniforms: { time: { value: 0 } },
    tickClock() {},
    ensureComposer() {},
    resizeQuality() {},
    updateLighting() {},
    ensureOcean() {
      return this.sailingWaves;
    },
  };
  return {
    city,
    local,
    opening,
    resources,
    view: new StartupLighting(city, local, opening),
  };
}

await test('the compatible coastal draw shares the sky, water and lighting without GIS or a trip controller', () => {
  const { city, local, opening, resources, view } = setup();
  city.compatibleGraphics = true;
  let draws = 0;
  city.renderer.render = (scene, camera) => {
    draws++;
    assert.equal(scene, local);
    assert.equal(camera, city.camera);
    assert.equal(opening.visible, false);
    assert.equal(scene.environment, city.scene.environment);
    assert.equal(scene.fog, city.scene.fog);
    assert(resources.every((o) => o.parent === scene));
    assert.equal(city.renderer.shadowMap.enabled, false);
    assert.equal(city.sun.castShadow, false);
  };
  view.render(1200);
  view.render(2400);
  assert.equal(draws, 2);
  assert.equal(city.uniforms.time.value, 2.4);
  assert.equal(city.sailingWaves.world, city);
  assert(resources.every((o) => o.parent === city.scene));
  assert.equal(opening.visible, true);
  assert.equal(local.environment, null);
  view.dispose();
  assert.equal(city.renderer.shadowMap.needsUpdate, true);
});

await test('a failed trip draw restores city camera, lighting and postprocessing for the next frame', () => {
  const { city, local, opening, resources, view } = setup();
  const trip = {
    camera: new T.PerspectiveCamera(),
    settings: { mode: 'boat' },
  };
  city.renderPass = { scene: city.scene, camera: city.camera };
  city.ssao = { enabled: true };
  city.composer = {
    render() {
      assert.equal(city.renderPass.scene, local);
      assert.equal(city.renderPass.camera, trip.camera);
      assert.equal(city.ssao.enabled, false);
      throw Error('draw failed');
    },
  };
  assert.throws(() => view.render(10, trip), /draw failed/);
  assert.equal(city.sailingWaves.world, trip);
  assert.equal(city.renderPass.scene, city.scene);
  assert.equal(city.renderPass.camera, city.camera);
  assert.equal(city.ssao.enabled, true);
  assert.equal(opening.visible, true);
  assert(resources.every((o) => o.parent === city.scene));
  view.dispose();
});
