import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { cityModule } from './helpers/city-modules.mjs';
import { cityElevation } from './helpers/city-elevation.mjs';
import { createStationSignCanvas } from './helpers/station-sign-canvas.mjs';

const { SkyTrainStationOwner } = await import(cityModule('skytrain-stations'));
const { adaptSkyTrainStationFrame } = await import(
  cityModule('skytrain-ride-path')
);
const { campaigns, chooseCampaign, drawCampaign } = await import(
  cityModule('atlas-campaigns')
);
const { stationPosters } = await import(cityModule('skytrain-advertising'));
const routes = JSON.parse(readFileSync('public/models/skytrain-routes.json'));
const ids = new Set(campaigns.map((c) => c.id));

test('each campaign gets a turn before a host repeats, even for an expanded catalogue', () => {
  assert.equal(ids.size, campaigns.length);
  for (const id of [
    'snow',
    'sleigh',
    'drive',
    'electric',
    'flight',
    'launch',
    'cruise',
    'rail',
  ])
    assert(ids.has(id));
  const check = () => {
    for (const host of ['mark-v', 'waterfront', 'granville', 'expo-north']) {
      const run = campaigns.map((_, i) => chooseCampaign(host, i));
      assert.deepEqual(new Set(run), new Set(campaigns.map((c) => c.id)));
      assert.deepEqual(
        run,
        campaigns.map((_, i) => chooseCampaign(host, i + campaigns.length)),
      );
    }
  };
  check();
  const guest = { ...campaigns[0], id: 'guest', title: ['A NEW', 'EVENT'] };
  const context = createStationSignCanvas().getContext('2d');
  const titles = [];
  context.fillText = (copy) => titles.push(copy);
  drawCampaign(context, guest, 0, 0, 120, 180);
  drawCampaign(context, 'missing', 0, 0, 120, 180);
  assert.deepEqual(titles, ['A NEW EVENT']);
  campaigns.push(guest);
  try {
    check();
  } finally {
    campaigns.pop();
  }
});

for (const id of [
  'waterfront',
  'burrard',
  'granville',
  'stadium-chinatown',
  'main-street-science-world',
  'vancouver-city-centre',
  'yaletown-roundhouse',
]) {
  test(
    id + ' keeps sightlines open and releases the entire print sheet on exit',
    () => {
      const data = adaptSkyTrainStationFrame(
        JSON.parse(
          readFileSync('public/models/skytrain-stations/' + id + '.json'),
        ),
        routes,
      );
      const owner = new SkyTrainStationOwner(
        data,
        cityElevation,
        'balanced',
        true,
      );
      const banks = () =>
        owner.group.children.filter((m) => m.name === 'station-atlas-posters');
      const sites = stationPosters(owner.geometryData, owner.posterWalls);
      const obstacles = owner.collisionObstacles.length;
      const doc = { createElement: createStationSignCanvas };
      globalThis.document = doc;
      try {
        assert.equal(banks().length, 0);
        assert(sites.some((s) => s.area === 'passage'));
        assert(sites.some((s) => s.area === 'track' || s.area === 'platform'));
        assert(sites.every((s) => ids.has(s.campaign)));
        assert(new Set(sites.map((s) => s.campaign)).size >= 8);
        owner.showPassengerSigns(true);
        owner.showPassengerSigns(true);
        for (const sign of owner.group.children.filter(
          (m) => m.name === 'station-walking-direction-signs',
        )) {
          assert.equal(sign.userData.travelOcclusion, true);
          assert.equal(sign.userData.cameraCollision, false);
        }
        assert.equal(owner.collisionObstacles.length, obstacles);
        assert.equal(banks().length, 1);
        const [mesh] = banks();
        assert.equal(mesh.userData.faceCount, sites.length);
        // A Main Street column and a wall can show the same campaign in
        // distinct formats. Deduplicate only identical prints.
        assert.equal(
          mesh.userData.printCount,
          new Set(
            sites.map(
              (s) => s.campaign + (s.width > s.height ? '-panel' : '-poster'),
            ),
          ).size,
        );
        assert.equal(mesh.userData.cameraCollision, false);
        assert.equal(
          mesh.material.clippingPlanes[0],
          mesh.userData.stationCutawayPlane,
        );
        const map = mesh.material.map;
        assert(map.image.width <= 2048 && map.image.height <= 2048);
        assert(
          mesh.geometry.getAttribute('uv').array.every((n) => n >= 0 && n <= 1),
        );
        owner.group.updateMatrixWorld(true);
        const targets = owner.group.children.filter(
          (o) => !o.isSprite && o !== mesh,
        );
        for (const s of sites) {
          assert(Math.abs(s.normal.length() - 1) < 1e-5);
          const ray = new THREE.Raycaster(
            s.center
              .clone()
              .addScaledVector(s.normal, 0.05)
              .applyMatrix4(owner.group.matrixWorld),
            s.normal.clone().transformDirection(owner.group.matrixWorld),
            0,
            s.area === 'track' ? 1.1 : 1.8,
          );
          ray.camera = new THREE.PerspectiveCamera();
          const blocked = ray
            .intersectObjects(targets, true)
            .find((h) => h.object.visible && !h.object.material?.transparent);
          assert(!blocked, s.anchor + ' blocked by ' + blocked?.object.name);
        }
        const released = [0, 0, 0];
        [map, mesh.geometry, mesh.material].forEach((v, i) =>
          v.addEventListener('dispose', () => released[i]++),
        );
        owner.showPassengerSigns(false);
        owner.showPassengerSigns(false);
        assert.equal(banks().length, 0);
        assert.deepEqual(released, [1, 1, 1]);
        owner.showPassengerSigns(true);
        assert.notEqual(banks()[0].material.map, map);
        owner.dispose();
        owner.showPassengerSigns(true);
        assert.equal(banks().length, 0);
      } finally {
        owner.dispose();
        delete globalThis.document;
      }
    },
  );
}
