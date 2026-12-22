import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import * as THREE from 'three';
import { cityModule } from './helpers/city-modules.mjs';
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const json = (p) => JSON.parse(read(p));
const { project, rings, sampleTerrain, unproject } = await import(cityModule('geo'));
const { WaterWorld, lakeSurfaces, waveHeight } = await import(
  cityModule('water-world')
);
const { advanceBoat, initialBoatState } = await import(
  cityModule('boat-physics')
);
const { HarbourPath, harbourVisible } = await import(
  cityModule('harbour-path')
);
const { createHarbour, updateHarbour } = await import(cityModule('harbour'));
const { createLandmarks } = await import(cityModule('landmarks'));
const { finishLocalMapTransition } = await import(
  cityModule('local-map-camera')
);
const { BoatController } = await import(cityModule('boat-controller'));
const { addSailingWaves, makeSeaGeometry } = await import(cityModule('water-waves'));
const source = read('lib/city/engine.ts'),
  ast = ts.createSourceFile('engine.ts', source, ts.ScriptTarget.Latest, true);
const cls = ast.statements.find(
  (n) => ts.isClassDeclaration(n) && n.name.text === 'CityEngine',
);
const methods = cls.members
  .filter(
    (n) =>
      ts.isMethodDeclaration(n) &&
      [
        'elevation',
        'rawElevation',
        'prepareTravelPlacement',
        'focusHarbour',
        'completeLocalMapTransition',
        'closeBusVisit',
        'publishBusVisit',
      ].includes(n.name.getText(ast)),
  )
  .map((n) => n.getText(ast));
const methodCode = ts.transpileModule(
  `export class Methods {${methods.join('\n')}}`,
  {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
  },
).outputText;
const Methods = new Function(
  'THREE',
  'sampleTerrain', 'unproject',
  'updateHarbour',
  'finishLocalMapTransition',
  methodCode.replace('export class Methods', 'return class Methods'),
)(THREE, sampleTerrain, unproject, updateHarbour, finishLocalMapTransition);
const data = Object.fromEntries(
  ['land', 'context-land', 'context', 'buildings'].map((n) => [
    n,
    json('public/data/' + n + '.geojson'),
  ]),
);
data.elevation = json('public/data/terrain.json');
data.bridges = json('public/data/bridges.json');
for (const n of ['harbour-sites', 'harbour-piers', 'harbour-routes'])
  data[n] = json('public/data/' + n + '.json');
const land = data.land.features.flatMap((f) =>
  rings(f).map((p) => p.map((r) => r.map(project))),
);
const e = Object.assign(new Methods(), {
  data,
  scene: new THREE.Scene(),
  camera: new THREE.PerspectiveCamera(45, 1.4, 0.1, 40000),
  renderer: { domElement: { clientHeight: 900 }, shadowMap: { needsUpdate: false } },
  controls: { target: new THREE.Vector3(), enabled: true },
  settings: { harbour: true, mode: 'orbit', buildings: true, quality: 'balanced' },
  extraTextures: new Set(),
  uniforms: {
    time: { value: 0 },
    night: { value: 0 },
    skyHorizon: { value: new THREE.Color() },
    skyZenith: { value: new THREE.Color() },
  },
  landmarkDetails: [],
  busVisit: null,
  stats: {},
  onStats: () => {},
});
e.camera.position.set(600, 650, 1500);
e.landmarks = new THREE.Group();
// These small, explicit ground fixtures support only the Stage7 entry resolver.
// They are NOT real terrain and never enter WaterWorld's land/obstacle inputs;
// this test retains its original harbour collision-data purpose.
e.terrain = new THREE.Group();
e.roads = new THREE.Group();
for (const [lon, lat, height] of [
  [-123.117146, 49.287449, 16],
  [-123.1039114, 49.2733499, 4.2],
]) {
  const [x, z] = project([lon, lat]),
    r = 75;
  const positions = [
    x - r,
    height,
    z - r,
    x - r,
    height,
    z + r,
    x + r,
    height,
    z + r,
    x - r,
    height,
    z - r,
    x + r,
    height,
    z + r,
    x + r,
    height,
    z - r,
  ];
  const geometry = new THREE.BufferGeometry().setAttribute(
    'position',
    new THREE.Float32BufferAttribute(positions, 3),
  );
  const surface = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
  surface.userData.walkSurface = true;
  e.terrain.add(surface);
}
createLandmarks(e);
e.waterWorld = new WaterWorld(
  land,
  data['context-land'],
  lakeSurfaces(data.context, (x, z) => e.elevation(x, z)),
  data.buildings,
  json('lib/city/landmark-footprints.json'),
);
for (const poly of data.solidWaterFootprints || [])
  e.waterWorld.addObstacle(poly);
