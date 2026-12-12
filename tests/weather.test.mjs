import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { cityModule } from './helpers/city-modules.mjs';

const { CityWeather } = await import(cityModule('weather'));
const { WEATHER_KINDS, dailyWeather, weatherAt, WeatherSurfaceState } =
  await import(cityModule('weather-policy'));
const { CityClock } = await import(cityModule('clock'));

function fixture() {
  const scene = new THREE.Scene(),
    camera = new THREE.PerspectiveCamera(58, 1.5, 0.1, 45000);
  camera.position.set(0, 2, 0);
  scene.fog = new THREE.FogExp2(0x8daabb, 0.00004);
  const terrain = new THREE.Group(),
    roads = new THREE.Group();
  const snow = new THREE.Mesh(
    new THREE.PlaneGeometry(),
    new THREE.MeshStandardMaterial(),
  );
  snow.userData.walkSurface = true;
  const water = snow.clone();
  water.material = new THREE.MeshStandardMaterial();
  water.userData = { waterId: 'lake' };
  terrain.add(snow, water);
  const region = snow.clone();
  region.material = new THREE.MeshStandardMaterial();
  region.userData = { regionalTerrain: true };
  scene.add(terrain, roads, region);
  const ground = new THREE.MeshStandardMaterial();
  ground.customProgramCacheKey = () => 'existing';
  const original = (s) => {
    s.uniforms.existing = { value: 17 };
  };
  const city = {
    scene,
    camera,
    terrain,
    roads,
    data: {},
    clock: new CityClock(),
    navigation: null,
    skyTrainTravel: null,
    busVisit: null,
    interiors: null,
    renderer: { domElement: { height: 800 } },
    compatibleGraphics: false,
    roadMaterials: new Map([['asphalt-fine', ground]]),
    settings: { mode: 'walk', quality: 'high', traffic: true, buildings: true },
    uniforms: { night: { value: 0 }, skyHorizon: { value: new THREE.Color() } },
    setAtmosphere(mode, fromWeather) {
      if (!fromWeather) this.weather?.setFixedAtmosphere(mode);
      this.atmosphere = mode;
      scene.fog.density = mode === 'clear' ? 0.00004 : 0.000061;
    },
  };
  ground.onBeforeCompile = original;
  const weather = (city.weather = new CityWeather(city, 17));
  return {
    city,
    weather,
    ground,
    snow,
    water,
    region,
    original,
    particles: scene.getObjectByName('Local precipitation'),
  };
}
const compile = (m) => {
  const shader = {
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
    uniforms: {},
  };
  m.onBeforeCompile(shader);
  return shader;
};

test('arrival, first midnight and seeded days follow the scene calendar, independent of time scrubbing', () => {
  for (const seed of [0, 1, 0xffffffff, 788]) {
    assert.equal(dailyWeather(0, seed), 'snow');
    assert.equal(dailyWeather(1, seed), 'clear');
    const forecast = Array.from({ length: 300 }, (_, i) =>
      dailyWeather(i + 2, seed),
    );
    assert.deepEqual(new Set(forecast), new Set(WEATHER_KINDS));
    const fog = forecast.indexOf('fog') + 2;
    assert.equal(weatherAt('auto', fog, 7, seed), 'fog');
    assert.equal(weatherAt('auto', fog, 13, seed), 'clear');
    assert.equal(weatherAt('fog', fog, 13, seed), 'fog');
  }
  const { city, weather, particles } = fixture();
  assert.equal(weather.kind, 'snow');
  assert.equal(city.atmosphere, 'overcast');
  assert.equal(particles.visible, true);
  let changes = 0;
  const remove = weather.subscribe(() => changes++);
  city.clock.configure({ hour: 23.95 }, 0);
  weather.update(10);
  assert.equal(weather.kind, 'snow');
  city.clock.tick(1000);
  weather.update(1000);
  assert.equal(weather.kind, 'clear');
  assert.equal(city.atmosphere, 'clear');
  assert.equal(particles.visible, false);
  weather.setMode('rain');
  weather.setMode('invalid');
  city.clock.tick(289000);
  weather.update(289000);
  assert.equal(weather.rainIntensity, 0.65);
  weather.setMode('auto');
  assert.equal(weather.kind, weatherAt('auto', 2, city.clock.hour, 17));
  assert.equal(changes, 3);
  remove();
  weather.dispose();
});

test('drizzle only dampens pavement, persistent rain pools, the ground gradually dries and mountains retain snow', () => {
  const state = new WeatherSurfaceState();
  for (let i = 0; i < 20; i++) state.update('drizzle', 0.25);
  assert.equal(state.wetness, 0.28);
  assert.equal(state.snow, 0);
  assert(state.mountainSnow > 0.9);
  for (let i = 0; i < 16; i++) state.update('rain', 0.25);
  assert.equal(state.wetness, 0.84);
  for (let i = 0; i < 4; i++) state.update('downpour', 0.25);
  assert.equal(state.wetness, 1);
  for (let i = 0; i < 80; i++) state.update('clear', 0.25);
  assert(Math.abs(state.wetness - 0.5) < 1e-5);
  for (let i = 0; i < 90; i++) state.update('clear', 0.25);
  assert.equal(state.wetness, 0);
});

