import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import * as T from 'three';
import { saveRegions } from '../tools/startup-regions.mjs';
import { cityModule } from './helpers/city-modules.mjs';

const { RegionMeshes } = await import(cityModule('startup-region-mesh'));
const { readPositions } = await import(cityModule('startup-vertices'));
const { SiwashRockDetail } = await import(cityModule('siwash-rock-detail'));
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
  function bake(details) {
    const forests = new Map(details.map(({ x, z }) => [x + ',' + z, []]));
    saveRegions(folder, city, [], { details, forests }, readPositions);
    return details.map(({ region }) => {
      const bytes = gunzipSync(readFileSync(join(folder, region.file)));
      const start = 4 + bytes.readUInt32LE(0);
      const meta = JSON.parse(bytes.toString('utf8', 4, start));
      const buffer = Uint8Array.from(bytes.subarray(start)).buffer;
      const offset = 24 * meta.localTrees;
      return { meta, buffer, offset, ...local.read(meta, buffer, offset) };
    });
  }
  return { city, local, bake };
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
