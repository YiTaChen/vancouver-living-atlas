import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { cityModule } from './helpers/city-modules.mjs';
const { NeighbourhoodDetails, NEIGHBOURHOOD_FRONTS, CURB_SLOTS } = await import(
  cityModule('neighbourhood-details')
);
const { project, rings, inPolygon } = await import(cityModule('geo'));
const { cityRoadGraph } = await import(cityModule('street-layout'));
const { streetCar } = await import(cityModule('street-fleet'));
const { BEAVER_LAKE_ARRIVAL } = await import(cityModule('beaver-lake-wetland'));
const { TRADES, frontageGeometry } = await import(
  cityModule('assets/neighbourhood')
);
const data = (name) =>
  JSON.parse(readFileSync(new URL('../public/data/' + name, import.meta.url)));
const gap = ([x, z], [a, b], [c, d]) => {
  const dx = c - a,
    dz = d - b,
    u = Math.min(
      1,
      Math.max(0, ((x - a) * dx + (z - b) * dz) / (dx ** 2 + dz ** 2 || 1)),
    );
  return Math.hypot(x - a - u * dx, z - b - u * dz);
};
function setup() {
  const city = {
    scene: new THREE.Scene(),
    camera: new THREE.PerspectiveCamera(),
    uniforms: { time: { value: 0 }, night: { value: 0 } },
    settings: {
      traffic: true,
      terrain: true,
      buildings: true,
      quality: 'high',
    },
    interactions: {
      registerProvider(name, next) {
        city.actions = next;
        return () => {
          city.actions = null;
        };
      },
    },
    navigation: {
      position: new THREE.Vector3(),
      mode: 'walk',
      surface: 'ground',
      groundHeight: () => 1.18,
    },
    elevation: () => 0,
    data: {},
    waterWorld: { at: () => ({ kind: 'lake', level: 1.45 }) },
  };
  const district = new NeighbourhoodDetails(city);
  const move = (x, z, y = 1.18) => {
    city.camera.position.set(x, y + 1.68, z);
    city.navigation.position.set(x, y, z);
    for (let i = 0; i < 18; i++) district.update();
  };
  const visible = () => {
    const meshes = [];
    district.root.traverseVisible((node) => {
      if (node.isMesh) meshes.push(node);
    });
    return meshes;
  };
  return { city, district, move, visible };
}

test('every district shop has a real exterior wall and a clear approach on its outward normal', () => {
  const blocks = data('buildings.geojson')
    .features.filter((f) => !f.properties.minHeight)
    .flatMap((f) =>
      rings(f).map((r) => ({
        id: String(
          f.properties.structureId ??
            f.properties.buildingId ??
            f.properties.id,
        ),
        polygon: r.map((row) => row.map(project)),
      })),
    );
  const { district } = setup();
  assert.equal(NEIGHBOURHOOD_FRONTS.length, 28);
  for (const [id, x, z, yaw] of NEIGHBOURHOOD_FRONTS) {
    const along = (width, depth) => [
      x + Math.cos(yaw) * width + Math.sin(yaw) * depth,
      z - Math.sin(yaw) * width + Math.cos(yaw) * depth,
    ];
    const source = blocks.find(
      (b) => b.id === id && inPolygon(along(0, -0.125), b.polygon),
    );
    assert(source, 'missing backing wall ' + id);
    assert(
      source.polygon[0].some(
        (p, i, row) => i > 0 && gap([x, z], row[i - 1], p) < 0.002,
      ),
    );
    for (const w of [-2, 0, 2])
      for (const q of [0.4, 2.1, 3.25]) {
        const probe = along(w, q);
        assert(
          !blocks.some((b) => inPolygon(probe, b.polygon)),
          id + ' overlaps a building',
        );
      }
    assert(
      !district.blocked(...along(1.44, 1.96), 0.3),
      'door approach is walkable',
    );
  }
  district.dispose();
});

