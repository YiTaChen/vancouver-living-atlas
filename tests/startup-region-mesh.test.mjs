import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import * as T from 'three';
import { saveRegions } from '../tools/startup-regions.mjs';
import { saveArchitecture } from '../tools/startup-architecture.mjs';
import { cityModule } from './helpers/city-modules.mjs';
import { cityElevation } from './helpers/city-elevation.mjs';
import { disposeGroup } from './helpers/landmark-test-utils.mjs';

const { RegionMeshes } = await import(cityModule('startup-region-mesh'));
const { readPositions } = await import(cityModule('startup-vertices'));
const { SiwashRockDetail } = await import(cityModule('siwash-rock-detail'));
const { PublicInteriors } = await import(cityModule('interiors'));
const { cityLandmark } = await import(cityModule('landmark-detail'));
const { createWorkerLandmark } = await import(
  cityModule('landmark-worker-factories')
);
const { VIEWS } = await import(cityModule('types'));
const { project } = await import(cityModule('geo'));
const { finishBeaverLakeSurface } = await import(
  cityModule('beaver-lake-wetland')
);

function fixture(t) {
  const city = {
    camera: new T.PerspectiveCamera(),
    scene: new T.Scene(),
    landmarks: new T.Group(),
    terrain: new T.Group(),
    detailedTrees: { trees: [] },
    renderer: { shadowMap: {} },
    uniforms: { night: { value: 0 } },
    settings: { quality: 'high', buildings: true },
  };
  city.scene.add(city.terrain, city.landmarks);
  city.siwashRock = new SiwashRockDetail(city);
  const local = new RegionMeshes(city);
  const folder = mkdtempSync(join(tmpdir(), 'atlas-local-'));
  t.after(() => {
    city.siwashRock.dispose();
    local.dispose();
    rmSync(folder, { recursive: true });
  });
  function bake(details, railway, architecture) {
    const forests = new Map(details.map(({ x, z }) => [x + ',' + z, []]));
    saveRegions(
      folder,
      city,
      [],
      { details, forests },
      readPositions,
      railway,
      architecture,
    );
    return details.map(({ region }) => {
      const bytes = gunzipSync(readFileSync(join(folder, region.file)));
      const start = 4 + bytes.readUInt32LE(0);
      const meta = JSON.parse(bytes.toString('utf8', 4, start));
      const buffer = Uint8Array.from(bytes.subarray(start)).buffer;
      const offset = 24 * meta.localTrees;
      return { meta, buffer, offset, ...local.read(meta, buffer, offset) };
    });
  }
  return { city, local, bake, folder };
}

