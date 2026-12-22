import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import * as THREE from 'three';
import { cityModule } from './helpers/city-modules.mjs';
import { cityElevation } from './helpers/city-elevation.mjs';
import {
  actualTrain,
  actualCarBounds,
  actualTunnel,
} from './helpers/skytrain-geometry.mjs';
import {
  buildSkyTrainRoutes,
  serializeSkyTrainRoutes,
} from '../tools/build-skytrain-routes.mjs';

const { loadSkyTrainRoutes, SkyTrainRidePath, adaptSkyTrainStationFrame } =
  await import(cityModule('skytrain-ride-path'));
const { project } = await import(cityModule('geo'));
const { SKYTRAIN_STREET_ENTRANCES } = await import(
  cityModule('skytrain-street-access')
);
const { trainStopFor, stationWorldPose, validateRuntimeStation } = await import(
  cityModule('skytrain-stations')
);
const { stationRailEnvelope } = await import(
  cityModule('skytrain-station-rail-envelope')
);
const { SKYTRAIN_STATIONS, SKYTRAIN_LINES, planSkyTrainJourney } = await import(
  cityModule('skytrain-network')
);
const sourceBytes = readFileSync(
  'tools/transit/city-life-sources/transit-source-snapshot.json',
);
const source = JSON.parse(sourceBytes),
  routeBytes = readFileSync('public/models/skytrain-routes.json');
const routes = JSON.parse(routeBytes);
const label = (s) => `${s.lineId}:${s.from}:${s.to}`;
const near = (a, b, epsilon = 1e-6) =>
  assert(Math.abs(a - b) < epsilon, `${a} != ${b}`);
// Serialized, rigidly composed source rotations may be a few ulps from unit
// length. THREE.angleTo(q, q) then reports a false nonzero angle. Compare the
// represented rotation at a stricter component tolerance without changing the
// actual station quaternion or weakening physical heading agreement.
const sameRotation = (actual, expected, label) => {
  for (const q of [actual, expected])
    assert(
      Number.isFinite(q.length()) && Math.abs(q.length() - 1) < 1e-6,
      label,
    );
  const a = actual.clone().normalize().toArray(),
    b = expected.clone().normalize().toArray(),
    error = Math.min(
      Math.max(...a.map((v, i) => Math.abs(v - b[i]))),
      Math.max(...a.map((v, i) => Math.abs(v + b[i]))),
    );
  assert(error < 1e-12, `${label}: rotation component error ${error}`);
};
const stationData = (stationId) => {
  const raw = validateRuntimeStation(
    JSON.parse(
      readFileSync(`public/models/skytrain-stations/${stationId}.json`),
    ),
    stationId,
  );
  return adaptSkyTrainStationFrame(raw, routes);
};
const pose = (segment, stationId, heightAt = () => 32) => {
  const data = stationData(stationId);
  const stop = trainStopFor(data, segment.lineId, segment.direction);
  const world = stationWorldPose(
    data,
    heightAt,
    stop.position,
    stop.quaternion,
  );
  return {
    position: new THREE.Vector3(...world.position),
    quaternion: new THREE.Quaternion(...world.quaternion),
    motionSign: stop.motionSign,
  };
};
const actualPath = (segment) =>
  new SkyTrainRidePath(
    routes,
    segment.lineId,
    segment.from,
    segment.to,
    pose(segment, segment.from),
    pose(segment, segment.to),
  );
const finitePose = (p) =>
  [...p.position.toArray(), ...p.quaternion.toArray()].every(Number.isFinite);
const terrainPaths = new Map();
const terrainPath = (s) => {
  if (!terrainPaths.has(label(s)))
    terrainPaths.set(
      label(s),
      new SkyTrainRidePath(
        routes,
        s.lineId,
        s.from,
        s.to,
        pose(s, s.from, cityElevation),
        pose(s, s.to, cityElevation),
        cityElevation,
        [s.from, s.to]
          .map((id) =>
            stationRailEnvelope(
              stationData(id),
              s.lineId,
              s.direction,
              cityElevation,
            ),
          )
          .filter(Boolean),
      ),
    );
  return terrainPaths.get(label(s));
};