test('parking is clear of moving lanes, junctions, transit polylines and the centreline', () => {
  const roads = cityRoadGraph(data('roads.geojson'), data('trees.json').trees);
  const buses = data('transit/bus-world-routes.json').routes;
  const { district, move, visible } = setup();
  for (const [edge, x, z, yaw, id] of CURB_SLOTS) {
    const road = roads.edges[edge],
      a = roads.nodes[road.a].point,
      b = roads.nodes[road.b].point;
    const spec = streetCar(id);
    assert(Math.abs(gap([x, z], a, b) - 7.65) < 0.01);
    assert(Math.abs(Math.atan2(b[0] - a[0], b[1] - a[1]) - yaw) < 0.0001);
    assert(7.65 + spec.width / 2 < road.width / 2);
    assert(
      Math.min(Math.hypot(a[0] - x, a[1] - z), Math.hypot(b[0] - x, b[1] - z)) >
        30,
    );
    for (const route of buses)
      for (let i = 1; i < route.points.length; i++)
        assert(gap([x, z], route.points[i - 1], route.points[i]) > 5);
    for (const offset of [0, 2.35, -2.35]) {
      assert(
        !district.blocked(
          (a[0] + b[0]) / 2 + Math.cos(yaw) * offset,
          (a[1] + b[1]) / 2 - Math.sin(yaw) * offset,
          1.15,
        ),
      );
    }
    assert(district.blocked(x, z, 0.3));
    move(x, z);
    assert(visible().some((m) => m.name === 'Curbside ' + spec.name));
  }
  district.dispose();
});

test('five area types stream by distance, with bounded detail, walk-up inspection and cleanup', () => {
  const { city, district, move, visible } = setup();
  move(0, 0, 770);
  assert.equal(visible().length, 0);
  const seen = new Set();
  for (const [, x, z, yaw, trade] of NEIGHBOURHOOD_FRONTS) {
    const position = (u, v) => [
      x + Math.cos(yaw) * u + Math.sin(yaw) * v,
      z - Math.sin(yaw) * u + Math.cos(yaw) * v,
    ];
    move(...position(1.44, 2.1));
    const meshes = visible();
    assert(meshes.some((m) => m.name === trade + ' close'));
    assert(meshes.length <= 24);
    const [inspect] = city.actions();
    assert.equal(inspect.action, 'inspect');
    assert(inspect.execute());
    assert(visible().some((m) => m.name === 'Inspect display'));
    move(...position(0, 12));
    assert(!visible().some((m) => m.name === 'Inspect display'));
    assert(!inspect.execute());
    assert(visible().some((m) => m.name === trade + ' display'));
    seen.add(trade);
  }
  assert.equal(seen.size, Object.keys(TRADES).length);
  const [, , z] = NEIGHBOURHOOD_FRONTS[0];
  move(1459.2, z, 57);
  assert(visible().some((m) => m.name.endsWith(' street')));
  assert(!visible().some((m) => m.name.endsWith(' display')));
  city.settings.buildings = city.settings.traffic = false;
  district.update();
  assert.equal(visible().length, 0);
  const saved = new Set(district.geometry.values());
  let disposals = 0;
  for (const g of saved) g.addEventListener('dispose', () => disposals++);
  district.dispose();
  district.dispose();
  assert.equal(disposals, saved.size);
  assert.equal(city.scene.children.length, 0);
  assert.equal(city.actions, null);
});

test('mallard flock remains on the mapped wetland and follows its true water level', () => {
  const { city, district, move, visible } = setup();
  const lake = data('context.geojson').features.find(
    (f) => f.properties.name === 'Beaver Lake',
  );
  const water = rings(lake)[0].map((r) => r.map(project));
  move(...project(BEAVER_LAKE_ARRIVAL));
  const ducks = visible();
  assert.equal(ducks.length, 3);
  for (let t = 0; t < 48; t += 0.25) {
    city.uniforms.time.value = t;
    district.update();
    for (const duck of ducks) {
      assert(inPolygon([duck.position.x, duck.position.z], water));
      assert.equal(duck.position.y, 1.47);
    }
  }
  move(0, 0, 300);
  assert.equal(visible().length, 0);
  district.dispose();
});

test('display meshes are single-batch finite indexed geometry with independent night glow', () => {
  for (const trade in TRADES) {
    for (const range of ['street', 'display', 'close']) {
      const geo = frontageGeometry(trade, range);
      assert(geo.index.count > 0 && geo.index.count / 3 <= 2100);
      for (const attribute of Object.values(geo.attributes))
        assert(attribute.array.every(Number.isFinite));
      assert(geo.attributes.localLamp.array.some((n) => n > 0));
      geo.dispose();
    }
  }
});