e.onLand = (x, z) => !e.waterWorld.at(x, z);
e.harbour = createHarbour(e);
const empty = { features: [] };
const square = (x0, z0, x1, z1) => [
  [
    [x0, z0],
    [x1, z0],
    [x1, z1],
    [x0, z1],
    [x0, z0],
  ],
];
const artificial = new WaterWorld(
  [square(-100, -100, 100, 100)],
  empty,
  [],
  empty,
  empty,
);
const input = { thrust: 1, turn: 0, neutral: false };
const simulate = (state, seconds, input, world, dt = 1 / 60) => {
  for (let t = 0; t < seconds - dt / 2; t += dt)
    advanceBoat(state, input, dt, world);
  return state;
};
const freeWorld = {
  at: () => ({ kind: 'sea', id: 'sea', level: 0.1 }),
  canOccupy: () => true,
};

test('Coal Harbour quick start clears the first 100 m with sustained forward input in preview and full city', async () => {
  const { BeachGround } = await import(cityModule('beach-ground'));
  const { streets } = await import(cityModule('startup-destinations'));
  const { StreetNavigation } = await import(cityModule('navigation'));
  const coast = json('public/data/beach-coast.json');
  const coastline = coast.land.features.flatMap((f) =>
    rings(f).map((p) => p.map((r) => r.map(project))),
  );
  for (const preview of [true, false]) {
    // Match the opening shore packet and the full city's additional beach,
    // dock and mooring collisions. A stationary canOccupy check is insufficient.
    const steps = WaterWorld.createSteps(
      coastline,
      data['context-land'],
      e.waterWorld.surfaces,
      data.buildings,
      json('lib/city/landmark-footprints.json'),
      [...coast.groundObstacleFootprints, ...(data.solidWaterFootprints ?? [])],
      preview ? undefined : new BeachGround(coast),
    );
    let result = steps.next();
    while (!result.done) result = steps.next();
    const waterWorld = result.value;
    const city = Object.assign(Object.create(e), {
      waterWorld,
      scene: new THREE.Scene(),
      data: { ...data },
      controls: { ...e.controls },
      renderer: { domElement: { ...e.renderer.domElement, focus() {} } },
    });
    if (!preview) city.harbour = createHarbour(city);
    const boat = new BoatController(city);
    const nav = Object.assign(Object.create(StreetNavigation.prototype), {
      e: city,
      mode: 'orbit',
      boat,
      car: {},
      position: new THREE.Vector3(),
      driverMotion: { reset() {} },
      clearDrift() {},
      blur() {},
      update() {},
    });
    nav.setMode('boat', streets.boat);
    assert.equal(nav.mode, 'boat');
    const { x, z, yaw } = boat.state;
    for (let i = 0; i < 20 * 60; i++) {
      advanceBoat(boat.state, input, 1 / 60, waterWorld);
      assert(!boat.state.collided, `${preview ? 'preview' : 'city'} frame ${i}`);
    }
    const forward =
      (boat.state.x - x) * Math.sin(yaw) + (boat.state.z - z) * Math.cos(yaw);
    assert(forward > 100, `only moved ${forward} m`);
  }
});

