import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { cityModule } from './helpers/city-modules.mjs';

const { GROUND_GRID, makeGroundOcclusion } = await import(
  cityModule('ground-occlusion')
);
const { WeatherSurfaces } = await import(cityModule('weather-surfaces'));
const { createHarbourCentre } = await import(
  cityModule('assets/secondary-landmarks')
);
const { lightLookout } = await import(cityModule('lookout-light'));

test('the filtered height field keeps topmost roofs, holes and independent canopy coverage', () => {
  const size = 64,
    step = GROUND_GRID.span / size;
  const at = (x, z) => [GROUND_GRID.x + step * x, GROUND_GRID.z + step * z];
  const ring = (a, b) => [at(a, a), at(b, a), at(b, b), at(a, b)];
  const blocks = [
    { polygon: [ring(8, 32), ring(12, 19)], maxY: 115 },
    { polygon: [ring(20, 38)], maxY: 55 },
  ];
  const [x, z] = at(9.5, 9.5);
  const map = makeGroundOcclusion(
    blocks,
    [{ x, z, h: 12, conifer: false }],
    size,
    true,
  );
  assert.equal(map.format, THREE.RGBAFormat);
  const column = (at) => [
    ...map.image.data.subarray(4 * (size + 1) * at, 4 * (size + 1) * at + 4),
  ];
  assert.deepEqual(column(13), [0, 0, 0, 0]);
  assert.deepEqual(column(9).slice(0, 3), [255, 255, 92]);
  assert.equal(column(26)[2], 92);
  assert.equal(column(34)[2], 44);
  assert.notEqual(column(26)[3], column(34)[3]);
  map.dispose();
});

test('static building and street receivers share sun and roof field but compact mode stays on RG', () => {
  for (const compatibleGraphics of [true, false]) {
    const building = new THREE.Mesh(
      new THREE.BoxGeometry(),
      new THREE.MeshStandardMaterial(),
    );
    const road = new THREE.MeshStandardMaterial();
    const sun = new THREE.DirectionalLight(0xffffff, 2);
    sun.position.set(30, 50, 40);
    const e = {
      sun,
      compatibleGraphics,
      scene: new THREE.Scene(),
      terrain: new THREE.Group(),
      roads: new THREE.Group(),
      data: { rocketBuildingMesh: building },
      roadMaterials: new Map([['asphalt-fine', road]]),
      settings: { quality: 'balanced', trees: true, buildings: true },
      uniforms: {
        night: { value: 0 },
        skyHorizon: { value: new THREE.Color() },
      },
    };
    const layer = new WeatherSurfaces(e);
    const compile = (m) => {
      const s = { ...THREE.ShaderLib.standard, uniforms: {} };
      m.onBeforeCompile(s);
      return s;
    };
    const street = compile(road),
      wall = compile(building.material);
    const map = street.uniforms.uGroundCover.value;
    const step = () => layer.update({ wetness: 0, snow: 0, mountainSnow: 0 });
    step();
    if (compatibleGraphics) {
      assert.equal(map.format, THREE.RGFormat);
      assert(!wall.uniforms.uRooms);
      assert(!street.uniforms.uCitySolar);
    } else {
      assert.equal(map.format, THREE.RGBAFormat);
      assert.equal(wall.uniforms.uGroundCover.value, map);
      const solar = street.uniforms.uCitySolar.value;
      assert.equal(wall.uniforms.uCitySolar.value, solar);
      assert(solar.w > 0.5);
      e.settings.buildings = false;
      step();
      assert.equal(solar.w, 0);
      e.settings.buildings = true;
      e.uniforms.night.value = 1;
      step();
      assert.equal(solar.w, 0);
      const rooms = wall.uniforms.uRooms.value;
      assert.equal(compile(building.material).uniforms.uRooms.value, rooms);
      let releases = 0;
      rooms.addEventListener('dispose', () => releases++);
      layer.dispose();
      assert.equal(releases, 1);
    }
    if (compatibleGraphics) layer.dispose();
    building.geometry.dispose();
    building.material.dispose();
    road.dispose();
  }
});

test('lookout glass wraps the mapped axis, both LODs have detail and share the live sky', () => {
  for (const detail of [false, true]) {
    const model = createHarbourCentre(detail);
    const scene = {
      uniforms: {
        skyHorizon: { value: new THREE.Color() },
        skyZenith: { value: new THREE.Color() },
        night: { value: 0.6 },
      },
    };
    lightLookout(model, scene);
    const glass = model.children.find((m) => m.name.includes('panoramic'));
    const vertices = glass.geometry.attributes.position;
    const [x, , z] = model.userData.placement.lookoutLocal;
    const sectors = new Set();
    for (let i = 0; i < vertices.count; i++) {
      const dx = vertices.getX(i) - x,
        dz = vertices.getZ(i) - z;
      const radius = Math.hypot(dx, dz);
      assert(radius >= 16 && radius < 18.25);
      const angle = Math.atan2(dz, dx);
      sectors.add(Math.round((48 * angle) / (2 * Math.PI) - 0.5));
    }
    assert.equal(sectors.size, 48);
    const s = { ...THREE.ShaderLib.standard, uniforms: {} };
    glass.material.onBeforeCompile(s);
    assert.equal(s.uniforms.uInlet, scene.uniforms.skyHorizon);
    assert.equal(s.uniforms.uDusk, scene.uniforms.night);
    model.traverse((o) => {
      if (o.isMesh) {
        o.geometry.dispose();
        o.material.dispose();
      }
    });
  }
});