test('public route JSON exactly reproduces the retained GTFS snapshot and its declared provenance', () => {
  assert.equal(routes.schema, 1);
  assert.equal(
    routes.source,
    'translink-gtfs-26SEP_20261002-regional-skytrain',
  );
  assert(!routeBytes.toString().includes('city-life-sources/'));
  assert.equal(
    routes.sourceSha256,
    createHash('sha256').update(sourceBytes).digest('hex'),
  );
  assert.equal(
    serializeSkyTrainRoutes(buildSkyTrainRoutes(sourceBytes.toString())),
    routeBytes.toString(),
  );
  assert(routes.scope.includes('not surveyed'));
  assert.equal(routes.segments.length, 12);
});

test('all twelve directed adjacent edges use the correct source shape, platform stops and interval distances', () => {
  const actual = new Set();
  for (const s of routes.segments) {
    assert(!actual.has(label(s)), label(s));
    actual.add(label(s));
    const line = SKYTRAIN_LINES[s.lineId],
      a = line.stations.indexOf(s.from),
      b = line.stations.indexOf(s.to);
    assert.equal(Math.abs(a - b), 1, label(s));
    const service = source.services.find(
      (v) => v.lineId === s.lineId && v.directionId === s.direction,
    );
    assert(service, label(s));
    assert.equal(s.sourceShapeId, service.sourceShapeId);
    const index = service.orderedStops.findIndex((v) => v.stationId === s.from);
    const first = service.orderedStops[index],
      last = service.orderedStops[index + 1];
    assert.equal(last.stationId, s.to);
    assert.deepEqual(s.sourceStopIds, [first.sourceStopId, last.sourceStopId]);
    near(s.planarLengthM, last.pathStationM - first.pathStationM);
  }
  for (const line of Object.values(SKYTRAIN_LINES))
    for (let i = 1; i < line.stations.length; i++) {
      assert(
        actual.has(`${line.id}:${line.stations[i - 1]}:${line.stations[i]}`),
      );
      assert(
        actual.has(`${line.id}:${line.stations[i]}:${line.stations[i - 1]}`),
      );
    }
  for (const from of SKYTRAIN_STATIONS)
    for (const to of SKYTRAIN_STATIONS) {
      const itinerary = planSkyTrainJourney(from.id, to.id);
      for (const leg of itinerary.legs)
        for (let i = 1; i < leg.stops.length; i++)
          assert(
            actual.has(`${leg.lineId}:${leg.stops[i - 1]}:${leg.stops[i]}`),
            `${from.id} to ${to.id}`,
          );
    }
});

test('GTFS curved alignments retain substantial geographic bends rather than direct station chords', () => {
  for (const key of [
    'expo:waterfront:burrard',
    'canada:vancouver-city-centre:yaletown-roundhouse',
  ]) {
    const s = routes.segments.find((v) => label(v) === key);
    const vertices = s.coordinates.map((c) => {
      const [x, z] = project(c);
      return new THREE.Vector3(x, 0, z);
    });
    const chord = new THREE.Line3(vertices[0], vertices.at(-1));
    const deviations = vertices.map((v) =>
      v.distanceTo(chord.closestPointToPoint(v, true, new THREE.Vector3())),
    );
    assert(Math.max(...deviations) > 140, key);
    assert(s.coordinates.length > 20, key);
    const path = actualPath(s);
    assert(
      path.length >
        pose(s, s.from).position.distanceTo(pose(s, s.to).position) * 1.1,
      key,
    );
  }
});

