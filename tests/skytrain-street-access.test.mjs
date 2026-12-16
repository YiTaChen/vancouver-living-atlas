import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { cityModule } from './helpers/city-modules.mjs';
import { cityElevation } from './helpers/city-elevation.mjs';
import { walkFlat } from './helpers/station-walker.mjs';
const { SkyTrainStationOwner, SkyTrainStations } = await import(
  cityModule('skytrain-stations')
);
const { SKYTRAIN_STREET_ENTRANCES } = await import(
  cityModule('skytrain-street-access')
);
const { adaptSkyTrainStationFrame, validateSkyTrainRoutes } = await import(
  cityModule('skytrain-ride-path')
);
const { applySkyTrainWorldOpenings, stationCityOpenings } = await import(
  cityModule('skytrain-world-openings')
);
const { SKYTRAIN_WORLD_STOCK } = await import(
  cityModule('skytrain-world-exterior')
);
const routes = validateSkyTrainRoutes(
  JSON.parse(fs.readFileSync('public/models/skytrain-routes.json')),
);
const catalog = Object.keys(SKYTRAIN_STREET_ENTRANCES).map((id) =>
  adaptSkyTrainStationFrame(
    JSON.parse(fs.readFileSync(`public/models/skytrain-stations/${id}.json`)),
    routes,
  ),
);
const owner = (data) =>
  new SkyTrainStationOwner(data, cityElevation, 'balanced', true);
