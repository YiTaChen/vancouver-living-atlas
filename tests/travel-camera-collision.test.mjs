import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { cityModule } from './helpers/city-modules.mjs';
const { TravelCameraCollision, travelLookDirection, TRAVEL_PITCH_LIMIT } =
  await import(cityModule('travel-camera-collision'));
const { StreetNavigation } = await import(cityModule('navigation'));
const { SkyTrainWorldTravel } = await import(
  cityModule('skytrain-world-travel')
);
const v = (x, y, z) => new THREE.Vector3(x, y, z);
const collision = new TravelCameraCollision();
function box(size, position) {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(...size),
    new THREE.MeshBasicMaterial(),
  );
  mesh.position.set(...position);
  return mesh;
}
function dispose(root) {
  root.traverse((object) => {
    object.geometry?.dispose();
    for (const material of object.material ? [].concat(object.material) : [])
      material.dispose();
  });
}

test('two-sided continuous camera sphere contracts all three axes before actual roof and wall faces', () => {
  const roof = box([12, 0.2, 12], [0, 2.4, 0]),
    wall = box([12, 8, 0.2], [0, 0, -2]);
  const pivot = v(0, 1.1, 0),
    desired = v(0, 4.2, -7);
  const roofSafe = collision.resolve(pivot, desired, [roof]);
  assert(roofSafe.y < 2.12 && roofSafe.y > 2.05, roofSafe.toArray().join(','));
  assert(
    Math.abs(
      (roofSafe.y - pivot.y) / (desired.y - pivot.y) - roofSafe.z / desired.z,
    ) < 1e-8,
    'ceiling contraction also shortens the horizontal boom',
  );
  const wallSafe = collision.resolve(pivot, v(0, 1.1, -7), [wall]);
  assert(wallSafe.z > -1.72 && wallSafe.z < -1.69);
  assert.equal(wallSafe.y, pivot.y);
  const closest = new THREE.Vector3();
  const roofBox = new THREE.Box3().setFromObject(roof);
  roofBox.clampPoint(roofSafe, closest);
  assert(closest.distanceTo(roofSafe) >= 0.18);
  assert.equal(
    roof.material.side,
    THREE.FrontSide,
    'interior collisions do not mutate materials',
  );
  dispose(roof);
  dispose(wall);
});

test('sphere clearance catches a thin edge missed by the centre ray, respects visibility and follows moving local frames', () => {
  const frame = new THREE.Group(),
    edge = box([0.08, 2, 0.08], [0.16, 1, -2]);
  frame.add(edge);
  const pivot = v(0, 1, 0),
    desired = v(0, 1, -5);
  const ray = new THREE.Raycaster(pivot, v(0, 0, -1));
  frame.updateMatrixWorld(true);
  assert.equal(ray.intersectObject(edge).length, 0);
  assert(collision.resolve(pivot, desired, [frame]).z > -2);
  frame.position.x = 10;
  assert(collision.resolve(pivot, desired, [frame]).equals(desired));
  const moved = collision.resolve(v(10, 1, 0), v(10, 1, -5), [frame]);
  assert(moved.z > -2);
  frame.visible = false;
  assert(
    collision.resolve(v(10, 1, 0), v(10, 1, -5), [frame]).equals(v(10, 1, -5)),
  );
  frame.visible = true;
  edge.userData.cameraCollision = false;
  assert(
    collision.resolve(v(10, 1, 0), v(10, 1, -5), [frame]).equals(v(10, 1, -5)),
  );
  dispose(frame);
});

