import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';
import { cityModule } from './helpers/city-modules.mjs';

const { SnowCover } = await import(cityModule('snow-cover'));
const { Snowfall } = await import(cityModule('snowfall'));
const { DistrictRenderer } = await import(
  cityModule('startup-district-render')
);
const { adoptDistrictLights } = await import(
  cityModule('startup-street-lighting')
);
const { NightStreetLighting } = await import(
  cityModule('night-street-lighting')
);
const { LandmarkDetail } = await import(cityModule('landmark-detail'));

function compile(material) {
  const { vertexShader, fragmentShader } = material.isMeshBasicMaterial
    ? T.ShaderLib.basic
    : T.ShaderLib.standard;
  const shader = { vertexShader, fragmentShader, uniforms: {} };
  material.onBeforeCompile(shader);
  return shader;
}

void test('night handoff keeps a single snow and lighting program on early streets and landmarks', (t) => {
  t.mock.method(T.TextureLoader.prototype, 'load', () => new T.Texture());
  const city = {
    clock: { hour: 22 },
    uniforms: { night: { value: 1 } },
    roadMaterials: new Map(),
    extraTextures: new Set(),
    snowCover: new SnowCover(),
  };
  const blank = {
    lamps: [],
    allowed: () => false,
    size: 16,
    bounds: { minX: 0, minZ: 0, maxX: 30, maxZ: 30 },
  };
  const live = new NightStreetLighting({ ...blank, park: blank });
  const opening = new DistrictRenderer(city);
  const roof = new T.Mesh(new T.BoxGeometry(), new T.MeshStandardMaterial());
  const group = new T.Group().add(roof);
  t.after(() => {
    opening.dispose();
    live.dispose();
    city.extraTextures.forEach((texture) => texture.dispose());
    city.snowCover.dispose();
    roof.geometry.dispose();
    roof.material.dispose();
  });
  const road = opening.roadMaterial('asphalt-fine');
  const footway = opening.roadMaterial('sidewalk-concrete');
  LandmarkDetail.prepareNightGeometry(city, group);
  for (const phase of ['preview', 'live']) {
    if (phase === 'live') adoptDistrictLights(city, live);
    for (const material of [road, footway, roof.material]) {
      const shader = compile(material);
      assert.equal(shader.uniforms.snowDepth, city.snowCover.depth);
      assert.equal(shader.uniforms.snowRoad.value, Number(material === road));
      for (const source of [shader.vertexShader, shader.fragmentShader]) {
        assert.equal(
          source.match(/varying vec3 snowRelative;/g)?.length,
          1,
          phase,
        );
        assert.equal(
          source.match(/varying vec3 vAtlasNightStreetWorld;/g)?.length,
          1,
          phase,
        );
      }
    }
  }
});

void test('later vegetation receives the same uniforms, while water, glass, sheltered rooms and signs stay dry', (t) => {
  const cover = new SnowCover();
  const root = new T.Group();
  const geometry = new T.BoxGeometry();
  const trees = new T.InstancedMesh(geometry, new T.MeshStandardMaterial(), 3);
  const room = new T.Group();
  room.name = 'Public interior / Lobby';
  const tiles = new T.Mesh(geometry, new T.MeshStandardMaterial());
  room.add(tiles);
  const sea = new T.Mesh(geometry, new T.MeshBasicMaterial());
  sea.userData.waterId = 'harbour';
  const glass = new T.Mesh(
    geometry,
    new T.MeshStandardMaterial({ transparent: true }),
  );
  const sign = new T.Mesh(
    geometry,
    new T.MeshBasicMaterial({ polygonOffset: true }),
  );
  const map = new T.MeshBasicMaterial();
  t.after(() => {
    cover.dispose();
    geometry.dispose();
    trees.dispose();
    map.dispose();
    for (const mesh of [trees, tiles, sea, glass, sign])
      mesh.material.dispose();
  });
  cover.watch(root, 'forest');
  root.add(room, sea, trees, glass, sign);
  root.remove(trees);
  root.add(trees);
  for (const dry of [tiles, sea, glass, sign])
    assert.equal(compile(dry.material).uniforms.snowDepth, undefined);
  cover.coat(map, 'map');
  const shader = compile(trees.material);
  const version = trees.material.version;
  const overview = compile(map);
  assert.match(overview.fragmentShader, /if \(atlasPos.w < .5\) snowCoat/);
  assert.equal(shader.uniforms.snowTree.value, 1);
  assert.equal(shader.uniforms.snowPowder, overview.uniforms.snowPowder);
  for (const depth of [1, 0.47, 0]) {
    cover.depth.value = depth;
    assert.equal(shader.uniforms.snowDepth.value, depth);
    assert.equal(overview.uniforms.snowDepth.value, depth);
    assert.equal(trees.material.version, version);
  }
});