function follow(o, foot, goals, checkFoot = () => {}) {
  let maxRise = 0;
  for (const goal of goals) {
    const origin = foot;
    const dx = goal[0] - foot.position[0],
      dz = goal[2] - foot.position[2],
      steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.06));
    for (let i = 0; i < steps; i++) {
      const next = o.walk(foot, dx / steps, dz / steps);
      maxRise = Math.max(
        maxRise,
        Math.abs(next.position[1] - foot.position[1]),
      );
      assert(o.isClearFoot(next));
      checkFoot(next);
      foot = next;
    }
    if (
      o.data.authoredInterior &&
      (Math.hypot(goal[0] - foot.position[0], goal[2] - foot.position[2]) >=
        0.16 ||
        Math.abs(goal[1] - foot.position[1]) >= 0.23) &&
      Math.abs(goal[1] - origin.position[1]) < 0.23
    )
      foot = walkFlat(o, origin, goal, checkFoot);
    assert(
      Math.hypot(goal[0] - foot.position[0], goal[2] - foot.position[2]) < 0.16,
      `${o.data.id}: failed physical waypoint ${goal} at ${foot.position}`,
    );
    assert(
      Math.abs(goal[1] - foot.position[1]) < 0.23,
      `${o.data.id}: wrong level at waypoint ${goal}; actual ${foot.position} from ${origin.position}`,
    );
  }
  assert(
    maxRise <= 0.221,
    'bounded foot movement cannot become a level teleport',
  );
  return foot;
}
test('both lanes of the Burrard plaza public stair and escalator open onto the actual sidewalk', () => {
  const station = owner(catalog.find((s) => s.id === 'burrard'));
  try {
    const entrance = station.streetEntrances().find((e) => e.id === 'burrard-plaza');
    const [x, , z] = station.toLocal(entrance.threshold);
    const [dx, , dz] = entrance.localDirection;
    for (const lateral of [-4, -2.6, 0, 2.6, 4]) {
      const outside = [x + dz * lateral - dx * 3.1, 0, z - dx * lateral - dz * 3.1];
      const foot = station.floorAt(outside, entrance.surfaceId);
      assert(foot && station.isClearFoot(foot));
      const released = station.streetExit(foot);
      assert(released, 'return to city at lateral offset ' + lateral);
      assert(Math.abs(released[1] - cityElevation(released[0], released[2])) < 0.1);
      const approaching = station.toWorld([outside[0] + dx, foot.position[1], outside[2] + dz]);
      approaching[1] = cityElevation(approaching[0], approaching[2]);
      assert(station.tryEnterFromStreet(approaching), 'enter from the same lane');
    }
  } finally {
    station.dispose();
  }
});
test('walk out and back through the full open side of the Waterfront Granville Street pavilion', () => {
  const station = owner(catalog.find((s) => s.id === 'waterfront'));
  try {
    const entrance = station.streetEntrances().find(
      (e) => e.id === 'granville-canada',
    );
    const pavilion = 'waterfront-granville-pavilion-0';
    const threshold = new THREE.Vector3(...station.toLocal(entrance.threshold));
    const inward = new THREE.Vector3(...entrance.localDirection);
    const across = new THREE.Vector3(inward.z, 0, -inward.x);
    const lanePoint = (along, lateral) =>
      threshold.clone().addScaledVector(inward, along).addScaledVector(across, lateral);
    for (const lateral of [-3.6, -2.4, 0, 2.4, 3.6]) {
      const start = lanePoint(1.4, lateral);
      let foot = station.floorAt(start.toArray(), pavilion);
      assert(foot && station.isClearFoot(foot));
      const step = (direction) => {
        const next = station.walk(
          foot,
          direction * inward.x * 0.04,
          direction * inward.z * 0.04,
        );
        assert(station.isClearFoot(next));
        assert(Math.abs(next.position[1] - foot.position[1]) <= 0.221);
        foot = next;
      };
      let city;
      for (let i = 0; i < 124 && !city; i++) {
        step(-1);
        city = station.streetExit(foot);
      }
      assert(city, `pavilion opens onto the street at lateral offset ${lateral}`);
      assert(Math.abs(city[1] - cityElevation(city[0], city[2])) < 0.1);
      assert.equal(
        station.tryEnterFromStreet(city),
        null,
        'outward steps cannot immediately reacquire the station',
      );
      const returnPoint = station.toWorld(lanePoint(-2.65, lateral).toArray());
      returnPoint[1] = cityElevation(returnPoint[0], returnPoint[2]);
      foot = station.tryEnterFromStreet(returnPoint);
      assert(foot, `step back in from the same lane ${lateral}`);
      for (let i = 0; i < 102; i++) step(1);
      assert.equal(foot.surfaceId, pavilion);
      assert(new THREE.Vector3(...foot.position).distanceTo(start) < 0.07);
    }
  } finally {
    station.dispose();
  }
});
test('all map-interpreted street entrances preserve raw platform provenance and hand off at their actual bounded support height', () => {
  let entries = 0;
  for (const data of catalog) {
    const before = structuredClone(data),
      o = owner(data);
    assert.deepEqual(o.data, before);
    assert.deepEqual(o.geometryData.platforms, before.platforms);
    for (const e of o.streetEntrances()) {
      entries++;
      assert(e.source.startsWith('https://infomaps.translink.ca/'));
      assert(e.accuracy.includes('not a survey'));
      assert(
        Math.abs(
          e.threshold[1] - cityElevation(e.threshold[0], e.threshold[2]),
        ) < 1e-7,
      );
      const foot = o.tryEnterFromStreet(e.threshold);
      assert(foot);
      const inner = o.floorAt(o.toLocal(e.inward), e.surfaceId);
      assert(
        inner && o.isClearFoot(inner),
        `${data.id}/${e.id}: supported inner handoff`,
      );
      const worldFoot = o.toWorld(foot);
      assert(
        Math.hypot(
          worldFoot[0] - e.threshold[0],
          worldFoot[2] - e.threshold[2],
        ) < 1e-4,
      );
      if (data.authoredInterior) {
        const support = o.floorAt(o.toLocal(e.threshold), e.surfaceId);
        assert(support && o.isClearFoot(support));
        assert(Math.abs(worldFoot[1] - o.toWorld(support)[1]) < 1e-9);
        assert(Math.abs(worldFoot[1] - e.threshold[1]) <= 0.22);
      } else assert(Math.abs(worldFoot[1] - e.threshold[1]) < 1e-4);
      assert.equal(
        o.tryEnterFromStreet([
          e.threshold[0],
          e.threshold[1] + 2,
          e.threshold[2],
        ]),
        null,
      );
      assert.equal(
        o.tryEnterFromStreet([
          e.threshold[0] + 8,
          e.threshold[1],
          e.threshold[2] + 8,
        ]),
        null,
      );
    }
    assert(o.stats().drawCalls <= (data.authoredInterior ? 38 : 24));
    // Match the existing authored-owner budget: the three actual Granville
    // access banks contain nine detailed escalators plus the stair nosings.
    assert(o.stats().triangles < (data.authoredInterior ? 50_000 : 40_000));
    assert(o.stats().instances < (data.authoredInterior ? 4_000 : 3_100));
    o.dispose();
  }
  assert.equal(entries, Object.values(SKYTRAIN_STREET_ENTRANCES).flat().length);
});
test('extended handoffs require the actual rendered authored apron and keep release outside its entry window', () => {
  let authored = 0,
    legacy = 0;
  for (const data of catalog) {
    const o = owner(data),
      mesh = o.group.getObjectByName('station-authored-street-apron-support');
    try {
      for (const entry of o.streetEntrances()) {
        const direction = new THREE.Vector3(
            ...entry.localDirection,
          ).applyQuaternion(o.group.quaternion),
          at = (along) => {
            const p = new THREE.Vector3(...entry.threshold).addScaledVector(
              direction,
              along,
            );
            p.y = cityElevation(p.x, p.z);
            return p.toArray();
          };
        if (!data.authoredInterior) {
          legacy++;
          assert.equal(
            o.tryEnterFromStreet(at(-2.8)),
            null,
            'an unrendered legacy strip retains its shorter entry window',
          );
          continue;
        }
        authored++;
        assert(mesh?.userData.stationFloorIds.includes(entry.surfaceId));
        const outer = o.tryEnterFromStreet(at(-2.8));
        assert(outer && o.isClearFoot(outer));
        assert.equal(
          o.streetExit(outer),
          null,
          'early entry must not immediately release the same foot',
        );
        const release = o.floorAt(o.toLocal(at(-3.05)), entry.surfaceId);
        assert(release && o.isClearFoot(release));
        const exit = o.streetExit(release);
        assert(exit);
        assert.equal(
          o.tryEnterFromStreet(exit),
          null,
          'late release must not immediately reenter',
        );
        o.group.remove(mesh);
        assert.equal(
          o.tryEnterFromStreet(at(-2.8)),
          null,
          'metadata alone cannot authorize the extended handoff without its rendered support',
        );
        o.group.add(mesh);
        assert(o.tryEnterFromStreet(at(-2.8)));
      }
    } finally {
      o.dispose();
    }
  }
  assert(authored > 0 && legacy > 0);
});
test('all street-to-platform routes and their reverse exits are continuous supported walking paths', () => {
  let total = 0;
  for (const data of catalog) {
    const o = owner(data);
    for (const route of o.streetRoutes()) {
      total++;
      const e = o.streetEntrances().find((e) => e.id === route.entranceId);
      let foot = o.tryEnterFromStreet(e.threshold);
      assert(foot);
      const retainOwnership = (point) =>
        assert.equal(
          o.streetExit(point),
          null,
          `${data.id}/${route.entranceId}: interior route crosses the street exit at ${point.position}`,
        );
      foot = follow(o, foot, route.points.slice(1), retainOwnership);
      const endpoint = o.floorAt(foot.position, route.platformSurfaceId);
      assert(endpoint, 'physical path reaches the selected platform surface');
      assert.equal(
        foot.surfaceId,
        route.platformSurfaceId,
        'coplanar passage hands off to its actual platform identity',
      );
      foot = follow(
        o,
        foot,
        [...route.points].reverse().slice(1),
        retainOwnership,
      );
      const outside = o.toLocal(e.outward);
      foot = follow(o, foot, [outside]);
      const exit = o.streetExit(foot);
      assert(
        exit,
        'return ownership to the city through the same physical doorway',
      );
      assert(
        Math.abs(exit[1] - cityElevation(exit[0], exit[2])) < 0.08,
        `${data.id}/${route.entranceId}: exit ${exit} must match actual ground ${cityElevation(exit[0], exit[2])}`,
      );
    }
    o.dispose();
  }
  const expected = catalog.reduce((n, d) => {
    const station = owner(d),
      count = station.streetRoutes().length;
    station.dispose();
    return n + count;
  }, 0);
  assert.equal(total, expected);
});
test('Waterfront line transfer uses the shared public concourse and two separate platform descents', () => {
  const o = owner(catalog.find((d) => d.id === 'waterfront')),
    a = o
      .streetRoutes()
      .find(
        (r) =>
          r.entranceId === 'cordova-lobby' &&
          r.platformSurfaceId === 'waterfront-expo',
      ),
    b = o
      .streetRoutes()
      .find(
        (r) =>
          r.entranceId === 'cordova-lobby' &&
          r.platformSurfaceId === 'waterfront-canada',
      ),
    hub = a.points.findIndex((p) => Math.abs(p[1] + 3.5) < 1e-6);
  // Reverse to the actual common concourse, then follow the other line branch.
  let split = 0;
  while (
    split < Math.min(a.points.length, b.points.length) &&
    a.points[split].every((v, i) => Math.abs(v - b.points[split][i]) < 1e-6)
  )
    split++;
  assert(split > hub);
  assert(split < a.points.length);
  let foot = follow(
    o,
    o.tryEnterFromStreet(o.streetEntrances()[0].threshold),
    a.points.slice(1),
  );
  foot = follow(
    o,
    foot,
    a.points
      .slice(split - 1)
      .reverse()
      .slice(1),
  );
  foot = follow(o, foot, b.points.slice(split));
  assert(o.floorAt(foot.position, 'waterfront-canada'));
  o.dispose();
});
test('proximity loads only geographically nearby owners, retains all seven across ride selection, and releases once', async () => {
  const scene = new THREE.Scene(),
    calls = [],
    stations = new SkyTrainStations({
      scene,
      heightAt: cityElevation,
      fetchStation: async (id) => {
        calls.push(id);
        return structuredClone(catalog.find((d) => d.id === id));
      },
    }),
    firstData = catalog.find((d) => d.id === 'yaletown-roundhouse'),
    first = owner(firstData),
    threshold = first.streetEntrances()[0].threshold;
  first.dispose();
  await stations.updateProximity(threshold, 1);
  assert.deepEqual(calls, ['yaletown-roundhouse']);
  assert.equal(stations.owners.length, 1);
  await Promise.all(catalog.map((d) => stations.ensure(d.id)));
  assert.equal(stations.owners.length, 7);
  assert.equal(scene.children.length, 7);
  const original = stations.get('yaletown-roundhouse');
  await stations.load('waterfront', 'expo');
  stations.hide();
  await stations.load('burrard', 'expo');
  assert.equal(stations.get('yaletown-roundhouse'), original);
  assert(stations.owners.every((o) => o.group.visible && !o.stats().disposed));
  assert.equal(calls.length, 7);
  stations.dispose();
  stations.dispose();
  assert.equal(scene.children.length, 0);
  assert.equal(stations.owners.length, 0);
  await assert.rejects(stations.ensure('waterfront'));
});
test('portal material apertures retain previous hooks and use at most thirteen coarse pages before exact bounded station rectangles', () => {
  const material = new THREE.MeshStandardMaterial(),
    root = new THREE.Group(),
    mesh = new THREE.Mesh(new THREE.BoxGeometry(), material);
  root.add(mesh);
  const previous = (shader) => {
    shader.fragmentShader += '\n// retained architecture finish';
  };
  const previousKey = () => 'existing-atlas-key';
  material.onBeforeCompile = previous;
  material.customProgramCacheKey = previousKey;
  const openings = applySkyTrainWorldOpenings([root]),
    owners = catalog.map(owner);
  openings.update(owners);
  const shader = {
    uniforms: {},
    vertexShader: '#include <project_vertex>',
    fragmentShader: '#include <clipping_planes_fragment>',
  };
  material.onBeforeCompile(shader, {});
  assert(shader.fragmentShader.includes('retained architecture finish'));
  assert(
    shader.fragmentShader.includes(
      `stationRegionIndex<${shader.uniforms.uStationRegionBounds.value.length}`,
    ),
  );
  assert.equal(shader.uniforms.uStationRegionBounds.value.length, 13);
  assert(shader.uniforms.uStationRegionCount.value <= 13);
  assert.equal(shader.uniforms.uStationViewCutaway.value.w, 0);
  assert.equal(shader.uniforms.uStationViewCamera.value.w, 0);
  assert(shader.fragmentShader.includes('stationDelta.x<=stationBounds.z'));
  const pageGuard =
    'if(!stationVerticalPage && !stationProjectedPage) continue;';
  assert(shader.fragmentShader.includes(pageGuard));
  assert(
    shader.fragmentShader.indexOf(pageGuard) <
      shader.fragmentShader.indexOf('texelFetch('),
    'page rejection precedes every bounded per-row texture lookup',
  );
  assert(
    shader.fragmentShader.includes('stationViewPage && stationProjectedView'),
    'only an explicitly active owner may use the projected broadphase',
  );
  const pages = shader.uniforms.uStationRegionRanges.value.slice(
    0,
    shader.uniforms.uStationRegionCount.value,
  );
  assert(pages.every((range) => range.y > 0 && range.y <= 48));
  assert.equal(
    pages.reduce((sum, range) => sum + range.y, 0),
    shader.uniforms.uStationOpeningCount.value,
  );
  assert(shader.fragmentShader.includes('stationLocalIndex<48'));
  assert(shader.fragmentShader.includes('vStationOpeningWorld.y>=p.z'));
  assert.equal(
    shader.uniforms.uStationRegionCount.value,
    owners.reduce(
      (sum, owner) => sum + Math.ceil(stationCityOpenings(owner).length / 48),
      0,
    ),
  );
  assert.equal(
    shader.uniforms.uStationOpeningCount.value,
    owners.reduce((sum, o) => sum + stationCityOpenings(o).length, 0),
  );
  assert(
    shader.uniforms.uStationOpeningCount.value <=
      shader.uniforms.uStationOpeningData.value.image.height,
  );
  assert(material.customProgramCacheKey().startsWith('existing-atlas-key|'));
  for (const o of owners)
    for (const cut of stationCityOpenings(o)) {
      assert.equal(cut.polygon.length, 4);
      assert(cut.maxY > cut.minY);
      assert(cut.polygon.flat().every(Number.isFinite));
    }
  openings.dispose();
  openings.dispose();
  assert.equal(Reflect.get(material, 'onBeforeCompile'), previous);
  assert.equal(Reflect.get(material, 'customProgramCacheKey'), previousKey);
  assert(!mesh.geometry.hasAttribute('aStationOpeningSurface'));
  assert.equal(
    material.defaultAttributeValues?.aStationOpeningSurface,
    undefined,
  );
  for (const o of owners) o.dispose();
  mesh.geometry.dispose();
  material.dispose();
});

