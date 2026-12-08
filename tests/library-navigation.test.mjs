import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { cityModule } from './helpers/city-modules.mjs';

const {
  LIBRARY_CORE,
  LIBRARY_LEVELS,
  LIBRARY_STAIRS,
  libraryFloorY,
  libraryGalleryZ,
} = await import(cityModule('assets/library-interior-layout'));
const { LIBRARY_CONCOURSE_STATIONS, libraryConcourseY } = await import(
  cityModule('library-concourse')
);
const { LIBRARY_WALK_ID, libraryLocalFoot, libraryWalkFoot } = await import(
  cityModule('library-navigation')
);
const { CIVIC_LANDMARK_SITES } = await import(
  cityModule('civic-landmark-sites')
);
const { project } = await import(cityModule('geo'));
const { StreetNavigation } = await import(cityModule('navigation'));
const site = CIVIC_LANDMARK_SITES['central-library'].placement;
const [cx, cz] = project([site.lon, site.lat]);

function world(x, z) {
  return [
    cx + Math.cos(site.yaw) * x + Math.sin(site.yaw) * z,
    cz - Math.sin(site.yaw) * x + Math.cos(site.yaw) * z,
  ];
}
function walker() {
  const [x, z] = world(-56.5, -0.5);
  const nav = Object.assign(Object.create(StreetNavigation.prototype), {
    mode: 'walk',
    position: new THREE.Vector3(x, 23.5, z),
    surface: 'ground',
    speed: 0,
    // The public fixture retains the same city-wide, originally solid library footprint.
    // Inside the surveyed structure a missing authored floor must never unlock the building.
    e: { data: {}, onLand: () => true, elevation: () => 23.5 },
    collisions: new Map(),
    reachableDeck: () => undefined,
    groundSurface: { sample: () => 23.5 },
  });
  nav.go = function (lx, lz) {
    const [x, z] = world(lx, lz);
    this.move(x - this.position.x, z - this.position.z);
    assert.ok(
      Math.hypot(this.position.x - x, this.position.z - z) < 1e-5,
      'Blocked walking to local ' + lx + ', ' + lz + ' at y=' + this.position.y,
    );
  };
  nav.height = (level) =>
    assert.ok(
      Math.abs(nav.walkingHeight() - site.baseY - libraryFloorY(level)) < 1e-4,
    );
  return nav;
}

test('Robson plaza leads through both doors to every storey and back out to Georgia on foot', () => {
  const n = walker();
  for (const p of [
    [-55, -0.5],
    [-47, 9.5],
    [-40, 15],
    [-33.6, 18],
    [-22, 19],
    [0, 19],
    [0, 0],
  ])
    n.go(...p);
  n.height(2);
  assert.equal(n.surfaceId, LIBRARY_WALK_ID);
  assert.equal(n.clearGround(n.position.x, n.position.z, 'drive'), false);
  assert.equal(n.switchStreetMode('drive'), false);
  // Reach the top landing of the public stair down to the conference level.
  n.go(5, 0);
  n.go(5, -16);
  n.go(0, -16);
  n.go(0, -2);
  n.height(1);
  for (const level of LIBRARY_LEVELS.slice(1)) {
    n.go(0, -15);
    n.height(level);
    if (level !== 9) {
      n.go(7, -15);
      n.go(7, -2);
      n.go(0, -2);
    }
  }
  for (let level = 8; level >= 2; level--) {
    n.go(0, -2);
    n.height(level);
    if (level !== 2) {
      n.go(7, -2);
      n.go(7, -15);
      n.go(0, -15);
    }
  }
  for (const p of [
    [0, 0],
    [0, 19],
    [20, 19],
    [35, 19],
    [42, 15],
    [50, 8.5],
    [57.5, 1.5],
  ])
    n.go(...p);
  assert.equal(n.surfaceId, undefined);
});

test('public floor footprint blocks exterior walls, shelves, the stairwell sides and unsupported drops', () => {
  const y = libraryFloorY(2);
  assert.equal(libraryLocalFoot(-19.5, -0.7, y), null);
  assert.equal(libraryLocalFoot(10, LIBRARY_CORE.maxZ, y), null);
  assert.equal(libraryLocalFoot(-33.6, 15, -1.1), null);
  assert.equal(libraryLocalFoot(35, 22.5, 1.1), null);
  assert.equal(libraryLocalFoot(LIBRARY_STAIRS.minX, -8, y), null);
  assert.equal(libraryLocalFoot(LIBRARY_STAIRS.dividerX, -8.5, y + 2.5), null);
  assert.equal(libraryLocalFoot(0, -8.5, y), null);
  assert.equal(
    libraryLocalFoot(0, -8.5, libraryFloorY(8) + 2.5),
    libraryFloorY(8) + 2.5,
  );
  assert.equal(
    libraryLocalFoot(0, LIBRARY_STAIRS.bottomZ - 0.1, libraryFloorY(9)),
    null,
  );
  assert.equal(libraryLocalFoot(0, 18, libraryFloorY(8)), null);
  // Glass bridges and their curved reading gallery only connect on the public collection floors.
  for (let level = 3; level <= 6; level++) {
    assert.equal(
      libraryLocalFoot(12, -27, libraryFloorY(level)),
      libraryFloorY(level),
    );
    assert.equal(
      libraryLocalFoot(12, -31, libraryFloorY(level)),
      libraryFloorY(level),
    );
    assert.equal(libraryLocalFoot(13.62, -27, libraryFloorY(level)), null);
  }
  assert.equal(libraryLocalFoot(12, -27, libraryFloorY(7)), undefined);
  assert.equal(libraryWalkFoot(0, 0), undefined);
});

