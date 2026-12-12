import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { cityModule } from './helpers/city-modules.mjs';
import { deformVertex } from '../tools/assets/city-life-pedestrians/motion.mjs';

const { PedestrianUmbrellas, hasUmbrella } = await import(
  cityModule('city-life/pedestrian-umbrellas')
);
const { SidewalkReactions, underAwning } = await import(
  cityModule('city-life/sidewalk-reactions')
);
const { TrunkClearanceIndex } = await import(
  cityModule('city-life/sidewalk-route')
);
const { PathActor } = await import(cityModule('city-life/actor-state'));
const { CityPedestrians } = await import(
  cityModule('city-life/city-pedestrians')
);
const { buildRoadGraph } = await import(cityModule('road-graph'));
const path = {
  routeId: 'footway:1',
  surfaceId: 'ground',
  layer: 0,
  loop: true,
  validated: true,
  lengthM: 60,
  points: [
    [0, 1, 0],
    [0, 1, 30],
  ],
  cumulative: [0, 30],
};
const noGear = Array.from({ length: 60 }, (_, i) => i).find(
  (i) => !hasUmbrella(i, 1),
);

test('rain gear is stable by actor and opens more often in heavy rain', () => {
  const counts = [0, 0.24, 0.65, 1].map(
    (amount) =>
      Array.from({ length: 128 }, (_, i) => hasUmbrella(i, amount)).filter(
        Boolean,
      ).length,
  );
  assert.equal(counts[0], 0);
  assert.ok(
    counts[1] > 20 &&
      counts[1] < counts[2] &&
      counts[2] < counts[3] &&
      counts[3] < 128,
  );
  const reaction = new SidewalkReactions(
    Array.from({ length: 64 }, (_, i) => i).find((i) => hasUmbrella(i, 1)),
  );
  reaction.animate(0, 0.04, 12, 1);
  assert.ok(reaction.umbrellaOpen > 0 && reaction.umbrellaOpen < 1);
  reaction.animate(1, 0.2, 60, 1);
  assert.equal(reaction.umbrellaOpen, 0);
});

test('wet pedestrians hurry to nearby cover along the original sidewalk, pause then continue', () => {
  const actor = new PathActor('actor', path);
  const reaction = new SidewalkReactions(noGear);
  const tree = new TrunkClearanceIndex([{ x: 1.2, z: 5, h: 12 }]);
  const cover = (p) => tree.coverAt(p[0], p[2]);
  assert.equal(tree.clearSegment([0, 1, 0], [0, 1, 30]), true);
  reaction.decide(0, actor, path, 0, [0, 1, 0], 0, null, [], 1, cover);
  assert.equal(reaction.hurrying, true);
  for (let i = 0; i < 4; i++) actor.update(0.5, 2, Infinity);
  reaction.decide(2, actor, path, 4, [0, 1, 4], 0, null, [], 1, cover);
  assert.ok(reaction.shelterUntil > 4);
  assert.equal(actor.snapshot().activity, 'wait');
  assert.equal(actor.update(0.5, 2, Infinity).stationM, 4);
  for (let i = 0; i < 16; i++) actor.update(0.5, 2, Infinity);
  assert.ok(actor.snapshot().stationM > 4);
  assert.equal(actor.snapshot().routeId, path.routeId);
});

test('only the actual rotated canopy admits a shelter, fascia and hidden panels cannot', () => {
  const mesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(),
    new THREE.MeshBasicMaterial(),
    1,
  );
  const transform = new THREE.Object3D();
  transform.position.set(4, 4, 0);
  transform.rotation.y = Math.PI / 2;
  transform.scale.set(6, 0.1, 1.15);
  transform.updateMatrix();
  mesh.setMatrixAt(0, transform.matrix);
  assert.ok(underAwning(mesh, [4, 1, 2.2]));
  assert.equal(underAwning(mesh, [5, 1, 0]), null);
  assert.equal(underAwning(mesh, [4, 3.8, 0]), null);
  mesh.visible = false;
  assert.equal(underAwning(mesh, [4, 1, 0]), null);
  mesh.material.dispose();
  mesh.geometry.dispose();
  mesh.dispose();
});

test('actors yield to a nearby player and glance once per actual bus arrival', () => {
  const actor = new PathActor('actor', path);
  const reaction = new SidewalkReactions(1);
  const bus = { vehicleId: 'bus-1', stopVisit: 2, x: 4, z: 0, phase: 'dwell' };
  const decide = (t, player, buses) =>
    reaction.decide(
      t,
      actor,
      path,
      0,
      [0, 1, 0],
      0,
      player,
      buses,
      0,
      () => null,
    );
  decide(0, { x: -0.3, z: 1.5 }, []);
  assert.equal(actor.snapshot().activity, 'yield');
  actor.update(1, 1, Infinity);
  decide(3, null, [bus]);
  reaction.animate(3, 0.1, 8, 0);
  assert.equal(actor.snapshot().activity, 'look');
  assert.ok(reaction.lookYaw > 0.4);
  for (let i = 0; i < 3; i++) actor.update(1, 1, Infinity);
  decide(8, null, [bus]);
  assert.equal(actor.snapshot().activity, 'walk');
  decide(10, null, [{ ...bus, stopVisit: 3 }]);
  assert.equal(actor.snapshot().activity, 'look');
});