test('street support can use a rendered public lobby floor while train frames retain the terrain datum', () => {
  // Use the retained station whose external lobby attachment supports a
  // distinct rendered-ground datum. Exact photo-mapped doorways keep their
  // authored stairhead height and cannot be lifted independently of its shaft.
  const data = catalog.find((d) => d.id === 'vancouver-city-centre'),
    plain = owner(data),
    raised = new SkyTrainStationOwner(
      data,
      cityElevation,
      'balanced',
      true,
      (x, z) => cityElevation(x, z) + 1.9,
    );
  assert.deepEqual(raised.origin, plain.origin);
  assert.deepEqual(raised.trainStop('canada'), plain.trainStop('canada'));
  for (const e of raised.streetEntrances()) {
    assert(
      Math.abs(
        e.threshold[1] - cityElevation(e.threshold[0], e.threshold[2]) - 1.9,
      ) < 1e-8,
    );
    const foot = raised.tryEnterFromStreet(e.threshold);
    assert(foot);
    assert(
      new THREE.Vector3(...raised.toWorld(foot)).distanceTo(
        new THREE.Vector3(...e.threshold),
      ) < 1e-4,
    );
    assert.equal(
      raised.tryEnterFromStreet([
        e.threshold[0],
        e.threshold[1] - 1.9,
        e.threshold[2],
      ]),
      null,
    );
  }
  plain.dispose();
  raised.dispose();
});