test('station instance filtering follows instance edits, parent motion and active count', () => {
  const frame = new THREE.Group(),
    walls = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 2, 0.1),
      new THREE.MeshBasicMaterial(),
      2,
    ),
    transform = new THREE.Matrix4(),
    pivot = v(0, 1, 0),
    desired = v(0, 1, -4),
    sweep = () => collision.resolve(pivot, desired, [frame]);
  walls.userData.stationCutawayPlane = new THREE.Plane(v(0, -1, 0), 1e7);
  walls.setMatrixAt(0, transform.makeTranslation(8, 1, -2));
  walls.setMatrixAt(1, transform.makeTranslation(16, 1, -2));
  frame.add(walls);
  try {
    assert(sweep().equals(desired), 'remote instances do not block the boom');
    walls.setMatrixAt(0, transform.makeTranslation(0, 1, -2));
    walls.instanceMatrix.needsUpdate = true;
    assert(sweep().z > -2, 'an edited nearby instance blocks the boom');
    walls.userData.stationPartIds = ['trim', 'wall'];
    walls.userData.stationVisualOnlyPartIds = new Set(['trim']);
    assert(
      sweep().equals(desired),
      'instanced trim leaves the camera sweep clear',
    );
    walls.userData.stationVisualOnlyPartIds.clear();
    frame.position.x = 10;
    assert(sweep().equals(desired), 'bounds follow the parent transform');
    frame.position.x = 0;
    assert(sweep().z > -2);
    walls.count = 0;
    assert(sweep().equals(desired), 'inactive instances do not block the boom');
  } finally {
    dispose(frame);
  }
});

test('camera clearance stays spherical in metres around a rotated, stretched trackbed corner', () => {
  const track = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshBasicMaterial(),
    1,
  );
  const rotation = new THREE.Quaternion().setFromAxisAngle(
    v(0, 1, 0),
    Math.PI / 4,
  );
  track.setMatrixAt(
    0,
    new THREE.Matrix4().compose(v(0, 0, 0), rotation, v(2.9, 0.4, 86)),
  );
  track.userData.stationPartIds = ['trackbed'];
  // Both test paths enter the expanded AABB. The first passes diagonally
  // outside a 10 cm sphere; the second grazes the same real corner.
  const sweep = (gap) => {
    const pivot = v(1.45 + gap, 0.55, 43 + gap).applyQuaternion(rotation);
    const desired = pivot.clone().add(v(0, -0.6, 0));
    return collision.resolve(pivot, desired, [track], 0.1).distanceTo(desired);
  };
  try {
    assert(sweep(0.08) < 1e-8);
    assert(sweep(0.05) > 0.25);
  } finally {
    dispose(track);
  }
});

test('textured station finishes do not block a mixed baked camera batch', () => {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [-2, 0, -1, 2, 0, -1, 0, 3, -1, -2, 0, -3, 2, 0, -3, 0, 3, -3],
      3,
    ),
  );
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
  mesh.userData.stationCutawayPlane = new THREE.Plane(v(0, -1, 0), 1e7);
  mesh.userData.stationTrianglePartIds = ['trim', 'wall'];
  mesh.userData.stationVisualOnlyPartIds = new Set(['trim']);
  try {
    const hit = collision.resolve(v(0, 1, 0), v(0, 1, -6), [mesh]);
    assert(
      hit.z < -2.7 && hit.z > -3,
      'the structural wall still blocks the camera',
    );
  } finally {
    dispose(mesh);
  }
});

test('the sphere utility identifies the actual Waterfront ceiling with its cutaway disabled without changing source geometry', async () => {
  const { stationOwner } = await import('./helpers/skytrain-geometry.mjs');
  const owner = stationOwner('waterfront');
  try {
    const roof = owner.data.parts.find(
      (part) =>
        part.id === 'waterfront-expo-ceiling' ||
        part.id === 'waterfront-expo-roof',
    );
    assert(roof);
    const [x, y, z] = roof.position,
      pivot = new THREE.Vector3(...owner.toWorld([x, y - 1.3, z])),
      desired = new THREE.Vector3(...owner.toWorld([x, y + 2, z - 6])),
      safe = collision.resolve(pivot, desired, [owner.group]);
    owner.group.updateMatrixWorld(true);
    const local = owner.group.worldToLocal(safe.clone());
    assert(local.y < y - roof.size[1] / 2 - 0.18);
    assert(
      safe.distanceTo(pivot) > 1 &&
        safe.distanceTo(pivot) < desired.distanceTo(pivot) * 0.7,
    );
  } finally {
    owner.dispose();
  }
});