test('runtime station headings follow the real track while preserving authored pedestrian and door identities', () => {
  for (const station of SKYTRAIN_STATIONS) {
    const raw = JSON.parse(
      readFileSync(`public/models/skytrain-stations/${station.id}.json`),
    );
    const before = JSON.stringify(raw),
      adapted = adaptSkyTrainStationFrame(raw, routes);
    assert.notEqual(adapted, raw);
    assert.equal(
      JSON.stringify(raw),
      before,
      'protected authored source stays unchanged',
    );
    const entrance =
      raw.authoredInterior &&
      raw.entrances.find((e) => e.id === raw.authoredInterior.primaryEntrance);
    const offset = entrance?.point ?? [0, 0, 0];
    // Rebasing to the surveyed street doorway is one rigid X/Z translation;
    // interior shape, heights, identities and carriage-local vectors survive.
    const shifted = (p) => [p[0] - offset[0], p[1], p[2] - offset[2]];
    assert.deepEqual(
      adapted.floors,
      raw.floors.map((f) => ({ ...f, vertices: f.vertices.map(shifted) })),
    );
    assert.deepEqual(
      adapted.entrances,
      raw.entrances.map((e) => ({ ...e, point: shifted(e.point) })),
    );
    assert.deepEqual(
      adapted.connections,
      raw.connections.map((c) => ({
        ...c,
        start: shifted(c.start),
        end: shifted(c.end),
        treads: c.treads.map((t) => ({
          ...t,
          vertices: t.vertices.map(shifted),
        })),
      })),
    );
    assert.deepEqual(
      adapted.parts,
      raw.parts.map((p) => ({ ...p, position: shifted(p.position) })),
    );
    assert.deepEqual(
      adapted.obstacles,
      raw.obstacles.map((p) => ({ ...p, position: shifted(p.position) })),
    );
    assert.deepEqual(
      adapted.exclusions,
      raw.exclusions.map((e) => ({ ...e, polygon: e.polygon.map(shifted) })),
    );
    if (entrance)
      assert.deepEqual(
        adapted.entrances.find((e) => e.id === entrance.id).point,
        [0, entrance.point[1], 0],
      );
    for (const platform of adapted.platforms) {
      const original = raw.platforms.find((p) => p.id === platform.id);
      assert.deepEqual(platform.position, shifted(original.position));
      assert.deepEqual(platform.quaternion, original.quaternion);
      assert.deepEqual(
        platform.doors,
        original.doors.map((d) => ({
          ...d,
          sill: shifted(d.sill),
          edge: shifted(d.edge),
          waiting: shifted(d.waiting),
        })),
      );
      assert.equal(platform.surfaceId, original.surfaceId);
      assert.equal(
        platform.motionSign,
        ['eastbound', 'southbound'].includes(platform.direction) ? 1 : -1,
      );
    }
    near(Math.hypot(...adapted.quaternion), 1);
  }
  for (const s of routes.segments) {
    const points = s.coordinates.map(project);
    const firstTangent = new THREE.Vector3(
      points[1][0] - points[0][0],
      0,
      points[1][1] - points[0][1],
    ).normalize();
    const lastTangent = new THREE.Vector3(
      points.at(-1)[0] - points.at(-2)[0],
      0,
      points.at(-1)[1] - points.at(-2)[1],
    ).normalize();
    for (const [id, tangent] of [
      [s.from, firstTangent],
      [s.to, lastTangent],
    ]) {
      const p = pose(s, id),
        forward = new THREE.Vector3(0, 0, p.motionSign).applyQuaternion(
          p.quaternion,
        );
      assert(
        forward.dot(tangent) > 0.94,
        `${label(s)}: ${id} signed body frame points away from track`,
      );
    }
  }
});