await test('native roofs and street relief wait for their own body, then follow the active camera without city GIS', async (t) => {
  const { ArchitecturalDetails } = await import(
    cityModule('architecture-details')
  );
  const { createProfile } = await import(cityModule('facade-profile'));
  const { unproject } = await import(cityModule('geo'));
  const { city, local, bake, folder } = fixture(t);
  const districts = [
    { x: 0, z: 0 },
    { x: 600, z: 0 },
    { x: 1200, z: 0 },
  ];
  const buildings = new T.Group();
  city.camera.position.set(284, 22, 10);
  const feature = (id, x, w, height, minHeight = 0) => ({
    properties: { id, height, minHeight },
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [x, 0],
          [x + w, 0],
          [x + w, 20],
          [x, 20],
          [x, 0],
        ].map(([x, z]) => unproject(x, z)),
      ],
    },
  });
  const data = {
    buildings: {
      features: [
        feature('podium', 260, 30, 18),
        feature('podium', 269, 10, 21, 18),
        feature('east', 311, 30, 18),
      ],
    },
    buildingProfiles: new Map(
      ['podium', 'east'].map((key) => [
        key,
        createProfile({
          key,
          heightM: 21,
          footprintAreaM2: 600,
          center: [0, 0],
        }),
      ]),
    ),
    buildingFoundations: new Map([
      ['podium', 10],
      ['east', 11],
    ]),
  };
  const full = new ArchitecturalDetails({ ...city, buildings, data });
  t.after(() => full.dispose());
  const groups = full.cells;
  assert.equal(groups.length, 1, 'one native cell spans two district owners');
  assert(groups[0].parts.some((p) => p.roofExclusions.length));
  const packets = saveArchitecture(folder, groups, districts);
  const [west, east, empty] = bake(districts, undefined, packets);
  assert.equal(empty.meta.architecture, undefined);
  assert(!city.data);
  const scene = new T.Scene();
  local.showLandmarks(scene, districts);
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    requests.push({ url, options });
    return new Response(readFileSync(join(folder, url.split('/').at(-1))));
  });
  const draw = (streets = districts, allow = true, camera = city.camera) =>
    local.update(camera, allow, streets);
  draw([]);
  draw(districts, false);
  city.settings.buildings = false;
  draw();
  city.settings.buildings = true;
  const far = city.camera.clone();
  far.position.set(9000, 10, 10);
  draw(districts, true, far);
  assert.equal(requests.length, 0);
  const snapshot = (root) => {
    const out = [];
    root.traverseVisible((mesh) => {
      if (!mesh.isInstancedMesh) return;
      const tier = mesh.name.includes('/street/') ? 'street' : 'roof';
      for (let i = 0; i < mesh.count; i++)
        out.push(
          [
            tier,
            mesh.material.roughness,
            mesh.castShadow,
            mesh.receiveShadow,
            ...mesh.instanceMatrix.array.slice(16 * i, 16 * i + 16),
            ...mesh.instanceColor.array.slice(3 * i, 3 * i + 3),
          ].join(' '),
        );
    });
    return out.sort((a, b) => a.localeCompare(b));
  };
  async function settle(streets, packet) {
    draw(streets);
    const mark = 'atlas.architecture-loaded.' + packet.meta.architecture.file;
    await t.waitFor(() =>
      assert(performance.getEntriesByName(mark).length > 0),
    );
    for (let i = 0; i < 220; i++) draw(streets);
  }
  const compiles = [];
  let linked = false;
  let target = null;
  city.composer = { readBuffer: {} };
  city.renderPass = {};
  Object.assign(city.renderer, {
    xr: { enabled: false },
    info: { programs: [], render: {} },
    getRenderTarget: () => target,
    setRenderTarget(value) {
      target = value;
    },
    getActiveCubeFace: () => 0,
    getActiveMipmapLevel: () => 0,
    getClearColor: (color) => color,
    getClearAlpha: () => 1,
    setClearColor() {},
    getContext: () => ({
      isContextLost: () => false,
      isProgram: () => true,
      getExtension: () => ({ COMPLETION_STATUS_KHR: 1 }),
      LINK_STATUS: 2,
      getProgramParameter: () => linked,
    }),
    compile(mesh, camera, scene) {
      compiles.push({ mesh, camera, scene, target });
      if (this.shadowMap.enabled) throw Error('preparation failed');
      this.info.programs.push({ program: {} });
    },
  });
  await settle([districts[0]], west);
  assert.equal(
    compiles.length,
    1,
    'shared instancing shader is prepared only once',
  );
  assert(compiles[0].mesh.instanceColor);
  assert.equal(compiles[0].scene, city.scene);
  assert.equal(compiles[0].camera, city.camera);
  assert.equal(compiles[0].target, city.composer.readBuffer);
  assert.equal(
    target,
    null,
    'composer target restored before the asynchronous poll',
  );
  assert.deepEqual(
    snapshot(scene),
    [],
    'new draws cannot block on an unfinished program',
  );
  linked = true;
  await t.waitFor(() => assert(snapshot(scene).length));
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, '/data/startup/' + west.meta.architecture.file);
  assert.equal(requests[0].options.priority, 'low');
  const westOnly = snapshot(scene);
  assert(westOnly.some((row) => row.startsWith('street')));
  assert(westOnly.some((row) => row.startsWith('roof')));
  const rendered = 'atlas.architecture-rendered.' + west.meta.architecture.file;
  const markCount = () => performance.getEntriesByName(rendered).length;
  const mesh = scene.getObjectByProperty('isInstancedMesh', true);
  const submit = (camera, material) =>
    mesh.onAfterRender(
      city.renderer,
      scene,
      camera,
      mesh.geometry,
      material,
      null,
    );
  submit(city.camera, new T.MeshNormalMaterial());
  submit(far, mesh.material);
  assert.equal(markCount(), 0);
  submit(city.camera, mesh.material);
  submit(city.camera, mesh.material);
  assert.equal(markCount(), 1);
  city.renderer.shadowMap.enabled = true;
  delete city.renderPass;
  await settle(districts, east);
  await t.waitFor(() =>
    assert(
      performance.getEntriesByName('atlas.architecture-shader-fallback.relief1')
        .length,
    ),
  );
  assert.equal(compiles[1].target, null, 'direct rendering skips the composer');
  assert.deepEqual(
    snapshot(scene).filter((row) => westOnly.includes(row)),
    westOnly,
    'a failed neighbour preparation preserves the first district',
  );
  for (let i = 0; i < 220; i++) full.update();
  const both = snapshot(scene);
  assert(both.length > westOnly.length);
  assert.deepEqual(
    both,
    snapshot(buildings),
    'matrices, colours and shadow roles match native source',
  );
  city.settings.quality = 'balanced';
  for (let i = 0; i < 220; i++) draw();
  assert.deepEqual(
    snapshot(scene),
    both.filter((row) => row.startsWith('roof')),
  );
  city.settings.quality = 'high';
  for (let i = 0; i < 220; i++) draw();
  assert.deepEqual(snapshot(scene), both);
  local.release(east.terrain, east.models);
  for (let i = 0; i < 220; i++) draw();
  assert.deepEqual(snapshot(scene), westOnly);
  assert.equal(requests.length, 2);
  assert.equal(compiles.length, 2);
  local.release(west.terrain, west.models);
  draw();
  assert.deepEqual(snapshot(scene), []);
  local.release(empty.terrain, empty.models);
  local.dispose();
  assert.equal(scene.children.length, 0);
});