test('one precipitation batch is capped on mobile and pauses indoors, fog does not compound', () => {
  const { city, weather, particles } = fixture();
  const count = particles.geometry.instanceCount;
  city.compatibleGraphics = true;
  weather.update(200);
  assert(
    particles.geometry.instanceCount > 0 &&
      particles.geometry.instanceCount < count,
  );
  city.skyTrainTravel = { underground: true };
  weather.update(400);
  assert(!particles.visible);
  city.skyTrainTravel = null;
  city.interiors = { height: () => 1.2 };
  weather.update(600);
  assert(!particles.visible);
  city.interiors = null;
  weather.setMode('downpour');
  for (let i = 4; i < 60; i++) weather.update(i * 200);
  assert(particles.visible);
  assert.equal(particles.geometry.instanceCount, 2350);
  const heavy = city.scene.fog.density;
  assert(heavy > 0.00075 && heavy < 0.001);
  weather.setMode('fog');
  for (let i = 60; i < 100; i++) weather.update(i * 200);
  assert(!particles.visible);
  assert(city.scene.fog.density > heavy);
  city.setAtmosphere('clear');
  weather.update(20500);
  assert.equal(city.scene.fog.density, 0.00004);
  assert.equal(weather.wetness, 0);
  weather.dispose();
  assert(!particles.parent);
});

test('surface hooks preserve material logic and water, share light positions and release cleanly', () => {
  const { city, weather, ground, snow, water, region, original } = fixture();
  const shader = compile(ground);
  assert(ground.customProgramCacheKey().startsWith('existing|'));
  assert.equal(shader.uniforms.existing.value, 17);
  assert.match(shader.fragmentShader, /atlasWetGlints/);
  assert.match(compile(region.material).fragmentShader, /wxCrown/);
  assert.match(compile(snow.material).fragmentShader, /wxCoverage/);
  assert.doesNotMatch(compile(water.material).fragmentShader, /wxCoverage/);
  const batch = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(),
    new THREE.MeshBasicMaterial(),
    1,
  );
  batch.setMatrixAt(0, new THREE.Matrix4().makeTranslation(-4, 4, -18));
  city.streetShowcase = { signMesh: batch };
  city.traffic = {
    nightLights: {
      group: { visible: true },
      headlampBatch: batch,
      taillampBatch: batch,
    },
  };
  city.uniforms.night.value = 1;
  weather.setMode('rain');
  weather.update(200);
  const lights = shader.uniforms.uAtlasWetLights.value;
  assert(lights.some((l) => l.x === -4 && l.w === 1));
  assert(lights.some((l) => l.w === 2));
  assert(lights.some((l) => l.w === 3));
  city.settings.traffic = city.settings.buildings = false;
  weather.update(400);
  assert(lights.every((l) => l.w === 0));
  weather.dispose();
  weather.dispose();
  assert(ground.onBeforeCompile === original);
  assert.equal(ground.customProgramCacheKey(), 'existing');
});

test('wipers remain attached to the chosen cockpit and the physical Roadster glass only during rain', () => {
  const { city, weather } = fixture();
  city.navigation = {
    mode: 'drive',
    position: new THREE.Vector3(),
    yaw: 0,
    cockpits: { drive: new THREE.Group() },
    roadster: { group: new THREE.Group() },
  };
  city.settings.mode = 'drive';
  const cockpit = city.navigation.cockpits.drive;
  weather.setMode('drizzle');
  weather.update(100);
  const sheet = cockpit.children[0],
    phase = sheet.material.uniforms.phase.value;
  assert.match(sheet.material.fragmentShader, /droplets/);
  assert.equal(city.navigation.roadster.group.children.length, 1);
  weather.update(200);
  assert(sheet.material.uniforms.phase.value > phase);
  city.navigation.cockpits.drive = new THREE.Group();
  weather.update(300);
  assert.equal(cockpit.children.length, 0);
  assert.equal(sheet.parent, city.navigation.cockpits.drive);
  weather.setMode('clear');
  weather.update(400);
  assert.equal(sheet.parent, null);
  assert.equal(city.navigation.roadster.group.children.length, 0);
  weather.dispose();
});

test('snow haze thins at flight altitude and returns to its original street density on descent', () => {
  const { city, weather } = fixture();
  weather.setMode('snow');
  const fog = city.scene.fog;
  fog.density = 0.000129;
  weather.update(50);
  const street = fog.density;
  city.camera.position.y = 6400;
  weather.update(100);
  const flight = fog.density;
  assert(flight < 0.000055 && flight < street * 0.4);
  weather.update(150);
  assert.equal(fog.density, flight);
  city.camera.position.y = 10;
  weather.update(200);
  assert.equal(fog.density, street);
  weather.dispose();
  assert.equal(fog.density, 0.000129);
});