test('every mapped street approach hands off before building collision and continuously reaches its actual doorway', async () => {
  const { StreetNavigation } = await import(cityModule('navigation')),
    { PublicInteriors } = await import(cityModule('interiors')),
    { project, rings, inPolygon } = await import(cityModule('geo')),
    buildings = JSON.parse(
      fs.readFileSync('public/data/buildings.geojson'),
    ).features,
    landmarks = JSON.parse(
      fs.readFileSync('lib/city/landmark-footprints.json'),
    ).features,
    land = JSON.parse(
      fs.readFileSync('public/data/land.geojson'),
    ).features.flatMap((f) =>
      rings(f).map((p) => p.map((r) => r.map(project))),
    ),
    nav = Object.create(StreetNavigation.prototype);
  nav.mode = 'walk';
  nav.collisions = new Map();
  nav.e = {
    scene: new THREE.Scene(),
    renderer: {},
    landmarks: new THREE.Group(),
    landmarkDetails: [],
    camera: new THREE.PerspectiveCamera(),
    settings: { buildings: true, mode: 'walk' },
    elevation: cityElevation,
    onLand: (x, z) => land.some((p) => inPolygon([x, z], p)),
    data: { waterPolys: [] },
  };
  nav.e.scene.add(nav.e.landmarks);
  nav.e.interiors = new PublicInteriors(nav.e);
  // Replay the exact production constructor's collision registration, including
  // minHeight and the reserved procedural landmark footprints.
  for (const f of [...buildings, ...landmarks]) {
    if ((f.properties.minHeight || 0) > 4) continue;
    for (const r of rings(f)) {
      const p = r.map((q) => q.map(project)),
        xs = p[0].map((q) => q[0]),
        zs = p[0].map((q) => q[1]);
      for (
        let x = Math.floor(Math.min(...xs) / 80);
        x <= Math.floor(Math.max(...xs) / 80);
        x++
      )
        for (
          let z = Math.floor(Math.min(...zs) / 80);
          z <= Math.floor(Math.max(...zs) / 80);
          z++
        ) {
          const key = x + ',' + z;
          if (!nav.collisions.has(key)) nav.collisions.set(key, []);
          nav.collisions.get(key).push(p);
        }
    }
  }
  for (const [dataId, entries] of Object.entries(SKYTRAIN_STREET_ENTRANCES)) {
    const station = new SkyTrainStationOwner(
      catalog.find((data) => data.id === dataId),
      cityElevation,
      'balanced',
      true,
      (x, z) => nav.groundHeight(x, z),
    );
    try {
      for (const e of entries) {
        // Raised deck entrances hand ownership over at their real outside
        // stairhead. The mapped station doorway remains independently checked.
        const entry = station
            .streetEntrances()
            .find((entry) => entry.id === e.id),
          [x, , z] = entry.threshold,
          direction = new THREE.Vector3(
            ...entry.localDirection,
          ).applyQuaternion(station.group.quaternion),
          dx = direction.x,
          dz = direction.z;
        let foot = null;
        for (let distance = -3.7; distance <= 0.001; distance += 0.05) {
          const px = x + dx * distance,
            pz = z + dz * distance;
          if (foot) {
            const previous = foot;
            foot = station.worldWalk(foot, dx * 0.05, dz * 0.05);
            const world = station.toWorld(foot);
            assert(
              Math.hypot(world[0] - px, world[2] - pz) < 0.02,
              `${dataId}/${e.id}: station capsule cannot reach the actual doorway`,
            );
            assert(
              Math.abs(foot.position[1] - previous.position[1]) <= 0.221,
              'street handoff must retain physical step limits',
            );
            assert(station.isClearFoot(foot));
          } else {
            foot = station.tryEnterFromStreet([
              px,
              nav.groundHeight(px, pz),
              pz,
            ]);
            if (!foot)
              assert(
                nav.clearGround(px, pz, 'walk'),
                `${dataId}/${e.id}: city ground blocks ${distance}m before a supported station handoff`,
              );
          }
        }
        assert(
          foot,
          `${dataId}/${e.id}: mapped doorway must have a supported native ownership handoff`,
        );
        // Leave over the same real floor, keep moving outwards after release,
        // then return. An exit must lie beyond the entry window so the city
        // cannot immediately hand the unchanged position back to the station.
        let releaseDistance = null;
        for (let distance = -0.05; distance >= -3.3; distance -= 0.05) {
          const previous = foot;
          foot = station.worldWalk(foot, -dx * 0.05, -dz * 0.05);
          assert(station.isClearFoot(foot));
          assert(Math.abs(foot.position[1] - previous.position[1]) <= 0.221);
          const world = station.toWorld(foot);
          assert(
            Math.hypot(
              world[0] - (x + dx * distance),
              world[2] - (z + dz * distance),
            ) < 0.02,
          );
          const exit = station.streetExit(foot);
          if (!exit) continue;
          assert.equal(
            station.tryEnterFromStreet(exit),
            null,
            'release point is outside the bounded entry window',
          );
          assert(
            nav.clearGround(exit[0], exit[2], 'walk'),
            `${dataId}/${e.id}: city owns clear ground at the real release point`,
          );
          releaseDistance = distance;
          break;
        }
        assert(releaseDistance !== null);
        const outerDistance = releaseDistance - 0.1;
        for (
          let distance = releaseDistance - 0.05;
          distance >= outerDistance - 1e-6;
          distance -= 0.05
        ) {
          const px = x + dx * distance,
            pz = z + dz * distance;
          assert(nav.clearGround(px, pz, 'walk'));
          assert.equal(
            station.tryEnterFromStreet([px, nav.groundHeight(px, pz), pz]),
            null,
            'continuing outward cannot ping-pong ownership',
          );
        }
        foot = null;
        for (
          let distance = outerDistance;
          distance <= 0.001;
          distance += 0.05
        ) {
          const px = x + dx * distance,
            pz = z + dz * distance;
          if (foot) {
            const previous = foot;
            foot = station.worldWalk(foot, dx * 0.05, dz * 0.05);
            assert(station.isClearFoot(foot));
            assert(Math.abs(foot.position[1] - previous.position[1]) <= 0.221);
            const world = station.toWorld(foot);
            assert(Math.hypot(world[0] - px, world[2] - pz) < 0.02);
          } else {
            foot = station.tryEnterFromStreet([
              px,
              nav.groundHeight(px, pz),
              pz,
            ]);
            if (!foot) assert(nav.clearGround(px, pz, 'walk'));
          }
        }
        assert(
          foot,
          `${dataId}/${e.id}: returning through the actual approach reenters continuously`,
        );
      }
    } finally {
      station.dispose();
    }
  }
});