await test('architecture retries while stationary, cancels evictions and bounds the native cache across travel', async (t) => {
  const { StartupArchitecture } = await import(
    cityModule('startup-architecture')
  );
  const { ARCHITECTURE_BUDGET } = await import(
    cityModule('architecture-details')
  );
  const { createProfile } = await import(cityModule('facade-profile'));
  const { city } = fixture(t);
  city.settings.quality = 'ultra';
  const profile = createProfile({
    key: 'block',
    heightM: 18,
    footprintAreaM2: 600,
    center: [0, 0],
  });
  const slots = Array.from({ length: 48 }, (_, i) => {
    const x = i * 600;
    const part = {
      min: [x, 10, 0],
      max: [x + 30, 35, 20],
      file: 'architecture-test-' + i,
      sha: '',
    };
    const shapes = [
      [
        [
          [x, 0],
          [x + 30, 0],
          [x + 30, 20],
          [x, 20],
        ],
      ],
    ];
    return {
      x,
      z: 0,
      part,
      models: new T.Group(),
      meta: {
        x,
        z: 0,
        shapes,
        cells: [
          {
            ...part,
            id: 'test-' + i,
            parts: [
              {
                key: 'block',
                polygon: 0,
                profile,
                height: 18,
                minHeight: 0,
                ground: 10,
                roof: true,
                roofExclusions: [],
              },
            ],
          },
        ],
      },
    };
  });
  let now = 0;
  t.mock.method(performance, 'now', () => now);
  let reads = 0;
  let pending;
  const preview = new StartupArchitecture(
    city,
    () => {},
    async (part, signal) => {
      reads++;
      if (reads === 1) throw Error('offline');
      if (reads === 2) {
        pending = signal;
        await new Promise((resolve) =>
          signal.addEventListener('abort', resolve, { once: true }),
        );
      }
      return slots.find((slot) => slot.part === part);
    },
  );
  t.after(() => preview.dispose());
  const install = (s) => preview.install(s.models, s, s.part);
  const draw = (slots) => preview.update(city.camera, true, slots);
  const tick = () => new Promise((resolve) => setImmediate(resolve));
  install(slots[0]);
  draw(slots);
  await tick();
  draw(slots);
  assert.equal(reads, 1);
  now += 4000;
  draw(slots);
  assert.equal(reads, 2);
  preview.release(slots[0].models);
  assert(pending.aborted);
  await tick();
  assert.equal(
    preview.root.children.length,
    0,
    'a late response cannot attach its old owner',
  );
  let peak = 0;
  for (const [i, slot] of slots.entries()) {
    if (i >= 20) preview.release(slots[i - 20].models);
    install(slot);
    city.camera.position.set(slot.x, 15, 5);
    const drawn = slots.slice(Math.max(0, i - 3), i + 1);
    draw(drawn);
    await tick();
    for (let k = 0; k < 32; k++) draw(drawn);
    const records = preview.root.children[0].children;
    peak = Math.max(peak, records.length);
    assert(records.some((g) => g.visible));
    assert(records.length <= ARCHITECTURE_BUDGET.cachedCells);
  }
  assert.equal(reads, slots.length + 2);
  assert.equal(peak, ARCHITECTURE_BUDGET.cachedCells);
  for (const s of slots) preview.release(s.models);
  assert.equal(preview.root.children[0].children.length, 0);
});

