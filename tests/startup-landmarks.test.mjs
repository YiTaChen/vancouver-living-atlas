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
const { project } = await import(cityModule('geo'));
const { VIEWS } = await import(cityModule('types'));
const { CIVIC_LANDMARK_SITES } = await import(
  cityModule('civic-landmark-sites')
);
const plans = [7, 8].flatMap((stage) =>
  JSON.parse(
    readFileSync(
      new URL(
        `fixtures/landmark-worker-stage${stage}-plans.json`,
        import.meta.url,
      ),
      'utf8',
    ),
  ),
);
plans.push({
  schema: 1,
  sourceRevision: 'vancouver-civic-sites-v2',
  kind: 'central-library',
  placement: CIVIC_LANDMARK_SITES['central-library'].placement,
});
function fixture(t, kind, min, max, cells, neighbours = []) {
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
  startup.configure([{ plan, min, max }, ...neighbours]);
  const scene = new T.Scene();
  startup.show(scene, cells);
  t.after(() => {
    startup.dispose();
    disposeGroup(city.landmarks);
  });
  const frame = async (allowNeighbours = true) => {
    startup.update(camera, allowNeighbours);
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
  assert.equal(startup.allReady, false);
  cityLandmark(city, plan, () => createWorkerLandmark(false, plan));
  await frame();
  assert.equal(startup.mask[0], 1);
  assert.equal(startup.ready, true);
  assert.equal(startup.allReady, true);
});

await test('the harbour preset finishes its primary landmark before visible Canada Place even with only one cell', async (t) => {
  const { camera, city, scene, startup, frame, requests } = fixture(
    t,
    'convention',
    [742, -1, -478],
    [1013, 34, -232],
    [{ x: 600, z: -600 }],
    [
      {
        plan: plans.find((p) => p.kind === 'canada'),
        min: [984, -2, -467],
        max: [1486, 85, -128],
      },
    ],
  );
  const view = VIEWS.find((v) => v.id === 'harbour');
  const [x, z] = project(view.coord);
  const target = new T.Vector3(x, 0, z);
  camera.fov = 42;
  camera.aspect = 1.6;
  camera.updateProjectionMatrix();
  camera.position
    .setFromSphericalCoords(
      view.distance,
      Math.PI / 2 - view.elevation,
      view.azimuth,
    )
    .add(target);
  camera.lookAt(target);
  city.settings.quality = 'balanced';
  await frame();
  assert.deepEqual(
    requests.map((r) => r.id),
    ['convention'],
  );
  assert(!startup.ready && !startup.allReady);
  await frame(false);
  assert(startup.ready && !startup.allReady);
  assert.equal(
    requests.length,
    1,
    'neighbour must wait for the primary terrain and street draw',
  );
  await frame();
  assert.equal(requests.at(-1).id, 'canada');
  assert(startup.ready && !startup.allReady);
  await frame();
  assert(startup.ready && startup.allReady);
  assert.deepEqual([...startup.mask].slice(0, 2), [1, 1]);
  const canada = findLandmark(city, 'canada');
  assert(canada.bounds.distanceToPoint(camera.position) > 600);
  assert.equal(scene.children[0].children.length, 2);

  city.settings.quality = 'ultra';
  await frame();
  assert.deepEqual(
    requests.map((r) => r.id),
    ['convention', 'canada', 'convention'],
  );
  assert(!startup.ready && !startup.allReady);
  await frame();
  assert(startup.ready && !startup.allReady);
  assert.deepEqual(
    requests.map((r) => r.detail),
    [false, false, true, true],
  );
  await frame();
  assert(canada.ultra.visible && startup.allReady);
  startup.show(scene, [{ x: 0, z: -600 }]);
  await frame(false);
  assert(canada.ultra.visible && startup.allReady);
  assert.deepEqual([...startup.mask].slice(0, 2), [1, 1]);
  startup.show(scene, []);
  assert(startup.allReady && startup.ready && !startup.mask.some(Boolean));
});