test('late material refresh preserves distinct default shader keys and restores every previous hook', () => {
  const root = new THREE.Group(),
    a = new THREE.MeshStandardMaterial(),
    b = new THREE.MeshStandardMaterial(),
    late = new THREE.MeshStandardMaterial(),
    geometry = new THREE.BoxGeometry();
  const beforeA = (shader) => {
      shader.fragmentShader += '// A';
    },
    beforeB = (shader) => {
      shader.fragmentShader += '// B';
    };
  a.onBeforeCompile = beforeA;
  b.onBeforeCompile = beforeB;
  root.add(new THREE.Mesh(geometry, a), new THREE.Mesh(geometry, b));
  const patch = applySkyTrainWorldOpenings([root]);
  assert.notEqual(a.customProgramCacheKey(), b.customProgramCacheKey());
  const previousLate = Reflect.get(late, 'onBeforeCompile');
  root.add(new THREE.Mesh(geometry, late));
  patch.refresh();
  assert.notEqual(Reflect.get(late, 'onBeforeCompile'), previousLate);
  const detached = new THREE.Group(),
    detachedMaterial = new THREE.MeshStandardMaterial(),
    previousDetached = Reflect.get(detachedMaterial, 'onBeforeCompile');
  detached.add(new THREE.Mesh(geometry, detachedMaterial));
  patch.refresh([detached]);
  assert.equal(detached.parent, null);
  assert.notEqual(
    Reflect.get(detachedMaterial, 'onBeforeCompile'),
    previousDetached,
  );
  patch.dispose();
  assert.equal(Reflect.get(a, 'onBeforeCompile'), beforeA);
  assert.equal(Reflect.get(b, 'onBeforeCompile'), beforeB);
  assert.equal(Reflect.get(late, 'onBeforeCompile'), previousLate);
  assert.equal(
    Reflect.get(detachedMaterial, 'onBeforeCompile'),
    previousDetached,
  );
  geometry.dispose();
  a.dispose();
  b.dispose();
  late.dispose();
  detachedMaterial.dispose();
});