test('water registry preserves real lake levels, rejects city land and aquarium pools, and supplies clear presets', () => {
  for (const id of ['coal-harbour', 'false-creek', 'lost-lagoon', 'beaver']) {
    const p = e.waterWorld.start(id);
    assert(p, id);
    assert(e.waterWorld.canOccupy(p.x, p.z, 0, p.surface.id));
    assert(p.surface.level > 0);
    if (id === 'lost-lagoon') assert(Math.abs(p.surface.level - 3.2) < 0.05);
    if (id === 'beaver') assert(Math.abs(p.surface.level - 11.2) < 0.1);
  }
  assert.equal(e.waterWorld.at(...project([-123.12, 49.282])), null);
  assert.equal(e.waterWorld.at(...project([-123.5, 49.28])), null);
  const pools = e.waterWorld.surfaces.filter((s) => !s.navigable);
  assert(pools.length > 5);
  assert(
    !e.waterWorld.canOccupy(...project([-123.095012, 49.31317]), 0, 'sea'),
    'hull cannot cross regional land at study seam',
  );
  assert(
    e.waterWorld.canOccupy(...project([-123.148, 49.318]), 0, 'sea'),
    'regional open water remains navigable',
  );
});
test('whole-hull shore clearance blocks bow, sides, rotation and thin pier edges while keeping a safe pose', () => {
  assert(artificial.canOccupy(0, -104.2, 0, 'sea'));
  assert(!artificial.canOccupy(0, -103, 0, 'sea'));
  assert(artificial.canOccupy(0, -103, Math.PI / 2, 'sea'));
  const state = { ...initialBoatState(), x: 0, z: -110, yaw: 0 };
  simulate(state, 20, input, artificial);
  assert(state.z < -103.7);
  assert(artificial.canOccupy(state.x, state.z, state.yaw, 'sea'));
  assert.equal(state.speed, 0);
  const stopped = state.z;
  simulate(state, 6, { ...input, thrust: -1 }, artificial);
  assert(state.z < stopped - 2, 'reverse must leave shore');
  const world = new WaterWorld([], empty, [], empty, empty);
  world.addObstacle(square(-0.05, -10, 0.05, 10));
  assert(!world.canOccupy(0, 0, 0, 'sea'));
  assert(!world.canOccupy(2, 0, Math.PI / 2, 'sea'));
});
test('boat propulsion coasts, has delayed steering, no pivoting at rest and stable frame-rate behaviour', () => {
  const states = [30, 60, 120].map((fps) =>
    simulate(
      initialBoatState(),
      25,
      { ...input, turn: 0.25 },
      freeWorld,
      1 / fps,
    ),
  );
  for (const state of states.slice(1)) {
    assert(Math.hypot(state.x - states[0].x, state.z - states[0].z) < 0.08);
    assert(Math.abs(state.yaw - states[0].yaw) < 0.002);
  }
  const s = simulate(initialBoatState(), 10, input, freeWorld),
    speed = s.speed,
    z = s.z;
  simulate(s, 1, { thrust: 0, turn: 0, neutral: true }, freeWorld);
  assert(s.speed > speed * 0.65);
  assert(s.z > z + 2);
  const still = simulate(
    initialBoatState(),
    5,
    { thrust: 0, turn: 1, neutral: false },
    freeWorld,
  );
  assert.equal(still.yaw, 0);
  assert(states[0].yaw > 0);
  assert(states[0].speed < 9);
});
test('collision substeps cannot tunnel through land at speed or switch between a lake and sea', () => {
  const state = { ...initialBoatState(), x: 0, z: -105, yaw: 0, vz: 100 };
  advanceBoat(state, input, 0.1, artificial);
  assert(artificial.canOccupy(state.x, state.z, state.yaw, 'sea'));
  assert.equal(state.speed, 0);
  const lake = e.waterWorld.start('lost-lagoon');
  assert(!e.waterWorld.canOccupy(lake.x, lake.z, 0, 'sea'));
  const lakeState = {
    ...initialBoatState(),
    x: lake.x,
    z: lake.z,
    surfaceId: lake.surface.id,
  };
  simulate(lakeState, 150, input, e.waterWorld);
  assert.equal(e.waterWorld.at(lakeState.x, lakeState.z)?.id, lake.surface.id);
  assert(
    e.waterWorld.canOccupy(
      lakeState.x,
      lakeState.z,
      lakeState.yaw,
      lakeState.surfaceId,
    ),
  );
});
test('sea swell is visibly stronger than calm lake ripples', () => {
  const rms = (kind) =>
    Math.sqrt(
      Array.from(
        { length: 1000 },
        (_, i) => waveHeight(kind, i * 0.27, i * 0.18, i * 0.1) ** 2,
      ).reduce((a, b) => a + b) / 1000,
    );
  assert(rms('sea') > rms('lake') * 10);
  assert(rms('lake') < 0.025);
});
test('harbour assets build finite original meshes, retain 48 moorings and moving launches, and suppress cached dynamic shadows', () => {
  assert.equal(e.harbour.actors.length, 3);
  assert.equal(e.harbour.moored.length, 48);
  assert(
    e.harbour.launches.length >= 2,
    `only ${e.harbour.launches.length} clear launch routes`,
  );
  for (const actor of e.harbour.actors) {
    assert(actor.model.userData.drawCalls <= 4);
    actor.model.traverse((o) => {
      if (o.isMesh) {
        assert(!o.castShadow);
        assert(
          [...o.geometry.attributes.position.array].every(Number.isFinite),
        );
      }
    });
  }
  const ship = e.harbour.actors.find((a) => a.kind === 'cruise');
  const size = new THREE.Box3()
    .setFromObject(ship.model)
    .getSize(new THREE.Vector3());
  assert(size.y > 49);
});
test('real waterborne routes and exact private-boat centres stay clear of land', () => {
  for (const actor of e.harbour.actors) {
    assert.equal(actor.path.source.displaySimplified, true);
    assert(actor.path.length > 8000);
    const path = actor.path;
    for (let t = 0; t <= path.duration; t += 0.5) {
      const p = path.sample(t);
      assert(Number.isFinite(p.x + p.y + p.z + p.yaw));
      if (actor.kind === 'cruise')
        assert(e.waterWorld.at(p.x, p.z)?.kind === 'sea', `${actor.kind} ${t}`);
    }
  }
  const starts = e.harbour.moored.map((m) => m.position.clone());
  for (let i = 0; i < 600; i++) updateHarbour(e, e.harbour, 1 / 60);
  e.harbour.moored.forEach((m, i) => {
    assert.equal(m.position.x, starts[i].x);
    assert.equal(m.position.z, starts[i].z);
  });
  assert(
    e.harbour.launches.some(
      (l) => l.model.position.distanceTo(l.points[0]) > 5,
    ),
  );
});
test('far overview hides harbour traffic, close views reveal it, and player boat stays independent', () => {
  assert(!harbourVisible(250, 9000, 900, 45, 9000));
  assert(!harbourVisible(7, 4000, 900, 45, 4000));
  assert(harbourVisible(7, 150, 900, 45, 150));
  const boat = new BoatController(e),
    p = e.waterWorld.start('coal-harbour');
  assert(boat.start({ x: p.x, z: p.z, yaw: 0, waterId: p.surface.id }));
  e.settings.harbour = false;
  updateHarbour(e, e.harbour, 0);
  assert(!e.harbour.group.visible);
  assert(boat.model.visible);
  const x = boat.state.x,
    z = boat.state.z;
  boat.lookYaw = 1.5;
  boat.update(0.05, { thrust: 0, turn: 0, neutral: false }, 0, true);
  assert.equal(boat.state.yaw, 0);
  assert.equal(boat.state.x, x);
  assert.equal(boat.state.z, z);
  boat.stop();
  assert(!boat.model.visible && !boat.wake.visible);
  e.settings.harbour = true;
});
test('Coal Harbour launch reflects North Shore terrain to the north and downtown roofs to the south', () => {
  const generator = fileURLToPath(new URL('../tools/generate-coal-harbour-reflection.mjs', import.meta.url));
  execFileSync(process.execPath, [generator, '--check']);
  const { anchor, terrainRoofs } = json('lib/city/coal-harbour-horizon.json');
  assert.deepEqual(anchor, [-123.1225, 49.293]);
  const at = (degrees, channel) => terrainRoofs[2 * Math.floor(degrees * 512 / 360) + channel];
  for (const degrees of [11.25, 22.5, 337.5]) {
    assert(at(degrees, 0) > at(degrees, 1), 'North Shore terrain rises above local roofs');
  }
  for (const degrees of [157.5, 180, 202.5]) {
    assert(at(degrees, 1) > 3 * at(degrees, 0), 'downtown towers stand high above the ground');
  }
});