test('Main Street uses both GTFS platform anchors and authored interiors use their mapped primary doorway', () => {
  const id = 'main-street-science-world',
    raw = JSON.parse(
      readFileSync(`public/models/skytrain-stations/${id}.json`),
    ),
    before = JSON.stringify(raw),
    routeBefore = JSON.stringify(routes);
  const endpoint = (network, direction) => {
    const s = network.segments.find(
      (v) =>
        v.lineId === 'expo' &&
        v.direction === direction &&
        (direction === 'eastbound' ? v.to === id : v.from === id),
    );
    return direction === 'eastbound' ? s.coordinates.at(-1) : s.coordinates[0];
  };
  const expected = (network) => {
    const east = endpoint(network, 'eastbound'),
      west = endpoint(network, 'westbound');
    return [(east[0] + west[0]) / 2, (east[1] + west[1]) / 2];
  };
  const adapted = adaptSkyTrainStationFrame(raw, routes);
  assert.deepEqual(adapted.lonlat, expected(routes));
  assert.notDeepEqual(adapted.lonlat, raw.lonlat);
  assert.deepEqual(adapted.source, raw.source);
  assert.deepEqual(adapted.floors, raw.floors);
  assert.deepEqual(
    adapted.platforms.map((p) => p.position),
    raw.platforms.map((p) => p.position),
  );
  assert.equal(JSON.stringify(raw), before);
  assert.equal(JSON.stringify(routes), routeBefore);

  // Changed source anchors must move the runtime origin; a fixed replacement
  // coordinate would incorrectly pass an ordinary snapshot-only assertion.
  const changed = structuredClone(routes);
  endpoint(changed, 'eastbound')[0] += 0.00002;
  endpoint(changed, 'westbound')[1] += 0.00002;
  assert.deepEqual(
    adaptSkyTrainStationFrame(raw, changed).lonlat,
    expected(changed),
  );
  assert.notDeepEqual(expected(changed), adapted.lonlat);
  for (const station of SKYTRAIN_STATIONS.filter((s) => s.id !== id)) {
    const data = JSON.parse(
      readFileSync(`public/models/skytrain-stations/${station.id}.json`),
    );
    const entry =
      data.authoredInterior &&
      SKYTRAIN_STREET_ENTRANCES[station.id].find(
        (e) =>
          e.id === data.authoredInterior.primaryEntrance ||
          data.authoredInterior.streetEntranceMap[e.id] ===
            data.authoredInterior.primaryEntrance,
      );
    assert.deepEqual(
      adaptSkyTrainStationFrame(data, routes).lonlat,
      entry?.lonlat ?? data.lonlat,
    );
  }
  const missingReverse = structuredClone(routes);
  missingReverse.segments = missingReverse.segments.filter(
    (s) => s.from !== id,
  );
  assert.throws(
    () => adaptSkyTrainStationFrame(raw, missingReverse),
    /platform anchors/,
  );
});

test('strict station rotation comparison accepts the actual serialized orientation and its sign equivalent but rejects a changed heading', () => {
  const s = routes.segments.find(
      (s) => s.from === 'vancouver-city-centre' && s.to === 'waterfront',
    ),
    q = pose(s, s.to).quaternion,
    before = q.toArray();
  sameRotation(q, q.clone(), 'source copy');
  sameRotation(
    q,
    new THREE.Quaternion(...q.toArray().map((v) => -v)),
    'sign equivalent',
  );
  const changed = new THREE.Quaternion()
    .setFromAxisAngle(new THREE.Vector3(0, 1, 0), 2e-8)
    .multiply(q);
  assert.throws(
    () => sameRotation(q, changed, 'changed heading'),
    /rotation component error/,
  );
  assert.deepEqual(
    q.toArray(),
    before,
    'comparison never normalizes the source in place',
  );
});