test('visible bank handrails stop sideways passage while the actual stair walking lane remains clear', () => {
  for (const data of catalog) {
    const o = owner(data),
      c = o.geometryData.connections.find((c) => c.type === 'stairs'),
      step = Math.floor(c.treads.length / 2),
      tread = c.treads[step],
      center = tread.vertices.reduce(
        (sum, p) => sum.map((v, i) => v + p[i] / tread.vertices.length),
        [0, 0, 0],
      ),
      length = Math.hypot(c.end[0] - c.start[0], c.end[2] - c.start[2]),
      lateral = [
        (c.end[2] - c.start[2]) / length,
        -(c.end[0] - c.start[0]) / length,
      ],
      along = Math.max(
        0,
        Math.min(
          1,
          ((center[0] - c.start[0]) * (c.end[0] - c.start[0]) +
            (center[2] - c.start[2]) * (c.end[2] - c.start[2])) /
            (length * length),
        ),
      ),
      lane = [
        c.start[0] + (c.end[0] - c.start[0]) * along,
        center[1],
        c.start[2] + (c.end[2] - c.start[2]) * along,
      ];
    try {
      const initial = o.floorAt(lane, `${c.id}:step:${step}`);
      assert(
        initial && o.isClearFoot(initial),
        `${data.id}: actual walking lane`,
      );
      if (Math.hypot(lane[0] - center[0], lane[2] - center[2]) > 0.05) {
        const dividedCentre = o.floorAt(center, `${c.id}:step:${step}`);
        assert(
          dividedCentre && !o.isClearFoot(dividedCentre),
          `${data.id}: the photographed central rail still blocks its physical centre`,
        );
      }
      for (const direction of [-1, 1]) {
        let foot = initial;
        for (let i = 0; i < 20; i++) {
          foot = o.walk(
            foot,
            direction * lateral[0] * 0.07,
            direction * lateral[1] * 0.07,
          );
          assert(
            o.isClearFoot(foot),
            `${data.id}: lateral capsule remains clear`,
          );
        }
        if (data.authoredInterior) {
          assert(
            Math.hypot(foot.position[0] - center[0], foot.position[2] - center[2]) < c.width / 2 - 0.22,
            `${data.id}: body stays within the authored stair handrails`,
          );
        } else {
          const rail = o.collisionObstacles.find((item) => item.id === `${c.id}-handrail-0-${direction}`);
          assert(rail, `${data.id}: fixed stair has a matching side rail`);
          const remaining = direction * (
            (rail.position[0] - foot.position[0]) * lateral[0] +
            (rail.position[2] - foot.position[2]) * lateral[1]
          ) - rail.size[0] / 2;
          assert(remaining >= 0.22, `${data.id}: capsule stopped inside the actual handrail`);
        }
        const moved = o.walk(
          foot,
          -direction * lateral[0] * 0.2,
          -direction * lateral[1] * 0.2,
        );
        assert(
          Math.hypot(
            moved.position[0] - foot.position[0],
            moved.position[2] - foot.position[2],
          ) > 0.1,
        );
      }
    } finally {
      o.dispose();
    }
  }
});

