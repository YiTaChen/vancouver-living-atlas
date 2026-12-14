import test from 'node:test';
import assert from 'node:assert/strict';
import { cityModule } from './helpers/city-modules.mjs';

const { nearestCell, nearbyCells, localView } = await import(
  cityModule('startup-focus')
);
const centre = { x: 0, z: 0 };
const left = { x: -600, z: 0 },
  right = { x: 600, z: 0 };
const top = { x: 0, z: -600 },
  bottom = { x: 0, z: 600 };
const cells = [centre, left, right, top, bottom, { x: 1200, z: 0 }];
await test('a centred overview stays cheap but moving the map or zooming picks a district', () => {
  assert(!localView(8700, centre, centre));
  assert(!localView(8700, { x: 15, z: -25 }, centre));
  assert(localView(8700, right, centre));
  assert(localView(2700, centre, centre));
  assert.equal(nearestCell(cells, { x: -301, z: 100 }), left);
  assert.equal(nearestCell(cells, { x: 301, z: 100 }), right);
  assert.equal(nearestCell(cells, { x: 6500, z: 1200 }), undefined);
});
await test('turning the camera reprioritizes only visible, adjacent regions', () => {
  const visible = (c) => c !== bottom;
  const focus = { x: 0, z: -140 };
  assert.deepEqual(nearbyCells(cells, centre, focus, left, visible), [
    left,
    top,
  ]);
  assert.deepEqual(nearbyCells(cells, centre, focus, right, visible), [
    right,
    top,
  ]);
  assert.deepEqual(
    nearbyCells(cells, centre, focus, right, (c) => c === bottom),
    [bottom],
  );
  assert.deepEqual(
    nearbyCells(cells, centre, focus, right, () => false),
    [],
  );
});
