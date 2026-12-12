import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { cityModule } from './helpers/city-modules.mjs';

const interior = await import(cityModule('assets/library-interior'));
const { libraryFloorY } = await import(
  cityModule('assets/library-interior-layout')
);
const { LibraryVisit } = await import(cityModule('library-visit'));
const { DetailWorkBudget } = await import(cityModule('scenery-motion'));
const { project } = await import(cityModule('geo'));
const { CIVIC_LANDMARK_SITES } = await import(
  cityModule('civic-landmark-sites')
);
const { lon, lat, baseY } = CIVIC_LANDMARK_SITES['central-library'].placement;
const [x, z] = project([lon, lat]);

function visitFixture() {
  const budget = new DetailWorkBudget(() => 1);
  const city = {
    navigation: { position: new THREE.Vector3(x, baseY + libraryFloorY(2), z) },
    settings: { mode: 'walk', buildings: true },
    landmarks: new THREE.Group(),
    detailWorkBudget: budget,
    sceneryMotion: { allowNewDetails: true },
  };
  const visit = new LibraryVisit(city);
  // Inject the real dynamically imported module once, keeping the test pure Node.
  visit.interior = interior;
  const move = (level) => {
    city.navigation.position.set(x, baseY + libraryFloorY(level), z);
  };
  const built = () =>
    city.landmarks.children[0].children
      .filter((c) => c.name.startsWith('Central Library Level '))
      .map((c) => Number(c.name.split(' ').at(-1)));
  return { budget, city, visit, move, built };
}

test('library prioritizes the lift destination, respects occupied frames, and cancels stale neighbours', () => {
  const { budget, city, visit, move, built } = visitFixture();
  budget.reset(0, 0);
  visit.update();
  assert.deepEqual(built(), [2]);
  assert(visit.isFloorVisible(2));
  assert(!visit.isFloorVisible(1));
  budget.reset(0, 0);
  visit.update();
  assert.deepEqual(built(), [2]);
  move(9);
  visit.update();
  assert.deepEqual(built(), [2, 9]);
  assert(visit.isFloorVisible(9));
  assert(!visit.isFloorVisible(2));
  budget.reset(1, 2);
  city.sceneryMotion.allowNewDetails = false;
  visit.update();
  assert.deepEqual(built(), [2, 9]);
  city.sceneryMotion.allowNewDetails = true;
  visit.update();
  assert.deepEqual(built(), [2, 9, 8]);
  assert(visit.isFloorVisible(8));
  assert.equal(budget.stats.admissions, 1);
  move(5);
  visit.update();
  visit.update();
  assert.deepEqual(built(), [2, 9, 8, 5]);
  for (const [frame, count] of [
    [1, 5],
    [2, 6],
  ]) {
    budget.reset(1, 2);
    visit.update();
    visit.update();
    assert.equal(built().length, count, 'one admitted floor in frame ' + frame);
  }
  assert.deepEqual(built(), [2, 9, 8, 5, 4, 6]);
  move(9);
  visit.update();
  assert(visit.isFloorVisible(8));
  assert(visit.isFloorVisible(9));
  assert(!visit.isFloorVisible(5));
  assert.equal(built().length, 6);
  visit.dispose();
  assert(!visit.isFloorVisible(9));
});

test('leaving cancels deferred furnishing work and the permanent floors and stairs keep their identity', () => {
  const { budget, city, visit, move, built } = visitFixture();
  visit.update();
  const model = city.landmarks.children[0];
  const shell = model.children[0];
  city.navigation.position.x += 250;
  budget.reset(1, 2);
  visit.update();
  assert(!model.visible);
  assert(!visit.isFloorVisible(2));
  assert.equal(interior.advanceLibraryFurnishings(model), 0);
  assert.deepEqual(built(), [2]);
  move(2);
  visit.update();
  assert(visit.isFloorVisible(2));
  assert.equal(model.children[0], shell);
  assert(shell.visible);
  budget.reset(1, 2);
  visit.update();
  assert.deepEqual(built(), [2, 1]);
  visit.dispose();
  budget.reset(1, 2);
  visit.update();
  assert.deepEqual(built(), [2, 1]);
});