test('same-height platform ownership permits continuous walking to every directional boarding point', () => {
  let count = 0;
  for (const data of catalog) {
    const o = owner(data);
    for (const platform of o.geometryData.platforms) {
      const route = o
          .streetRoutes()
          .find((r) => r.platformSurfaceId === platform.surfaceId),
        end = route.points.at(-1),
        passage = o.geometryData.floors.find(
          (f) => f.kind === 'corridor' && o.floorAt(end, f.id),
        ),
        initial = o.floorAt(end, passage?.id ?? platform.surfaceId);
      assert(initial);
      initial.yaw = 0.73;
      let foot = o.walk(initial, 0, 0);
      assert.equal(foot.surfaceId, platform.surfaceId);
      assert(
        new THREE.Vector3(...foot.position).distanceTo(
          new THREE.Vector3(...initial.position),
        ) < 1e-8,
      );
      assert.equal(foot.yaw, initial.yaw);
      if (data.authoredInterior) {
        const target = o.boardingPoint(platform.line, platform.direction);
        foot = follow(o, foot, [target.position]);
        assert.equal(foot.surfaceId, platform.surfaceId);
        count++;
        continue;
      }
      const target = o.boardingPoint(platform.line, platform.direction),
        floor = o.geometryData.floors.find((f) => f.id === platform.surfaceId),
        bounds = new THREE.Box3().setFromPoints(
          floor.vertices.map((v) => new THREE.Vector3(...v)),
        ),
        size = bounds.getSize(new THREE.Vector3()),
        center = bounds.getCenter(new THREE.Vector3()),
        lane =
          size.z > size.x
            ? [center.x + 0.85, target.position[1], target.position[2]]
            : [target.position[0], target.position[1], center.z + 0.85];
      // Change platform sides between retained bench/column rows, then follow
      // the safe edge to the selected door rather than crossing a real bench.
      if (size.z > size.x) lane[2] -= 2.5;
      else lane[0] -= 2.5;
      const edge =
        size.z > size.x
          ? [target.position[0], target.position[1], lane[2]]
          : [lane[0], target.position[1], target.position[2]];
      foot = follow(o, foot, [lane, edge, target.position]);
      assert.equal(foot.surfaceId, platform.surfaceId);
      assert(
        new THREE.Vector3(...foot.position).distanceTo(
          new THREE.Vector3(...target.position),
        ) < 0.16,
      );
      count++;
    }
    o.dispose();
  }
  assert.equal(count, 16);
});

