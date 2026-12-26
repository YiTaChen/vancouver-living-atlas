import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { cityModule } from './helpers/city-modules.mjs';
import {
  actualTrain,
  station,
  routes,
  ridePath,
} from './helpers/skytrain-geometry.mjs';
import { cityElevation } from './helpers/city-elevation.mjs';
const { SkyTrainStationOwner } = await import(cityModule('skytrain-stations'));
const { SkyTrainWorldTravel } = await import(
  cityModule('skytrain-world-travel')
);
const { CityInteractions } = await import(cityModule('city-interactions'));
const { TravelCameraCollision, TRAVEL_PITCH_LIMIT, travelLookDirection } =
  await import(cityModule('travel-camera-collision'));
const UP = new THREE.Vector3(0, 1, 0);
const stationIds = [
  'waterfront',
  'burrard',
  'granville',
  'stadium-chinatown',
  'main-street-science-world',
  'vancouver-city-centre',
  'yaletown-roundhouse',
];
function controller(train, seat, options = {}) {
  const camera = new THREE.PerspectiveCamera(
      65,
      options.aspect ?? 1.6,
      0.05,
      10000,
    ),
    attributes = new Map(),
    city = {
      camera,
      settings: { mode: 'walk' },
      controls: { target: new THREE.Vector3() },
      renderer: {
        domElement: {
          setAttribute: (key, value) => attributes.set(key, value),
        },
      },
      navigation: {
        position: new THREE.Vector3(),
        walker: { group: new THREE.Group(), setSeated() {}, update() {} },
      },
    },
    collision = new TravelCameraCollision();
  let calls = 0;
  const view = Object.assign(Object.create(SkyTrainWorldTravel.prototype), {
    city,
    phase: 'riding',
    occupied: {},
    train,
    cabinSeat: seat,
    cabinFoot: seat?.position ??
      train?.passengerSpace.doorSpawn('left') ?? [0, 0, 0],
    yaw: seat?.yaw ?? 0,
    lookYaw: 0,
    pitch: -0.03,
    distanceView: options.distance ?? 4,
    avatarSeated: false,
    cameraCollision: {
      resolve(...args) {
        calls++;
        return collision.resolve(...args);
      },
    },
  });
  return { view, city, attributes, collision, calls: () => calls };
}
test('snow shelter follows passenger floors, including above-ground halls and outdoor aprons', () => {
  const { view, city } = controller();
  city.settings.buildings = true;
  view.phase = 'station';
  view.occupied = null;
  for (const [surfaceId, radius] of [
    ['granville-granville-street-street-apron', 0],
    ['granville-original-ticket-hall', 40],
    ['granville-seymour-stairs:step:10', 40],
    ['waterfront-heritage-hall', 40],
    ['main-expo', 7],
    ['stadium-expo', 7],
    ['burrard-park-street', 0],
  ]) {
    view.foot = { surfaceId };
    assert.equal(view.stationSnowShelter, radius, surfaceId);
  }
  view.foot = { surfaceId: 'waterfront-heritage-hall' };
  city.settings.mode = 'orbit';
  assert.equal(view.stationSnowShelter, 0);
  city.settings.mode = 'walk';
  view.phase = 'riding';
  assert.equal(view.stationSnowShelter, 0);
});
function anchors(view, seat) {
  const feet = new THREE.Vector3(...view.interactionOrigin),
    quaternion = view.city.navigation.walker.group.quaternion,
    frame = view.aboard ? view.train.passengerFrame : view.owner.group,
    up = UP.clone().applyQuaternion(
      frame.getWorldQuaternion(new THREE.Quaternion()),
    ),
    forward = new THREE.Vector3(0, 0, 1).applyQuaternion(quaternion);
  return {
    feet,
    up,
    head: feet.clone().addScaledVector(up, seat ? seat.seatHeight + 0.9 : 1.8),
    soles: feet
      .clone()
      .addScaledVector(up, 0.12)
      .addScaledVector(forward, seat ? 0.45 : 0),
  };
}
function expectedDirection(view) {
  const direction = travelLookDirection(
    view.yaw + view.lookYaw + (view.aboard ? 0 : view.owner.yaw),
    view.distanceView >= 2
      ? -Math.atan(0.28) - THREE.MathUtils.clamp(-view.pitch, -0.22, 1.1)
      : view.pitch,
  );
  if (view.aboard)
    direction.applyQuaternion(
      view.train.passengerFrame.getWorldQuaternion(new THREE.Quaternion()),
    );
  return direction;
}
function surfaceCentre(vertices) {
  const centre = new THREE.Vector3();
  for (const corner of vertices) centre.add(new THREE.Vector3(...corner));
  return centre.divideScalar(vertices.length).toArray();
}
function assertStableChase(h, seat, label, checkFraming = true) {
  const yaw = h.view.yaw,
    lookYaw = h.view.lookYaw,
    requestedDistance = h.view.distanceView;
  h.view.updateCamera();
  h.city.camera.updateMatrixWorld(true);
  const points = anchors(h.view, seat),
    camera = h.city.camera,
    pivot = points.feet
      .clone()
      .addScaledVector(points.up, seat ? seat.seatHeight + 0.43 : 1.13),
    direction = expectedDirection(h.view),
    expected = pivot
      .clone()
      .addScaledVector(direction, -Math.min(14, requestedDistance)),
    requestedPose = camera.position.distanceTo(expected) < 1e-7;
  assert.equal(h.attributes.get('data-camera-view'), 'third-person', label);
  assert(
    camera.position.toArray().every(Number.isFinite),
    `${label}: actual camera pose must be finite`,
  );
  assert(
    camera.getWorldDirection(new THREE.Vector3()).dot(direction) > 0.999999,
    `${label}: camera cannot reverse or choose a side view`,
  );
  assert.equal(
    h.view.yaw,
    yaw,
    `${label}: rendering never rotates the pedestrian`,
  );
  assert.equal(h.view.lookYaw, lookYaw);
  assert.equal(h.view.distanceView, requestedDistance);
  assert(h.city.navigation.position.distanceTo(points.feet) < 1e-7, label);
  if (h.view.owner?.geometryData.authoredInterior)
    assert.equal(
      Boolean(h.view.owner.group.userData.stationCutaway),
      false,
      'the walking camera keeps the authored roof in its collision geometry',
    );
  assert(camera.fov >= 55 - 1e-8 && camera.fov <= 100);
  if (checkFraming && requestedPose) {
    assert(h.city.navigation.walker.group.visible, label);
    for (const point of [points.head, points.soles]) {
      const projected = point.clone().project(camera);
      assert(projected.toArray().every(Number.isFinite), label);
      assert(
        Math.abs(projected.x) < 1 &&
          Math.abs(projected.y) < 1 &&
          projected.z > -1 &&
          projected.z < 1,
        `${label}: body remains framed ${projected.toArray().join(',')}`,
      );
    }
  }
  return { camera, pivot, expected, requestedPose };
}

