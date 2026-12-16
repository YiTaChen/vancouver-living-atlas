import test from 'node:test';
import assert from 'node:assert/strict';
import { Box3, PerspectiveCamera, Vector3 } from 'three';
import { cityModule } from './helpers/city-modules.mjs';

const { nearestCell, nearbyCells, localView, screenShare, DistrictFocus } =
  await import(cityModule('startup-focus'));
const centre = { x: 0, z: 0 };
const left = { x: -600, z: 0 },
  right = { x: 600, z: 0 };
const top = { x: 0, z: -600 },
  bottom = { x: 0, z: 600 };
const cells = [centre, left, right, top, bottom, { x: 1200, z: 0 }];
await test('projected coverage favours a large visible face over an equally distant edge', () => {
  const camera = new PerspectiveCamera(90, 1, 0.1, 2000);
  const share = (x, z) =>
    screenShare(
      new Box3(new Vector3(x - 50, -50, z - 20), new Vector3(x + 50, 50, z)),
      camera.projectionMatrix,
    );
  assert(Math.abs(share(0, -100) - 0.25) < 0.0001);
  assert(Math.abs(share(0, -200) - 0.0625) < 0.0001);
  assert.equal(share(180, -100), 0);
  assert.equal(share(0, 10), 1, 'crossing the near plane stays bounded');
  const focus = new DistrictFocus(cells);
  const visible = (c) =>
    c === left ? share(165, -100) : c === right ? share(0, -100) : false;
  assert.deepEqual(focus.plan(centre, 0, centre, centre, visible, [left], 2), [
    centre,
    right,
  ]);
});

await test('anticipation follows mode, measured latency and speed including sub-metre footsteps', () => {
  const route = Array.from({ length: 10 }, (_, i) => ({ x: i * 600, z: 0 }));
  const predict = (mode, x, step, latency = 0) => {
    const focus = new DistrictFocus(route);
    const move = (x, now) =>
      focus.plan(
        route[0],
        now,
        { x, z: 0 },
        centre,
        () => false,
        [],
        4,
        mode,
        latency,
      );
    move(x - step, 0);
    assert.deepEqual(
      move(x, 100),
      [route[0]],
      'forecasts never count as draws',
    );
    return focus.prefetch;
  };
  assert.deepEqual(predict('walk', 100, 0.2), []);
  assert.deepEqual(predict('walk', 250, 0.2), [route[1]]);
  assert.deepEqual(predict('drive', 100, 0.2), [route[1]]);
  assert.deepEqual(predict('drive', -50, 2), []);
  assert.deepEqual(predict('drive', -50, 2, 1000), [route[1]]);
  assert.deepEqual(predict('drive', -50, 4), [route[1]]);
  assert.deepEqual(predict('boat', -50, 0.2), [route[1]]);
  assert.deepEqual(predict('flight', -50, 0.2), route.slice(1, 3));
  assert.deepEqual(predict('flight', 0, 500, 1500), route.slice(1, 4));
});

await test('a new direction, a stopped vehicle, a mode change or a preset drops the old forecast', () => {
  const focus = new DistrictFocus(cells);
  const move = (x, now, mode = 'drive') =>
    focus.plan(centre, now, { x, z: 0 }, centre, () => false, [], 4, mode);
  move(0, 0);
  move(3, 100);
  assert.deepEqual(focus.prefetch, [right]);
  move(0, 200);
  assert.deepEqual(focus.prefetch, [left]);
  move(0, 850);
  assert.deepEqual(focus.prefetch, []);
  move(3, 950);
  move(6, 1050, 'flight');
  assert.deepEqual(focus.prefetch, []);
  move(9, 1150, 'flight');
  focus.reset();
  assert.deepEqual(focus.prefetch, []);
});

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