for (const id of ['canada', 'science']) {
  await test(
    id + ' only cuts its native shell above a complete resident interior',
    async (t) => {
      const { city, local, bake } = fixture(t);
      const plans = JSON.parse(
        readFileSync(
          new URL(
            'fixtures/landmark-worker-stage7-plans.json',
            import.meta.url,
          ),
          'utf8',
        ),
      );
      const plan = plans.find((p) => p.kind === id);
      city.data = { landmarkGroundPlans: plans };
      city.elevation = cityElevation;
      city.settings.mode = 'orbit';
      const owner = cityLandmark(city, plan, () =>
        createWorkerLandmark(false, plan),
      );
      const full = new PublicInteriors(city);
      const site = full.sites.find((s) => s.id === id);
      for (const s of full.sites) {
        s.group.removeFromParent();
        s.envelope?.removeFromParent();
      }
      t.after(() => {
        disposeGroup(city.landmarks);
        for (const s of full.sites) {
          disposeGroup(s.group);
          if (s.envelope) disposeGroup(s.envelope);
        }
      });
      city.landmarkDetails = [owner];
      city.landmarkWarmup = { prepare() {} };
      city.landmarkWorker = {
        beginFrame() {},
        admitGroup: () => true,
        request: () => ({
          cancel() {},
          promise: Promise.resolve(createWorkerLandmark(true, plan)),
        }),
      };
      local.setLandmarks([
        {
          plan,
          min: owner.bounds.min.toArray(),
          max: owner.bounds.max.toArray(),
        },
      ]);
      const centre = (n) => 600 * Math.round(n / 600);
      const cell = { x: centre(site.origin.x), z: centre(site.origin.z) };
      const scene = new T.Scene();
      local.showLandmarks(scene, [cell]);
      const { camera } = city;
      function near() {
        camera.position.copy(site.origin).add(new T.Vector3(0, 100, 55));
        camera.lookAt(site.origin);
      }
      near();
      local.update();
      let material;
      owner.medium.traverse((o) => {
        if (o.isMesh) material = o.material;
      });
      assert.equal(
        material.clippingPlanes[0].constant,
        1e7,
        'no cut before the floor arrives',
      );
      city.interiors = { sites: [site] };
      const [{ terrain, models, meta, buffer, offset }] = bake([cell]);
      delete city.interiors;
      city.landmarkDetails = [];
      assert.equal(
        models.children.length,
        0,
        'no second hall in the cell-clipped layer',
      );
      const hall = scene.getObjectByName('Public interior / ' + id);
      const expected = new T.Box3().setFromObject(site.group, true);
      const actual = new T.Box3().setFromObject(hall, true);
      assert(actual.min.distanceTo(expected.min) < 0.015);
      assert(actual.max.distanceTo(expected.max) < 0.015);
      if (id === 'canada') assert(actual.min.z < -300 && actual.max.z > -300);
      const check = () => {
        full.update();
        local.update();
        assert.equal(hall.visible, site.group.visible);
        const model = owner.ultra?.visible ? owner.ultra : owner.medium;
        for (const group of [hall, model])
          group.traverse((o) => {
            if (!o.isMesh) return;
            assert.equal(o.material.side, T.DoubleSide);
            assert(o.material.clipShadows);
            assert.equal(
              o.material.clippingPlanes[0].constant,
              site.plane.constant,
            );
          });
      };
      check();
      assert.equal(
        material.clippingPlanes[0].constant,
        site.origin.y + site.floor + 3.3,
      );
      const ambient = hall.children.find(
        (m) => m.material.isMeshStandardMaterial,
      );
      assert.equal(
        ambient.material.customProgramCacheKey(),
        'interior-coloured-ambient-v1',
      );
      city.settings.quality = 'ultra';
      local.update();
      await new Promise((done) => setImmediate(done));
      check();
      assert(owner.ultra.visible);
      // Crossing the boundary does not remove a resident floor.
      local.showLandmarks(scene, [{ x: cell.x + 600, z: cell.z }]);
      check();
      assert(hall.visible);
      if (id === 'canada') {
        const v = VIEWS.find((v) => v.id === 'waterfront');
        const [x, z] = project(v.coord);
        const target = new T.Vector3(
          x,
          city.elevation(x, z) + v.targetHeight,
          z,
        );
        camera.position
          .setFromSphericalCoords(
            v.distance,
            Math.PI / 2 - v.elevation,
            v.azimuth,
          )
          .add(target);
        camera.lookAt(target);
        check();
        assert(Math.abs(material.clippingPlanes[0].constant - 8.15) < 1e-9);
      }
      near();
      const travel = camera.clone();
      local.update(travel);
      assert.equal(material.clippingPlanes[0].constant, 1e7);
      for (const mode of ['orbit', 'walk'])
        for (const cut of [false, true])
          for (const dy of [0, 10, 11, 90, 239.9, 240, 500])
            for (const dx of [0, 190, 350]) {
              city.settings.mode = mode;
              city.data.interiorCutaway = full.cutawayEnabled = cut;
              camera.position.copy(site.origin).add(new T.Vector3(dx, dy, 0));
              camera.lookAt(site.origin);
              check();
            }
      city.settings.mode = 'orbit';
      city.data.interiorCutaway = full.cutawayEnabled = true;
      city.landmarkDetails = [owner];
      city.interiors = full;
      near();
      full.update();
      local.update();
      assert.equal(hall.children[0].material.clippingPlanes[0], site.plane);
      assert.equal(material.clippingPlanes[0], site.plane);
      local.release(terrain, models);
      assert.equal(hall.parent, null);
      assert.equal(
        site.plane.constant,
        1e7,
        'eviction cannot leave an empty cutaway',
      );
      const broken = structuredClone(meta);
      for (const batch of broken.layers[1]) delete batch.surface.interiorFloor;
      assert.throws(
        () => local.read(broken, buffer, offset),
        /Missing public interior floor/,
      );
      full.update();
      local.update();
      assert.equal(site.plane.constant, 1e7);
      local.dispose();
      full.update();
      assert.equal(site.plane.constant, site.origin.y + site.floor + 3.3);
    },
  );
}

