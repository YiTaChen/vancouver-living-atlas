import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';
import { cityModule } from './helpers/city-modules.mjs';

const { makeShopfronts } = await import(cityModule('festival-shops'));
const { indexStreets } = await import(cityModule('festival-districts'));
const { facadeTemplates } = await import(cityModule('facade-profile'));
const { unproject } = await import(cityModule('geo'));

function body(key, x, z, base = 0, top = 14) {
  const minX = x - 8,
    maxX = x + 8,
    minZ = z - 20,
    maxZ = z;
  return {
    key,
    polygon: [
      [
        [minX, minZ],
        [maxX, minZ],
        [maxX, maxZ],
        [minX, maxZ],
      ],
    ],
    bounds: { minX, maxX, minZ, maxZ },
    minY: base,
    maxY: top,
    start: 0,
  };
}
function fixture(parts, x = 1510, z = 136, angle = 0, name = 'WATER ST') {
  const dx = Math.cos(angle),
    dz = Math.sin(angle);
  const road = [-300, 300].map((d) =>
    unproject(x - 12 * dz + dx * d, z + 12 * dx + dz * d),
  );
  indexStreets([
    {
      properties: { name, width: 9, class: 'arterial' },
      geometry: { type: 'LineString', coordinates: road },
    },
  ]);
  const e = {
    settings: { buildings: true, quality: 'high' },
    snowCover: { night: { value: 0 } },
    renderer: { domElement: { height: 900 } },
    elevation: () => 0.4,
    uniforms: { skyTrainReplacement: { value: new T.Vector4(-1, 0, 0, 0) } },
    data: {
      rocketBuildingParts: parts,
      buildingFoundations: new Map(parts.map((p) => [p.key, p.minY])),
      buildingProfiles: new Map(
        parts.map((p) => [p.key, { ...facadeTemplates[1], seed: 153 }]),
      ),
    },
  };
  const shop = makeShopfronts(e);
  const camera = new T.PerspectiveCamera();
  camera.position.set(x, 2, z + 13);
  const step = (count = 1) => {
    for (let i = 0; i < count; i++) shop.update(camera);
  };
  const models = () =>
    shop.group.children.filter((o) => o.isInstancedMesh && o.count);
  const placements = (...names) => {
    const poses = [];
    for (const m of models())
      if (names.includes(m.name.split(' ').at(-1))) {
        for (let i = 0; i < m.count; i++) {
          const a = new T.Matrix4();
          m.getMatrixAt(i, a);
          poses.push(a);
        }
      }
    return poses;
  };
  return { e, shop, camera, step, models, placements };
}

void test('shop ornaments stay on the street wall and clear a measured entrance', () => {
  const p = body('a', 1510, 136);
  const { e, shop, step, placements } = fixture([p]);
  e.data.streetFrontageApproaches = [{ x: 1510, z: 136, yaw: 0 }];
  step(30);
  assert.equal(shop.group.userData.sheltered, true);
  assert.ok(shop.group.visible);
  assert.equal(placements('pillar').length, 2);
  const hardware = placements('icicles', 'festoon');
  assert.equal(hardware.length, 5);
  for (const m of hardware) {
    const v = m.elements;
    assert.ok(v[12] > 1502 && v[12] < 1518);
    assert.ok(v[14] > 136 && v[14] < 136.5);
    assert.ok(v[13] > 3.5 && v[13] < 5);
    assert.ok(v[10] > 0.999);
  }
  const art = placements('fir', 'village');
  assert.equal(art.length, 1);
  assert.equal(shop.selected.length, 1);
  const front = shop.selected[0];
  assert.notEqual(front.windowOffset, null);
  assert.ok(
    Math.abs(art[0].elements[12] - front.x - front.windowOffset * front.nz) <
      0.001,
  );
  assert.ok(
    Math.abs(art[0].elements[14] - front.z + front.windowOffset * front.nx) <
      0.001,
  );
  assert.ok(Math.abs(art[0].elements[12] - 1510) > 2.8);
  assert.ok(art[0].elements[13] > 1 && art[0].elements[13] < 2.5);
  assert.equal(placements('wreath').length, 1);
  shop.dispose();
});

void test('a late station doorway clears the window and its shoppers without a camera move', () => {
  const { e, shop, step, models } = fixture([body('station-mouth', 1510, 136)]);
  step(30);
  assert.equal(shop.selected.length, 1);
  const face = shop.selected[0];
  // The end of the bay overlaps even though its midpoint is well off the door.
  const x = face.x + face.pitch * face.count * 0.5;
  const owner = {
    geometryData: {},
    terrainOpenings: () => [],
    streetEntrances: () => [{ threshold: [x, 0.5, 138] }],
  };
  e.skyTrainTravel = { stations: { ownerCount: 1, owners: [owner] } };
  step();
  assert.equal(shop.selected.length, 0);
  assert.equal(models().length, 0);
  assert.equal(shop.group.visible, false);
  e.skyTrainTravel.stations = { ownerCount: 0, owners: [] };
  step();
  assert.equal(shop.selected.length, 1);
  shop.dispose();
});