void test('snowfall density follows quality and shelter without rebuilding particles or changing surface depth', (t) => {
  const snow = new Snowfall();
  t.after(() => snow.dispose());
  const city = {
    season: { snow: true, snowfall: 100, accumulation: 0 },
    settings: { mode: 'walk', quality: 'high', buildings: true },
    renderer: { domElement: { height: 900 } },
  };
  const camera = new T.PerspectiveCamera();
  camera.position.set(1450, 8, 200);
  const { flakes } = snow;
  const positions = flakes.geometry.getAttribute('position');
  function step() {
    snow.update(city, camera, 1000, 0.4);
    return flakes.visible ? flakes.geometry.drawRange.count : 0;
  }
  const max = step();
  assert.equal(max, positions.count);
  city.settings.quality = 'balanced';
  assert.ok(step() < max && step() > 0);
  city.season.snowfall = 5;
  assert.ok(step() < max / 10 && step() > 0);
  city.skyTrainTravel = { underground: true };
  assert.equal(step(), 0);
  city.skyTrainTravel = { stationSnowShelter: 40 };
  assert.equal(step(), 0);
  city.skyTrainTravel.stationSnowShelter = 7;
  assert.ok(step() > 0);
  assert.equal(flakes.material.uniforms.shelter.value, 7);
  city.skyTrainTravel.stationSnowShelter = 0;
  assert.ok(step() > 0);
  assert.equal(flakes.material.uniforms.shelter.value, 0.45);
  city.skyTrainTravel = { aboard: true };
  assert.ok(step() > 0);
  assert.equal(flakes.material.uniforms.shelter.value, 5);
  city.skyTrainTravel = undefined;
  city.interiors = { height: () => 6 };
  assert.equal(step(), 0);
  city.interiors = undefined;
  city.season.snowfall = 0;
  city.season.accumulation = 100;
  assert.equal(step(), 0);
  assert.equal(flakes.geometry.getAttribute('position'), positions);
});

void test('leaving the Central Library restores falling snow on the terrace and in the air above it', async (t) => {
  const { project } = await import(cityModule('geo'));
  const { CIVIC_LANDMARK_SITES } = await import(
    cityModule('civic-landmark-sites')
  );
  const { libraryFloorY } = await import(
    cityModule('assets/library-interior-layout')
  );
  const site = CIVIC_LANDMARK_SITES['central-library'].placement;
  const [x, z] = project([site.lon, site.lat]);
  const snow = new Snowfall();
  t.after(() => snow.dispose());
  const city = {
    season: { snow: true, snowfall: 58, accumulation: 12 },
    settings: { mode: 'walk', buildings: true, quality: 'balanced' },
    renderer: { domElement: { height: 900 } },
  };
  const camera = new T.PerspectiveCamera();
  const eye = (level) => site.baseY + libraryFloorY(level) + 1.68;
  function step(localZ, y) {
    camera.position.set(
      x + localZ * Math.sin(site.yaw),
      y,
      z + localZ * Math.cos(site.yaw),
    );
    snow.update(city, camera, 500, 0);
    return snow.flakes.visible;
  }
  assert.equal(step(0, eye(2)), false);
  assert.equal(step(0, eye(9)), true);
  assert.equal(step(-17, eye(9)), false);
  city.settings.mode = 'flight';
  assert.equal(step(-17, 175), true);
  city.settings.mode = 'orbit';
  assert.equal(step(0, 1900), true);
});