test('Waterfront Howe low roof contracts third person without changing view, and the arm returns smoothly', () => {
  const owner = new SkyTrainStationOwner(
      station('waterfront'),
      cityElevation,
      'balanced',
      true,
    ),
    roof = owner.data.parts.find(
      ({ id }) => id === 'waterfront-howe-middle-junction-ceiling',
    ),
    h = controller(null, null),
    foot = owner.floorAt(
      [roof.position[0], roof.position[1] - 2.65, roof.position[2]],
      'waterfront-howe-middle-junction',
    ),
    step = 1 / 60;
  assert(foot && owner.isClearFoot(foot));
  Object.assign(h.view, {
    occupied: null,
    phase: 'station',
    owner,
    foot,
    pitch: -Math.PI / 18,
  });
  const underside = roof.position[1] - roof.size[1] / 2,
    localCamera = (position) => owner.group.worldToLocal(position.clone());
  try {
    const { camera, pivot, expected } = assertStableChase(h, null, 'Howe');
    const blockedArm = camera.position.distanceTo(pivot),
      fov = camera.fov;
    assert(localCamera(expected).y > underside, 'requested pose hits the roof');
    assert(
      localCamera(camera.position).y < underside - 0.1,
      'the rendered camera remains clear below the actual ceiling',
    );
    assert(blockedArm > 1.5 && blockedArm < 3.5, String(blockedArm));
    assert(h.calls() > 0, 'the production camera queries the roof geometry');
    assert(h.city.navigation.walker.group.visible);

    owner.group.visible = false;
    h.view.updateCamera(step);
    const releasedArm = camera.position.distanceTo(pivot);
    assert(releasedArm >= blockedArm && releasedArm < 3.9);
    for (let frame = 0; frame < 60; frame++) {
      h.view.updateCamera(step);
      assert.equal(h.attributes.get('data-camera-view'), 'third-person');
      assert.equal(h.view.distanceView, 4);
      assert.equal(camera.fov, fov);
    }
    assert(camera.position.distanceTo(expected) < 0.05);

    owner.group.visible = true;
    h.view.updateCamera(step);
    assert(
      localCamera(camera.position).y < underside - 0.1,
      'an obstruction immediately limits the arm again',
    );
    assert.equal(camera.fov, fov);
    assert.equal(h.view.distanceView, 4);
  } finally {
    owner.dispose();
  }
});