await test('regional surfaces preserve unlit albedo, normals, PBR settings and shared edges', (t) => {
  const { city, local, bake } = fixture(t);
  const material = new T.MeshStandardMaterial({
    color: 0x6d8c56,
    emissive: 0x2266cc,
    emissiveIntensity: 0.23,
    roughness: 0.73,
    metalness: 0.11,
    side: T.DoubleSide,
  });
  material.userData.nightIntensity = 0.86;
  const plane = new T.Mesh(new T.PlaneGeometry(8, 3), material);
  plane.position.set(300, 10, 0);
  plane.rotation.y = Math.PI / 3;
  plane.castShadow = plane.receiveShadow = true;
  city.terrain.add(plane);
  const seed = -1375.48469853;
  city.detailedTrees.trees.push({
    x: 299.9375,
    y: 9.75,
    z: 2,
    h: 16,
    conifer: true,
    seed,
  });
  const [west, east] = bake([
    { x: 0, z: 0 },
    { x: 600, z: 0 },
  ]);
  assert.equal(west.meta.localTrees, 0);
  assert.equal(east.meta.localTrees, 1);
  const view = new DataView(east.buffer);
  assert.equal(view.getFloat32(12, true), -16);
  assert.equal(view.getFloat64(16, true), seed);
  const a = west.terrain.children[0],
    b = east.terrain.children[0];
  assert.ok(a.material.isMeshStandardMaterial);
  assert.equal(a.material, b.material);
  assert.equal(a.material.roughness, material.roughness);
  assert.equal(a.material.metalness, material.metalness);
  assert.equal(a.material.side, T.DoubleSide);
  assert.equal(a.material.emissive.getHex(), material.emissive.getHex());
  assert.equal(a.material.emissiveIntensity, material.emissiveIntensity);
  city.uniforms.night.value = 0.5;
  local.update();
  assert.equal(a.material.emissiveIntensity, 0.43);
  assert.ok(a.castShadow && a.receiveShadow && a.customDepthMaterial);
  const attrs = a.geometry.attributes;
  for (let i = 0; i < attrs.position.count; i++) {
    assert.equal(
      attrs.position.getX(i),
      b.geometry.attributes.position.getX(i) + 600,
    );
    assert.ok(Math.abs(attrs.color.getX(i) - material.color.r) < 1 / 255);
    const expected = new T.Vector3()
      .fromBufferAttribute(
        plane.geometry.attributes.normal,
        plane.geometry.index.getX(i),
      )
      .applyQuaternion(plane.quaternion);
    assert.ok(
      expected.distanceTo(
        new T.Vector3().fromBufferAttribute(attrs.normal, i),
      ) < 0.01,
    );
  }
  assert.throws(() => local.read(west.meta, west.buffer.slice(0, -1), 0));
  assert.throws(() => local.read({ ...west.meta, version: 1 }, west.buffer, 0));
  local.release(west.terrain, west.models);
  local.release(east.terrain, east.models);
});