test('low flight views and ray picking share bounded water faces over the full navigable harbour', () => {
  const geometry = makeSeaGeometry();
  const pos = geometry.getAttribute('position'), axes = [...new Set(Array.from(pos.array).filter((_, i) => i % 3 === 0))].sort((a, b) => a - b);
  assert.equal(axes[0], -40000);
  assert.equal(axes.at(-1), 40000);
  assert(geometry.index.count / 3 <= 3200);
  for (let i = 1; i < axes.length; i++) {
    if (axes[i] > -8000 && axes[i - 1] < 8000) assert(axes[i] - axes[i - 1] <= 500);
  }
  for (const i of [0, 135, pos.count - 1]) {
    const uv = geometry.getAttribute('uv');
    assert(Math.abs(uv.getX(i) - (.5 + pos.getX(i) / 80000)) < 1e-6);
    assert(Math.abs(uv.getY(i) - (.5 + pos.getY(i) / 80000)) < 1e-6);
  }
});

test('sailing wave shaders attach all uniforms, preserve shader chunks and share the boat clock', () => {
  e.water = new THREE.Mesh(
    makeSeaGeometry(),
    new THREE.MeshStandardMaterial(),
  );
  e.scene.add(e.water);
  const waves = addSailingWaves(e),
    boat = new BoatController(e);
  e.navigation = { mode: 'boat', boat };
  boat.state.surfaceId = 'sea';
  boat.state.x = 30;
  boat.time = 12;
  waves.update();
  const patch = e.scene.getObjectByName('Sailing wave patch');
  assert(patch.visible);
  assert.equal(patch.position.x, 30);
  assert(patch.geometry.index.count / 3 <= 11000);
  assert.equal(e.extraTextures.size, 2);
  const [chop, coastline] = e.extraTextures;
  assert.equal(coastline.image.data.byteLength, 1024);
  assert.equal(chop.image.data.byteLength, 8192);
  assert.equal(chop.minFilter, THREE.LinearMipmapLinearFilter);
  assert(chop.generateMipmaps);
  assert.equal(chop.wrapS, THREE.RepeatWrapping);
  for (const mesh of [e.water, patch]) {
    const shader = {
      uniforms: {},
      vertexShader: THREE.ShaderLib.standard.vertexShader,
      fragmentShader: THREE.ShaderLib.standard.fragmentShader,
    };
    mesh.material.onBeforeCompile(shader);
    assert.equal(shader.uniforms.uWaveActive.value, 1);
    assert.equal(shader.uniforms.uWaveTime.value, 12);
    assert.equal(shader.uniforms.uSeaChop.value, chop);
    assert.equal(shader.uniforms.uCoalHarbourHorizon.value, coastline);
    assert.equal(shader.uniforms.uSeaHorizon, e.uniforms.skyHorizon);
    assert.equal(shader.uniforms.uSeaZenith, e.uniforms.skyZenith);
    assert(shader.fragmentShader.includes('seaPhases(seaPoint, uWaveTime)'));
    assert(shader.fragmentShader.includes('#include <opaque_fragment>'));
    assert.equal(shader.vertexShader.includes('transformed.y+=seaWave'), mesh === patch);
  }
  e.navigation.mode = 'orbit';
  waves.update();
  assert(!patch.visible);
});

