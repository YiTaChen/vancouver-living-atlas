import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import * as T from 'three';
import { cityModule } from './helpers/city-modules.mjs';
import { nightPatches, prepareDistricts } from '../tools/startup-districts.mjs';

const { NightStreetLighting } = await import(
  cityModule('night-street-lighting')
);
const { stanleyNightBounds } = await import(
  cityModule('stanley-night-lighting')
);
const { DOWNTOWN_NIGHT_BOUNDS, streetLampHead } = await import(
  cityModule('downtown-night-policy')
);
const { DistrictRenderer } = await import(
  cityModule('startup-district-render')
);
const { StartupStreetLighting, districtLighting, adoptDistrictLights } =
  await import(cityModule('startup-street-lighting'));
const park = stanleyNightBounds();
const pole = {
  x: (park.minX + park.maxX) / 2,
  y: 15,
  z: (park.minZ + park.maxZ) / 2,
};

function lights() {
  return new NightStreetLighting({
    lamps: [
      { x: 299, y: 11, z: 0 },
      { x: 311, y: 22, z: 5 },
    ],
    roads: [{ a: [210, 1.1, 0], b: [420, 13, 0], width: 10 }],
    bounds: DOWNTOWN_NIGHT_BOUNDS,
    allowed: () => true,
    park: { lamps: [pole], bounds: park, allowed: () => true },
  });
}
function host() {
  return { clock: { hour: 22 }, uniforms: { night: { value: 1 } } };
}

await test('district light patches match downtown interpolation at seams, independently cover park pools and reject malformed bytes', (t) => {
  const full = lights(),
    city = host(),
    preview = new StartupStreetLighting(city);
  t.after(() => {
    preview.dispose();
    full.dispose();
  });
  const patches = nightPatches(full, 0, 0);
  assert.equal(patches.length, 1);
  assert.ok(patches[0].pixels.length < full.texture.image.data.length / 10);
  preview.install('west', patches);
  for (const x of [223, 295, 299.98, 300]) {
    assert(full.sample(x, 0).coverage > 0);
    assert.deepEqual(preview.lighting.sample(x, 0), full.sample(x, 0));
  }
  preview.install('east', nightPatches(full, 600, 0));
  assert.deepEqual(preview.lighting.sample(311, 5), full.sample(311, 5));
  const version = preview.lighting.texture.version;
  preview.install('west', patches);
  assert.equal(preview.lighting.texture.version, version);
  const center = (v) => 600 * Math.round(v / 600);
  preview.install('park', nightPatches(full, center(pole.x), center(pole.z)));
  assert(full.samplePark(pole.x, pole.z).warm > 0);
  assert.deepEqual(
    preview.lighting.samplePark(pole.x, pole.z),
    full.samplePark(pole.x, pole.z),
  );
  assert.throws(
    () => preview.install('bad', [{ ...patches[0], width: 999 }]),
    /Invalid district/,
  );
});

await test('baked lamp bases and caps share geometry, markings stay out of walking triangles and receivers transfer once', (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'atlas-streets-'));
  const full = lights(),
    city = host(),
    renderer = new DistrictRenderer(city);
  t.after(() => {
    renderer.dispose();
    full.dispose();
    rmSync(folder, { recursive: true });
  });
  const triangle = (x, y) => {
    const g = new T.BufferGeometry().setAttribute(
      'position',
      new T.Float32BufferAttribute([x, y, 0, x, y, 4, x + 2, y, 0], 3),
    );
    g.computeVertexNormals();
    return new T.Mesh(g, new T.MeshStandardMaterial());
  };
  const scene = new T.Scene(),
    roads = new T.Group(),
    envelope = new T.Group();
  const path = triangle(25, 1),
    paint = triangle(25, 1.075);
  path.userData.groundPath = true;
  paint.name = 'Road paint 0,0';
  roads.add(path, paint);
  envelope.position.x = 1200;
  envelope.add(triangle(0, 4));
  scene.add(roads, envelope);
  const body = new T.BufferGeometry().setAttribute(
    'position',
    new T.Float32BufferAttribute([], 3),
  );
  const e = {
    scene,
    roads,
    detailedTrees: { trees: [] },
    elevation: () => 13,
    data: {
      streetLampPoints: [
        [299, 0, Math.PI],
        [308, 8, 0],
      ],
      rocketBuildingMesh: new T.Mesh(body),
      rocketBuildingParts: [],
    },
  };
  const { details } = prepareDistricts(
    folder,
    e,
    [],
    envelope,
    undefined,
    full,
  );
  function read(x) {
    const part = details.find((d) => d.x === x);
    const bytes = gunzipSync(readFileSync(join(folder, part.file)));
    const start = 4 + bytes.readUInt32LE(0);
    const meta = JSON.parse(bytes.toString('utf8', 4, start));
    const buffer = Uint8Array.from(bytes.subarray(start)).buffer;
    return renderer.read({ meta, buffer }, part);
  }
  const west = read(0),
    east = read(600);
  assert.deepEqual(
    west.pavement.geometry.attributes.position.array,
    path.geometry.attributes.position.array,
  );
  assert.equal(east.pavement.geometry.attributes.position.count, 0);
  const marking = west.group.getObjectByName('paint');
  assert.equal(marking.material.polygonOffset, true);
  assert.equal(marking.material.polygonOffsetFactor, -1);
  const [base, cap] = west.group.children;
  assert.equal(base.count, 1);
  assert.equal(east.group.children[0].geometry, base.geometry);
  const matrix = new T.Matrix4();
  cap.getMatrixAt(0, matrix);
  const head = streetLampHead(299, 0, Math.PI, 14);
  assert(
    new T.Vector3()
      .setFromMatrixPosition(matrix)
      .distanceTo(new T.Vector3(head.x, head.y, head.z)) < 0.0001,
  );
  assert.equal(cap.material.emissiveIntensity, 1.75);
  city.uniforms.night.value = 0;
  renderer.update();
  assert.equal(cap.material.emissiveIntensity, 0.05);
  const previous = districtLighting(city);
  assert.equal(previous.stats().nightAmount, 0);
  const version = marking.material.customProgramCacheKey();
  assert.match(version, /atlas-night-street-v1/);
  const cached = previous.receiverFields.map((field) => field.uniforms);
  adoptDistrictLights(city, full);
  assert.equal(districtLighting(city), full);
  assert.equal(previous.stats().disposed, true);
  assert.equal(marking.material.customProgramCacheKey(), version);
  assert.equal(full.wrapMaterial(marking.material), false);
  full.update(22, 0.87);
  for (const [i, uniforms] of cached.entries()) {
    assert.equal(uniforms.uAtlasNightAmount.value, 0.87);
    assert.equal(
      uniforms.uAtlasNightField.value,
      full.receiverFields[i].texture,
    );
  }
  full.update(12, 0);
  assert.equal(cached[0].uAtlasNightAmount.value, 0);
  let disposed = 0;
  base.geometry.addEventListener('dispose', () => disposed++);
  renderer.release(west);
  renderer.release(east);
  assert.equal(disposed, 0);
  renderer.dispose();
  assert.equal(disposed, 1);
  assert.equal(full.stats().disposed, false);
});
