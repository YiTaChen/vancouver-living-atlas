import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { cityModule } from './helpers/city-modules.mjs';

const { makeSails } = await import(cityModule('festival-sails'));
const { createCanadaPlace } = await import(
  cityModule('assets/primary-landmarks')
);
const title = 'Canada Place • snowflake projection';
const fabric = 'Canada Place/fabric';

void test('only the five native sails receive light, following the active model and cutaway', () => {
  const medium = createCanadaPlace(false),
    ultra = createCanadaPlace(true);
  const holder = new T.Group();
  holder.name = medium.name;
  holder.add(medium, ultra);
  ultra.visible = false;
  const camera = new T.PerspectiveCamera();
  camera.position.set(75, 17, 82);
  const root = new T.Group();
  root.add(holder);
  const engine = {
    landmarks: root,
    season: { christmas: true },
    settings: { buildings: true },
    snowCover: { night: { value: 0 } },
  };
  const layer = makeSails(engine);
  const original = medium.getObjectByName(fabric);
  const source = original.material;
  const shader = source.onBeforeCompile;
  let released = 0;
  original.geometry.addEventListener('dispose', () => released++);
  layer.update(camera);
  assert.equal(root.getObjectByName(title), undefined);
  engine.snowCover.night.value = 1;
  layer.update(camera);
  const image = root.getObjectByName(title);
  assert.equal(image.parent, original);
  assert.equal(image.geometry, original.geometry);
  assert.equal(image.material.uniforms.bayVertices.value, 16 * 12 * 6);
  assert.equal(image.material.uniforms.brightness.value, 1);
  assert.equal(image.material.depthWrite, false);
  const detailed = ultra.getObjectByName(fabric);
  detailed.material.clippingPlanes = [new T.Plane()];
  medium.visible = false;
  ultra.visible = true;
  layer.update(camera);
  assert.equal(image.parent, detailed);
  assert.equal(image.geometry, detailed.geometry);
  assert.equal(image.material.uniforms.bayVertices.value, 32 * 24 * 6);
  assert.equal(image.material.clippingPlanes, detailed.material.clippingPlanes);
  assert.equal(medium.getObjectByName(title), undefined);
  assert.equal(source, original.material);
  assert.equal(shader, source.onBeforeCompile);
  for (const [object, key] of [
    [engine.season, 'christmas'],
    [root, 'visible'],
    [engine.settings, 'buildings'],
    [holder, 'visible'],
  ]) {
    object[key] = false;
    layer.update(camera);
    assert.equal(image.parent, null);
    object[key] = true;
    layer.update(camera);
    assert.equal(image.parent, detailed);
  }
  let disposed = 0;
  image.material.addEventListener('dispose', () => disposed++);
  layer.dispose();
  layer.dispose();
  layer.update(camera);
  assert.equal(image.parent, null);
  assert.equal(released, 0);
  assert.equal(disposed, 1);
  root.traverse((o) => {
    if (o.isMesh) {
      o.geometry.dispose();
      o.material.dispose();
    }
  });
});