test('actual authored platform endpoints remain exact and all sampled poses are finite, normalized and bounded', () => {
  const sourceBefore = JSON.stringify(routes);
  for (const s of routes.segments) {
    const a = pose(s, s.from),
      b = pose(s, s.to);
    const before = [
      a.position.clone(),
      a.quaternion.clone(),
      b.position.clone(),
      b.quaternion.clone(),
    ];
    const path = new SkyTrainRidePath(routes, s.lineId, s.from, s.to, a, b);
    assert(
      Number.isFinite(path.length) &&
        path.length > 100 &&
        path.length < s.planarLengthM * 4 + 500,
      label(s),
    );
    assert(path.sample(0).position.distanceTo(a.position) < 1e-6, label(s));
    assert(path.sample(1).position.distanceTo(b.position) < 1e-6, label(s));
    for (const [u, stop] of [
      [0, a],
      [1, b],
    ]) {
      const result = path.sample(u);
      sameRotation(result.quaternion, stop.quaternion, label(s));
      assert.deepEqual(result.quaternion.toArray(), stop.quaternion.toArray());
    }
    let last = path.sample(0);
    for (let i = 1; i <= 2000; i++) {
      const p = path.sample(i / 2000);
      assert(finitePose(p), label(s));
      near(p.quaternion.length(), 1);
      assert(
        p.position.distanceTo(last.position) <= (path.length / 2000) * 2 + 0.02,
        `discontinuous displacement ${label(s)} at ${i}`,
      );
      const travel = p.position.clone().sub(last.position);
      if (travel.length() > 1e-8) {
        const bodyForward = new THREE.Vector3(
          0,
          0,
          a.motionSign,
        ).applyQuaternion(p.quaternion);
        assert(
          bodyForward.dot(travel.normalize()) > 0.8,
          `body frame reverses against movement ${label(s)} at ${i}`,
        );
      }
      last = p;
    }
    assert.deepEqual(
      [a.position, a.quaternion, b.position, b.quaternion],
      before,
    );
  }
  assert.equal(JSON.stringify(routes), sourceBefore);
});

test('actual station-to-GTFS joins cannot snap the train orientation over a fraction of a metre', () => {
  for (const s of routes.segments) {
    const path = actualPath(s);
    let last = path.sample(0);
    for (let i = 1; i <= 2000; i++) {
      const p = path.sample(i / 2000),
        distance = p.position.distanceTo(last.position);
      const degrees = (p.quaternion.angleTo(last.quaternion) * 180) / Math.PI;
      assert(
        degrees <= Math.max(3, distance * 12),
        `${label(s)}: ${degrees.toFixed(2)}° over ${distance.toFixed(3)}m at u=${i / 2000}`,
      );
      last = p;
    }
  }
});