test('walking toward a wall starts boom retraction before the current chase ray is blocked', () => {
  const h = controller(null, null),
    group = new THREE.Group(),
    wall = new THREE.Mesh(
      new THREE.BoxGeometry(0.3, 3, 0.2),
      new THREE.MeshBasicMaterial(),
    );
  wall.position.set(0.48, 1.5, -1.8);
  group.add(wall);
  const owner = {
    group,
    yaw: 0,
    toWorld: (point) => point.position,
    walk: (point, dx, dz) => ({
      ...point,
      position: [
        point.position[0] + dx,
        point.position[1],
        point.position[2] + dz,
      ],
    }),
  };
  const footAt = (x) => ({ surfaceId: 'flat-corridor', position: [x, 0, 0] });
  Object.assign(h.view, {
    occupied: null,
    phase: 'station',
    owner,
    foot: footAt(0),
    pitch: 0,
  });
  const boom = () =>
    h.city.camera.position.distanceTo(
      new THREE.Vector3(h.view.foot.position[0], 1.13, 0),
    );
  try {
    h.view.updateCamera(0.04);
    assert(Math.abs(boom() - 4) < 1e-6);

    // At x=0.10 the actual 4 m arm still clears the wall. The next walkable
    // position does not, so the camera begins moving now while speed is known.
    h.view.foot = footAt(0.1);
    h.view.updateCamera(0.04);
    const anticipated = boom();
    assert(anticipated > 2.5 && anticipated < 3.5, String(anticipated));

    h.view.foot = footAt(0.2);
    h.view.updateCamera(0.04);
    assert(boom() < 2 && boom() > 1, String(boom()));
    assert(anticipated - boom() < 1.6);
    assert.equal(h.view.distanceView, 4);
    assert.equal(h.city.camera.fov, 55);
    assert.equal(h.attributes.get('data-camera-view'), 'third-person');
  } finally {
    wall.geometry.dispose();
    wall.material.dispose();
  }
});

test('first-person eye clears a low obstacle independently of station walking position or look', () => {
  const owner = new SkyTrainStationOwner(
      station('waterfront'),
      cityElevation,
      'balanced',
      true,
    ),
    h = controller(null, null, { distance: 0.8 }),
    floor = owner.geometryData.floors.find(
      ({ id }) => id === 'waterfront-howe-middle-junction',
    ),
    foot = owner.floorAt(surfaceCentre(floor.vertices), floor.id),
    beam = new THREE.Mesh(
      new THREE.BoxGeometry(0.5, 0.1, 0.5),
      new THREE.MeshBasicMaterial(),
    );
  assert(foot && owner.isClearFoot(foot));
  beam.position.fromArray(foot.position).y += 1.58;
  owner.group.add(beam);
  Object.assign(h.view, {
    occupied: null,
    phase: 'station',
    owner,
    foot,
    yaw: 0.7,
    pitch: -0.2,
  });
  try {
    h.view.updateCamera(1 / 60);
    const camera = h.city.camera,
      footY = h.view.interactionOrigin[1];
    assert(
      camera.position.y < footY + 1.53,
      'the eye stays on the near side of the obstructing beam',
    );
    assert(camera.position.y > footY + 1.15, 'eye keeps a usable height');
    assert.equal(h.attributes.get('data-camera-view'), 'first-person');
    assert.equal(camera.fov, 65);
    assert(
      camera
        .getWorldDirection(new THREE.Vector3())
        .dot(expectedDirection(h.view)) > 0.999999,
    );
    assert.deepEqual(
      h.city.navigation.position.toArray(),
      h.view.interactionOrigin,
    );
    assert.equal(h.view.distanceView, 0.8);
  } finally {
    owner.group.remove(beam);
    beam.geometry.dispose();
    beam.material.dispose();
    owner.dispose();
  }
});

test('first-person view eases the height of an actual Howe step in either direction', () => {
  const owner = new SkyTrainStationOwner(
      station('waterfront'),
      cityElevation,
      'balanced',
      true,
    ),
    stairs = owner.geometryData.connections.find(
      ({ id }) => id === 'waterfront-howe-upper-stairs',
    ),
    positions = [10, 11].map((index) =>
      owner.floorAt(
        surfaceCentre(stairs.treads[index].vertices),
        `${stairs.id}:step:${index}`,
      ),
    ),
    step = 1 / 60;
  try {
    assert(positions.every((foot) => foot && owner.isClearFoot(foot)));
    for (const [start, end] of [positions, [...positions].reverse()]) {
      const h = controller(null, null, { distance: 0.8 });
      Object.assign(h.view, {
        occupied: null,
        phase: 'station',
        owner,
        foot: start,
      });
      h.view.updateCamera(step);
      const before = h.city.camera.position.y,
        delta = end.position[1] - start.position[1],
        expected = before + delta;
      h.view.foot = end;
      h.view.updateCamera(step);
      const moved = h.city.camera.position.y - before;
      assert(Math.sign(moved) === Math.sign(delta));
      assert(
        Math.abs(moved) < Math.abs(delta),
        'the physical tread rise is not a one-frame eye jump',
      );
      assert(
        Math.abs(moved - delta) < 0.14,
        'eye stays near the true body height',
      );
      assert.deepEqual(
        h.city.navigation.position.toArray(),
        h.view.interactionOrigin,
      );
      for (let frame = 0; frame < 30; frame++) h.view.updateCamera(step);
      assert(Math.abs(h.city.camera.position.y - expected) < 0.01);
      assert.equal(h.city.camera.fov, 65);
      assert.equal(h.attributes.get('data-camera-view'), 'first-person');
    }
  } finally {
    owner.dispose();
  }
});

