import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import * as T from 'three';
import { cityModule } from './helpers/city-modules.mjs';
import { cityElevation } from './helpers/city-elevation.mjs';
import { disposeGroup } from './helpers/landmark-test-utils.mjs';
import { prepareDistricts } from '../tools/startup-districts.mjs';

const { PublicInteriors } = await import(cityModule('interiors'));
const { DistrictRenderer } = await import(
  cityModule('startup-district-render')
);

await test('Waterfront district opens and restores the same hall, SkyWalk and terminal as PublicInteriors', (t) => {
  const city = {
    scene: new T.Scene(),
    landmarks: new T.Group(),
    roads: new T.Group(),
    detailedTrees: { trees: [] },
    data: {
      rocketBuildingMesh: new T.Mesh(
        new T.BufferGeometry().setAttribute(
          'position',
          new T.Float32BufferAttribute([], 3),
        ),
      ),
      rocketBuildingParts: [],
    },
    landmarkDetails: [],
    renderer: {},
    elevation: cityElevation,
    camera: new T.PerspectiveCamera(),
    settings: { mode: 'orbit', buildings: true },
    clock: { hour: 15 },
    uniforms: { night: { value: 0 } },
  };
  city.scene.add(city.landmarks, city.roads);
  const full = new PublicInteriors(city);
  const station = full.sites.find((s) => s.id === 'waterfront');
  const folder = mkdtempSync(join(tmpdir(), 'atlas-waterfront-'));
  const preview = new DistrictRenderer(city);
  t.after(() => {
    preview.dispose();
    disposeGroup(city.landmarks);
    rmSync(folder, { recursive: true });
  });
  const pack = prepareDistricts(
    folder,
    city,
    [],
    station.envelope,
    undefined,
    undefined,
    station,
  );
  const part = pack.details.find((d) => d.x === 1200 && d.z === 0);
  const packet = gunzipSync(readFileSync(join(folder, part.file)));
  const offset = 4 + packet.readUInt32LE(0);
  const meta = JSON.parse(packet.toString('utf8', 4, offset));
  const buffer = Uint8Array.from(packet.subarray(offset)).buffer;
  city.renderer.localClippingEnabled = false;
  const view = preview.read({ meta, buffer }, part);
  assert(city.renderer.localClippingEnabled);
  const hall = view.group.getObjectByName('station-interior');
  const roof = view.group.getObjectByName('station-roof');
  const shell = view.group.getObjectByName('station');
  assert.equal(view.pavement.geometry.attributes.position.count, 0);
  assert(shell && roof && hall);
  const originalRoof = station.envelope.children.find(
    (o) => o.userData.interiorRoof,
  );
  const plane = shell.material.clippingPlanes[0];
  assert.equal(plane, hall.material.clippingPlanes[0]);
  const verify = () => {
    full.update();
    preview.update(city.camera);
    assert.equal(plane.constant, station.plane.constant);
    assert.equal(roof.parent.visible, originalRoof.visible);
    assert.equal(hall.parent.visible, station.group.visible);
  };
  // The real station bookmark looks down the SkyWalk toward the main hall.
  const distance = 350 * Math.cos(0.62);
  city.camera.position.set(
    station.origin.x + distance * Math.sin(2.4),
    12 + 350 * Math.sin(0.62),
    station.origin.z + distance * Math.cos(2.4),
  );
  verify();
  assert.equal(roof.parent.visible, false);
  assert.equal(hall.parent.visible, true);
  const moving = city.camera.clone();
  preview.update(moving);
  assert.equal(
    roof.parent.visible,
    true,
    'a travel camera does not cut the station',
  );
  for (const [x, z] of [
    [0, 0],
    [-6, -40],
    [9, -140],
    [35, -220],
    [36, -450],
    [400, 200],
  ]) {
    const [wx, wz] = full.world(station, x, z);
    for (const y of [
      station.floor + 10,
      station.floor + 10.01,
      180,
      239.99,
      240,
      400,
    ]) {
      city.camera.position.set(wx, station.origin.y + y, wz);
      for (const mode of ['orbit', 'walk']) {
        city.settings.mode = mode;
        for (const enabled of [true, false]) {
          full.cutawayEnabled = city.data.interiorCutaway = enabled;
          verify();
        }
      }
    }
  }
  preview.release(view);
});