test('actual articulated GLB car frames retain strict outside terrain clearance and clear their real station cover', async () => {
  const before = JSON.stringify(routes);
  const trains = new Map(),
    bounds = new Map();
  for (const line of ['expo', 'canada']) {
    const train = await actualTrain(line);
    trains.set(line, train);
    bounds.set(line, actualCarBounds(train));
  }
  try {
    for (const s of routes.segments) {
      const path = terrainPath(s),
        underground = ![s.from, s.to].includes('main-street-science-world');
      if (!underground) {
        assert.equal(path.terrainProfile, null, 'Main Street remains elevated');
        continue;
      }
      assert(path.terrainProfile, label(s));
      assert(path.terrainProfile.maximumPitchDegrees < 6, label(s));
      const train = trains.get(s.lineId),
        carBounds = bounds.get(s.lineId),
        envelopes = [s.from, s.to]
          .map((id) =>
            stationRailEnvelope(
              stationData(id),
              s.lineId,
              s.direction,
              cityElevation,
            ),
          )
          .filter(Boolean),
        count = Math.ceil(path.length / 0.75),
        anchor = new THREE.Vector3(),
        rail = new THREE.Vector3(),
        roof = new THREE.Vector3();
      let last = path.sample(0);
      for (let i = 0; i <= count; i++) {
        const p = path.sample(i / count);
        assert(finitePose(p), label(s));
        assert(
          p.quaternion.angleTo(last.quaternion) <
            p.position.distanceTo(last.position) * 0.12 + 0.001,
          `${label(s)} orientation discontinuity at ${i}`,
        );
        // Actual renderer-owned matrices provide independent proof of each car;
        // a fictitious 70.7 m rigid Expo box cuts corners outside the real tracks.
        train.setPathPose(path, i / count);
        for (let car = 0; car < train.carFrames.length; car++) {
          const matrix = train.carFrames[car].matrixWorld,
            b = carBounds[car];
          for (let j = 0; j <= 20; j++)
            for (const x of [-1.4, 0, 1.4]) {
              const z = b.min.z + ((b.max.z - b.min.z) * j) / 20;
              rail.set(x, 0, z).applyMatrix4(matrix);
              roof.set(x, b.max.y, z).applyMatrix4(matrix);
              const clearances = envelopes
                .map((e) => e.roofClearance(rail, roof))
                .filter((v) => v !== null);
              if (clearances.length) {
                assert(
                  Math.min(...clearances) > 0.19,
                  `${label(s)} actual car ${car} roof hits station cover`,
                );
              } else {
                anchor.set(x, 4.9, z).applyMatrix4(matrix);
                assert(
                  cityElevation(anchor.x, anchor.z) - anchor.y > 0.19,
                  `${label(s)}: actual car ${car} tube-crown envelope exposed at ${i},${x},${z}`,
                );
              }
            }
        }
        const occupied = path.sampleDistance(
          (i / count) * path.length +
            (s.lineId === 'expo' ? 26.85 : 10.5) * path.start.motionSign,
        );
        anchor
          .set(0, s.lineId === 'expo' ? 2.6 : 2.75, 0)
          .applyQuaternion(occupied.quaternion)
          .add(occupied.position);
        const eyeRail = occupied.position;
        const eyeCover = envelopes
          .map((e) => e.roofClearance(eyeRail, anchor))
          .filter((v) => v !== null);
        assert(
          eyeCover.length
            ? Math.min(...eyeCover) > 1.2
            : cityElevation(anchor.x, anchor.z) - anchor.y > 1.4,
          label(s),
        );
        last = p;
      }
      assert(path.sample(0).position.distanceTo(path.start.position) < 1e-6);
      assert(path.sample(1).position.distanceTo(path.end.position) < 1e-6);
      for (const [u, stop] of [
        [0, path.start],
        [1, path.end],
      ]) {
        const result = path.sample(u);
        sameRotation(result.quaternion, stop.quaternion, label(s));
        assert.deepEqual(
          result.quaternion.toArray(),
          stop.quaternion.toArray(),
        );
      }
    }
    for (const [from, to] of [
      ['waterfront', 'burrard'],
      ['burrard', 'waterfront'],
    ]) {
      const s = routes.segments.find((v) => v.from === from && v.to === to);
      assert(
        terrainPath(s).terrainProfile.depressionM >= 5,
        `${from} terrain regression must actually lower the old exposed rail`,
      );
    }
    assert.equal(
      JSON.stringify(routes),
      before,
      'protected GTFS coordinates never change',
    );
  } finally {
    for (const train of trains.values()) train.dispose();
  }
});

test('station approaches stay straight and level until each articulated car clears the portal buffer', () => {
  for (const s of routes.segments) {
    const path = terrainPath(s),
      lead = s.lineId === 'expo' ? 75 : 65;
    for (const end of [false, true]) {
      const stop = end ? path.end : path.start,
        direction = new THREE.Vector3(0, 0, stop.motionSign)
          .applyQuaternion(stop.quaternion)
          .multiplyScalar(end ? -1 : 1);
      for (let distance = 0; distance < lead - 1; distance += 0.75) {
        const p = path.sample(
            end ? 1 - distance / path.length : distance / path.length,
          ),
          expected = stop.position.clone().addScaledVector(direction, distance);
        assert(
          p.position.distanceTo(expected) < 0.015,
          `${label(s)} endpoint lead bends at ${distance}m`,
        );
        assert(Math.abs(p.position.y - stop.position.y) < 1e-6, label(s));
        sameRotation(p.quaternion, stop.quaternion, label(s));
      }
    }
  }
});