test('spherical look reaches aurora elevation and the ground without a vertical pole flip', () => {
  for (const yaw of [0, 0.7, Math.PI, 6])
    for (const sign of [-1, 1]) {
      const direction = travelLookDirection(yaw, sign * 100);
      assert(Math.abs(direction.length() - 1) < 1e-12);
      assert(
        Math.abs(Math.asin(direction.y) - sign * TRAVEL_PITCH_LIMIT) < 1e-12,
      );
      assert(Math.abs(direction.y) > 0.999);
      assert(
        direction.x * Math.sin(yaw) + direction.z * Math.cos(yaw) > 0,
        'near-vertical looking retains the same heading',
      );
      const camera = new THREE.PerspectiveCamera();
      camera.lookAt(direction);
      camera.updateMatrixWorld(true);
      assert(camera.getWorldDirection(v(0, 0, 0)).dot(direction) > 0.999999);
      assert(v(0, 1, 0).applyQuaternion(camera.quaternion).y > 0);
    }
});

function navigationHarness() {
  const canvasEvents = new Map(),
    captures = [];
  const canvas = {
    addEventListener: (name, callback) => canvasEvents.set(name, callback),
    removeEventListener() {},
    focus() {},
    setAttribute() {},
    setPointerCapture: (id) => captures.push(id),
  };
  const engine = {
    compatibleGraphics: true,
    scene: new THREE.Scene(),
    camera: new THREE.PerspectiveCamera(58, 1.6, 0.08, 10000),
    renderer: { domElement: canvas },
    controls: { target: v(0, 0, 0) },
    buildings: new THREE.Group(),
    landmarks: new THREE.Group(),
    roads: new THREE.Group(),
    terrain: new THREE.Group(),
    data: { buildings: { features: [] } },
    settings: { mode: 'walk' },
    elevation: () => 0,
    onLand: () => true,
    interiors: { height: () => 0, clear: () => true },
  };
  engine.scene.add(engine.buildings, engine.landmarks, engine.roads);
  const previousWindow = globalThis.window;
  globalThis.window = { addEventListener() {}, removeEventListener() {} };
  let navigation;
  try {
    navigation = new StreetNavigation(engine);
  } finally {
    globalThis.window = previousWindow;
  }
  navigation.mode = 'walk';
  navigation.snapCamera = true;
  const event = (pointerType, clientY, pointerId = 1) => ({
    pointerType,
    clientX: 0,
    clientY,
    pointerId,
    preventDefault() {},
    stopImmediatePropagation() {},
  });
  return {
    navigation,
    engine,
    captures,
    canvasEvents,
    event,
    cleanup() {
      globalThis.window = { removeEventListener() {} };
      try {
        navigation.destroy();
      } finally {
        globalThis.window = previousWindow;
      }
      dispose(engine.scene);
    },
  };
}

test('pilot driving camera lowers and shortens the chase without changing requested zoom, cockpit or other modes', async () => {
  const { project } = await import(cityModule('geo'));
  const { streetDriveChase } = await import(cityModule('driver-camera'));
  const h = navigationHarness(),
    { navigation: nav, engine } = h;
  const [x, z] = project([-123.1228089, 49.2832957]);
  try {
    nav.mode = 'drive';
    nav.yaw = 0;
    nav.pitch = 0;
    nav.clearGround = () => true;
    nav.position.set(x, 1.25, z);
    nav.cameraDistances.drive = 14;
    nav.snapCamera = true;
    nav.update(0);
    const relative = engine.camera.position.clone().sub(nav.position);
    assert(Math.abs(relative.z + 10.36) < 1e-8);
    assert(Math.abs(relative.y - (nav.driverEyeHeight + 1.96)) < 1e-8);
    assert.equal(nav.cameraDistances.drive, 14);
    assert.equal(nav.speed, 0);
    assert(nav.car.visible);
    nav.position.set(0, 1.25, 0);
    nav.snapCamera = true;
    nav.update(0);
    const legacy = engine.camera.position.clone().sub(nav.position);
    assert.equal(legacy.z, -14);
    assert(Math.abs(legacy.y - (nav.driverEyeHeight + 4.9)) < 1e-8);
    for (const distance of [0, 2, 2.4, 3.5, 72, 96])
      assert.deepEqual(
        streetDriveChase(distance, 1),
        streetDriveChase(distance, 0),
        'cockpit/close zoom and local-map framing retain the previous profile',
      );
    nav.mode = 'walk';
    nav.cameraDistances.walk = 8;
    const poses = [];
    for (const p of [
      [0, 1.25, 0],
      [x, 1.25, z],
    ]) {
      nav.position.set(...p);
      nav.snapCamera = true;
      nav.update(0);
      poses.push(engine.camera.position.clone().sub(nav.position));
    }
    assert(
      poses[0].distanceTo(poses[1]) < 1e-8,
      'walking camera is unchanged inside the pilot',
    );
  } finally {
    h.cleanup();
  }
});