// Adjacent 40 ms walking samples at the affected public door/stairs. Main's
// tread pair follows the same rise after rotating its east flights off the tracks.
for (const [id, samples] of [
  [
    'granville',
    [
      ['granville-dunsmuir-lower-hub', [85.13954, -26, 51.06]],
      ['granville-dunsmuir-lower-hub', [85.03954, -26, 51.06]],
    ],
  ],
  [
    'main-street-science-world',
    [
      [
        'main-street-science-world-east-public-stairs-flight-2:step:1',
        [0.85, 5.99503, 48.19],
      ],
      [
        'main-street-science-world-east-public-stairs-flight-2:step:0',
        [0.85, 5.8408, 48.29],
      ],
    ],
  ],
  [
    'vancouver-city-centre',
    [
      ['vcc-canada-public-descent-flight-1:step:0', [8.937, -6.40278, -37.2]],
      ['vcc-canada-public-descent-flight-1:step:1', [8.8385, -6.55556, -37.2]],
    ],
  ],
]) {
  test(`first-person eye remains at walking height through the recorded ${String(id)} transition`, () => {
    const owner = new SkyTrainStationOwner(
      station(id),
      cityElevation,
      'balanced',
      true,
      // The east stationhouse attaches to a paved street above bare terrain.
      id === 'main-street-science-world' ? () => 6.05 : cityElevation,
    );
    try {
      const feet = samples.map(([surface, point]) =>
        owner.floorAt(point, surface),
      );
      assert(feet.every((foot) => foot && owner.isClearFoot(foot)));
      for (const sequence of [feet, [...feet].reverse()]) {
        const h = controller(null, null, { distance: 0 });
        Object.assign(h.view, { occupied: null, phase: 'station', owner });
        let previous;
        for (const foot of sequence) {
          h.view.foot = foot;
          h.view.updateCamera(0.04);
          const eye = h.city.camera.position.clone();
          const height = eye.y - h.view.interactionOrigin[1];
          assert(
            Math.abs(height - 1.65) <= 0.12 + 1e-6,
            `eye height ${height} m`,
          );
          if (previous)
            assert(
              eye.distanceTo(previous) < 0.19,
              'a single tread cannot collapse the eye to the torso',
            );
          previous = eye;
        }
      }
    } finally {
      owner.dispose();
    }
  });
}

test('real station camera modes raise only the active floor-footprint opening and clear it immediately on first person, city exit and placement', () => {
  const owner = new SkyTrainStationOwner(
      station('waterfront'),
      cityElevation,
      'balanced',
      true,
    ),
    h = controller(null, null),
    calls = [],
    link = owner.geometryData.authoredInterior.publicInteriorLinks[0],
    floor = owner.geometryData.floors.find((f) => f.id === link.surfaceId),
    end = new THREE.Vector3(...floor.vertices[1])
      .add(new THREE.Vector3(...floor.vertices[2]))
      .multiplyScalar(0.5),
    start = new THREE.Vector3(...floor.vertices[0])
      .add(new THREE.Vector3(...floor.vertices[3]))
      .multiplyScalar(0.5),
    outward = end.clone().sub(start).normalize(),
    release = owner.floorAt(
      start.clone().addScaledVector(outward, 0.4).toArray(),
      floor.id,
    );
  assert(release && owner.isClearFoot(release));
  Object.assign(h.view, {
    occupied: null,
    phase: 'station',
    owner,
    foot: release,
    station: 'waterfront',
    cabinSeat: null,
    stationSeat: null,
    keys: new Set(),
    axes: { x: 0, y: 0 },
    openings: {
      setViewCutaway: (active, ceiling, camera) =>
        calls.push({ owner: active, ceiling, camera: camera?.clone() }),
    },
    clearInput() {
      this.keys.clear();
      this.axes = { x: 0, y: 0 };
    },
    publish() {},
    resetSeat() {},
    clearTube() {},
  });
  Object.assign(h.city, {
    elevation: cityElevation,
    onLocalOrbit() {},
    onTravelResume() {},
  });
  h.city.controls.update = () => {};
  Object.assign(h.city.navigation, {
    keys: new Set(),
    cameraDistances: { walk: 0 },
    blur() {
      this.keys.clear();
    },
    setTouchAxes() {},
  });
  try {
    assertStableChase(h, null, 'footprint cutaway retains chase heading');
    assert.equal(calls.at(-1).owner, owner);
    assert.equal(calls.at(-1).ceiling, h.city.camera.position.y + 0.2);
    assert.deepEqual(
      calls.at(-1).camera.toArray(),
      h.city.camera.position.toArray(),
    );
    h.view.distanceView = 0.8;
    h.view.updateCamera();
    assert.equal(calls.at(-1).owner, null);
    assert.equal(calls.at(-1).camera, undefined);
    h.view.distanceView = 7;
    h.view.updateCamera();
    assert.equal(calls.at(-1).owner, owner);
    assert(h.view.setOverview(true));
    assert.equal(calls.at(-1).owner, owner);
    assert(owner.group.userData.stationCutaway);
    h.city.camera.position.y += 37;
    h.view.updateCamera();
    assert.equal(
      calls.at(-1).ceiling,
      h.city.camera.position.y + 0.2,
      'orbit movement updates the actual camera bound',
    );
    assert.deepEqual(
      calls.at(-1).camera.toArray(),
      h.city.camera.position.toArray(),
    );
    assert(h.view.setOverview(false));
    assert.equal(calls.at(-1).owner, owner);
    assert.equal(owner.group.userData.stationCutaway, false);
    h.city.settings.mode = 'drive';
    h.view.updateCamera();
    assert.equal(calls.at(-1).owner, null);
    h.city.settings.mode = 'orbit';
    h.view.occupied = {};
    h.view.updateCamera();
    assert.equal(
      calls.at(-1).owner,
      null,
      'a train passenger cannot cut a station footprint',
    );
    h.view.occupied = null;
    h.city.settings.mode = 'walk';
    h.view.updateCamera();
    assert(
      h.view.leave(),
      'actual supported public connector releases to the city',
    );
    assert.equal(
      h.city.navigation.cameraDistances.walk,
      7,
      'physical station exit restores the requested zoom to the street',
    );
    assert.equal(calls.at(-1).owner, null);
    Object.assign(h.view, {
      phase: 'station',
      owner,
      foot: release,
      station: 'waterfront',
    });
    h.view.updateCamera();
    assert.equal(calls.at(-1).owner, owner);
    assert(h.view.releaseForPlacement());
    assert.equal(calls.at(-1).owner, null);
  } finally {
    owner.dispose();
  }
});

