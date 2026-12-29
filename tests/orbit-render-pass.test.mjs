import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { cityModule } from './helpers/city-modules.mjs';

const { OrbitRenderPass } = await import(cityModule('orbit-render-pass'));
const { orbitDamping } = await import(cityModule('orbit-lifecycle'));
const { CanopyMotion, createCanopyGeometry } = await import(
  cityModule('assets/tree-canopy')
);

test('a released rotation settles in elapsed time at 20, 30, 60 and 120 Hz', () => {
  for (const hz of [20, 30, 60, 120]) {
    const camera = new T.PerspectiveCamera();
    camera.position.set(0, 30, 80);
    const controls = new OrbitControls(camera, null);
    controls.enableDamping = true;
    controls.dampingFactor = orbitDamping(1000 / hz);
    controls._sphericalDelta.theta = 1;
    for (let i = 0; i < hz / 5; i++) controls.update();
    assert(
      Math.abs(controls.getAzimuthalAngle() - (1 - Math.exp(-200 / 60))) < 1e-9,
    );
  }
  assert(orbitDamping(0) > 0);
  assert.equal(orbitDamping(500), orbitDamping(50));
});

function fixture() {
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera();
  camera.position.y = 6000;
  const background = (scene.background = new T.Color(0x557788));
  const city = {
    scene,
    camera,
    settings: { mode: 'orbit' },
    terrain: new T.Group(),
    vegetation: new T.Group(),
    roads: new T.Group(),
    buildings: new T.Group(),
    water: new T.Mesh(),
    snowCover: { depth: { value: 0.78 } },
    lastLightUpdate: 1,
    skyTrainTravel: { stations: { ownerCount: 0 } },
    uniforms: { time: { value: 0.2 }, festival: { value: 1 } },
  };
  const light = new T.PointLight(),
    snow = new T.Points();
  scene.add(
    city.terrain,
    city.vegetation,
    city.buildings,
    city.roads,
    city.water,
    snow,
    light,
  );
  const pass = new OrbitRenderPass(city);
  const calls = [];
  let bound;
  const target = new T.WebGLRenderTarget(720, 480, { type: T.HalfFloatType });
  const gl = {
    COLOR_BUFFER_BIT: 1,
    DEPTH_BUFFER_BIT: 2,
    NEAREST: 3,
    NO_ERROR: 0,
    getParameter: () => bound,
    bindFramebuffer: (t, id) => {
      bound = id;
    },
    getError: () => 0,
    blitFramebuffer(...args) {
      assert.notEqual(bound, target);
      assert.deepEqual(args, [0, 0, 720, 480, 0, 0, 720, 480, 3, 3]);
      calls.push('copy');
    },
  };
  const renderer = {
    shadowMap: { enabled: false },
    autoClear: true,
    getScissorTest: () => false,
    getContext: () => gl,
    setRenderTarget: (t) => {
      bound = t;
    },
    clear() {},
    render() {
      assert(light.visible);
      assert.equal(snow.visible, city.water.visible);
      if (snow.visible) assert.equal(bound, target);
      calls.push(
        !snow.visible ? 'base' : city.terrain.visible ? 'all' : 'live',
      );
    },
  };
  const frame = () => {
    calls.length = 0;
    pass.render(renderer, null, target, 0, false);
    assert.equal(scene.background, background);
    assert.equal(renderer.autoClear, true);
    assert(snow.visible && city.terrain.visible && city.roads.visible);
    assert.equal(city.water.material.depthFunc, T.LessEqualDepth);
    assert.equal(city.terrain.renderOrder, 0);
    return [...calls];
  };
  return { city, camera, gl, renderer, pass, frame };
}

