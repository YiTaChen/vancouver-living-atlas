import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { cityModule } from './helpers/city-modules.mjs';
import { disposeGroup } from './helpers/landmark-test-utils.mjs';

const { LibraryChaseCamera } = await import(cityModule('library-camera'));
const { createCentralLibrary } = await import(
  cityModule('assets/civic-central-library')
);
const { createLibraryInterior, setLibraryInteriorLevel } = await import(
  cityModule('assets/library-interior')
);
const v = (x, y, z) => new THREE.Vector3(x, y, z);

test('library stops the long mobile camera before the shop wall and the floor above Borrowing Services', () => {
  const shell = createCentralLibrary(false),
    inside = createLibraryInterior();
  setLibraryInteriorLevel(inside, 2);
  try {
    for (const [pivot, requested, minimum, maximum] of [
      [v(0.09, 2.33, 19), v(0.18, 8.16, 46.64), 9, 13],
      [v(-0.01, 2.33, 6.88), v(22.41, 8.84, 22.71), 5.9, 7.5],
      [v(-0.01, 2.33, 6.52), v(22.71, 8.85, 21.98), 5, 9],
      [v(0, 7.33, -15.39), v(-24.67, 12.19, -28.26), 8, 15],
    ]) {
      const chase = new LibraryChaseCamera(),
        cam = requested.clone(),
        aim = pivot.clone();
      const arm = chase.apply(pivot, cam, aim, shell, inside, 2, 1 / 60, true);
      assert.ok(arm > minimum && arm < maximum, `clear boom ${arm} m`);
      assert.ok(Math.abs(cam.distanceTo(pivot) - arm) < 1e-6);
      assert.ok(requested.distanceTo(pivot) > 28);
      assert.ok(aim.equals(pivot), 'constant camera angle toward the walker');
    }
    const pivot = v(0, 2.33, 19),
      wanted = v(0.12, 3.1, 23.1),
      actual = wanted.clone();
    assert.equal(
      new LibraryChaseCamera().apply(
        pivot,
        actual,
        pivot.clone(),
        shell,
        inside,
        2,
        1 / 60,
        true,
      ),
      undefined,
    );
    assert.ok(
      actual.equals(wanted),
      'a regular clear indoor four-metre view is unchanged',
    );
  } finally {
    disposeGroup(shell);
    disposeGroup(inside);
  }
});

test('library camera recovers its original 28 m over several frames when backing out of geometry', () => {
  const chase = new LibraryChaseCamera(),
    wall = new THREE.Mesh(
      new THREE.BoxGeometry(40, 18, 0.2),
      new THREE.MeshBasicMaterial(),
    );
  wall.position.set(0, 3, -3);
  const pivot = v(0, 1.13, 0),
    long = v(0, 1.13, -28),
    aim = pivot.clone(),
    eye = long.clone();
  const initial = chase.apply(
    pivot,
    eye,
    aim,
    wall,
    undefined,
    2,
    1 / 60,
    true,
  );
  assert.ok(initial > 2.5 && initial < 2.8);
  let previous = initial;
  for (let i = 0; i < 120; i++) {
    eye.copy(long);
    chase.apply(pivot, eye, aim, undefined, undefined, null, 1 / 60, false);
    const arm = eye.distanceTo(pivot);
    assert.ok(arm >= previous && arm - previous < 2.4);
    previous = arm;
  }
  assert.ok(eye.equals(long));
  assert.ok(aim.equals(pivot));
  // A new first/third-person transition starts from the current safe shot.
  chase.reset();
  eye.copy(long);
  assert.equal(
    chase.apply(pivot, eye, aim, undefined, undefined, null, 1 / 60, true),
    undefined,
  );
  assert.ok(eye.equals(long));
  disposeGroup(wall);
});

test('the city visit follows the active library LOD and excludes sign faces and adjacent city geometry', async () => {
  const { LibraryVisit } = await import(cityModule('library-visit'));
  const wall = (z) => {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(12, 8, 0.2),
      new THREE.MeshBasicMaterial(),
    );
    mesh.position.set(0, 3, z);
    return mesh;
  };
  const city = { settings: { buildings: true }, landmarks: new THREE.Group() };
  const near = wall(-4),
    ultra = wall(-7),
    adverts = wall(-1),
    unrelated = wall(-2),
    inside = new THREE.Group();
  adverts.userData.cameraCollision = false;
  inside.add(adverts);
  city.landmarks.add(near, ultra, unrelated, inside);
  const landmark = {
    medium: near,
    ultra,
    bounds: new THREE.Box3(v(-8, -2, -10), v(8, 8, 1)),
  };
  const visitor = new LibraryVisit(city, landmark);
  visitor.group = inside;
  visitor.level = 2;
  const pivot = v(0, 1.13, 0),
    requested = v(0, 1.13, -12);
  try {
    ultra.visible = false;
    let eye = requested.clone();
    const mediumArm = visitor.constrainCamera(
      pivot,
      eye,
      pivot.clone(),
      1 / 60,
      true,
    );
    assert.ok(
      mediumArm > 3.5 && mediumArm < 3.8,
      'hall and street sign do not shorten the arm',
    );
    near.visible = false;
    ultra.visible = true;
    eye = requested.clone();
    const ultraArm = visitor.constrainCamera(
      pivot,
      eye,
      pivot.clone(),
      1 / 60,
      true,
    );
    assert.ok(
      ultraArm > 6.5 && ultraArm < 6.8,
      'use the visible Ultra geometry',
    );
    city.settings.buildings = false;
    visitor.resetCamera();
    eye = requested.clone();
    assert.equal(
      visitor.constrainCamera(pivot, eye, pivot.clone(), 1 / 60, true),
      undefined,
    );
    assert.ok(eye.equals(requested));
  } finally {
    disposeGroup(city.landmarks);
  }
});

test('transparent curtain walls stop the camera while the three public door openings and Homer bridge stay passable', () => {
  const inside = createLibraryInterior(),
    shell = createCentralLibrary(false);
  const { children } = inside;
  assert.equal(
    children.filter(
      (c) => c.material?.transparent && c.userData.cameraCollision === true,
    ).length,
    1,
    'batch the glass in one draw',
  );
  const sweep = (start, end) => {
    const p = v(...start),
      eye = v(...end);
    const arm = new LibraryChaseCamera().apply(
      p,
      eye,
      p.clone(),
      shell,
      inside,
      2,
      1 / 60,
      true,
    );
    return arm;
  };
  try {
    assert.equal(sweep([0, 2.88, 9.8], [0, 2.88, 12.5]), undefined);
    assert.ok(
      sweep([4.3, 2.88, 9.8], [4.3, 2.88, 12.5]) < 1.3,
      'a fixed window beside the main door',
    );
    assert.equal(sweep([-34.8, 0.58, 18.15], [-32.1, 0.58, 18.15]), undefined);
    assert.equal(sweep([36.3, 2.78, 19.1], [33.7, 2.78, 19.1]), undefined);
    assert.equal(sweep([12, 7.85, -22], [12, 7.85, -24.5]), undefined);
    assert.ok(
      sweep([0, 7.85, -22], [0, 7.85, -24.5]) < 1,
      'permanent glazed wall beside a reading bridge',
    );
  } finally {
    disposeGroup(inside);
    disposeGroup(shell);
  }
});