test('normal material registration survives either load order and pending/disposed composer cleanup never replays a stale material', () => {
  const h = controller(null, null),
    registered = [],
    released = [],
    openings = {
      prepareGroundMaterial(material) {
        registered.push(material);
        return () => released.push(material);
      },
    };
  h.view.groundOpeningMaterials = new Map();
  const cancelled = new THREE.MeshNormalMaterial(),
    pending = new THREE.MeshNormalMaterial(),
    disposed = new THREE.MeshNormalMaterial();
  const cancel = h.view.prepareGroundOpeningMaterial(cancelled),
    pendingRelease = h.view.prepareGroundOpeningMaterial(pending);
  h.view.prepareGroundOpeningMaterial(disposed);
  disposed.dispose();
  cancel();
  cancel();
  assert.equal(
    registered.length,
    0,
    'registration before async station loading is deferred',
  );
  h.view.openings = openings;
  h.view.bindGroundOpeningMaterials();
  assert.deepEqual(
    registered,
    [pending],
    'only a still-live composer is replayed after openings creation',
  );
  h.view.bindGroundOpeningMaterials();
  assert.equal(registered.length, 1, 'late replay is idempotent');
  const secondLease = h.view.prepareGroundOpeningMaterial(pending);
  pendingRelease();
  assert.equal(
    released.length,
    0,
    'another live registration retains its shared patch',
  );
  secondLease();
  secondLease();
  assert.deepEqual(released, [pending]);
  const ready = new THREE.MeshNormalMaterial(),
    readyRelease = h.view.prepareGroundOpeningMaterial(ready);
  assert.deepEqual(
    registered,
    [pending, ready],
    'openings-first order binds immediately',
  );
  ready.dispose();
  readyRelease();
  assert.deepEqual(released, [pending, ready]);
  assert.equal(h.view.groundOpeningMaterials.size, 0);
  for (const material of [cancelled, pending, ready]) material.dispose();
});

for (const line of ['expo', 'canada']) {
  test(`${line}: actual seats retain look and zoom while blocked chase rays contract`, async () => {
    const train = await actualTrain(line);
    let occluded = 0;
    try {
      for (const seat of train.passengerSpace.seats)
        for (const distance of [2.05, 4, 8, 14])
          for (const aspect of [1.6, 0.72, 0.46]) {
            const h = controller(train, seat, { distance, aspect });
            const { camera, pivot, expected, requestedPose } =
              assertStableChase(
                h,
                seat,
                `${line}:${seat.id}:${distance}:${aspect}`,
              );
            if (
              h.collision
                .resolve(pivot, expected, [train.group], 0.12)
                .distanceTo(expected) > 0.05
            ) {
              occluded++;
              assert.equal(requestedPose, false);
            }
            const before = camera.position.clone();
            h.view.updateCamera();
            assert(camera.position.distanceTo(before) < 1e-8);
          }
      assert(
        occluded > 0,
        'real cabin walls and chairs exercise blocked chase rays',
      );
    } finally {
      train.dispose();
    }
  });
  test(`${line}: articulated selected cars preserve requested yaw/pitch and seated free look, with true near-vertical first person`, async () => {
    const train = await actualTrain(line),
      seat = train.passengerSpace.seats[0],
      path = ridePath(routes.segments.find((row) => row.lineId === line));
    try {
      for (let car = 0; car < train.carFrames.length; car++) {
        train.selectPassengerCar(car);
        const h = controller(train, seat);
        h.view.lookYaw = 0.73;
        for (const progress of [0, 0.17, 0.47, 0.84, 1]) {
          train.setPathPose(path, progress);
          assertStableChase(h, seat, `${line}:car${car}:${progress}`);
        }
        for (const pitch of [
          -TRAVEL_PITCH_LIMIT,
          -0.3,
          0,
          0.4,
          TRAVEL_PITCH_LIMIT,
        ]) {
          h.view.pitch = pitch;
          assertStableChase(h, seat, `${line}:car${car}:pitch${pitch}`, false);
        }
        h.view.distanceView = 0.8;
        for (const pitch of [-TRAVEL_PITCH_LIMIT, TRAVEL_PITCH_LIMIT]) {
          h.view.pitch = pitch;
          h.view.updateCamera();
          h.city.camera.updateMatrixWorld(true);
          assert(
            h.city.camera
              .getWorldDirection(new THREE.Vector3())
              .dot(expectedDirection(h.view)) > 0.999999,
          );
          assert.equal(h.city.navigation.walker.group.visible, false);
          assert.equal(
            h.view.yaw,
            seat.yaw,
            'seated free look never twists the authored sitting pose',
          );
          assert.equal(h.view.lookYaw, 0.73);
        }
      }
    } finally {
      train.dispose();
    }
  });
}

