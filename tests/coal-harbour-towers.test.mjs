import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { cityModule } from './helpers/city-modules.mjs';

const { harbourTowerForPart } = await import(
  cityModule('coal-harbour-tower-sources')
);
const { addCoalHarbourTowers } = await import(
  cityModule('coal-harbour-towers')
);
const { project, rings } = await import(cityModule('geo'));
const buildings = JSON.parse(
  readFileSync('public/data/buildings.geojson', 'utf8'),
);
const selected = buildings.features.filter((f) =>
  harbourTowerForPart(f.properties),
);
function render(features, compatibleGraphics = false) {
  const site = new THREE.Group();
  const buildingFoundations = new Map(
    features.map(({ properties: p }) => [
      String(p.structureId ?? p.buildingId),
      10,
    ]),
  );
  addCoalHarbourTowers({
    data: { buildings: { features }, buildingFoundations },
    buildings: site,
    compatibleGraphics,
  });
  site.updateMatrixWorld(true);
  return site;
}

test('the five OSM structures and three geocoded City buildings resolve without retitling their neighbours', () => {
  const counts = {};
  for (const f of selected) {
    const key = harbourTowerForPart(f.properties);
    counts[key] = (counts[key] ?? 0) + 1;
  }
  assert.deepEqual(counts, {
    bayshore: 3,
    carina: 2,
    callisto: 2,
    melville: 3,
    one: 4,
    two: 6,
    three: 7,
    cardero: 1,
  });
  assert.equal(
    harbourTowerForPart({ buildingId: 153074, id: 160304 }),
    undefined,
  );
  assert.equal(
    harbourTowerForPart({ buildingId: 'other', id: 158753 }),
    undefined,
  );
});

test('both tiers fit mapped parts and keep podiums below their setbacks', () => {
  for (const f of selected) {
    const original = JSON.stringify(f);
    const ring = rings(f).flatMap((polygon) => polygon[0].map(project)),
      p = f.properties;
    const box = new THREE.Box3().setFromPoints(
      ring.map(([x, z]) => new THREE.Vector3(x, 10 + p.minHeight, z)),
    );
    box.max.y = 10 + p.height;
    box.expandByVector(new THREE.Vector3(2.7, 1.8, 2.7));
    const site = render([f]);
    const v = new THREE.Vector3();
    for (const { object } of site.children[0].levels.slice(0, 2)) {
      const position = object.geometry.attributes.position;
      for (let i = 0; i < position.count; i++) {
        object.localToWorld(v.fromBufferAttribute(position, i));
        assert.ok(
          box.containsPoint(v),
          p.id +
            ' vertex ' +
            v.toArray() +
            ' outside ' +
            box.min.toArray() +
            ' .. ' +
            box.max.toArray(),
        );
      }
    }
    assert.equal(JSON.stringify(f), original);
  }
});

test('low and full tiers share one material, switch by actual camera distance and stay within a bounded triangle budget', (t) => {
  const site = render(selected, true);
  assert.equal(site.children.length, 3);
  let close = 0,
    far = 0;
  const materials = new Set();
  const camera = new THREE.PerspectiveCamera();
  for (const lod of site.children) {
    assert.equal(lod.levels.length, 3);
    const [near, skyline, off] = lod.levels;
    assert.ok(near.object.isMesh && skyline.object.isMesh);
    assert.equal(off.object.isMesh, undefined);
    assert.equal(near.object.material, skyline.object.material);
    materials.add(near.object.material);
    close += near.object.geometry.attributes.position.count / 3;
    far += skyline.object.geometry.attributes.position.count / 3;
    for (const [distance, expected] of [
      [10, 0],
      [300, 1],
      [2100, 2],
    ]) {
      camera.position.copy(lod.position).add(new THREE.Vector3(0, 0, distance));
      camera.updateMatrixWorld();
      lod.update(camera);
      assert.equal(lod.getCurrentLevel(), expected);
      assert.equal(
        lod.levels.filter((level) => level.object.visible).length,
        1,
      );
    }
  }
  assert.equal(materials.size, 1);
  assert.ok(close < 15000 && far < close * 0.62 && far < 7000);
  t.diagnostic(
    'All 8 towers: ' +
      close +
      ' close-tier triangles; ' +
      far +
      ' skyline-tier triangles across 3 draws',
  );
});