await test('regional Siwash Rock follows the actual camera and active quality with no baked duplicate', (t) => {
  const { city, local, bake } = fixture(t);
  const world = city.siwashRock.holder.position;
  city.camera.position.copy(world).add(new T.Vector3(40, 10, 0));
  const x = 600 * Math.round(world.x / 600),
    z = 600 * Math.round(world.z / 600);
  const [{ terrain, models }] = bake([{ x, z }]);
  const group = new T.Group();
  group.position.set(x, 0, z);
  group.add(terrain, models);
  const rock = models.getObjectByName('Siwash Rock');
  assert.equal(models.children.length, 1);
  assert.ok(rock.getWorldPosition(new T.Vector3()).equals(world));
  const active = () => rock.children.find((l) => l.visible).children[0];
  assert.equal(active().name, 'Siwash Rock high opaque surface');
  assert.equal(active().material.roughness, 0.96);
  assert.ok(active().castShadow && active().receiveShadow);
  city.settings = { ...city.settings, quality: 'balanced' };
  local.update();
  assert.equal(active().name, 'Siwash Rock medium opaque surface');
  local.update(new T.PerspectiveCamera());
  assert.equal(active().name, 'Siwash Rock low opaque surface');
  local.release(terrain, models);
  assert.equal(rock.children.length, 0);
});

