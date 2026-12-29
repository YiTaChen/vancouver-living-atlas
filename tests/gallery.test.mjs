import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { cityModule } from './helpers/city-modules.mjs';
const { ChristmasLayer } = await import(cityModule('christmas'));
const { gallerySite, plazaWorld, seating, booths, maples, littleFirs, posts } =
  await import(cityModule('gallery-site'));
const { focusChristmasView } = await import(cityModule('season-views'));
const { SnowCover } = await import(cityModule('snow-cover'));

function fixture() {
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(42, 1.6);
  const gallery = { value: 0 },
    festival = { value: 0 };
  const city = {
    scene,
    camera,
    uniforms: { gallery, festival },
    season: { christmas: true },
    settings: { buildings: true, mode: 'orbit' },
    renderer: { domElement: { height: 810 }, shadowMap: {} },
    snowCover: new SnowCover(),
    navigation: {
      mode: 'orbit',
      groundSurface: {},
      groundHeight: (x, z) =>
        x > 690 ? 3.9 : 30.689 - 0.011 * (x - 582) + 0.014 * (z - 311),
    },
  };
  return city;
}
const tick = () => new Promise((resolve) => setImmediate(resolve));
void test('plaza detail loads only on approach, follows live weather, and returns the old shell and lights on exit', async (t) => {
  const city = fixture();
  let requests = 0;
  const layer = new ChristmasLayer(city, city.scene, undefined, async () => {
    requests++;
    return import(cityModule('gallery-plaza'));
  });
  t.after(() => {
    layer.dispose();
    city.snowCover.dispose();
  });
  const c = city.camera;
  c.position.set(0, 1800, 0);
  layer.update();
  assert.equal(requests, 0);
  c.position.set(gallerySite.x, 33, gallerySite.z + 20);
  const fallback = layer.group.getObjectByName('Art Gallery');
  for (let i = 0; i < 3; i++) layer.update();
  assert.equal(requests, 1);
  assert.equal(fallback.visible, true);
  await tick();
  const plaza = layer.group.getObjectByName('Georgia Street • tree lighting');
  assert.equal(plaza.children.length, 0);
  let treeFirst = false;
  for (let i = 0; i < 320; i++) {
    layer.update();
    const tree = plaza.children[0];
    const replaced = !!plaza.getObjectByName('Vancouver Art Gallery');
    assert.equal(fallback.visible, !tree);
    assert.equal(city.uniforms.gallery.value, Number(replaced));
    assert.ok(layer.blocked(...plazaWorld(...booths[0]), 0.35));
    if (tree && !replaced) treeFirst = true;
    if (plaza.getObjectByName('Gallery visitors')) break;
  }
  assert.ok(treeFirst);
  assert.equal(plaza.getObjectByName('Gallery visitors').children.length, 7);
  const facade = layer.group.getObjectByName('Vancouver Art Gallery');
  assert.ok(facade?.visible);
  const stands = plaza.getObjectsByProperty('name', 'Cedar stand and wares');
  assert.equal(stands.length, 2);
  assert.equal(facade.children.length, 5);
  for (const { geometry } of [...facade.children, ...stands]) {
    const baseline = geometry.clone();
    baseline.computeVertexNormals();
    assert.deepEqual(
      geometry.attributes.normal.array,
      baseline.attributes.normal.array,
    );
    baseline.dispose();
  }
  assert.equal(city.uniforms.gallery.value, 1);
  assert.equal(fallback.visible, false);
  let leds;
  layer.group.traverse((o) => {
    if (o.isPoints && o.geometry.attributes.position.count >= 100000) leds = o;
  });
  assert.ok(leds);
  assert.equal(leds.material.uniforms.night, city.snowCover.night);
  const pavers = layer.group.getObjectByName('North plaza granite');
  assert.equal(pavers.material.uniforms.snow, city.snowCover.depth);
  city.settings.buildings = false;
  city.snowCover.night.value = 1;
  city.snowCover.depth.value = 0.81;
  layer.update();
  assert.equal(facade.visible, false);
  assert.equal(pavers.material.uniforms.snow.value, 0.81);
  for (const [px, pz] of [
    [0, 7.5],
    ...seating,
    ...booths,
    ...littleFirs,
    ...posts,
    ...maples,
  ])
    assert.equal(layer.blocked(...plazaWorld(px, pz), 0.35), true);
  for (const [px, pz] of [
    [0, 12],
    [-10.7, 23.7],
    [0, -16],
    [15, 12.3],
  ])
    assert.equal(layer.blocked(...plazaWorld(px, pz), 0.35), false);
  const [x, z] = plazaWorld(0, -22);
  assert.equal(layer.blocked(x, z, 0.35), false);
  city.settings.buildings = true;
  layer.update();
  assert.equal(layer.blocked(x, z, 0.35), true);
  c.position.set(0, 1800, 0);
  layer.update();
  assert.equal(city.uniforms.gallery.value, 0);
  assert.equal(fallback.visible, true);
  c.position.set(gallerySite.x, 33, gallerySite.z + 31);
  layer.update();
  assert.equal(requests, 1);
  let releases = 0;
  leds.geometry.addEventListener('dispose', () => releases++);
  layer.dispose();
  layer.dispose();
  assert.equal(releases, 1);
  assert.equal(city.uniforms.gallery.value, 0);
  assert.equal(city.uniforms.festival.value, 0);
});