test('Cardero sunshades occupy the two sun-facing orientations in the measured shell', () => {
  const f = selected.find((f) => f.properties.name === 'Cardero');
  const lod = render([f]).children[0],
    mesh = lod.levels[0].object;
  const normal = mesh.geometry.attributes.normal,
    colour = mesh.geometry.attributes.color;
  const folded = new THREE.Color(0xf2ebd9),
    sides = new Set();
  const ring = f.geometry.coordinates[0].slice(0, -1).map(project);
  const signedArea = ring.reduce((s, a, i) => {
    const b = ring[(i + 1) % ring.length];
    return s + a[0] * b[1] - a[1] * b[0];
  }, 0);
  const v = new THREE.Vector3(),
    pos = mesh.geometry.attributes.position;
  for (let i = 0; i < colour.count; i += 3) {
    if (Math.abs(colour.getX(i) - folded.r) > 0.001) continue;
    mesh.localToWorld(v.fromBufferAttribute(pos, i));
    const supportingEdge = ring
      .map((a, j) => {
        const b = ring[(j + 1) % ring.length],
          dx = b[0] - a[0],
          dz = b[1] - a[1],
          len = Math.hypot(dx, dz);
        const u = THREE.MathUtils.clamp(
          ((v.x - a[0]) * dx + (v.z - a[1]) * dz) / (len * len),
          0.001,
          0.999,
        );
        return {
          error: Math.hypot(v.x - a[0] - u * dx, v.z - a[1] - u * dz),
          nx: (Math.sign(signedArea) * dz) / len,
          nz: (-Math.sign(signedArea) * dx) / len,
        };
      })
      .sort((a, b) => a.error - b.error)[0];
    if (supportingEdge.error > 0.12) continue;
    // Ignore a vertex shared with the next edge at a wall corner.
    if (ring.some(([x, z]) => Math.hypot(v.x - x, v.z - z) < 0.2)) continue;
    assert.ok(supportingEdge.nz > 0.4 || supportingEdge.nx < -0.4);
    sides.add(supportingEdge.nx < -0.4 ? 'west' : 'south');
    assert.ok(Number.isFinite(normal.getY(i)));
  }
  assert.deepEqual(
    [...sides].sort((a, b) => a.localeCompare(b)),
    ['south', 'west'],
  );
});

test('deep balcony guards retain a clear opening and the cream deck has a light soffit', () => {
  const deepRail = new THREE.Color(0x40585c),
    soffit = new THREE.Color(0xe5dfcf);
  let supports = 0,
    lightSoffits = 0;
  for (const tower of ['One Harbour Green', 'Two Harbour Green']) {
    const close = render(selected.filter((f) => f.properties.name === tower))
      .children[0].levels[0].object;
    const pos = close.geometry.attributes.position,
      colors = close.geometry.attributes.color;
    for (let i = 0; i < pos.count; i += 3) {
      if (Math.abs(colors.getX(i) - soffit.r) < 0.001) {
        assert.ok(
          Math.max(pos.getY(i), pos.getY(i + 1), pos.getY(i + 2)) -
            Math.min(pos.getY(i), pos.getY(i + 1), pos.getY(i + 2)) <
            0.01,
        );
        lightSoffits++;
      }
      if (Math.abs(colors.getX(i) - deepRail.r) > 0.001) continue;
      const xs = [pos.getX(i), pos.getX(i + 1), pos.getX(i + 2)],
        zs = [pos.getZ(i), pos.getZ(i + 1), pos.getZ(i + 2)];
      assert.ok(
        Math.hypot(
          Math.max(...xs) - Math.min(...xs),
          Math.max(...zs) - Math.min(...zs),
        ) < 0.14,
        'an opaque full-width panel would cover the clear guard',
      );
      supports++;
    }
  }
  assert.ok(supports > 10 && lightSoffits > 50);
});
