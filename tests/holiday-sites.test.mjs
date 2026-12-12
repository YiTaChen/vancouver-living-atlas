import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Scene } from 'three';
import { cityModule } from './helpers/city-modules.mjs';

const { HolidayKit } = await import(cityModule('holiday-kit'));
const { plazaFir } = await import(cityModule('holiday-fir'));
const { marketVillage, marketObstacles } = await import(
  cityModule('holiday-market')
);
const { streetScenes } = await import(cityModule('holiday-streets'));

function assemble(site) {
  const kit = new HolidayKit();
  site.build(kit);
  return kit.finish(site);
}

const gallery = {
  id: 'gallery',
  x: 562,
  y: 23,
  z: 301,
  yaw: 0.72,
  range: 400,
  build: plazaFir,
};
const market = {
  id: 'market',
  x: 422,
  y: 6,
  z: -704,
  yaw: -0.58,
  range: 370,
  build: marketVillage,
};

for (const { site, width, depth, height } of [
  { site: gallery, width: 4.3, depth: 4.3, height: 19 },
  { site: market, width: 12.5, depth: 8.5, height: 10 },
]) {
  await test(
    site.id +
      ' batches solids and bulbs without rewriting the geometry at dusk',
    () => {
      const scene = new Scene();
      const display = assemble(site);
      const { root } = display;
      scene.add(root);
      assert.deepEqual(root.position.toArray(), [site.x, site.y, site.z]);
      assert.equal(root.rotation.y, site.yaw);
      assert.equal(root.children.length, 2);
      const mesh = root.children.find((o) => o.isMesh);
      const lamps = root.children.find((o) => o.isPoints);
      assert.ok(mesh && lamps);
      const buffers = [];
      const released = new Set();
      for (const obj of [mesh, lamps]) {
        assert.equal(obj.userData.appearanceOnly, true);
        assert.equal(obj.userData.cameraCollision, false);
        assert.equal(obj.userData.travelOcclusion, false);
        assert.ok(!Array.isArray(obj.material));
        for (const resource of [obj.geometry, obj.material])
          resource.addEventListener('dispose', () => released.add(resource));
        const g = obj.geometry,
          count = g.getAttribute('position').count;
        for (const [name, attr] of Object.entries(g.attributes)) {
          assert.equal(attr.count, count);
          assert.ok(attr.array.every(Number.isFinite), name);
          buffers.push({ g, name, array: attr.array, version: attr.version });
        }
        g.computeBoundingBox();
        const { min, max } = g.boundingBox;
        assert.ok(min.x >= -width && max.x <= width);
        assert.ok(min.z >= -depth && max.z <= depth);
        assert.ok(
          min.y >= -0.5 &&
            min.y < 1 &&
            max.y >= height - 1 &&
            max.y <= height + 1,
        );
      }
      assert.ok(mesh.geometry.getAttribute('position').count <= 45000 * 3);
      const bulb = lamps.geometry.getAttribute('bulb');
      assert.ok(bulb.count >= 1000 && bulb.count <= 4000);
      for (let i = 0; i < bulb.count; i++) {
        assert.ok(bulb.getX(i) > 0);
        assert.ok(bulb.getY(i) >= 0 && bulb.getY(i) <= 1);
      }
      for (const [seconds, night] of [
        [1, 0.25],
        [2, 1],
      ]) {
        display.update(seconds, night);
        const uniforms = lamps.material.uniforms;
        assert.equal(uniforms.seconds.value, seconds);
        assert.equal(uniforms.night.value, night);
        for (const { g, name, array, version } of buffers) {
          assert.equal(g.getAttribute(name).array, array);
          assert.equal(g.getAttribute(name).version, version);
        }
      }
      display.dispose();
      assert.equal(root.parent, null);
      assert.equal(released.size, 4);
    },
  );
}

await test('market footprints match the bases and leave a central pedestrian route from the street', () => {
  const display = assemble(market);
  const verts = display.root.children
    .find((o) => o.isMesh)
    .geometry.getAttribute('position');
  assert.ok(marketObstacles.length >= 9);
  for (const [x, z, w, d, yaw] of marketObstacles) {
    assert.ok([x, z, w, d, yaw].every(Number.isFinite) && w > 0 && d > 0);
    const c = Math.cos(yaw),
      s = Math.sin(yaw);
    const halfX = (Math.abs(c) * w + Math.abs(s) * d) / 2;
    const halfZ = (Math.abs(c) * d + Math.abs(s) * w) / 2;
    assert.ok(z + halfZ < 0 || Math.abs(x) - halfX >= 1, '2 m arrival aisle');
    let grounded = false;
    for (let i = 0; i < verts.count && !grounded; i++) {
      if (verts.getY(i) > 0.15) continue;
      const dx = verts.getX(i) - x,
        dz = verts.getZ(i) - z;
      grounded =
        Math.abs(dx * c - dz * s) <= w / 2 + 0.1 &&
        Math.abs(dx * s + dz * c) <= d / 2 + 0.1;
    }
    assert.ok(grounded, 'orphan obstacle at ' + x + ', ' + z);
  }
  display.dispose();
});

