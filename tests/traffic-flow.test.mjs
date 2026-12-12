import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { cityModule } from './helpers/city-modules.mjs';
const { TrafficFlow } = await import(cityModule('traffic-flow'));
const { buildRoadGraph } = await import(cityModule('road-graph'));
const { cityRoadGraph } = await import(cityModule('street-layout'));
const graphFor = (...lines) =>
  buildRoadGraph(
    lines.map((points, i) => ({
      id: 'r' + i,
      name: 'r' + i,
      roadClass: 'arterial',
      width: 12,
      points,
    })),
  );
const position = (r) => ({
  x: r.a[0] + (r.b[0] - r.a[0]) * r.phase,
  z: r.a[1] + (r.b[1] - r.a[1]) * r.phase,
});
const present = () => false;
const laneFrom = (g, point) => {
  const from = g.nodes.find(
    (n) => n.point[0] === point[0] && n.point[1] === point[1],
  );
  const edge = g.edges[from.edgeIds[0]];
  return 2 * edge.id + (edge.a === from.id ? 0 : 1);
};

test('following cars queue behind a bus, resume when it leaves and yield to an on-foot player', () => {
  const g = graphFor([
    [0, 0],
    [180, 0],
  ]);
  const lane = laneFrom(g, [0, 0]);
  const flow = new TrafficFlow(g, () => true, [
    { lane, speed: 8, phase: 0.24 },
    { lane, speed: 11, phase: 0.1 },
  ]);
  const bus = {
    x: 82,
    z: 2,
    yaw: Math.PI / 2,
    halfWidth: 1.4,
    halfLength: 6.2,
  };
  for (let i = 0; i <= 200; i++) {
    flow.update(i / 20, [bus], present);
    const [front, back] = flow.routes.map(position);
    assert.ok(front.x - back.x >= 7.29);
  }
  assert.equal(flow.routes[0].speed, 0);
  assert.equal(flow.routes[1].speed, 0);
  assert.ok(
    position(flow.routes[0]).x <= 72 && position(flow.routes[0]).x > 70,
  );
  const walker = { ...bus, halfWidth: 0.45, halfLength: 0.45, x: 101 };
  for (let i = 201; i <= 400; i++) flow.update(i / 20, [walker], present);
  assert.ok(position(flow.routes[0]).x > 95 && position(flow.routes[0]).x < 98);
  assert.equal(flow.routes[0].speed, 0);
  const backX = position(flow.routes[1]).x;
  for (let i = 401; i <= 480; i++)
    flow.update(i / 20, [walker], (i) => i === 0);
  assert.ok(
    position(flow.routes[1]).x > backX + 6,
    'claimed car cannot obstruct its old lane',
  );
  for (let i = 481; i <= 580; i++) flow.update(i / 20, [], (i) => i === 0);
  assert.ok(position(flow.routes[1]).x > 101);
});

test('cars share a junction, yield at the stop line and follow a curved connector', () => {
  const g = graphFor(
    [
      [0, 0],
      [100, 0],
      [200, 0],
    ],
    [
      [100, -100],
      [100, 0],
      [100, 100],
    ],
  );
  const flow = new TrafficFlow(
    g,
    () => true,
    [
      [0, 0],
      [100, -100],
    ].map((p) => ({ lane: laneFrom(g, p), speed: 10, phase: 0.8 })),
  );
  const stood = [0, 0],
    crossed = [false, false];
  for (let i = 0; i <= 400; i++) {
    flow.update(i / 20, [], present);
    const p = flow.routes.map(position);
    assert.ok(Math.hypot(p[0].x - p[1].x, p[0].z - p[1].z) > 4);
    for (const [j, r] of flow.routes.entries()) {
      if (r.speed === 0) stood[j]++;
      if (p[j].x > 110 || p[j].z > 10) crossed[j] = true;
    }
  }
  assert.ok(stood.every((n) => n >= 12));
  assert.deepEqual(crossed, [true, true]);
  const bend = graphFor([
    [0, 0],
    [100, 0],
    [100, -90],
  ]);
  const testTurn = new TrafficFlow(bend, () => true, [
    { lane: laneFrom(bend, [0, 0]), speed: 7, phase: 0.7 },
  ]);
  let diagonal = false;
  for (let i = 0; i <= 180; i++) {
    testTurn.update(i / 20, [], present);
    const [r] = testTurn.routes;
    diagonal ||=
      Math.abs(r.a[0] - r.b[0]) > 0.3 && Math.abs(r.a[1] - r.b[1]) > 0.3;
  }
  assert.ok(diagonal);
  assert.ok(position(testTurn.routes[0]).z < -10);
});

test('the actual city graph has continuous trajectories, no visible resets and stable route identities after tab sleep', async () => {
  const roads = JSON.parse(
    await readFile(
      new URL('../public/data/roads.geojson', import.meta.url),
      'utf8',
    ),
  );
  const flow = new TrafficFlow(cityRoadGraph(roads), () => true);
  const identities = [...flow.routes];
  const previous = flow.routes.map(position);
  assert.ok(flow.routes.length > 200);
  for (let frame = 0; frame < 1200; frame++) {
    flow.update(frame / 20, [], present);
    for (const [i, r] of flow.routes.entries()) {
      const p = position(r);
      const moved = Math.hypot(p.x - previous[i].x, p.z - previous[i].z);
      if (!(moved < 1))
        assert.fail('non-continuous route ' + i + ', ' + moved + 'm');
      previous[i] = p;
    }
  }
  flow.update(9000, [], present);
  for (const [i, r] of flow.routes.entries()) {
    assert.equal(r, identities[i]);
    const p = position(r);
    assert.ok(Math.hypot(p.x - previous[i].x, p.z - previous[i].z) < 1.5);
    assert.ok(r.odometer > 100);
  }
});

test('buses follow ambient traffic on their lane without closing on an obstruction or blocking opposing traffic', () => {
  const g = graphFor([
    [0, 0],
    [180, 0],
  ]);
  const flow = new TrafficFlow(g, () => true, [
    { lane: laneFrom(g, [0, 0]), speed: 8, phase: 0.5 },
  ]);
  flow.update(0, [], present);
  const car = position(flow.routes[0]);
  assert.equal(flow.busEntryClear(car.x + 5, car.z, Math.PI / 2), false);
  assert.equal(flow.busEntryClear(car.x + 12, car.z, Math.PI / 2), true);
  assert.ok(
    Math.abs(flow.busClearance(car.x - 15, car.z, Math.PI / 2) - 4.5) < 0.01,
  );
  assert.equal(flow.busClearance(car.x - 15, car.z, -Math.PI / 2), Infinity);
  assert.equal(flow.busClearance(car.x - 15, car.z + 3, Math.PI / 2), Infinity);
  assert.equal(flow.busClearance(car.x - 10, car.z, Math.PI / 2), 0);
  flow.update(0.05, [], () => true);
  assert.equal(flow.busEntryClear(car.x, car.z, Math.PI / 2), true);
  assert.equal(flow.busClearance(car.x - 15, car.z, Math.PI / 2), Infinity);
});