test('each sloped concourse triangle and both apron street seams support the visual surface', () => {
  const stations = LIBRARY_CONCOURSE_STATIONS;
  const p = (s, z) => [
    s.x,
    z,
    s.y + s.crossSlope * (z - (s.minZ + s.maxZ) / 2),
  ];
  for (let i = 1; i < stations.length; i++) {
    const a = stations[i - 1],
      b = stations[i],
      a0 = p(a, a.minZ),
      a1 = p(a, a.maxZ),
      b0 = p(b, b.minZ),
      b1 = p(b, b.maxZ);
    for (const [s, t, u] of [
      [a0, b0, b1],
      [a0, b1, a1],
    ]) {
      const at = s.map((v, j) => v * 0.28 + t[j] * 0.41 + u[j] * 0.31);
      assert.ok(Math.abs(libraryConcourseY(at[0], at[1]) - at[2]) < 1e-7);
    }
  }
  // Finished-source sidewalk samples at each plaza mouth (not bare DEM).
  for (const [x, z, y] of [
    [-56, -4, 23.68],
    [-56, -0.5, 23.5],
    [-56, 3, 23.33],
    [57, -2, 27.08],
    [57, 1.5, 26.95],
    [57, 5, 26.76],
  ])
    assert.ok(Math.abs(site.baseY + libraryConcourseY(x, z) - y) < 0.05);
});

test('diagonal touch motion slides along a shelf instead of sticking or crossing its front', () => {
  const n = walker(),
    levelY = site.baseY + libraryFloorY(2);
  const [fromX, fromZ] = world(-18.6, -2),
    [aimX, aimZ] = world(-20, -0.6);
  n.position.set(fromX, levelY, fromZ);
  n.surfaceId = LIBRARY_WALK_ID;
  n.move(aimX - fromX, aimZ - fromZ);
  const [expectedX, expectedZ] = world(-18.6, -0.6);
  assert.ok(
    Math.hypot(n.position.x - expectedX, n.position.z - expectedZ) < 1e-6,
  );
  n.height(2);
});

test('the visitor lift transfers only a walking visitor facing a real bank to the same supported landing', () => {
  const n = walker(),
    [x, z] = world(3.4, -19.6);
  n.position.set(x, site.baseY + libraryFloorY(2), z);
  n.yaw = site.yaw + Math.PI;
  n.blur = () => {};
  let refresh = 0;
  n.update = () => {
    refresh++;
  };
  assert.equal(n.libraryLiftLevel(), null);
  n.surfaceId = LIBRARY_WALK_ID;
  assert.equal(n.libraryLiftLevel(), null);
  n.e.libraryVisit = { isFloorVisible: () => true, update() {} };
  assert.equal(n.libraryLiftLevel(), 2);
  assert.equal(n.useLibraryLift(2), false);
  assert.equal(n.useLibraryLift(1.5), false);
  assert.equal(n.useLibraryLift(10), false);
  for (const level of [1, 3, 4, 5, 6, 7, 8, 9, 2]) {
    assert.equal(n.useLibraryLift(level), true);
    assert.equal(n.libraryLiftLevel(), level);
    assert.equal(n.position.x, x);
    assert.equal(n.position.z, z);
    n.height(level);
  }
  assert.equal(refresh, 9);
  n.yaw = site.yaw;
  assert.equal(n.useLibraryLift(8), false);
  n.yaw = site.yaw + Math.PI;
  n.position.y += 0.45;
  assert.equal(n.useLibraryLift(8), false);
  n.position.y -= 0.45;
  n.mode = 'drive';
  assert.equal(n.useLibraryLift(8), false);
  n.mode = 'walk';
  n.walkSeat = {};
  assert.equal(n.useLibraryLift(8), false);
  n.walkSeat = null;
  const [rx, rz] = world(0, -1.5);
  n.position.set(rx, site.baseY + libraryFloorY(2), rz);
  assert.equal(n.useLibraryLift(8), false);
});

test('roof terrace doors remain open while glass, floor directories and the concourse cafe have body clearance', () => {
  const y = libraryFloorY(9);
  // No physical floor beside the upper grand stair, or at the bottom end of the double-height void.
  for (const [x, z] of [
    [5, -8.5],
    [-5, -6],
    [0, -2.4],
  ])
    assert.equal(libraryLocalFoot(x, z, y), null);
  for (const x of [-14, 0, 14])
    assert.equal(libraryLocalFoot(x, -1.7, y), null);
  for (const x of [-9, 9]) assert.equal(libraryLocalFoot(x, -1.7, y), y);
  for (const level of LIBRARY_LEVELS)
    assert.equal(libraryLocalFoot(6, 2.02, libraryFloorY(level)), null);
  for (const [x, z] of [
    [-16, 28.52],
    [0, 30],
    [16, 29.4],
  ])
    assert.equal(libraryLocalFoot(x, z), null);
});

test('all four upper reading galleries can be traversed from the first bridge to the second and back to the stacks', () => {
  const middle = (x) =>
    libraryGalleryZ(x, 'outer') * 0.35 + libraryGalleryZ(x, 'inner') * 0.65;
  for (const level of [3, 4, 5, 6]) {
    const n = walker(),
      [x, z] = world(-12, -21);
    n.position.set(x, site.baseY + libraryFloorY(level), z);
    n.surfaceId = LIBRARY_WALK_ID;
    n.go(-12, middle(-12));
    for (let lx = -11.5; lx <= 12; lx += 0.5) n.go(lx, middle(lx));
    n.go(12, -21);
    n.height(level);
    assert.equal(
      libraryLocalFoot(0, libraryGalleryZ(0, 'inner'), libraryFloorY(level)),
      null,
    );
  }
});