test('per-car physical arc sampling reuses poses and preserves every stationary car at both exact platform frames', () => {
  const target = {
    position: new THREE.Vector3(),
    quaternion: new THREE.Quaternion(),
  };
  for (const s of routes.segments) {
    const path = terrainPath(s),
      offsets =
        s.lineId === 'expo' ? [26.85, 8.95, -8.95, -26.85] : [10.5, -10.5];
    for (const [distance, stop] of [
      [0, path.start],
      [path.length, path.end],
    ])
      for (const offset of offsets) {
        const result = path.sampleDistance(
            distance + offset * stop.motionSign,
            target,
          ),
          expected = new THREE.Vector3(0, 0, offset)
            .applyQuaternion(stop.quaternion)
            .add(stop.position);
        assert.equal(result, target);
        assert(result.position.distanceTo(expected) < 0.001, label(s));
        sameRotation(result.quaternion, stop.quaternion, label(s));
      }
    assert.equal(path.sample(0.5, target), target);
    assert(target.position.distanceTo(path.curve.getPointAt(0.5)) < 1e-9);
    for (const invalid of [NaN, Infinity, -Infinity])
      assert.throws(() => path.sampleDistance(invalid, target), /arc distance/);
  }
});

test('actual emitted eight-metre tunnel mesh never breaks the underground terrain surface', () => {
  for (const s of routes.segments) {
    if ([s.from, s.to].includes('main-street-science-world')) continue;
    const path = terrainPath(s),
      count = Math.ceil(path.length / 8),
      tube = actualTunnel(path);
    for (let i = 0; i <= count; i++) {
      const distance = (i / count) * path.length,
        p = path.curve.getPointAt(i / count);
      if (
        distance > 32 &&
        path.length - distance > 32 &&
        !path.hasStationRailStructure(p, path.sample(i / count).quaternion)
      ) {
        assert(
          p.y + 3.6 < cityElevation(p.x, p.z),
          'outside real station structures the tunnel predicate has no interior hole',
        );
      }
    }
    try {
      assert(tube.group.children.length > 0);
      for (const mesh of tube.group.children) {
        const positions = mesh.geometry.getAttribute('position');
        for (let i = 0; i < positions.count; i++)
          assert(
            cityElevation(positions.getX(i), positions.getZ(i)) -
              positions.getY(i) >
              0.19,
            `${label(s)} actual tunnel mesh vertex ${i} reaches the surface`,
          );
      }
    } finally {
      tube.dispose();
    }
  }
});

test('invalid or impossible terrain fails without changing a fixed station or the source alignment', () => {
  const s = routes.segments[0],
    a = pose(s, s.from, cityElevation),
    b = pose(s, s.to, cityElevation),
    before = JSON.stringify([a, b, routes]);
  assert.throws(
    () => new SkyTrainRidePath(routes, s.lineId, s.from, s.to, a, b, () => NaN),
    /terrain height/,
  );
  assert.throws(
    () =>
      new SkyTrainRidePath(routes, s.lineId, s.from, s.to, a, b, () => -100),
    /preserve station stops/,
  );
  assert.equal(JSON.stringify([a, b, routes]), before);
});

test('pose progress clamps invalid values to a stable finite endpoint and never mutates returned poses', () => {
  const s = routes.segments[0],
    p = actualPath(s),
    start = p.sample(0),
    end = p.sample(1);
  for (const fraction of [NaN, Infinity, -Infinity, -100]) {
    const value = p.sample(fraction);
    assert(finitePose(value));
    assert(value.position.distanceTo(start.position) < 1e-6);
    sameRotation(value.quaternion, start.quaternion, 'clamped endpoint');
  }
  assert(p.sample(100).position.distanceTo(end.position) < 1e-6);
  const independent = p.sample(0.5),
    copy = independent.position.clone();
  p.sample(0.7);
  assert.deepEqual(independent.position, copy);
});

test('the route loader forwards cancellation and loads the exact same-origin authored route resource', async (t) => {
  const controller = new AbortController();
  const mock = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, '/models/skytrain-routes.json');
    assert.equal(options.signal.aborted, false);
    assert.equal(options.cache, 'no-cache');
    return new Response(routeBytes, { status: 200 });
  });
  assert.deepEqual(await loadSkyTrainRoutes(controller.signal), routes);
  assert.equal(mock.mock.callCount(), 1);
  let request;
  mock.mock.mockImplementation((url, { signal }) => {
    request = signal;
    return new Promise((_, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), {once: true});
    });
  });
  const pending = loadSkyTrainRoutes(controller.signal);
  controller.abort();
  await assert.rejects(pending, {name: 'AbortError'});
  assert.equal(request.aborted, true, 'cancellation reaches the live transfer');
  assert.equal(mock.mock.callCount(), 2, 'no retry after disposal');
});