await test('Robson uses surviving poles and omits spans without a live opposite tree or sufficient clearance', () => {
  const x = 233.5,
    z = 145.5,
    yaw = Math.atan2(757, 749);
  const city = {
    data: {
      streetLampPoints: [
        [x, z, yaw],
        [x, z, yaw + Math.PI],
      ],
      roadRelief: () => 0,
    },
    elevation: () => 0,
    settings: { trees: true },
    detailedTrees: {
      trees: [
        { x: x - 14 * Math.cos(yaw), y: 0, z: z + 14 * Math.sin(yaw), h: 12 },
      ],
    },
    vehicleImpacts: { isBroken: () => false },
  };
  const sites = streetScenes(city);
  assert.equal(sites.length, 1);
  function lights() {
    const display = assemble(sites[0]);
    const lamps = display.root.children.find((o) => o.isPoints);
    const count = lamps?.geometry.getAttribute('position').count ?? 0;
    display.dispose();
    return count;
  }
  const total = lights();
  city.settings.trees = false;
  const pole = lights();
  assert.ok(pole > 0 && total > pole);
  city.settings.trees = true;
  city.vehicleImpacts.isBroken = (id) => id === 'tree:0';
  assert.equal(lights(), pole);
  city.vehicleImpacts.isBroken = () => false;
  city.data.roadRelief = () => 2;
  assert.equal(lights(), pole);
  city.vehicleImpacts.isBroken = (id) => id === 'lamp:0';
  assert.equal(lights(), 0);
});

const { HolidayPlaces, holidayBlocked, holidayVisitors, visitHoliday } =
  await import(cityModule('holiday-places'));
const { winterText } = await import(cityModule('../i18n/winter'));

function fixture() {
  return {
    camera: { position: { x: 578, y: 41, z: 310 }, aspect: 1.6 },
    elevation: () => 30,
    settings: { mode: 'orbit', buildings: true, trees: true },
    scene: new Scene(),
    uniforms: { night: { value: 1 } },
    data: { nightMaterials: [] },
  };
}

await test('the plazas remain open for visitors, with space reserved for the tree, stalls and windmill', () => {
  assert.ok(holidayBlocked(578, 313, 0));
  assert.ok(!holidayBlocked(578 + 4.1, 313, 0.3));
  const local = (x, z) => [
    719 + Math.cos(-0.39) * x + Math.sin(-0.39) * z,
    -381 - Math.sin(-0.39) * x + Math.cos(-0.39) * z,
  ];
  for (const [x, z] of marketObstacles)
    assert.ok(holidayBlocked(...local(x, z), 0));
  for (let z = 0; z < 12; z += 0.2)
    for (const x of [-1, 0, 1])
      assert.equal(holidayBlocked(...local(x, z), 0.35), false);
});
await test('holiday stops only move orbit cameras and are named for each supported language', () => {
  const city = fixture();
  const flights = [];
  city.fly = (v) => flights.push(v);
  for (const id of ['gallery', 'market', 'hope', 'sails', 'robson']) {
    city.settings.mode = 'walk';
    assert.equal(visitHoliday(city, id), false);
    city.settings.mode = 'orbit';
    assert.equal(visitHoliday(city, id), true);
    assert.ok(flights.at(-1).coord.every(Number.isFinite));
    for (const lang of [
      'en',
      'zh-Hant',
      'zh-Hans',
      'fr',
      'es',
      'de',
      'ja',
      'ko',
      'uk',
      'ru',
    ])
      assert.ok(winterText(lang).stops[id]);
  }
  assert.equal(flights.length, 5);
});
await test('one site per frame, bounded lifetimes and the sail wash follow layer toggles and late landmark LODs', () => {
  const city = fixture();
  const places = new HolidayPlaces(city);
  const membrane = () => ({
    material: { userData: { holidayWash: { value: 0 } } },
  });
  const a = membrane(),
    b = membrane();
  city.data.nightMaterials.push(a);
  places.update(true, 0);
  assert.deepEqual(
    city.scene.children.map((it) => it.name),
    ['Holiday · gallery'],
  );
  assert.equal(a.material.userData.holidayWash.value, 1);
  city.data.nightMaterials.push(b);
  city.camera.position = { x: -11, y: 42, z: 546 };
  places.update(true, 16);
  assert.equal(b.material.userData.holidayWash.value, 1);
  assert.equal(city.scene.children.length, 1);
  places.update(true, 32);
  places.update(true, 48);
  assert.equal(city.scene.children.length, 3);
  city.uniforms.night.value = 0;
  places.update(true, 64);
  assert.equal(b.material.userData.holidayWash.value, 0);
  city.uniforms.night.value = 1;
  places.update(false, 80);
  assert.equal(city.scene.children.length, 0);
  assert.equal(a.material.userData.holidayWash.value, 0);
  places.update(true, 96);
  assert.equal(city.scene.children.length, 1);
  places.dispose();
  assert.equal(city.scene.children.length, 0);
  assert.equal(b.material.userData.holidayWash.value, 0);
});

await test('visitors leave room for the street population and avoid the tree, exhibits and each other', () => {
  const city = fixture();
  for (const [x, z] of [
    [578, 313],
    [719, -381],
  ]) {
    city.camera.position = { x, y: 30, z: z + 30 };
    const poses = [{ actorId: 'resident', position: [x, 0, z] }];
    holidayVisitors(city, poses, 5, 2);
    assert.equal(poses[0].actorId, 'resident');
    assert.equal(poses.length, 5);
    const all = [];
    holidayVisitors(city, all, 24, 1);
    assert.ok(all.length >= 7);
    for (const pose of all) {
      const [xx, , zz] = pose.position;
      assert.ok(!holidayBlocked(xx, zz, 0.32), pose.actorId);
      assert.ok(pose.position.every(Number.isFinite));
    }
    holidayVisitors(city, poses, 5, 3);
    assert.equal(poses.length, 5);
  }
  city.camera.position = { x: 0, y: 100, z: 0 };
  const far = [];
  holidayVisitors(city, far, 12, 0);
  assert.equal(far.length, 0);
});