for (const plan of plans) {
  await test(
    plan.kind +
      ' retains the city-owned exterior across cells, quality changes and handoff',
    async (t) => {
      const medium = createWorkerLandmark(false, plan);
      const { lon, lat, yaw, baseY } = plan.placement;
      const [x, z] = project([lon, lat]);
      const holder = new T.Group();
      holder.position.set(x, baseY, z);
      holder.rotation.y = yaw;
      holder.add(medium);
      const bounds = new T.Box3().setFromObject(holder);
      const centre = bounds.getCenter(new T.Vector3());
      holder.remove(medium);
      const { city, camera, scene, startup, frame, requests } = fixture(
        t,
        plan.kind,
        bounds.min.toArray(),
        bounds.max.toArray(),
        [{ x: 0, z: -1200 }],
      );
      const owner = cityLandmark(city, plan, () => medium);
      city.landmarkDetails.push(owner);
      const check = (source) => {
        assert.equal(startup.mask[0], 1);
        const rendered = [];
        scene.traverseVisible((o) => {
          if (o.isMesh) rendered.push(o);
        });
        const expected = [];
        source.traverseVisible((o) => {
          if (o.isMesh) expected.push(o);
        });
        assert(rendered.length > 0);
        assert.equal(rendered.length, expected.length);
        rendered.forEach((o, i) => {
          assert.equal(o.geometry, expected[i].geometry);
          assert.equal(o.material, expected[i].material);
        });
      };
      const move = (distance) => {
        camera.position.set(centre.x, centre.y, bounds.max.z + distance);
        camera.lookAt(centre);
      };
      move(900);
      for (const quality of ['balanced', 'high']) {
        city.settings.quality = quality;
        await frame(false);
        check(medium);
        assert(startup.ready && startup.allReady);
      }
      city.settings.quality = 'ultra';
      await frame(false);
      check(medium);
      assert.equal(requests.length, 0);
      assert.equal(
        startup.allReady,
        plan.kind === 'central-library',
        'library has its own 440m limit',
      );
      move(220);
      await frame();
      assert(startup.ready && !startup.allReady);
      await frame();
      check(owner.ultra);
      assert(startup.allReady);
      move(2400);
      await frame(false);
      check(medium);
      move(220);
      startup.show(scene, [{ x: -600, z: -1200 }]);
      await frame(false);
      check(owner.ultra);
      assert.equal(requests.length, 1);
      startup.dispose();
      owner.update();
      assert.equal(scene.children.length, 0);
      assert(owner.ultra.visible && !owner.medium.visible && owner.detailReady);
      assert.equal(requests.length, 1);
    },
  );
}

await test('live landmark occlusion cannot change the shader of a district already on screen', async (t) => {
  const { StartupStreetLighting } = await import(
    cityModule('startup-street-lighting')
  );
  const { NightStreetLighting } = await import(
    cityModule('night-street-lighting')
  );
  const { TravelOcclusion } = await import(cityModule('travel-occlusion'));
  const { city, startup, scene, frame } = fixture(
    t,
    'canada',
    [984, -2, -467],
    [1486, 85, -128],
    [{ x: 1200, z: 0 }],
  );
  city.clock = { hour: 22 };
  const lighting = new StartupStreetLighting(city);
  t.after(() => lighting.dispose());
  await frame();
  await frame();
  await frame();
  const owner = findLandmark(city, 'canada');
  const originals = new Map();
  owner.ultra.traverseVisible((o) => {
    if (o.isMesh) originals.set(o.geometry, o.material);
  });
  const previews = new Map();
  let membrane = false;
  scene.traverseVisible((o) => {
    if (!o.isMesh || !o.material.isMeshStandardMaterial) return;
    const original = originals.get(o.geometry);
    assert(original);
    assert.notEqual(original, o.material);
    assert.equal(o.material.map, original.map);
    assert(o.material.clippingPlanes[0] instanceof T.Plane);
    const key = original.customProgramCacheKey();
    assert.equal(o.material.customProgramCacheKey(), key);
    if (o.material.userData.canadaMembrane) {
      membrane = true;
      assert.match(key, /canada-ptfe-membrane/);
    }
    if (previews.has(original))
      assert.equal(previews.get(original).copy, o.material);
    previews.set(original, { copy: o.material, key });
  });
  assert(membrane && previews.size > 1);
  const blank = {
    lamps: [],
    allowed: () => false,
    bounds: { minX: 0, minZ: 0, maxX: 30, maxZ: 30 },
    size: 16,
  };
  const live = new NightStreetLighting({ ...blank, park: blank });
  t.after(() => live.dispose());
  lighting.handoff(live);
  city.traffic = { streetLighting: live };
  const cutaway = new TravelOcclusion([city.landmarks]);
  t.after(() => cutaway.dispose());
  let changed = 0,
    released = 0;
  for (const [source, { copy, key }] of previews) {
    if (source.customProgramCacheKey() !== key) changed++;
    source.emissiveIntensity = 0.33;
    copy.addEventListener('dispose', () => released++);
  }
  await frame();
  assert(changed > 0);
  for (const { copy, key } of previews.values()) {
    assert.equal(copy.customProgramCacheKey(), key);
    assert.equal(copy.emissiveIntensity, 0.33);
  }
  const count = live.stats().wrappedMaterials;
  startup.dispose();
  assert.equal(released, previews.size);
  assert.equal(live.stats().wrappedMaterials, count - previews.size);
});

await test('a broad visible facade takes priority over a closer sliver inside the same district', async (t) => {
  const { city, frame, requests } = fixture(
    t,
    'convention',
    [-1, 0, -1],
    [1, 2, 1],
    [{ x: 0, z: 0 }],
    [
      {
        plan: plans.find((p) => p.kind === 'canada'),
        min: [-140, -5, -100],
        max: [140, 90, -50],
      },
    ],
  );
  city.settings.quality = 'balanced';
  await frame();
  assert.deepEqual(
    requests.map((r) => r.id),
    ['canada', 'convention'],
  );
  assert(requests[0].priority < requests[1].priority);
});
