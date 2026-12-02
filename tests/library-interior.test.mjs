import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { cityModule } from './helpers/city-modules.mjs';

const { createLibraryInterior, setLibraryInteriorLevel } = await import(
  cityModule('assets/library-interior')
);
const { LIBRARY_LEVELS, LIBRARY_STAIRS, LIBRARY_STOREY, libraryFloorY } =
  await import(cityModule('assets/library-interior-layout'));

test('the public stairs join the visible plates on every floor and leave room for a standing visitor', () => {
  const model = createLibraryInterior();
  model.updateMatrixWorld(true);
  const ray = new THREE.Raycaster();
  const direction = new THREE.Vector3(0, -1, 0);
  function nearest(x, y, z, up) {
    direction.y = up ? 1 : -1;
    ray.set(new THREE.Vector3(x, y, z), direction);
    return ray.intersectObject(model, true)[0]?.point.y;
  }
  for (const level of LIBRARY_LEVELS) {
    const floor = libraryFloorY(level);
    assert.ok(
      Math.abs(nearest(7, floor + 1.9, -16, false) - floor) < 0.05,
      'landing ' + level,
    );
    if (level === 9) continue;
    for (const fraction of [0.12, 0.35, 0.64, 0.91]) {
      const z =
        LIBRARY_STAIRS.bottomZ +
        (LIBRARY_STAIRS.topZ - LIBRARY_STAIRS.bottomZ) * fraction;
      const y = floor + LIBRARY_STOREY * fraction;
      const tread = nearest(0.8, y + 1.85, z, false);
      assert.ok(
        Math.abs(tread - y) < 0.22,
        'stair support ' + level + ' ' + fraction,
      );
      const ceiling = nearest(0.8, tread + 0.15, z, true);
      assert.ok(
        ceiling === undefined || ceiling - tread > 2.05,
        'stair headroom ' + level + ' ' + fraction,
      );
    }
  }
});

test('furniture is created on approach and only the three adjoining floor groups can render', () => {
  const model = createLibraryInterior();
  const detail = () =>
    model.children.filter((child) =>
      child.name.startsWith('Central Library Level '),
    );
  assert.equal(detail().length, 0);
  setLibraryInteriorLevel(model, 5);
  const visited = detail();
  assert.deepEqual(
    visited.map((child) => child.name),
    [4, 5, 6].map((level) => 'Central Library Level ' + level),
  );
  setLibraryInteriorLevel(model, 9);
  assert.equal(detail().filter((c) => c.visible).length, 2);
  setLibraryInteriorLevel(model, 5);
  assert.deepEqual(
    detail().filter((c) => c.visible),
    visited,
  );
  setLibraryInteriorLevel(model, null);
  assert.equal(detail().filter((c) => c.visible).length, 0);
  assert.ok(model.children.some((c) => c.isMesh && c.visible));
});