test('every actual station bench retains a stable rear camera beneath its roof when resized from desktop to portrait', () => {
  for (const id of stationIds) {
    const owner = new SkyTrainStationOwner(
      station(id),
      cityElevation,
      'balanced',
      true,
    );
    try {
      for (const seat of owner.benchSeats()) {
        const h = controller(null, null);
        Object.assign(h.view, {
          occupied: null,
          phase: 'station',
          owner,
          stationSeat: seat,
          cabinSeat: null,
          foot: seat.stand,
          yaw: seat.yaw,
        });
        assertStableChase(h, seat, `${id}:${seat.id}`);
        const before = h.city.camera.position.clone();
        h.city.camera.aspect = 0.46;
        h.city.camera.updateProjectionMatrix();
        assertStableChase(h, seat, `${id}:${seat.id}:resized`);
        assert(
          h.city.camera.position.distanceTo(before) < 1e-8,
          'portrait framing can widen FOV but never orbit the subject',
        );
      }
    } finally {
      owner.dispose();
    }
  }
});

test('all physical station stair routes retain chase heading on ascent and descent through actual treads and roofs', () => {
  let checkedRoutes = 0,
    heightChanges = 0;
  const checkedByStation = {};
  for (const id of stationIds) {
    const owner = new SkyTrainStationOwner(
      station(id),
      cityElevation,
      'balanced',
      true,
    );
    try {
      checkedByStation[id] = owner.streetRoutes().length;
      for (const route of owner.streetRoutes()) {
        checkedRoutes++;
        for (const points of [route.points, [...route.points].reverse()]) {
          const h = controller(null, null);
          Object.assign(h.view, {
            occupied: null,
            phase: 'station',
            owner,
            cabinSeat: null,
            stationSeat: null,
            yaw: 0.7,
            lookYaw: -0.2,
          });
          let previousY;
          for (const point of points) {
            const foot = owner.floorAt(point);
            assert(
              foot && owner.isClearFoot(foot),
              `${id}/${route.entranceId}: unsupported camera route point ${point}; foot ${JSON.stringify(foot)}`,
            );
            h.view.foot = foot;
            if (
              previousY !== undefined &&
              Math.abs(previousY - foot.position[1]) > 0.05
            )
              heightChanges++;
            previousY = foot.position[1];
            assertStableChase(h, null, `${id}:${route.entranceId}:${point[1]}`);
          }
        }
      }
    } finally {
      owner.dispose();
    }
  }
  assert.deepEqual(
    checkedByStation,
    {
      waterfront: 6,
      burrard: 4,
      granville: 6,
      'stadium-chinatown': 3,
      'main-street-science-world': 1,
      'vancouver-city-centre': 1,
      'yaletown-roundhouse': 1,
    },
    'every true walking entrance serves its reachable platform; separate street lifts require native F instead',
  );
  assert.equal(checkedRoutes, 22);
  assert(
    heightChanges > 20,
    'the actual route samples include rising and descending station geometry',
  );
});