test('only a settled aerial pose reuses static colour and depth, preserving the live city', () => {
  const { city, camera, renderer, pass, frame } = fixture();
  const fresh = ['base', 'copy', 'live'];
  assert.deepEqual(frame(), ['all']);
  assert.deepEqual(frame(), fresh);
  assert.deepEqual(frame(), ['copy', 'live']);
  for (const change of [
    () => city.lastLightUpdate++,
    () => (city.snowCover.depth.value = 0),
    () => (city.uniforms.festival.value = 0),
    () => (city.buildings.visible = false),
    () => (city.vegetation.visible = false),
    () => city.skyTrainTravel.stations.ownerCount++,
    () => (city.uniforms.time.value = 1.1),
  ]) {
    change();
    assert.deepEqual(frame(), fresh);
    assert.deepEqual(frame(), ['copy', 'live']);
  }
  camera.position.x = 1;
  assert.deepEqual(frame(), ['all']);
  camera.zoom = 2;
  camera.updateProjectionMatrix();
  assert.deepEqual(frame(), ['all']);
  assert.deepEqual(frame(), fresh);
  let disposed = 0;
  pass.surface.addEventListener('dispose', () => disposed++);
  pass.setSize(360, 240);
  assert.equal(disposed, 1);
  assert.deepEqual(frame(), fresh);
  for (const mode of ['walk', 'drive', 'flight', 'rocket', 'tesla', 'boat']) {
    city.settings.mode = mode;
    assert.deepEqual(frame(), ['all']);
  }
  city.settings.mode = 'orbit';
  city.rocket = { repairing: true };
  assert.deepEqual(frame(), ['all']);
  city.rocket = null;
  renderer.shadowMap.enabled = true;
  assert.deepEqual(frame(), ['all']);
  renderer.shadowMap.enabled = false;
  camera.position.y = 250;
  assert.deepEqual(frame(), ['all']);
  assert.deepEqual(frame(), ['all']);
  pass.dispose();
});

test('failed depth copy falls back to the full draw, and exceptions restore borrowed state', () => {
  const { gl, pass, renderer, city, frame } = fixture();
  frame();
  gl.getError = () => 1282;
  assert.deepEqual(frame(), ['base', 'copy', 'all']);
  assert.deepEqual(frame(), ['all']);
  assert.equal(pass.surface, undefined);
  const second = fixture();
  second.frame();
  const fail = () => {
    throw Error('interrupted');
  };
  second.renderer.render = fail;
  assert.throws(second.frame, /interrupted/);
  assert(second.city.water.visible);
  assert.equal(second.city.terrain.renderOrder, 0);
  assert.equal(second.city.water.material.depthFunc, T.LessEqualDepth);
  assert.equal(renderer.autoClear, true);
  assert(city.terrain.visible);
});

test('only moving Auto aerial views borrow small crowns, restoring every original on rest or failure', () => {
  const { city, camera, renderer, frame } = fixture();
  city.settings.qualityMode = 'auto';
  city.sceneryMotion = {
    auto: true,
    mode: 'orbit',
    altitudeM: 6000,
    moving: false,
  };
  const fir = createCanopyGeometry(true);
  const leaf = createCanopyGeometry(false, 'distant');
  const forest = new CanopyMotion(city.vegetation, fir, leaf);
  const material = new T.MeshStandardMaterial({ vertexColors: true });
  function add(geometry, height = 25) {
    const mesh = new T.InstancedMesh(geometry, material, 10);
    mesh.computeBoundingSphere();
    city.vegetation.add(mesh);
    forest.add(mesh, geometry === fir, height);
    return mesh;
  }
  const a = add(fir),
    b = add(fir),
    c = add(leaf);
  const damaged = add(fir),
    large = add(leaf, 250);
  damaged.instanceMatrix.needsUpdate = true;
  const matrix = a.instanceMatrix;
  let expected = false,
    fail = false,
    temporary;
  const render = renderer.render;
  renderer.render = () => {
    assert.equal(a.geometry.userData.detail === 'motion', expected);
    assert.equal(c.geometry.userData.detail === 'motion', expected);
    assert.equal(a.geometry, b.geometry);
    assert.equal(a.instanceMatrix, matrix);
    assert.equal(c.material, material);
    assert.equal(damaged.geometry, fir);
    assert.equal(large.geometry, leaf);
    if (expected) {
      temporary ??= a.geometry;
      assert.equal(temporary, a.geometry);
    }
    if (fail) throw Error('interrupted');
    render();
  };
  const draw = (moving) => {
    expected = moving;
    frame();
    assert.equal(a.geometry, fir);
    assert.equal(c.geometry, leaf);
  };
  draw(false);
  camera.position.x = 200;
  draw(true);
  draw(false);
  city.settings.qualityMode = 'manual';
  camera.position.x++;
  draw(false);
  city.settings.qualityMode = 'auto';
  camera.position.y = 2500;
  draw(false);
  camera.position.y = 6000;
  renderer.shadowMap.enabled = true;
  draw(false);
  renderer.shadowMap.enabled = false;
  draw(false);
  camera.position.x++;
  fail = true;
  assert.throws(() => draw(true), /interrupted/);
  assert.equal(a.geometry, fir);
  assert.equal(c.geometry, leaf);
  let disposed = 0;
  temporary.addEventListener('dispose', () => disposed++);
  fir.dispose();
  assert.equal(disposed, 1);
  leaf.dispose();
});