void test('rotated station passages clear the window at eye height but retain shops above a tunnel', () => {
  for (const [y, visible] of [
    [0, false],
    [-9, true],
  ]) {
    const { e, shop, step } = fixture([body('passage', 1510, 136)]);
    const owner = {
      geometryData: {},
      streetEntrances: () => [],
      terrainOpenings: () => [
        {
          polygon: [
            [1505, y, 131],
            [1515, y, 141],
            [1517, y, 139],
            [1507, y, 129],
          ],
          minY: y - 0.1,
          maxY: y + 3.3,
        },
      ],
    };
    e.skyTrainTravel = { stations: { ownerCount: 1, owners: [owner] } };
    step(30);
    assert.equal(shop.group.visible, visible);
    shop.dispose();
  }
});

void test('a removed frontage stops carrying its decorations until the wall returns', () => {
  const p = body('damaged', 1510, 136);
  const { shop, step, e } = fixture([p]);
  const positions = new T.BufferAttribute(new Float32Array(24 * 3), 3);
  // The front wall starts at the third measured edge, six vertices each.
  positions.setXYZ(12, 1518, 0, 136);
  const geometry = new T.BufferGeometry().setAttribute('position', positions);
  e.data.rocketBuildingMesh = { geometry };
  step(20);
  assert.ok(shop.group.visible);
  positions.setY(12, -30);
  positions.needsUpdate = true;
  step();
  assert.equal(shop.group.visible, false);
  positions.setY(12, 0);
  positions.needsUpdate = true;
  step();
  assert.equal(shop.group.visible, true);
  shop.dispose();
  geometry.dispose();
});

void test('retail trim follows high pavement on a shared foundation and an angled market plaza', () => {
  for (const [x, z, grade, angle, name] of [
    [-86, -159.5, 3.35, 0, 'ROBSON ST'],
    [-544, 1540, 2.06, 0.876, 'JOHNSTON ST'],
  ]) {
    const { e, shop, step, placements } = fixture(
      [body('store', x, z, 0, 7.22)],
      x,
      z,
      angle,
      name,
    );
    e.navigation = {
      groundSurface: { sample: (px) => grade + 0.025 * (px - x) },
    };
    step(30);
    const ornaments = placements('icicles', 'festoon');
    assert.ok(ornaments.length > 0);
    for (const m of ornaments)
      assert.ok(m.elements[13] > grade + 2.6 && m.elements[13] < 7.22);
    const art = placements('fir', 'village');
    assert.ok(art.length > 0);
    for (const m of art)
      assert.ok(m.elements[13] > grade + 1 && m.elements[13] < grade + 2.3);
    shop.dispose();
  }
});

void test('party walls, water, housing, elevated podium parts and hidden station shells remain clear', () => {
  for (const reason of ['party', 'water', 'home', 'podium', 'station']) {
    const parts = [body('a', 1510, 136)];
    if (reason === 'party') {
      const other = body('b', 1510, 157);
      other.bounds.minZ = 136;
      other.polygon[0][0][1] = other.polygon[0][1][1] = 136;
      parts.push(other);
    }
    const { e, shop, step } = fixture(parts);
    if (reason === 'water') e.waterWorld = { solidAt: () => true };
    if (reason === 'home') e.data.buildingProfiles.set('a', facadeTemplates[5]);
    if (reason === 'podium') e.data.buildingFoundations.set('a', -3.5);
    if (reason === 'station')
      e.uniforms.skyTrainReplacement.value.set(153, 1510, 136, 110);
    step(30);
    assert.equal(shop.group.visible, false, reason);
    if (reason === 'station') {
      e.uniforms.skyTrainReplacement.value.set(-1, 0, 0, 0);
      step();
      assert.ok(shop.group.visible);
    }
    shop.dispose();
  }
});

void test('steady views reuse all buffers and travelling respects draw and instance caps', () => {
  const parts = Array.from({ length: 36 }, (_, i) =>
    body('b' + i, 1510 + (i - 18) * 16.2, 136),
  );
  const { e, shop, camera, step, models } = fixture(parts);
  assert.equal(shop.group.children.length, 0);
  step(40);
  assert.ok(shop.group.visible);
  assert.ok(shop.group.children.length <= 9);
  const versions = models().map((m) => m.instanceMatrix.version);
  e.snowCover.night.value = 1;
  step(50);
  assert.deepEqual(
    models().map((m) => m.instanceMatrix.version),
    versions,
  );
  for (const quality of ['high', 'balanced']) {
    e.settings.quality = quality;
    for (let x = 1350; x <= 1680; x += 24) {
      camera.position.x = x;
      step(4);
      for (const m of models()) {
        assert.ok(m.count <= m.instanceMatrix.count);
        assert.ok(m.geometry.getAttribute('position').count > 0);
      }
      const halo = shop.group.children.find((o) => o.isPoints);
      assert.ok(
        halo.geometry.drawRange.count <=
          halo.geometry.getAttribute('position').count,
      );
    }
  }
  e.settings.buildings = false;
  step();
  assert.equal(shop.group.visible, false);
  e.settings.buildings = true;
  step();
  assert.equal(shop.group.visible, true);
  camera.position.y = 250;
  step();
  assert.equal(shop.group.visible, false);
  const pending = new Set();
  for (const o of shop.group.children) {
    for (const r of [
      o.geometry,
      o.material,
      ...(o.isInstancedMesh ? [o] : []),
    ]) {
      pending.add(r);
      r.addEventListener('dispose', () => pending.delete(r));
    }
  }
  shop.dispose();
  assert.equal(pending.size, 0);
  assert.equal(shop.group.children.length, 0);
});