class InputCanvas extends EventTarget {
  setAttribute() {}
  focus() {}
  setPointerCapture() {}
}
function dispatch(target, type, values) {
  const event = new Event(type, { cancelable: true });
  Object.assign(event, values);
  target.dispatchEvent(event);
}
test('actual desktop/touch look, pinch, movement and seat interactions keep station camera control', async () => {
  const previous = new Map(
    ['window', 'document', 'Element'].map((key) => [
      key,
      Object.getOwnPropertyDescriptor(globalThis, key),
    ]),
  );
  globalThis.window = new EventTarget();
  globalThis.document = Object.assign(new EventTarget(), {
    hidden: false,
    createElement: () => ({ getContext: () => null }),
  });
  globalThis.Element = InputCanvas;
  try {
    for (const pointerType of ['mouse', 'touch']) {
      const owner = new SkyTrainStationOwner(
          station('main-street-science-world'),
          cityElevation,
          'balanced',
          true,
        ),
        canvas = new InputCanvas(),
        city = {
          scene: new THREE.Scene(),
          camera: new THREE.PerspectiveCamera(65, 1.6, 0.05, 10000),
          elevation: cityElevation,
          data: {},
          uniforms: {
            night: { value: 0 },
            skyTrainReplacement: { value: new THREE.Vector4(-1, 0, 0, 0) },
          },
          settings: {
            mode: 'walk',
            buildings: true,
            trains: false,
            quality: 'balanced',
          },
          controls: { target: new THREE.Vector3(), update() {} },
          onLocalOrbit() {},
          onTravelResume() {},
          renderer: { domElement: canvas },
          navigation: {
            mode: 'orbit',
            position: new THREE.Vector3(),
            walker: { group: new THREE.Group(), setSeated() {}, update() {} },
          },
        },
        view = new SkyTrainWorldTravel(city);
      try {
        const point = owner.streetRoutes()[0].points.at(-1),
          foot = owner.floorAt(point),
          desiredYaw = foot.yaw || 0;
        Object.assign(view, {
          phase: 'station',
          station: owner.data.id,
          owner,
          foot,
          yaw: desiredYaw - 1.1,
          distanceView: 4,
        });
        view.updateCamera();
        dispatch(canvas, 'pointerdown', {
          pointerId: 4,
          pointerType,
          button: 0,
          clientX: 0,
          clientY: 0,
        });
        dispatch(canvas, 'pointermove', {
          pointerId: 4,
          pointerType,
          clientX: -1.1 / 0.004,
          clientY: 0,
        });
        assert(Math.abs(view.lookYaw - 1.1) < 1e-8);
        const beforeDirection = city.camera.getWorldDirection(
            new THREE.Vector3(),
          ),
          before = new THREE.Vector3(...view.interactionOrigin);
        if (pointerType === 'mouse')
          dispatch(window, 'keydown', { code: 'KeyW', repeat: false });
        else view.setTouchAxes(0, 1);
        view.update(0.05);
        const afterDirection = city.camera.getWorldDirection(
            new THREE.Vector3(),
          ),
          displacement = new THREE.Vector3(...view.interactionOrigin).sub(
            before,
          ),
          flatDirection = beforeDirection.clone().setY(0).normalize();
        assert.equal(view.lookYaw, 0);
        assert(Math.abs(view.yaw - desiredYaw) < 1e-8);
        assert(
          afterDirection.dot(beforeDirection) > 0.999999,
          'starting movement retains exactly the view chosen by dragging',
        );
        assert(
          displacement.length() > 0.01,
          'the actual supported station walker moves',
        );
        assert(
          displacement.normalize().dot(flatDirection) > 0.99,
          'forward input follows the visible camera heading',
        );
        // Keep forward held, strafe right and turn the view with the same
        // drag. The body can turn towards the path without steering the eye.
        if (pointerType === 'mouse')
          dispatch(window, 'keydown', { code: 'KeyD', repeat: false });
        else view.setTouchAxes(Math.SQRT1_2, Math.SQRT1_2);
        dispatch(canvas, 'pointermove', {
          pointerId: 4,
          pointerType,
          clientX: -1.1 / 0.004 + 40,
          clientY: 0,
        });
        const forward = city.camera
            .getWorldDirection(new THREE.Vector3())
            .setY(0)
            .normalize(),
          right = forward.clone().cross(UP),
          diagonal = forward.clone().add(right).normalize(),
          start = new THREE.Vector3(...view.interactionOrigin);
        view.update(0.05);
        const step = new THREE.Vector3(...view.interactionOrigin)
          .sub(start)
          .setY(0);
        assert(Math.abs(step.length() - 2.5 * 0.05) < 1e-5);
        assert(step.normalize().dot(diagonal) > 0.9999);
        assert(Math.abs(view.yaw - (desiredYaw - 0.16)) < 1e-8);
        assert.equal(view.lookYaw, 0);
        assert(
          city.camera
            .getWorldDirection(new THREE.Vector3())
            .setY(0)
            .normalize()
            .dot(forward) > 0.9999,
          'maintaining W+D does not rotate the camera',
        );
        assert(
          new THREE.Vector3(0, 0, 1)
            .applyQuaternion(city.navigation.walker.group.quaternion)
            .dot(right) > 0.25,
          'third-person body follows the diagonal independently',
        );
        view.clearInput();
        if (pointerType === 'touch') {
          const touch = (type, pointerId, clientX) =>
              dispatch(canvas, type, {
                pointerId,
                pointerType,
                button: 0,
                clientX,
                clientY: 100,
              }),
            startCamera = city.camera.position.clone(),
            startPitch = view.pitch;
          touch('pointerdown', 12, 100);
          touch('pointerdown', 13, 200);
          touch('pointermove', 13, 340);
          assert(view.distanceView < 2, 'spread reaches first-person zoom');
          assert(city.camera.position.distanceTo(startCamera) > 0.1);
          assert.equal(view.lookYaw, 0, 'two fingers never drag the heading');
          assert.equal(view.pitch, startPitch);
          touch('pointerup', 13, 340);
          touch('pointermove', 12, 110);
          assert(
            Math.abs(view.lookYaw + 0.04) < 1e-8,
            'the remaining finger resumes from its own last coordinates',
          );
          touch('pointercancel', 12, 110);

          touch('pointerdown', 14, 100);
          touch('pointerdown', 15, 450);
          touch('pointermove', 15, 106);
          assert.equal(view.distanceView, 14);
          assert.equal(city.settings.mode, 'walk', 'pinch never opens Orbit');
          assert(view.setOverview(true));
          assert.equal(city.settings.mode, 'orbit');
          assert(view.setOverview(false));
          assert.equal(city.settings.mode, 'walk');
          assert.equal(view.distanceView, 14);
          view.distanceView = 4;
        }
        const seat = owner.benchSeats()[0];
        Object.assign(view, {
          foot: seat.stand,
          stationSeat: null,
          yaw: seat.yaw + 0.4,
          lookYaw: 0,
        });
        view.updateCamera();
        dispatch(canvas, 'pointerdown', {
          pointerId: 8,
          pointerType,
          button: 0,
          clientX: 0,
          clientY: 0,
        });
        dispatch(canvas, 'pointermove', {
          pointerId: 8,
          pointerType,
          clientX: -1 / 0.004,
          clientY: 0,
        });
        const approachHeading = city.camera.getWorldDirection(
          new THREE.Vector3(),
        );
        assert(
          view.sitStation(owner, seat),
          'the actual supported bench approach still authorizes sitting',
        );
        assert.equal(
          view.yaw,
          seat.yaw,
          'the seated body uses the actual chair heading',
        );
        assert(Math.abs(view.lookYaw - 1.4) < 1e-8);
        assert(
          city.camera
            .getWorldDirection(new THREE.Vector3())
            .dot(approachHeading) > 0.999999,
          'sitting preserves the view chosen by real pointer movement while the body turns toward its chair',
        );
        const seatedLook = view.lookYaw;
        dispatch(canvas, 'pointerdown', {
          pointerId: 9,
          pointerType,
          button: 0,
          clientX: 0,
          clientY: 0,
        });
        dispatch(canvas, 'pointermove', {
          pointerId: 9,
          pointerType,
          clientX: -Math.PI / 0.004,
          clientY: 0,
        });
        assert(Math.abs(view.lookYaw - seatedLook - Math.PI) < 1e-8);
        const seatedHeading = city.camera.getWorldDirection(
          new THREE.Vector3(),
        );
        city.skyTrainTravel = view;
        const interactions = new CityInteractions(city);
        try {
          interactions.setInputEnabled(true);
          interactions.update(0, true);
          dispatch(window, 'keydown', {
            code: 'KeyF',
            key: 'f',
            repeat: false,
          });
          assert.equal(
            view.passengerSeated,
            false,
            'the actual F dispatcher safely stands from the real station bench',
          );
          assert.equal(view.lookYaw, 0);
          assert(Math.abs(view.yaw - seat.yaw - seatedLook - Math.PI) < 1e-8);
          assert(
            city.camera
              .getWorldDirection(new THREE.Vector3())
              .dot(seatedHeading) > 0.999999,
            'standing after a half-turn free look cannot flip the camera back toward the seat',
          );
          assert.deepEqual(view.foot.position, seat.stand.position);
        } finally {
          interactions.dispose();
        }
        const cabin = await actualTrain(
            pointerType === 'mouse' ? 'expo' : 'canada',
          ),
          cabinSeat = cabin.passengerSpace.seats[0];
        view.train = cabin;
        city.scene.add(cabin.group);
        cabin.selectPassengerCar(cabin.carFrames.length - 1);
        Object.assign(view, {
          phase: 'riding',
          occupied: {},
          stationSeat: null,
          cabinSeat: null,
          cabinFoot: [...cabinSeat.approaches[0]],
          yaw: cabinSeat.yaw + 0.2,
          lookYaw: 0,
        });
        view.updateCamera();
        dispatch(canvas, 'pointerdown', {
          pointerId: 11,
          pointerType,
          button: 0,
          clientX: 0,
          clientY: 0,
        });
        dispatch(canvas, 'pointermove', {
          pointerId: 11,
          pointerType,
          clientX: -0.7 / 0.004,
          clientY: 0,
        });
        const cabinApproach = city.camera.getWorldDirection(
          new THREE.Vector3(),
        );
        assert(
          view.sitCabin(cabinSeat),
          'the actual selected-car cushion remains safely approachable',
        );
        assert.equal(view.yaw, cabinSeat.yaw);
        assert(Math.abs(view.lookYaw - 0.9) < 1e-8);
        assert(
          city.camera
            .getWorldDirection(new THREE.Vector3())
            .dot(cabinApproach) > 0.999999,
          'the actual Expo/Canada cabin chair cannot force the camera to its own heading',
        );
      } finally {
        view.dispose();
        owner.dispose();
      }
    }
  } finally {
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
});