test('all 156 directional carriage doors match rendered openings, preserve source vectors and keep legacy defaults', () => {
  for (const openWorld of [false, true]) {
    let count = 0;
    for (const data of catalog) {
      const before = JSON.stringify(data),
        o = new SkyTrainStationOwner(
          data,
          cityElevation,
          'balanced',
          openWorld,
        );
      for (const platform of data.platforms) {
        const doors = o.boardingDoors(platform.line, platform.direction);
        assert.equal(doors.length, platform.doors.length);
        for (const [i, door] of doors.entries()) {
          const authored = platform.doors[i];
          count++;
          assert.equal(door.carIndex, authored.carIndex);
          assert.deepEqual(door.sourceCarDoor, authored.carDoor);
          assert.equal(door.carDoor[0], authored.carDoor[0]);
          assert.equal(door.carDoor[1], authored.carDoor[1]);
          const expectedZ =
            platform.line === 'expo' && Math.abs(authored.carDoor[2]) > 1
              ? Math.sign(authored.carDoor[2]) * 4.9
              : authored.carDoor[2];
          assert.equal(door.carDoor[2], expectedZ);
          assert(
            SKYTRAIN_WORLD_STOCK[platform.line].doorCenters.includes(
              door.carDoor[2],
            ),
          );
          assert.equal(
            Math.abs(door.sourceCarDoor[2] - door.carDoor[2]) > 0.0001,
            platform.line === 'expo' && Math.abs(authored.carDoor[2]) > 1,
          );
          assert.equal(
            platform.doors.find(
              (source) =>
                source.carIndex === door.carIndex &&
                source.carDoor.every(
                  (value, index) => value === door.sourceCarDoor[index],
                ),
            )?.side,
            authored.side,
          );
          assert.equal(door.waiting.surfaceId, platform.surfaceId);
          assert(o.isClearFoot(door.waiting));
          const shift = new THREE.Vector3(
            0,
            0,
            door.carDoor[2] - authored.carDoor[2],
          )
            .applyQuaternion(new THREE.Quaternion(...authored.carQuaternion))
            .applyQuaternion(new THREE.Quaternion(...platform.quaternion));
          const expectedWaiting = new THREE.Vector3(...authored.waiting).add(
            shift,
          );
          assert.deepEqual(
            door.threshold,
            new THREE.Vector3(...authored.sill).add(shift).toArray(),
            'prompt threshold preserves the source sill and exact door adapter',
          );
          assert(
            new THREE.Vector3(...door.waiting.position).distanceTo(
              expectedWaiting,
            ) < 1e-7,
          );
          assert(
            Math.abs(
              door.waiting.yaw -
                Math.atan2(
                  authored.edge[0] + shift.x - door.waiting.position[0],
                  authored.edge[2] + shift.z - door.waiting.position[2],
                ),
            ) < 1e-12,
          );
          const stop = o.walk(door.waiting, 0, 0);
          assert.equal(stop.surfaceId, platform.surfaceId);
        }
        const selected = [...doors].sort(
          (a, b) =>
            a.carIndex - b.carIndex ||
            Math.abs(a.carDoor[2]) - Math.abs(b.carDoor[2]),
        )[0];
        assert.deepEqual(
          o.passengerDoor(platform.line, platform.direction),
          selected.carDoor,
        );
        const legacy = o.boardingPoint(platform.line, platform.direction);
        assert(
          new THREE.Vector3(...legacy.position).distanceTo(
            new THREE.Vector3(...selected.waiting.position),
          ) < 1e-7,
        );
        assert(Math.abs(legacy.yaw - selected.waiting.yaw) < 1e-12);
        doors[0].carDoor[0] += 100;
        doors[0].sourceCarDoor[0] += 100;
        const threshold = [...doors[0].threshold];
        doors[0].threshold[0] += 100;
        doors[0].waiting.position[0] += 100;
        const fresh = o.boardingDoors(platform.line, platform.direction)[0];
        assert.deepEqual(fresh.sourceCarDoor, platform.doors[0].carDoor);
        assert.equal(fresh.carDoor[0], platform.doors[0].carDoor[0]);
        assert.equal(fresh.carDoor[2], doors[0].carDoor[2]);
        assert.deepEqual(fresh.threshold, threshold);
        assert(o.isClearFoot(fresh.waiting));
      }
      assert.equal(
        JSON.stringify(data),
        before,
        'door inventory never rewrites the source packet',
      );
      o.dispose();
      assert.deepEqual(o.boardingDoors(data.platforms[0].line), []);
    }
    assert.equal(count, 156);
  }
});

await test('a streamed station stays private until shader warmup and releases on a mid-warmup shutdown', async () => {
  const scene = new THREE.Scene();
  const warmed = Promise.withResolvers();
  const started = Promise.withResolvers();
  const stations = new SkyTrainStations({
    scene,
    heightAt: cityElevation,
    fetchStation: async (id) =>
      structuredClone(catalog.find((d) => d.id === id)),
    warmOwner: (group) => {
      started.resolve(group);
      return warmed.promise;
    },
  });
  const request = stations.ensure('yaletown-roundhouse');
  const group = await started.promise;
  assert(group.children.length);
  assert.equal(group.parent, null);
  assert.equal(stations.get('yaletown-roundhouse'), null);
  stations.dispose();
  warmed.resolve();
  await assert.rejects(request, /superseded/);
  assert.equal(group.children.length, 0);
  assert.equal(scene.children.length, 0);
  assert.equal(stations.owners.length, 0);
});
