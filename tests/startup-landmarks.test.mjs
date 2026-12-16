import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as T from 'three';
import { cityModule } from './helpers/city-modules.mjs';
import { disposeGroup } from './helpers/landmark-test-utils.mjs';

const { StartupLandmarks } = await import(cityModule('startup-landmarks'));
const { findLandmark, cityLandmark } = await import(
  cityModule('landmark-detail')
);
const { createWorkerLandmark } = await import(
  cityModule('landmark-worker-factories')
);
const plans = JSON.parse(
  readFileSync(
    new URL('fixtures/landmark-worker-stage7-plans.json', import.meta.url),
    'utf8',
  ),
);
function fixture(t, kind, min, max, cells) {
  const plan = plans.find((p) => p.kind === kind);
  const camera = new T.PerspectiveCamera(65, 1.4, 0.1, 4000);
  const target = new T.Vector3()
    .fromArray(min)
    .lerp(new T.Vector3().fromArray(max), 0.5);
  camera.position.copy(target).add(new T.Vector3(0, 120, 310));
  camera.lookAt(target);
  const requests = [];
  let admitted = false;
  const city = {
    camera,
    landmarks: new T.Group(),
    data: {},
    landmarkDetails: [],
    renderer: { shadowMap: {} },
    settings: { quality: 'ultra', buildings: true },
    uniforms: { night: { value: 0.9 } },
    landmarkWarmup: { tick() {}, prepare() {} },
    landmarkWorker: {
      beginFrame() {
        admitted = false;
      },
      admitGroup() {
        if (admitted) return false;
        return (admitted = true);
      },
      request(id, p, priority, detail = true) {
        requests.push({ id, priority, detail });
        return {
          promise: Promise.resolve().then(() =>
            createWorkerLandmark(detail, p),
          ),
          cancel() {},
        };
      },
    },
  };
  const startup = new StartupLandmarks(city, () => {});
  startup.configure([{ plan, min, max }]);
  const scene = new T.Scene();
  startup.show(scene, cells);
  t.after(() => {
    startup.dispose();
    disposeGroup(city.landmarks);
  });
  const frame = async () => {
    startup.update(camera);
    startup.submitted();
    await new Promise((resolve) => setImmediate(resolve));
  };
  return { city, camera, plan, startup, scene, frame, requests };
}

await test('Canada Place is replaced as one whole model, shares the city owner and survives handoff', async (t) => {
  const a = { x: 1200, z: 0 },
    b = { x: 1200, z: -600 };
  const { city, camera, plan, startup, scene, frame, requests } = fixture(
    t,
    'canada',
    [984, -2, -467],
    [1486, 85, -128],
    [a],
  );
  await frame();
  assert.equal(startup.mask[0], 0, 'fallback until a native model commits');
  await frame();
  assert.equal(startup.mask[0], 1);
  const owner = findLandmark(city, 'canada');
  assert.equal(owner.medium.visible, true);
  assert.equal(
    startup.ready,
    false,
    'medium is not enough for this Ultra view',
  );
  const bounds = new T.Box3().setFromObject(scene);
  assert(bounds.min.z < -300 && bounds.max.z > -300);
  assert(bounds.equals(owner.bounds));
  startup.show(scene, [a, b]);
  await frame();
  assert.equal(startup.ready, true);
  assert.equal(owner.ultra.visible, true);
  assert.equal(owner.medium.visible, false);
  const materials = new Set();
  owner.ultra.traverse((o) => {
    if (o.isMesh) materials.add(o.material);
  });
  let sails = 0;
  scene.traverseVisible((o) => {
    if (!o.isMesh) return;
    assert(materials.has(o.material));
    if (o.material.userData.canadaMembrane) sails++;
  });
  assert(sails > 0);
  assert.equal(scene.children[0].children.length, 1);
  camera.rotateY(Math.PI);
  await frame();
  assert.equal(startup.mask[0], 0);
  camera.rotateY(Math.PI);
  await frame();
  assert.equal(startup.mask[0], 1);
  assert.deepEqual(
    requests.map((r) => r.detail),
    [false, true],
  );
  const adopted = cityLandmark(city, plan, () =>
    assert.fail('duplicate factory'),
  );
  city.landmarkDetails.push(adopted);
  assert.equal(adopted, owner);
  assert.equal(city.data.solidWaterFootprints.length, 1);
  startup.dispose();
  assert.equal(scene.children.length, 0);
  assert.equal(owner.ultra.parent, owner.holder);
  assert.equal(owner.loadState.status, 'ready');
});

await test('Science World night points and emissive surfaces track the city clock without a second registration', async (t) => {
  const { city, startup, scene, frame, requests } = fixture(
    t,
    'science',
    [1712, -2, 1347],
    [1818, 52, 1446],
    [{ x: 1800, z: 1200 }],
  );
  city.settings.quality = 'high';
  await frame();
  await frame();
  const owner = findLandmark(city, 'science');
  const points = scene.getObjectByName('Science World night light glow');
  assert.equal(points.visible, true);
  assert.equal(points.geometry, city.data.nightObjects[0].geometry);
  assert.equal(city.data.nightObjects.length, 1);
  for (const { material, intensity } of owner.medium.userData.nightMaterials)
    assert.equal(material.emissiveIntensity, intensity * 0.9);
  city.uniforms.night.value = 0;
  await frame();
  assert.equal(points.visible, false);
  city.settings.buildings = false;
  await frame();
  assert.equal(startup.mask[0], 0);
  assert.equal(requests.length, 1);
});

await test('a worker error retains the whole silhouette and the city can still supply its native fallback', async (t) => {
  const { city, plan, startup, frame } = fixture(
    t,
    'canada',
    [984, -2, -467],
    [1486, 85, -128],
    [{ x: 1200, z: 0 }],
  );
  city.settings.quality = 'balanced';
  city.landmarkWorker.request = () => {
    throw Error('worker unavailable');
  };
  await frame();
  await frame();
  assert.equal(startup.mask[0], 0);
  assert.equal(startup.ready, false);
  cityLandmark(city, plan, () => createWorkerLandmark(false, plan));
  await frame();
  assert.equal(startup.mask[0], 1);
  assert.equal(startup.ready, true);
});