test('one bounded umbrella mesh follows the free hand on all four actual rigid-limb models', async () => {
  const gear = new PedestrianUmbrellas(12);
  const loader = new GLTFLoader();
  for (const variant of ['commuter', 'raincoat', 'runner', 'tote']) {
    const b = readFileSync(
      'public/models/city-life-pedestrians/pedestrian-' + variant + '.lod0.glb',
    );
    const model = await loader.parseAsync(
      b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength),
      '',
    );
    let mesh;
    model.scene.traverse((o) => {
      if (o.isMesh) mesh = o;
    });
    const attrs = mesh.geometry.attributes;
    for (const phaseRadians of [0, Math.PI / 2, Math.PI, 1.5 * Math.PI]) {
      const input = {
        variant,
        position: [0, 0, 0],
        yawRadians: 0,
        phaseRadians,
        walkWeight: 1,
        umbrellaOpen: 1,
        umbrellaSeed: 12,
      };
      gear.update([input]);
      const matrix = new THREE.Matrix4();
      gear.mesh.getMatrixAt(0, matrix);
      const grip = new THREE.Vector3().setFromMatrixPosition(matrix);
      const hand = new THREE.Box3();
      for (let i = 0; i < attrs.position.count; i++) {
        if (
          attrs._limb.getX(i) !== 2 ||
          attrs._palette.getX(i) !== 1 ||
          attrs.position.getY(i) > 0.9
        )
          continue;
        const p = new THREE.Vector3()
          .fromBufferAttribute(attrs.position, i)
          .toArray();
        const pivot = ['_pivot_x', '_pivot_y', '_pivot_z'].map((k) =>
          attrs[k].getX(i),
        );
        const { position } = deformVertex(p, [0, 0, 0], 2, pivot, input);
        hand.expandByPoint(new THREE.Vector3(...position));
      }
      assert.ok(!hand.isEmpty() && hand.containsPoint(grip), variant + ' hand');
      assert.ok(new THREE.Vector3(0, 1, 0).applyMatrix4(matrix).y > 1.95);
      gear.update(Array.from({ length: 25 }, () => input));
      assert.equal(gear.mesh.count, 12);
    }
    mesh.geometry.dispose();
    mesh.material.dispose();
  }
  assert.ok(gear.mesh.geometry.attributes.position.count / 3 < 140);
  gear.update([]);
  assert.equal(gear.mesh.visible, false);
  gear.dispose();
});

test('actual sidewalk consumer allocates rain gear lazily and hides it at altitude or after the rain', () => {
  const graph = buildRoadGraph([
    {
      id: 'foot',
      name: 'test',
      roadClass: 'local',
      width: 8,
      corridorWidth: 12,
      points: [
        [-29, 0],
        [29, 0],
      ],
    },
  ]);
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 1000);
  camera.position.set(0, 4, 12);
  camera.lookAt(0, 4, 25);
  const pavement = new THREE.Mesh(
    new THREE.PlaneGeometry(70, 18),
    new THREE.MeshBasicMaterial(),
  );
  pavement.rotation.x = -Math.PI / 2;
  pavement.position.y = 1.18;
  pavement.name = 'Clipped sidewalks test';
  pavement.userData.walkSurface = true;
  const roads = new THREE.Group();
  roads.add(pavement);
  const e = {
    scene: new THREE.Scene(),
    roads,
    camera,
    weather: { rainIntensity: 0 },
    settings: { quality: 'high', trees: true, buildings: true, mode: 'orbit' },
    data: { roadGraph: graph },
    elevation: () => 0,
    detailedTrees: { trees: [] },
    navigation: { clearGround: () => true },
  };
  const city = new CityPedestrians(e);
  city.renderer.load = async () => {};
  const tick = () => {
    for (let i = 0; i < 12; i++) city.update(0.1);
  };
  tick();
  assert.equal(city.renderer.group.children.length, 8);
  e.weather.rainIntensity = 1;
  tick();
  assert.ok(city.stats().umbrellas > 0);
  assert.equal(city.renderer.group.children.length, 9);
  camera.position.y = 100;
  tick();
  assert.equal(city.stats().umbrellas, 0);
  camera.position.y = 4;
  e.weather.rainIntensity = 0;
  tick();
  assert.equal(city.stats().umbrellas, 0);
  city.dispose();
  assert.equal(e.scene.children.length, 0);
  pavement.geometry.dispose();
  pavement.material.dispose();
});