test('the route loader rejects unavailable, malformed or incomplete directed networks', async (t) => {
  const mock = t.mock.method(
    globalThis,
    'fetch',
    async () => new Response('', { status: 503 }),
  );
  await assert.rejects(loadSkyTrainRoutes());
  assert.equal(mock.mock.callCount(), 2, 'bounded retry for 503');
  const bad = [
    (d) => {
      d.schema = 2;
    },
    (d) => {
      d.segments.pop();
    },
    (d) => {
      d.segments[0].lineId = 'bus';
    },
    (d) => {
      d.segments[0].coordinates = [[0, 0]];
    },
    (d) => {
      d.segments[0].coordinates[0] = [NaN, 49.2];
    },
    (d) => {
      d.segments[0].from = 'unknown';
    },
    (d) => {
      d.segments[0].to = 'granville';
    },
    (d) => {
      d.segments[0].direction = 'westbound';
    },
    (d) => {
      d.segments[0] = structuredClone(d.segments[1]);
    },
    (d) => {
      d.segments[0].planarLengthM = -1;
    },
    (d) => {
      d.segments[0].coordinates[0] = [180, 90];
    },
    (d) => {
      d.sourceSha256 = 'not-a-sha';
    },
    (d) => {
      d.source = 'https://foreign.example/route';
    },
    (d) => {
      d.source = 'tools/transit/city-life-sources/transit-source-snapshot.json';
    },
  ];
  for (let index = 0; index < bad.length; index++) {
    const data = structuredClone(routes);
    bad[index](data);
    mock.mock.mockImplementation(
      async () => new Response(JSON.stringify(data), { status: 200 }),
    );
    await assert.rejects(loadSkyTrainRoutes(), `invalid network case ${index}`);
  }
  controllerAbort(mock);
  await assert.rejects(loadSkyTrainRoutes());
});
function controllerAbort(mock) {
  mock.mock.mockImplementation(async () => {
    throw new DOMException('aborted', 'AbortError');
  });
}

test('path construction rejects nonfinite, non-unit or impossible stop poses before producing a moving train', () => {
  const s = routes.segments[0];
  for (const mutate of [
    (p) => {
      p.position.x = NaN;
    },
    (p) => {
      p.quaternion.set(0, 0, 0, 0);
    },
    (p) => {
      p.motionSign = 0;
    },
    (p) => {
      p.motionSign = Infinity;
    },
  ]) {
    const a = pose(s, s.from),
      b = pose(s, s.to);
    mutate(a);
    assert.throws(
      () => new SkyTrainRidePath(routes, s.lineId, s.from, s.to, a, b),
    );
  }
  assert.throws(
    () =>
      new SkyTrainRidePath(
        routes,
        'expo',
        'waterfront',
        'granville',
        pose(s, s.from),
        pose(s, s.to),
      ),
  );
  const a = pose(s, s.from),
    b = pose(s, s.to);
  b.motionSign = -a.motionSign;
  assert.throws(
    () => new SkyTrainRidePath(routes, s.lineId, s.from, s.to, a, b),
  );
});

test('the deterministic source generator rejects missing paths, duplicated services and nonadjacent replacements', () => {
  for (const mutate of [
    (d) => {
      d.paths = d.paths.filter((p) => p.pathId !== 'expo:eastbound:path');
    },
    (d) => {
      d.services.push(
        structuredClone(d.services.find((s) => s.lineId === 'expo')),
      );
    },
    (d) => {
      d.services.find((s) => s.lineId === 'expo').orderedStops[1].stationId =
        'granville';
    },
  ]) {
    const d = structuredClone(source);
    mutate(d);
    assert.throws(() => buildSkyTrainRoutes(JSON.stringify(d)));
  }
});