test('actual street update uses desktop/touch near-vertical pitch and preserves a seated first-person eye', () => {
  const h = navigationHarness(),
    { navigation: nav, engine } = h;
  try {
    for (const [type, id] of [
      ['mouse', 1],
      ['touch', 2],
    ]) {
      nav.pitch = 0;
      h.canvasEvents.get('pointerdown')(h.event(type, 0, id));
      h.canvasEvents.get('pointermove')(h.event(type, -1000, id));
      nav.cameraDistances.walk = 0;
      nav.update(0);
      assert(engine.camera.getWorldDirection(v(0, 0, 0)).y > 0.999, type);
      assert.equal(nav.walker.group.visible, false);
      assert(Math.abs(engine.camera.position.y - 1.7) < 1e-8);
      nav.pointerUp(h.event(type, -1000, id));
      assert(h.captures.includes(id));
    }
    const seat = {
      id: 'test',
      floor: [0, 0, 0],
      yaw: 1.2,
      height: 0.48,
      stand: () => v(1, 0, 0),
    };
    assert(nav.sitOnSeat(seat));
    nav.update(0);
    assert(Math.abs(engine.camera.position.y - 1.26) < 1e-8);
    assert.equal(nav.walker.group.rotation.y, seat.yaw);
  } finally {
    h.cleanup();
  }
});

test('actual walking third-person camera retains its requested chase ray through an interior roof and wall with the body framed', () => {
  const h = navigationHarness(),
    { navigation: nav, engine } = h;
  const roof = box([20, 0.25, 20], [0, 2.6, 0]),
    wall = box([20, 8, 0.25], [0, 2, -2]);
  engine.landmarks.add(roof, wall);
  try {
    for (const seated of [false, true]) {
      if (seated)
        assert(
          nav.sitOnSeat({
            id: 'bench',
            floor: [0, 0, 0],
            yaw: 0,
            height: 0.48,
            stand: () => v(1, 0, 0),
          }),
        );
      for (const distance of [2.05, 4, 8, 14]) {
        nav.cameraDistances.walk = distance;
        nav.snapCamera = true;
        nav.pitch = 0.04;
        roof.visible = false;
        wall.visible = false;
        nav.update(0);
        const clearPosition = engine.camera.position.clone(),
          clearDirection = engine.camera.getWorldDirection(v(0, 0, 0));
        roof.visible = true;
        wall.visible = true;
        nav.snapCamera = true;
        nav.update(0);
        engine.camera.updateMatrixWorld(true);
        assert(
          engine.camera.position.distanceTo(clearPosition) < 1e-8,
          'roof/wall opacity never changes camera distance, yaw or elevation',
        );
        assert(
          engine.camera.getWorldDirection(v(0, 0, 0)).dot(clearDirection) >
            0.999999,
        );
        const flat = engine.camera
          .getWorldDirection(v(0, 0, 0))
          .setY(0)
          .normalize();
        assert(
          flat.dot(v(Math.sin(nav.yaw), 0, Math.cos(nav.yaw))) > 0.999999,
          'walking forward always points into the visible world',
        );
        assert(nav.walker.group.visible);
        for (const height of [seated ? 0.08 : 0.02, seated ? 1.35 : 1.82]) {
          const projected = v(0, height, 0).project(engine.camera);
          assert(
            Math.abs(projected.x) < 1 &&
              Math.abs(projected.y) < 1 &&
              projected.z < 1,
            `body ${height}m visible at ${distance}m zoom, seated=${seated}: ${projected.toArray().join(',')}`,
          );
        }
      }
    }
  } finally {
    h.cleanup();
  }
});

