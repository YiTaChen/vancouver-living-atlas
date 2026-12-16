import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import * as T from 'three';
import { cityModule } from './helpers/city-modules.mjs';
import {
  disposeGroup,
  geometryDigest,
} from './helpers/landmark-test-utils.mjs';
import { saveHarbour } from '../tools/startup-harbour.mjs';

const { StartupHarbour } = await import(cityModule('startup-harbour'));
const { createHarbour, updateHarbour } = await import(cityModule('harbour'));
const { project } = await import(cityModule('geo'));
const { VIEWS } = await import(cityModule('types'));
const tick = () => new Promise((done) => setImmediate(done));

function visit(city, id) {
  const {
    coord,
    distance,
    azimuth,
    elevation,
    targetHeight = 0,
  } = VIEWS.find((v) => v.id === id);
  const [x, z] = project(coord);
  const target = city.controls.target.set(x, targetHeight, z);
  city.camera.position
    .setFromSphericalCoords(distance, Math.PI / 2 - elevation, azimuth)
    .add(target);
  city.camera.lookAt(target);
}

const triangles = (meshes) =>
  meshes
    .flatMap((m) => {
      const { position, normal } = m.geometry.attributes;
      const at = (a, i) =>
        Buffer.from(a.array.buffer, a.array.byteOffset + i * 36, 36).toString(
          'base64',
        );
      return Array.from(
        { length: position.count / 3 },
        (_, i) => at(position, i) + at(normal, i),
      );
    })
    .sort();

await test('Canada Place streams the actual berth and each permanent pier exactly once, independently of GIS', async (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'atlas-harbour-'));
  t.after(() => rmSync(folder, { recursive: true }));
  const data = Object.fromEntries(
    ['harbour-routes', 'harbour-piers', 'harbour-sites'].map((id) => [
      id,
      JSON.parse(readFileSync('public/data/' + id + '.json', 'utf8')),
    ]),
  );
  const parts = saveHarbour(folder, data, createHarbour, project);
  const ship = parts.find((part) => part.berth);
  assert(ship);
  assert(parts.every((p) => statSync(join(folder, p.file)).size < 40000));
  assert.equal(data.harbourDockMesh, undefined);
  const city = {
    data,
    scene: new T.Scene(),
    camera: new T.PerspectiveCamera(55, 16 / 9, 0.1, 16000),
    controls: { target: new T.Vector3() },
    renderer: { domElement: { clientHeight: 800 } },
    settings: { harbour: true },
    waterWorld: { addObstacle() {}, canOccupy: () => false },
  };
  const scene = new T.Scene();
  const requests = [];
  let draws = 0;
  const preview = new StartupHarbour(
    city,
    scene,
    () => draws++,
    () => ({ read: () => null }),
    parts,
    async (part, signal, urgent) => {
      requests.push({ part, urgent });
      const data = gunzipSync(readFileSync(join(folder, part.file)));
      const start = 4 + data.readUInt32LE(0);
      return {
        meta: JSON.parse(data.toString('utf8', 4, start)),
        buffer: Uint8Array.from(data.subarray(start)).buffer,
      };
    },
  );
  t.after(() => {
    preview.dispose();
    disposeGroup(city.scene);
  });
  const frame = async (local = true) => {
    preview.update(city.camera, local);
    await tick();
  };
  visit(city, 'canada');
  await frame(false);
  preview.update(city.camera, true, false);
  assert.equal(requests.length, 0, 'do not contend with the primary draw');
  visit(city, 'science');
  await frame();
  assert.equal(
    requests.length,
    0,
    'no request on overview or when looking inland',
  );
  visit(city, 'canada');
  await frame();
  assert.equal(requests.length, 1);
  assert.equal(requests[0].part, ship);
  assert.equal(draws, 1);
  const model = scene.children[0];
  preview.update(city.camera, true, false);
  assert(model.visible, 'a loaded ship survives crossing a district boundary');
  const live = createHarbour(city);
  const original = live.actors.find((a) => a.kind === 'cruise');
  assert(original.model.visible);
  assert.equal(geometryDigest(model), geometryDigest(original.model));
  assert(model.position.equals(original.model.position));
  assert(model.quaternion.equals(original.model.quaternion));
  for (const child of model.children) {
    const source = original.model.getObjectByName(child.name);
    assert.equal(child.castShadow, source.castShadow);
    assert.equal(child.receiveShadow, source.receiveShadow);
    for (const key of [
      'color',
      'emissive',
      'emissiveIntensity',
      'vertexColors',
      'roughness',
      'metalness',
      'side',
      'transparent',
      'opacity',
      'depthWrite',
    ])
      assert.deepEqual(child.material[key], source.material[key], key);
  }
  city.settings.harbour = false;
  await frame();
  assert(!model.visible);
  const terminal = scene.getObjectByName('Harbour piers');
  assert(terminal.parent.visible);
  city.settings.harbour = true;
  await frame();
  assert(model.visible);
  city.controls.target.y += 5000;
  await frame();
  assert(!model.visible);
  for (const part of parts.filter((p) => !p.berth)) {
    const target = city.controls.target
      .fromArray(part.min)
      .lerp(new T.Vector3().fromArray(part.max), 0.5);
    city.camera.position.copy(target).add(new T.Vector3(0, 220, 120));
    city.camera.lookAt(target);
    await frame();
    await frame();
  }
  assert(requests.every((r) => !r.urgent));
  assert.equal(requests.length, parts.length);
  assert.equal(draws, parts.length);
  const piers = scene.children
    .filter((o) => o !== model)
    .flatMap((o) => o.children);
  assert.deepEqual(triangles(piers), triangles([city.data.harbourDockMesh]));
  preview.dispose();
  assert.equal(scene.children.length, 0);
  for (let i = 0; i < 365; i++) updateHarbour(city, live, 0.1);
  assert(
    original.model.position.distanceTo(model.position) > 1,
    'only the city owns the departure',
  );
});

await test('leaving the berth or ending the overview cancels late ship work', async () => {
  const city = {
    camera: new T.PerspectiveCamera(55, 16 / 9, 0.1, 16000),
    settings: { harbour: true },
    controls: { target: new T.Vector3() },
    renderer: { domElement: { clientHeight: 800 } },
  };
  visit(city, 'canada');
  const part = {
    min: [1084, -7, -462],
    max: [1320, 51, -313],
    berth: { position: [1201, 0, -387], length: 250 },
  };
  const scene = new T.Scene();
  let signal,
    reads = 0,
    decodes = 0;
  const pending = Promise.withResolvers();
  const preview = new StartupHarbour(
    city,
    scene,
    () => {},
    () => ({
      read() {
        decodes++;
      },
    }),
    [part],
    (p, s) => {
      reads++;
      signal = s;
      return pending.promise;
    },
  );
  const draw = () => preview.update(city.camera, true);
  city.settings.harbour = false;
  draw();
  assert.equal(reads, 0);
  city.settings.harbour = true;
  draw();
  draw();
  assert.equal(reads, 1);
  city.camera.rotateY(Math.PI);
  draw();
  assert(signal.aborted);
  pending.resolve({});
  await tick();
  visit(city, 'canada');
  draw();
  assert.equal(reads, 2);
  preview.dispose();
  assert(signal.aborted);
  await tick();
  assert.equal(decodes, 0);
  assert.equal(scene.children.length, 0);
});