test('compatible ocean and sailing patch use one filtered wind sample and direct sky lighting', () => {
  const material = new THREE.MeshStandardMaterial({ color: 0x174452 });
  const city = {
    compatibleGraphics: true, scene: new THREE.Scene(), extraTextures: new Set(),
    water: new THREE.Mesh(makeSeaGeometry(), material),
    sun: new THREE.DirectionalLight(0xffbd85, 0.75),
    sky: { material: { uniforms: { sunPosition: { value: new THREE.Vector3(0, 3, 4) } } } },
    uniforms: e.uniforms,
  };
  const waves = addSailingWaves(city);
  waves.update();
  const patch = city.scene.getObjectByName('Sailing wave patch');
  for (const mesh of [city.water, patch]) {
    assert(mesh.material.isMeshBasicMaterial);
    const shader = {
      uniforms: {},
      vertexShader: THREE.ShaderLib.basic.vertexShader,
      fragmentShader: THREE.ShaderLib.basic.fragmentShader,
    };
    mesh.material.onBeforeCompile(shader);
    assert.equal(shader.fragmentShader.match(/texture2D\(uSeaChop/g)?.length, 1);
    assert(shader.fragmentShader.includes('reflectFloatplane(seaSky'));
    assert(shader.fragmentShader.includes('reflectedCoast(vSeaWorld'));
    assert(shader.fragmentShader.includes('#include <fog_fragment>'));
    assert.equal(shader.uniforms.uSeaSunTint.value, city.sun.color);
    const sun = shader.uniforms.uSeaSun.value;
    assert(Math.abs(sun.y - 0.6) < 1e-6 && Math.abs(sun.z - 0.8) < 1e-6);
    assert.equal(sun.w, city.sun.intensity);
    city.sky.material.uniforms.sunPosition.value.y *= -1;
    waves.update();
    assert.equal(sun.w, 0, 'a sun below the horizon casts no glint');
    city.sky.material.uniforms.sunPosition.value.y *= -1;
    waves.update();
  }
});

test('regional bank camera stays over water instead of entering terrain', () => {
  const p = project([-123.16742803, 49.32723941]),
    boat = new BoatController(e);
  assert(boat.start({ x: p[0], z: p[1], yaw: -0.01728246, waterId: 'sea' }));
  for (const distance of [0, 18, 90]) {
    for (const lookYaw of [0, Math.PI / 2, -Math.PI / 2]) {
      boat.lookYaw = lookYaw;
      boat.update(0, { thrust: 0, turn: 0, neutral: false }, 0, true, distance);
      assert.equal(
        e.waterWorld.at(e.camera.position.x, e.camera.position.z)?.id,
        'sea',
      );
    }
  }
});

test('full cruise envelope clears rendered pier and grounded landmark footprints along the interpolated route', () => {
  const actor = e.harbour.actors.find((a) => a.kind === 'cruise');
  for (let t = 0; t <= actor.path.duration; t += 0.8) {
    const p = actor.path.sample(t);
    assert(
      e.waterWorld.canOccupy(p.x, p.z, p.yaw, 'sea', 130, 21),
      `cruise envelope blocked at ${t.toFixed(1)} s / ${unproject(p.x, p.z)}`,
    );
  }
});
test('find-harbour resets an off-route service and preserves the simulation clock', () => {
  const actor = e.harbour.actors.find((a) => a.kind === 'seaplane');
  actor.offRoute = true;
  let cancel = 0;
  e.placement = { cancel: () => cancel++ };
  e.navigation = {
    setMode: (mode) => {
      e.settings.mode = mode;
    },
  };
  e.clock = { hour: 19.5 };
  e.focusHarbour('seaplane');
  assert.equal(cancel, 1);
  assert.equal(e.settings.mode, 'orbit');
  assert.equal(e.clock.hour, 19.5);
  assert(e.transition);
  assert(!actor.offRoute);
});

test('scheduled seaplane foam follows both pontoons outbound and inbound and restarts cleanly after a seek or distant view', () => {
  const h = e.harbour, actor = h.actors.find(a => a.kind === 'seaplane');
  assert.equal(actor.wake, actor.floatWake.mesh);
  assert(!h.actors.find(a => a.kind === 'cruise').floatWake);
  const city = Object.assign(Object.create(e), {
    controls: { target: new THREE.Vector3() },
    camera: e.camera.clone(),
    settings: { ...e.settings, harbour: true },
    compatibleGraphics: true,
  });
  const timeOnWater = actor.path.times[11] + .4;
  function seek(time, inbound = false) {
    h.elapsed = (inbound ? actor.path.duration * 2 + 22 - time : 14 + time) - actor.phase;
    const point = actor.path.sample(time);
    city.controls.target.set(point.x, point.y, point.z);
    city.camera.position.copy(city.controls.target).add(new THREE.Vector3(6, 4, 18));
    updateHarbour(city, h, 0);
  }
  const advance = () => { for (let i = 0; i < 4; i++) updateHarbour(city, h, .1); };
  for (const inbound of [false, true]) {
    seek(timeOnWater, inbound);
    assert(!actor.wake.visible, 'seek never bridges the previous track');
    advance();
    assert(actor.wake.visible);
    const geo = actor.wake.geometry;
    const active = geo.index.array.subarray(0, geo.drawRange.count);
    const row = Math.floor(Math.max(...active) / 16);
    const pos = geo.getAttribute('position');
    const a = new THREE.Vector3().fromBufferAttribute(pos, row * 16 + 1);
    const b = new THREE.Vector3().fromBufferAttribute(pos, row * 16 + 9);
    assert(Math.abs(a.distanceTo(b) - 2 * (2.12 - .14)) < .005);
    const mid = a.lerp(b, .5), yaw = actor.model.rotation.y;
    assert(Math.abs(mid.x - actor.model.position.x - Math.sin(yaw) * .31) < .005);
    assert(Math.abs(mid.z - actor.model.position.z - Math.cos(yaw) * .31) < .005);
    assert(geo.boundingSphere.radius < 35, 'no triangle reaches the pre-seek position');
  }
  assert(!actor.distantFloatWake.visible);
  city.camera.position.x += 160;
  updateHarbour(city, h, .1);
  assert(actor.wake.visible && actor.distantFloatWake.visible);
  assert(actor.floatWake.mesh.material.opacity > 0 && actor.floatWake.mesh.material.opacity < 1);
  city.camera.position.x += 440;
  updateHarbour(city, h, .1);
  assert(!actor.wake.visible && !actor.floatWake.hasContacts);
  const distant = actor.distantFloatWake;
  assert(distant.visible && distant.material.opacity > .1);
  const uvPos = distant.geometry.getAttribute('position');
  assert.equal(uvPos.count / 3, 4);
  for (const first of [0, 6]) {
    const mid = (uvPos.getX(first) + uvPos.getX(first + 5)) / 2;
    assert(Math.abs(Math.abs(mid) - 2.12) < .0001);
  }
  city.camera.position.x -= 600;
  updateHarbour(city, h, .1);
  assert(!actor.wake.visible);
  advance();
  assert(actor.wake.visible);
  city.settings.harbour = false;
  updateHarbour(city, h, .1);
  assert(!actor.wake.visible && !actor.floatWake.hasContacts);
  city.settings.harbour = true;
  // Exercise the same route-time reset as Find Harbour.
  actor.phase = -h.elapsed;
  updateHarbour(city, h, 0);
  assert(!actor.wake.visible && !actor.floatWake.hasContacts);
  seek(actor.path.times[32]);
  advance();
  assert(!actor.wake.visible && !actor.floatWake.hasContacts, 'no emission above water');
  assert(!actor.distantFloatWake.visible);
});