test('ordinary desktop and touch dragging keeps W/joystick movement aligned with the visible chase heading while descending supported ground', () => {
  for (const [type, id] of [
    ['mouse', 1],
    ['touch', 2],
  ]) {
    const h = navigationHarness(),
      { navigation: nav, engine } = h;
    engine.interiors.height = (_x, z) => -z * 0.3;
    try {
      nav.cameraDistances.walk = 4;
      nav.pitch = 0.04;
      h.canvasEvents.get('pointerdown')(h.event(type, 0, id));
      h.canvasEvents.get('pointermove')({
        ...h.event(type, 0, id),
        clientX: -1.1 / 0.004,
      });
      nav.pointerUp({ ...h.event(type, 0, id), clientX: -1.1 / 0.004 });
      nav.update(0);
      const heading = engine.camera.getWorldDirection(v(0, 0, 0)),
        flat = heading.clone().setY(0).normalize(),
        start = nav.position.clone(),
        initialHeight = nav.walker.group.position.y;
      if (type === 'mouse') nav.keys.add('w');
      else nav.setTouchAxes(0, 1);
      for (let frame = 0; frame < 20; frame++) {
        nav.update(0.05);
        assert(
          engine.camera.getWorldDirection(v(0, 0, 0)).dot(heading) > 0.999999,
          'descending height cannot turn a rear chase into a front view',
        );
      }
      const displacement = nav.position.clone().sub(start).setY(0);
      assert(displacement.length() > 1);
      assert(displacement.normalize().dot(flat) > 0.999999);
      assert(nav.walker.group.position.y < initialHeight - 0.1);
    } finally {
      h.cleanup();
    }
  }
});

test('neutral and dragged third-person pitches retain heading and requested zoom across street and real station ownership', async () => {
  const { stationOwner } = await import('./helpers/skytrain-geometry.mjs'),
    owner = stationOwner('waterfront');
  try {
    for (const seated of [false, true])
      for (const pitch of [0, 0.04, -0.3, 0.8, 1.4, -0.7]) {
        const h = navigationHarness(),
          { navigation: nav, engine } = h;
        try {
          const seat = owner.benchSeats()[0],
            foot = seat.stand,
            feet = new THREE.Vector3(
              ...owner.toWorld(seated ? seat.position : foot),
            ),
            yaw = seated ? seat.yaw : 0.71,
            lookYaw = seated ? 0.63 : 0;
          engine.navigation = nav;
          nav.position.copy(feet);
          nav.surface = 'bridge';
          nav.yaw = owner.yaw + yaw + lookYaw;
          nav.pitch = pitch;
          nav.cameraDistances.walk = 4;
          nav.snapCamera = true;
          if (seated)
            assert(
              nav.sitOnSeat({
                id: 'handoff-bench',
                floor: feet.toArray(),
                yaw: owner.yaw + yaw,
                height: seat.seatHeight,
                stand: () => feet.clone(),
              }),
            );
          nav.update(0);
          const beforePosition = engine.camera.position.clone(),
            beforeDirection = engine.camera.getWorldDirection(v(0, 0, 0)),
            view = Object.assign(Object.create(SkyTrainWorldTravel.prototype), {
              city: engine,
              owner,
              occupied: null,
              phase: 'station',
              foot,
              stationSeat: seated ? seat : null,
              yaw,
              lookYaw,
              pitch: -pitch,
              distanceView: 4,
              avatarSeated: seated,
              cameraCollision: collision,
            });
          view.updateCamera();
          assert(
            engine.camera.getWorldDirection(v(0, 0, 0)).dot(beforeDirection) >
              0.999999,
            `pitch ${pitch}: station ownership cannot rotate the requested street chase`,
          );
          assert.equal(view.distanceView, 4);
          assert(
            engine.camera.position.toArray().every(Number.isFinite),
            'the station camera can adjust its distance without invalidating the street pose',
          );
          nav.position.copy(feet);
          nav.snapCamera = true;
          nav.update(0);
          assert(engine.camera.position.distanceTo(beforePosition) < 1e-7);
          assert(
            engine.camera.getWorldDirection(v(0, 0, 0)).dot(beforeDirection) >
              0.999999,
          );
        } finally {
          h.cleanup();
        }
      }
  } finally {
    owner.dispose();
  }
});