await test('wetland UVs and procedural map agree on both sides of a region edge', (t) => {
  const { city, local, bake } = fixture(t);
  const lake = new T.Mesh(
    new T.PlaneGeometry(12, 12).rotateX(-Math.PI / 2).translate(300, 0, 0),
    new T.MeshStandardMaterial(),
  );
  finishBeaverLakeSurface(lake, {
    polygon: [
      [
        [294, -6],
        [306, 6],
      ],
    ],
  });
  city.terrain.add(lake);
  const [a, b] = bake([
    { x: 0, z: 0 },
    { x: 600, z: 0 },
  ]);
  const west = a.terrain.children[0],
    east = b.terrain.children[0];
  assert.deepEqual(
    west.geometry.attributes.uv.array,
    east.geometry.attributes.uv.array,
  );
  assert.equal(west.material.map, east.material.map);
  assert.deepEqual(west.material.map.image.data, lake.material.map.image.data);
  local.release(a.terrain, a.models);
  local.release(b.terrain, b.models);
});

await test('rail districts include track, piers and sleepers with an independent train switch, without carriages or smoke', async (t) => {
  const { createRailway } = await import(cityModule('railway'));
  const { city, local, bake } = fixture(t);
  city.elevation = cityElevation;
  city.data = {
    railways: JSON.parse(readFileSync('public/data/railways.json', 'utf8')),
  };
  city.settings.trains = true;
  city.settings.buildings = false;
  const railway = createRailway(city);
  t.after(() => disposeGroup(railway.group));
  const cells = ['skytrain', 'railway'].map((id) => {
    const [x, z] = project(VIEWS.find((v) => v.id === id).coord);
    return { x: 600 * Math.round(x / 600), z: 600 * Math.round(z / 600) };
  });
  const data = bake(cells, railway);
  for (const [index, { terrain, models, meta }] of data.entries()) {
    assert(meta.layers[0].every((row) => row.surface.track));
    assert.equal(models.children.length, 0);
    const parts = terrain.children;
    assert(
      parts.some((m) => m.material.metalness === 0.65),
      'steel rails',
    );
    assert(
      parts.some((m) => m.material.roughness === 1),
      'sleepers',
    );
    assert(
      parts.some(
        (m) => m.material.roughness === 0.85 && m.material.metalness === 0,
      ),
      'track bed',
    );
    if (index === 0)
      assert(
        parts.some((m) => m.castShadow),
        'elevated track',
      );
    for (const enabled of [true, false, true]) {
      city.settings.trains = enabled;
      local.update();
      assert(parts.every((m) => m.material.visible === enabled));
    }
    local.release(terrain, models);
  }
  // The two moving systems can change arbitrarily without altering any packet.
  railway.smoke.mesh.position.set(cells[0].x, 8, cells[0].z);
  for (const train of railway.trains)
    for (const car of train.cars)
      car.group.position.set(cells[0].x, 6, cells[0].z);
  const second = bake(cells, railway);
  second.forEach(({ buffer, terrain, models }, i) => {
    assert.deepEqual(new Uint8Array(buffer), new Uint8Array(data[i].buffer));
    local.release(terrain, models);
  });
});