void test('stopping the plaza between the tree and portico releases the tree and cancels the portico', async () => {
  const { makeGallery } = await import(cityModule('gallery-plaza'));
  const city = fixture();
  const gallery = makeGallery(city);
  city.camera.position.copy(gallery.group.position);
  for (let i = 0; !gallery.firReady && i < 64; i++) gallery.update(city.camera);
  assert.ok(gallery.firReady);
  assert.equal(gallery.facadeReady, false);
  let released = 0;
  gallery.group.children[0].children[0].geometry.addEventListener(
    'dispose',
    () => released++,
  );
  gallery.dispose();
  gallery.update(city.camera);
  assert.equal(gallery.firReady, false);
  assert.equal(released, 1);
  assert.equal(gallery.group.children.length, 0);
  assert.equal(gallery.facadeReady, false);
  city.snowCover.dispose();
});
void test('walking shortcut checks a clear arrival before entering and leaves weather and time alone', () => {
  const city = fixture();
  city.clock = { hour: 19 };
  city.completeLocalMapTransition = () => {};
  city.applySettings = (settings) => (city.settings = settings);
  let start;
  Object.assign(city.navigation, {
    clearGround: () => false,
    startAt: (_, p) => {
      start = p;
      return true;
    },
    update() {},
    cameraView: { perspective: 'first' },
  });
  assert.equal(focusChristmasView(city, 'walkGallery'), undefined);
  assert.equal(city.settings.mode, 'orbit');
  city.navigation.clearGround = () => true;
  assert.equal(focusChristmasView(city, 'walkGallery'), 'downtown');
  assert.equal(start.surface, 'ground');
  assert.equal(start.y, city.navigation.groundHeight(start.x, start.z) + 1.25);
  assert.equal(city.settings.mode, 'walk');
  assert.equal(city.clock.hour, 19);
  assert.equal(city.season.christmas, true);
  city.snowCover.dispose();
});
void test('a late arrival cannot recreate a disposed Christmas layer', async () => {
  const city = fixture(),
    pending = Promise.withResolvers();
  const layer = new ChristmasLayer(
    city,
    city.scene,
    undefined,
    () => pending.promise,
  );
  city.camera.position.set(582, 35, 311);
  layer.update();
  layer.dispose();
  let builds = 0;
  pending.resolve({
    makeGallery: () => {
      builds++;
    },
  });
  await tick();
  assert.equal(builds, 0);
  assert.equal(city.uniforms.gallery.value, 0);
  city.snowCover.dispose();
});

void test('night bounce uses the sampled coat and can be removed after changing a walker model', () => {
  const city = fixture();
  const layer = new ChristmasLayer(city);
  const group = new T.Group();
  const material = new T.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
  });
  const old = material.customProgramCacheKey();
  const mesh = new T.Mesh(new T.BoxGeometry(), material);
  group.add(mesh);
  Object.assign(city.navigation, {
    mode: 'walk',
    position: new T.Vector3(582, 33, 328),
    walker: { group },
  });
  city.snowCover.night.value = 1;
  layer.update();
  const shader = {
    uniforms: {},
    fragmentShader: '#include <emissivemap_fragment>',
  };
  material.onBeforeCompile(shader, {});
  assert.match(
    shader.fragmentShader,
    /totalEmissiveRadiance \+= diffuseColor.rgb/,
  );
  assert.ok(shader.uniforms.uWalkerGlow.value > 0);
  assert.equal(material.emissive.getHex(), 0);
  city.snowCover.night.value = 0;
  layer.update();
  assert.equal(shader.uniforms.uWalkerGlow.value, 0);
  const next = new T.Mesh(mesh.geometry, material.clone());
  group.remove(mesh);
  group.add(next);
  city.snowCover.night.value = 1;
  layer.update();
  assert.equal(material.customProgramCacheKey(), old);
  layer.dispose();
  assert.equal(next.material.customProgramCacheKey(), old);
  mesh.geometry.dispose();
  material.dispose();
  next.material.dispose();
  city.snowCover.dispose();
});

test('GPU preparation keeps the original tree and courthouse until each replacement is ready', async () => {
  const { makeGallery } = await import(cityModule('gallery-plaza'));
  const city = fixture();
  const pending = [];
  city.prepareStreamedPrograms = (part) =>
    new Promise((resolve) => {
      assert.equal(part.visible, false);
      pending.push({ part, resolve });
    });
  const plaza = makeGallery(city);
  city.camera.position.copy(plaza.group.position);
  const step = () => plaza.update(city.camera);
  for (let i = 0; i < 75 && !pending.length; i++) step();
  assert.equal(pending.length, 1);
  for (let i = 0; i < 8; i++) step();
  assert.equal(plaza.firReady, false);
  pending[0].resolve();
  await tick();
  step();
  assert.equal(plaza.firReady, true);
  assert.equal(pending[0].part.visible, true);
  for (let i = 0; i < 100 && pending.length < 2; i++) step();
  assert.equal(pending.length, 2);
  assert.equal(plaza.facadeReady, false);
  pending[1].resolve();
  await tick();
  step();
  assert.equal(plaza.facadeReady, true);
  for (let i = 0; i < 100 && pending.length < 3; i++) step();
  assert.equal(pending.length, 3);
  plaza.dispose();
  pending[2].resolve();
  await tick();
  step();
  assert.equal(plaza.group.children.length, 0);
  assert.equal(plaza.facadeReady, false);
});
