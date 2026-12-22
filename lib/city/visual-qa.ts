import { installStreetPilotQA } from './street-pilot-qa';
import { installStreetFurnitureQA } from './street-furniture-qa';
import { sunAngle } from './clock';
import * as THREE from 'three';
/** Opt-in local QA build only. Stripped from normal Firebase builds. */
import type { CityEngine } from './engine';
import type { VisualQuality } from './quality';
import { project } from './geo';
import { streets } from './startup-destinations';
import { auditCausewayTravel } from './causeway-qa';
import { installReleaseQAControls } from './release-qa-controls';
import { installUpgradeQA } from './upgrade-qa';
import { installAutoQualityQA } from './auto-quality-qa';
import { installTeslaQA } from './tesla-qa';
import { installVehicleImpactQA } from './vehicle-impact-qa';
import { installStanleyDriveQA } from './stanley-drive-qa';
import { installVehicleDriftQA } from './vehicle-drift-qa';
import { installUpgradeEnduranceQA } from './upgrade-endurance-qa';
import { installParkSceneryQA } from './park-scenery-qa';

const cases = [
  {id:'station-lobby', interiorSite:'waterfront', interiorAt:[0,5], interiorYaw:Math.PI},
  {id:'station-skywalk', interiorSite:'waterfront', interiorAt:[-6,-28], interiorYaw:Math.PI},
  {id:'station-terminal', interiorSite:'waterfront', interiorAt:[29,-202], interiorYaw:Math.PI},
  {id:'canada-lounge', interiorSite:'canada', interiorAt:[-22,-62], interiorYaw:0},
  {id:'station-front', landmarkPose:{coord:[-123.11182,49.28571],yaw:-.77,baseY:14,camera:[0,4,38],target:[0,8,0]}},
  {
    id: 'english-beach-detail',
    coord: [-123.14323, 49.28716],
    offset: [-48, 32, 38],
  },
  {
    id: 'kits-beach-detail',
    coord: [-123.1526, 49.27598],
    offset: [-68, 62, 58],
  },
  {
    id: 'english-beach-eye',
    coord: [-123.1433, 49.287],
    offset: [-8, 3, 8],
    targetY: 3,
  },
  {
    id: 'kits-beach-eye',
    coord: [-123.15235, 49.27595],
    offset: [-20, 4, 22],
    targetY: 4,
  },
  { id: 'lions-east-rail', bridgeWalk: 'east', bridgeStation: 330 },
  { id: 'lions-west-rail', bridgeWalk: 'west', bridgeStation: 330 },
  { id: 'sky-night', skyHour: 23 },
  { id: 'sky-meteor', skyHour: 23, skyMeteor: true },
  { id: 'sky-day', skyHour: 9 },
  { id: 'sky-aurora', skyHour: 23, skyNorth: true },
  { id: 'downtown', view: 'downtown' },
  { id: 'water-street', street: 'WATER ST' },
  { id: 'robson-drive', street: 'ROBSON ST', drive: true },
  { id: 'robson-walk', street: 'ROBSON ST', forward: true },
  {
    id: 'burrard-drive',
    street: 'BURRARD ST',
    streetTarget: [-123.118, 49.2865],
    drive: true,
  },
  { id: 'coal-harbour-boat', boatStart: streets.boat, forward: true },
  { id: 'open-harbour-boat', boatAt: [-123.12, 49.296], forward: true },
  { id: 'causeway', coord: [-123.1419028, 49.3118075], offset: [110, 85, 170] },
  { id: 'causeway-south', coord: [-123.13665, 49.29624], offset: [90, 62, 90] },
  {
    id: 'causeway-underpass',
    coord: [-123.1367278, 49.2973427],
    offset: [22, 3, -10],
    targetY: 7,
  },
  {
    id: 'lions-walkway',
    coord: [-123.14057818, 49.3132481],
    offset: [-18, 8, 45],
    targetY: 65.95,
  },
  {
    id: 'lions-west-entry',
    coord: [-123.14207, 49.3125],
    offset: [-75, 35, 20],
  },
  {
    id: 'second-beach',
    coord: [-123.15096, 49.29418],
    offset: [-150, 95, 100],
  },
  { id: 'third-beach', coord: [-123.15734, 49.30363], offset: [-170, 95, 90] },
  {
    id: 'north-coast-road',
    coord: [-123.140683, 49.31332],
    offset: [-80, 55, -35],
  },
  {
    id: 'north-coast-trail',
    coord: [-123.147165, 49.313101],
    offset: [-40, 55, -70],
  },
  {
    id: 'northwest-coast-trail',
    coord: [-123.156028, 49.306809],
    offset: [-80, 50, 20],
  },
  { id: 'rawlings-trail', walkAt: [-123.1512853, 49.3087402] },
  { id: 'lovers-walk', walkAt: [-123.1523818, 49.300091] },
  { id: 'lees-trail', walkAt: [-123.150018, 49.298341] },
  { id: 'second-sand', walkAt: [-123.1500073169, 49.2944261588] },
  { id: 'third-sand', walkAt: [-123.1564938289, 49.3043524973] },
  {
    id: 'second-boat',
    boatAt: [-123.1512467778, 49.2944261588],
    forward: true,
  },
  { id: 'science', view: 'science' },
  {
    id: 'marine-entry',
    landmarkPose: {
      coord: [-123.117146, 49.287449],
      yaw: 0.77,
      baseY: 14.22,
      camera: [8, 6, 34],
      target: [0.87, 4.6, 15],
    },
  },
  {
    id: 'science-entry',
    landmarkPose: {
      coord: [-123.1039114, 49.2733499],
      yaw: 0,
      baseY: 3.4,
      camera: [57, 6, -76],
      target: [40, 3.3, -52],
    },
  },
  {
    id: 'canada-gallery',
    landmarkPose: {
      coord: [-123.111352, 49.2886214],
      yaw: -1.073,
      baseY: 3.5,
      camera: [59, 10, -32],
      target: [34, 12, -8],
    },
  },
  {
    id: 'canada-sails',
    landmarkPose: {
      coord: [-123.111352, 49.2886214],
      yaw: -1.073,
      baseY: 3.5,
      camera: [90, 36, 75],
      target: [0, 43, 8],
    },
  },
  {
    id: 'canada-pier',
    landmarkPose: {
      coord: [-123.111352, 49.2886214],
      yaw: -1.073,
      baseY: 3.5,
      camera: [85, -1.6, -55],
      target: [34, 9, -20],
    },
  },
  {
    id: 'bc-entry',
    landmarkPose: {
      coord: [-123.1120067, 49.2766985],
      yaw: 0.677,
      baseY: 5,
      camera: [-115, 7, -28],
      target: [-106.87, 3, 0],
    },
  },
  {
    id: 'bc-envelope',
    landmarkPose: {
      coord: [-123.1120067, 49.2766985],
      yaw: 0.677,
      baseY: 5,
      camera: [150, 65, 155],
      target: [50, 30, 40],
    },
  },
  {
    id: 'harbour-entry',
    landmarkPose: {
      coord: [-123.1120903, 49.2847656],
      yaw: -0.8,
      baseY: 17.96477617737215,
      camera: [10, 6, 44],
      target: [38.15, 4, 35.75],
    },
  },
  {
    id: 'harbour-tower',
    landmarkPose: {
      coord: [-123.1120903, 49.2847656],
      yaw: -0.8,
      baseY: 17.96477617737215,
      camera: [150, 170, 140],
      target: [0, 100, 0],
    },
  },
  {
    id: 'convention-entry',
    landmarkPose: {
      coord: [-123.1159678, 49.2890752],
      yaw: -0.403,
      baseY: 4,
      camera: [-105, 8, -44],
      target: [-71.65, 4, -30.64],
    },
  },
  {
    id: 'convention-roof',
    landmarkPose: {
      coord: [-123.1159678, 49.2890752],
      yaw: -0.403,
      baseY: 4,
      camera: [-190, 95, 125],
      target: [-35, 12, -10],
    },
  },
  {
    id: 'house-balconies',
    landmarkPose: {
      coord: [-123.131029, 49.2749256],
      yaw: -0.78,
      baseY: 14.140882560018866,
      camera: [57, 88, 67],
      target: [5, 78, 0],
    },
  },
  {
    id: 'house-podium',
    landmarkPose: {
      coord: [-123.131029, 49.2749256],
      yaw: -0.78,
      baseY: 14.140882560018866,
      camera: [62, 18, 74],
      target: [5, 14, 10],
    },
  },
  { id: 'marine', view: 'marine' },
  { id: 'canada', view: 'canada' },
] as const;

function percentile(values: number[], p: number) {
  const sorted = [...values].sort((a, b) => a - b);
  return (
    sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] || 0
  );
}

export function installVisualQA(e: CityEngine) {
  const panel = document.createElement('section');
  panel.id = 'visual-qa-panel';
  panel.setAttribute('aria-label', 'Visual QA laboratory');
  panel.style.cssText =
    'position:fixed;z-index:10000;left:100px;top:95px;width:390px;padding:12px;background:#102a30ed;color:white;font:13px monospace;border:1px solid #93c9c9;max-height:65vh;overflow:auto';
  const label = document.createElement('strong');
  label.textContent = 'LOCAL VISUAL QA — not a public feature';
  const status = document.createElement('p');
  status.id = 'visual-qa-status';
  status.textContent = 'Ready';
  const output = document.createElement('textarea');
  output.id = 'visual-qa-report';
  output.setAttribute('aria-label', 'Visual QA report');
  output.style.cssText = 'display:block;width:100%;height:70px;color:white';
  panel.appendChild(label);
  panel.appendChild(status);
  let running = false,
    selectedCase = 'downtown';
  const runLease = {
    isRunning: () => running,
    begin: () => {
      if (running) return false;
      running = true;
      return true;
    },
    end: () => {
      running = false;
    },
  };
  installStreetPilotQA(e, panel, runLease);
  installUpgradeQA(e, panel, runLease);
  installAutoQualityQA(e, panel, runLease);
  installTeslaQA(e, panel, runLease);
  installVehicleImpactQA(e,panel);
  installStanleyDriveQA(e,panel);
  installVehicleDriftQA(e,panel);
  installParkSceneryQA(e,panel);
  installStreetFurnitureQA(e, panel, runLease);
  const button = (name: string, fn: () => void) => {
    const b = document.createElement('button');
    b.textContent = name;
    b.style.cssText =
      'padding:7px;margin:3px;border:1px solid #709598;cursor:pointer';
    b.onclick = () => {
      if (running && name !== 'Stop upgrade endurance') return;
      fn();
    };
    panel.appendChild(b);
  };
  const apply = (id: string, quality: VisualQuality) => {
    const test = cases.find((c) => c.id === id)!;
    selectedCase = id;
    e.controls.maxPolarAngle = Math.PI * 0.485;
    e.skyEffects.qaTime = null;
    e.navigation?.setMode('orbit');
    e.setClock({ hour: 14, running: false });
    e.applySettings({
      ...e.settings,
      mode: 'orbit',
      qualityMode: 'manual',
      quality,
      labels: false,
      autoRotate: false,
    });
    if ('interiorSite' in test && e.navigation && e.interiors) {
      const site=e.interiors.sites.find(s=>s.id===test.interiorSite)!;const [x,z]=e.interiors.world(site,...test.interiorAt as [number,number]);
      e.applySettings({...e.settings,mode:'walk'});
      e.navigation.startAt('walk',{x,z,y:e.interiors.height(x,z)!+1.25,yaw:site.yaw+test.interiorYaw,surface:'ground',name:test.id,snappedDistance:0});
      e.onTravelResume('walk');e.setClock({hour:14,running:false});
    }
    if ('skyHour' in test) {
      e.setClock({ hour: test.skyHour, running: false });
      e.controls.maxPolarAngle = Math.PI * 0.95;
      const a = sunAngle(test.skyHour) - (test.skyHour > 20 ? Math.PI : 0);
      const dir =
        'skyNorth' in test
          ? [0, 0.12, -1]
          : [Math.cos(a) * 0.85, Math.sin(a), test.skyHour > 20 ? -0.12 : 0.28];
      e.camera.position.set(-1500, 140, -1500);
      e.controls.target.set(
        -1500 + dir[0] * 6000,
        140 + dir[1] * 6000,
        -1500 + dir[2] * 6000,
      );
      e.controls.update();
      if ('skyMeteor' in test) {
        e.skyEffects.configure({ meteorFrequency: 1, meteors: true });
        e.skyEffects.qaTime = 0.55;
        const hash = (x: number) => {
          const n = x % 997;
          return ((n * n * 7 + n * 31 + 137) % 997) / 997;
        };
        const lon = (hash(0) - 0.5) * 5.8 + 0.28 * 0.55,
          lat = 0.55 + hash(4) * 0.55 - 0.19 * 0.55;
        e.controls.target.set(
          -1500 + Math.sin(lon) * Math.cos(lat) * 6000,
          140 + Math.sin(lat) * 6000,
          -1500 - Math.cos(lon) * Math.cos(lat) * 6000,
        );
        e.controls.update();
      }
    }
    if ('view' in test) e.flyTo(test.view, false);
    if ('coord' in test) {
      const [x, z] = project([...test.coord]);
      const y = 'targetY' in test ? test.targetY : e.elevation(x, z);
      e.camera.position.set(
        x + test.offset[0],
        y + test.offset[1],
        z + test.offset[2],
      );
      e.controls.target.set(x, y, z);
      e.controls.update();
    }
    if ('landmarkPose' in test) {
      const p = test.landmarkPose,
        origin = project(p.coord);
      const world = (v: readonly number[]): [number, number, number] => [
        origin[0] + Math.cos(p.yaw) * v[0] + Math.sin(p.yaw) * v[2],
        p.baseY + v[1],
        origin[1] - Math.sin(p.yaw) * v[0] + Math.cos(p.yaw) * v[2],
      ];
      e.camera.position.set(...world(p.camera));
      e.controls.target.set(...world(p.target));
      e.controls.update();
    }
    if ('street' in test) {
      const mode = 'drive' in test ? 'drive' : 'walk';
      if ('streetTarget' in test) {
        const [x, z] = project(test.streetTarget);
        e.controls.target.set(x, 0, z);
      }
      e.navigation!.setMode(mode, test.street);
      e.settings.mode = mode;
      e.applySettings({ ...e.settings, mode });
      e.navigation!.cameraDistances[mode] = mode === 'drive' ? 10 : 0;
      e.navigation!.snapCamera = true;
      e.navigation!.update(0);
    }
    if ('bridgeWalk' in test) {
      const id = test.bridgeWalk === 'east' ? 70954668 : 70954672;
      const segments = e.data.causewayPathSegments.filter(
        (s: any) => s.sourceId === id,
      );
      const seg =
        segments[
          Math.min(segments.length - 1, Math.floor(segments.length * 0.35))
        ];
      const x = (seg.a[0] + seg.b[0]) / 2,
        z = (seg.a[1] + seg.b[1]) / 2;
      const valid = e.navigation!.startAt('walk', {
        x,
        z,
        y: (seg.h0 + seg.h1) / 2,
        yaw: Math.atan2(seg.b[0] - seg.a[0], seg.b[1] - seg.a[1]),
        surface: 'bridge',
        surfaceId: seg.surfaceId,
        layer: seg.layer,
        name: test.id,
        snappedDistance: 0,
      });
      if (valid === false)
        throw new Error('Bridge walking QA placement failed');
      e.navigation!.cameraDistances.walk = 0;
      e.navigation!.snapCamera = true;
      e.navigation!.update(0);
    }
    if ('boatStart' in test) {
      e.applySettings({ ...e.settings, mode: 'boat' });
      if (!e.navigation!.startWater(test.boatStart))
        throw new Error('Boat quick start is no longer valid');
      e.navigation!.cameraDistances.boat = 18;
      e.navigation!.snapCamera = true;
      e.navigation!.update(0);
    }
    if ('walkAt' in test || 'boatAt' in test) {
      const mode = 'walkAt' in test ? 'walk' : 'boat';
      const coord = 'walkAt' in test ? test.walkAt : test.boatAt;
      const [x, z] = project(coord);
      e.applySettings({ ...e.settings, mode });
      const valid = e.navigation!.startAt(mode, {
        x,
        z,
        y: mode === 'boat' ? 0.1 : e.elevation(x, z),
        yaw: mode === 'boat' ? Math.PI / 2 : -Math.PI / 2,
        surface: mode === 'boat' ? 'water' : 'ground',
        waterId: mode === 'boat' ? 'sea' : undefined,
        name: test.id,
        snappedDistance: 0,
      });
      if (valid === false) throw new Error('Coast QA start is no longer valid');
      e.navigation!.cameraDistances[mode] = mode === 'boat' ? 18 : 0;
      e.navigation!.snapCamera = true;
      e.navigation!.update(0);
    }
    e.renderer.shadowMap.needsUpdate = true;
    status.textContent = `${id} / ${quality}`;
  };
  async function collect(ms: number, traceTravel = false) {
    const gaps: number[] = [];
    const trace: {
      elapsedMs: number;
      position: number[];
      mode: string;
      speed: number;
    }[] = [];
    let hidden = false,
      previous = performance.now();
    let nextTrace = 0;
    const start = previous;
    await new Promise<void>((resolve) => {
      function frame(now: number) {
        hidden ||= document.hidden;
        gaps.push(now - previous);
        previous = now;
        if (traceTravel && now - start >= nextTrace) {
          const nav = e.navigation!;
          trace.push({
            elapsedMs: now - start,
            position: nav.position.toArray(),
            mode: nav.mode,
            speed: nav.speed,
          });
          nextTrace += 1000;
        }
        if (e.disposed || now - start >= ms) resolve();
        else requestAnimationFrame(frame);
      }
      requestAnimationFrame(frame);
    });
    return { gaps, hidden, elapsed: previous - start, trace };
  }
  async function run(
    quality: VisualQuality,
    only?: string | readonly string[],
    durationMs = 8000,
  ) {
    if (running) return;
    running = true;
    const results = [];
    try {
      for (const test of cases.filter(
        (c) =>
          !only ||
          (typeof only === 'string' ? c.id === only : only.includes(c.id)),
      )) {
        apply(test.id, quality);
        await collect(2500);
        const start = e.navigation!.position.toArray();
        if ('drive' in test || 'forward' in test) e.navigation!.keys.add('w');
        status.textContent = `Measuring ${test.id} / ${quality} / ${durationMs / 1000}s`;
        const sample = await collect(durationMs, durationMs > 8000);
        e.navigation!.keys.clear();
        const info = e.renderer.info;
        const row = {
          id: `${test.id}${durationMs > 8000 ? '-long' : ''}`,
          quality,
          hour: e.clock.hour,
          skySettings: { ...e.skyEffects.settings },
          sampleMs: sample.elapsed,
          ...(sample.trace.length ? { travelTrace: sample.trace } : {}),
          valid: !sample.hidden && !e.disposed,
          viewport: [innerWidth, innerHeight],
          dpr: devicePixelRatio,
          render: [e.renderer.domElement.width, e.renderer.domElement.height],
          fps: (sample.gaps.length / sample.elapsed) * 1000,
          p50Ms: percentile(sample.gaps, 0.5),
          p95Ms: percentile(sample.gaps, 0.95),
          p99Ms: percentile(sample.gaps, 0.99),
          maxMs: Math.max(...sample.gaps),
          over50Ms: sample.gaps.filter((n) => n > 50).length,
          over100Ms: sample.gaps.filter((n) => n > 100).length,
          frames: sample.gaps.length,
          start,
          end: e.navigation!.position.toArray(),
          camera: e.camera.position.toArray(),
          target: e.controls.target.toArray(),
          triangles: info.render.triangles,
          calls: info.render.calls,
          geometries: info.memory.geometries,
          textures: info.memory.textures,
          nearTrees: e.data.detailedTreeCount || 0,
          beachAmenities: e.data.beachAmenities,
        };
        results.push(row);
        panel.style.visibility = 'hidden';
        const screenshot = e.screenshot();
        panel.style.visibility = '';
        const response = await fetch('/__visual-qa', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: `${quality}-${row.id}`,
            row,
            screenshot,
          }),
        });
        if (!response.ok) throw new Error(`QA save failed: ${response.status}`);
        output.value = JSON.stringify(results, null, 2);
      }
      status.textContent = `Completed ${quality}: ${results.length} cases`;
    } catch (error) {
      status.textContent = String(error);
    } finally {
      running = false;
      e.navigation?.keys.clear();
    }
  }
  button('Focus nearby pedestrians', () => {
    const poses = e.pedestrians?.debugPoses().filter((p) => p.rendered) ?? [];
    const pose = poses.sort((a,b) => e.camera.position.distanceTo(new THREE.Vector3(...a.position)) -
      e.camera.position.distanceTo(new THREE.Vector3(...b.position)))[0];
    if (!pose) { status.textContent = 'No safely spawned nearby pedestrian; turn street view first'; return; }
    e.applySettings({...e.settings,mode:'orbit',autoRotate:false});
    e.transition = null;
    const [x,y,z] = pose.position, forwardX=Math.sin(pose.yawRadians),forwardZ=Math.cos(pose.yawRadians);
    e.camera.position.set(x-forwardX*7+forwardZ*4,y+4,z-forwardZ*7-forwardX*4);
    e.controls.target.set(x,y+1,z);
    e.camera.lookAt(e.controls.target); e.controls.update();
    status.textContent = `Observing ${pose.actorId} on ${pose.surfaceId}/${pose.layer}`;
  });
  button('Save pedestrian checkpoint', () => {
    const stats=e.pedestrians?.stats();
    const stage=stats?.streetVisible?'near':'far';
    const name=`pedestrians-${e.compatibleGraphics?'compatible':e.settings.quality}-${stage}`;
    const row={kind:'city-life-pedestrian-webgl-v1',stage,quality:e.settings.quality,
      graphics:e.compatibleGraphics?'compatible':'desktop',valid:!document.hidden&&!e.disposed,
      viewport:[innerWidth,innerHeight],render:[e.renderer.domElement.width,e.renderer.domElement.height],
      camera:e.camera.position.toArray(),target:e.controls.target.toArray(),
      calls:e.renderer.info.render.calls,triangles:e.renderer.info.render.triangles,
      geometries:e.renderer.info.memory.geometries, textures:e.renderer.info.memory.textures,
      pedestrians:stats,actors:e.pedestrians?.debugPoses()};
    void fetch('/__visual-qa',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({name,row,screenshot:e.screenshot()})}).then((response)=> {
        status.textContent=response.ok?`Saved ${name}`:`Capture failed ${response.status}`;
      }).catch((error)=>{status.textContent=String(error);});
  });
  let busCheckpointSequence = 0;
  button('Save integrated bus checkpoint', () => {
    if (!runLease.begin()) return;
    void (async () => {
      try {
        // screenshot() submits the real current render. Read renderer.info
        // afterwards so the JSON and PNG describe that same submitted frame.
        const screenshot = e.screenshot();
        const snapshot = e.busVisit?.snapshot() ?? null;
        const capturedAt = new Date().toISOString();
        const stamp = capturedAt.toLowerCase().replace(/[^a-z0-9]/g, '');
        const phase = snapshot?.phase ?? 'idle';
        const view = (snapshot?.viewAnchor ?? 'exterior').replace(/[^a-z0-9-]/g, '-');
        const hour = e.clock.hour.toFixed(2).replace('.', 'p');
        const sequence = String(++busCheckpointSequence).padStart(3, '0');
        const name = `bus-visit-${phase}-${view}-${hour}h-${stamp}-${sequence}`;
        const row = {
          kind: 'integrated-bus-checkpoint-v1',
          id: name,
          capturedAt,
          valid: !document.hidden && !e.disposed && !e.pageSuspended && !e.contextLost,
          snapshot,
          busAssets: e.traffic?.busAssets.stats() ?? null,
          fps: e.stats.fps,
          settings: { ...e.settings },
          hour: e.clock.hour,
          night: e.uniforms.night.value,
          viewport: [innerWidth, innerHeight],
          render: [e.renderer.domElement.width, e.renderer.domElement.height],
          pixelRatio: e.renderer.getPixelRatio(),
          camera: {
            position: e.camera.position.toArray(),
            quaternion: e.camera.quaternion.toArray(),
            target: e.controls.target.toArray(),
            near: e.camera.near,
            fov: e.camera.fov,
          },
          navigation: e.navigation ? {
            mode: e.navigation.mode,
            position: e.navigation.position.toArray(),
            speedMps: e.navigation.speed,
            surface: e.navigation.surface,
            surfaceId: e.navigation.surfaceId,
            layer: e.navigation.surfaceLayer,
          } : null,
          renderer: {
            calls: e.renderer.info.render.calls,
            triangles: e.renderer.info.render.triangles,
            points: e.renderer.info.render.points,
            lines: e.renderer.info.render.lines,
            geometries: e.renderer.info.memory.geometries,
            textures: e.renderer.info.memory.textures,
          },
          workerErrors: e.data.landmarkWorkerErrors ?? {},
        };
        output.value = JSON.stringify(row, null, 2);
        const response = await fetch('/__visual-qa', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name, row, screenshot }),
        });
        if (!response.ok) throw new Error(`Integrated bus save failed: ${response.status}`);
        status.textContent = `Saved ${name}`;
      } catch (error) {
        status.textContent = String(error);
      } finally {
        runLease.end();
      }
    })();
  });
  button('Drive speeding test', () => {
    if(!e.navigation)return;
    e.applySettings({...e.settings,mode:'drive',autoRotate:false});
    e.navigation.setMode('drive','W GEORGIA');
    e.navigation.keys.add('w');
    e.onTravelResume('drive');
    e.setClock({hour:14,running:false});
  });
  button('Police scene test', () => {
    if(!e.navigation)return;
    e.applySettings({...e.settings,mode:'drive',autoRotate:false});
    e.navigation.setMode('drive','ROBSON');
    e.navigation.trafficStop.state.speeding=5;
    e.navigation.speed=28;
    e.onTravelResume('drive');
    e.setClock({hour:14,running:false});
  });
  button('Save startup timing', () => {
    if (running) return;
    const measurement = e.startupQA?.snapshot();
    if (!measurement) {
      status.textContent = 'No startup recorder';
      return;
    }
    const row = {
      optionalScenery: { pending: e.sceneryPreparation.pending, ...e.sceneryPreparation.stats },
      kind: 'startup-wall-v1',
      id: 'startup',
      valid: measurement.valid,
      measurement,
      runtimePerformance: e.runtimePerformance?.snapshot() ?? null,
      viewport: [innerWidth, innerHeight],
      render: [e.renderer.domElement.width, e.renderer.domElement.height],
    };
    output.value = JSON.stringify(row, null, 2);
    void fetch('/__visual-qa', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'startup-timing', row }),
    })
      .then((r) => {
        status.textContent = r.ok
          ? 'Saved startup timing'
          : `Save failed ${r.status}`;
      })
      .catch((error) => {
        status.textContent = String(error);
      });
  });
  button('Save runtime timing', () => {
    const runtimePerformance = e.runtimePerformance?.snapshot();
    if (!runtimePerformance) {
      status.textContent = 'Reload this local QA build with ?runtimePerf=1 to record runtime timing';
      return;
    }
    const row = {
      kind: 'runtime-timing-v1',
      id: 'runtime',
      runtimePerformance,
      citySoundscape: e.soundscape?.snapshot ?? null,
      viewport: [innerWidth, innerHeight],
      render: [e.renderer.domElement.width, e.renderer.domElement.height],
      graphics: e.settings.quality,
      mode: e.settings.mode,
    };
    output.value = JSON.stringify(row, null, 2);
    void fetch('/__visual-qa', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'runtime-timing', row }),
    }).then((response) => {
      status.textContent = response.ok ? 'Saved runtime timing' : `Save failed ${response.status}`;
    }).catch((error) => { status.textContent = String(error); });
  });
  installReleaseQAControls(e, {
    button,
    apply,
    selectedCase: () => selectedCase,
    isColdCase: (id) => {
      const test = cases.find((c) => c.id === id);
      return !!test && ('view' in test || 'landmarkPose' in test);
    },
    begin: runLease.begin,
    end: runLease.end,
    panel,
    status,
    output,
  });
  installUpgradeEnduranceQA(e, {
    button,
    apply,
    begin: runLease.begin,
    end: runLease.end,
    panel,
    status,
    output,
  });
  const secondaryCases = [
    'bc-entry',
    'harbour-entry',
    'convention-entry',
    'house-balconies',
  ];
  button('Measure secondary High', () => void run('high', secondaryCases));
  button('Measure secondary Ultra', () => void run('ultra', secondaryCases));
  button('Run High baseline', () => void run('high'));
  button('Audit Causeway travel', () => {
    if (running) return;
    running = true;
    status.textContent = 'Replaying actual navigation on Causeway source lines';
    void auditCausewayTravel(e)
      .then(async (row) => {
        output.value = JSON.stringify(row, null, 2);
        const response = await fetch('/__visual-qa', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: 'causeway-travel-audit', row }),
        });
        status.textContent = response.ok
          ? `Causeway travel: ${row.valid ? 'PASS' : 'FAIL'}`
          : `Save failed ${response.status}`;
      })
      .catch((error) => {
        status.textContent = String(error);
      })
      .finally(() => {
        running = false;
      });
  });
  button('Run Ultra baseline', () => void run('ultra'));
  button('Measure selected High', () => void run('high', selectedCase));
  button('Measure selected Ultra', () => void run('ultra', selectedCase));
  button(
    'Measure selected 60s',
    () => void run(e.settings.quality, selectedCase, 60000),
  );
  button(
    'Compare clock rates',
    () =>
      void (async () => {
        if (running) return;
        running = true;
        try {
          for (const quality of ['high', 'ultra'] as const) {
            apply('canada-sails', quality);
            await collect(6000);
            for (const [index, rate] of [30, 300, 300, 30].entries()) {
              e.setClock({ hour: 18, rate, running: true });
              const startHour = e.clock.hour;
              status.textContent = `Clock ${quality} ${rate}x / sample ${index + 1} of 4 / 30s`;
              const sample = await collect(30000);
              const endHour = e.clock.hour;
              e.setClock({ running: false });
              const id = `clock-${rate}x-${index + 1}`;
              const row = {
                kind: 'clock-rate-comparison',
                id,
                quality,
                rate,
                startHour,
                endHour,
                valid: !sample.hidden && !e.disposed,
                viewport: [innerWidth, innerHeight],
                render: [
                  e.renderer.domElement.width,
                  e.renderer.domElement.height,
                ],
                sampleMs: sample.elapsed,
                frames: sample.gaps.length,
                fps: (sample.gaps.length * 1000) / sample.elapsed,
                p50Ms: percentile(sample.gaps, 0.5),
                p95Ms: percentile(sample.gaps, 0.95),
                p99Ms: percentile(sample.gaps, 0.99),
                maxMs: Math.max(...sample.gaps),
                over100Ms: sample.gaps.filter((g) => g > 100).length,
                camera: e.camera.position.toArray(),
                target: e.controls.target.toArray(),
              };
              const response = await fetch('/__visual-qa', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  name: `${quality}-${id}`,
                  row,
                  screenshot: e.screenshot(),
                }),
              });
              if (!response.ok) throw new Error('Clock sample save failed');
              output.value = JSON.stringify(row, null, 2);
            }
          }
          status.textContent = 'Completed clock comparison: 8 samples';
        } catch (error) {
          status.textContent = String(error);
        } finally {
          running = false;
          e.setClock({ running: false });
        }
      })(),
  );
  button(
    'Run release visual suite',
    () =>
      void (async () => {
        if (running) return;
        running = true;
        try {
          const views = [
            'marine-entry',
            'science-entry',
            'canada-sails',
            'bc-envelope',
            'harbour-tower',
            'convention-roof',
            'house-balconies',
            'causeway-south',
            'second-beach',
            'third-beach',
          ];
          let count = 0;
          for (const view of views)
            for (const hour of [14, 19, 23]) {
              const quality = views.indexOf(view) < 7 ? 'ultra' : 'high';
              apply(view, quality);
              e.setClock({ hour, running: false });
              status.textContent = `Release visual ${view} / ${hour}:00 / ${quality}`;
              await collect(4500);
              const id = `${view}-release-${hour}h`;
              const row = {
                kind: 'visual-check',
                id,
                quality,
                hour,
                valid:
                  !document.hidden &&
                  !e.disposed &&
                  Object.keys(e.data.landmarkWorkerErrors || {}).length === 0,
                viewport: [innerWidth, innerHeight],
                render: [
                  e.renderer.domElement.width,
                  e.renderer.domElement.height,
                ],
                camera: e.camera.position.toArray(),
                target: e.controls.target.toArray(),
                mode: e.navigation!.mode,
                night: e.uniforms.night.value,
                workerErrors: e.data.landmarkWorkerErrors || [],
                landmarkStates: e.landmarkDetails.map((d) => ({
                  name: d.holder.name,
                  state: d.loadState.status,
                  mediumVisible: d.medium.visible,
                  ultraVisible: !!d.ultra?.visible,
                })),
              };
              const response = await fetch('/__visual-qa', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  name: `${quality}-${id}`,
                  row,
                  screenshot: e.screenshot(),
                }),
              });
              if (!response.ok) throw new Error('Release visual save failed');
              count++;
            }
          status.textContent = `Completed release visual suite: ${count} views`;
        } catch (error) {
          status.textContent = String(error);
        } finally {
          running = false;
        }
      })(),
  );
  button('Inspect buses', () => {
    if (running || !e.traffic?.busRoutes.length) return;
    e.navigation?.setMode('orbit');
    e.setClock({ hour: 14, running: false });
    const r = e.traffic.busRoutes[0],
      t = (r.phase + ((performance.now() / 1000) * r.speed) / r.length) % 1;
    const x = r.a[0] + (r.b[0] - r.a[0]) * t,
      z = r.a[1] + (r.b[1] - r.a[1]) * t;
    const y = e.data.roadRelief?.(x, z) ?? e.elevation(x, z);
    e.camera.position.set(x + 24, y + 12, z + 24);
    e.controls.target.set(x, y + 2, z);
    e.controls.update();
    selectedCase = 'buses';
    status.textContent = `Buses: ${e.traffic.busRoutes.length} routes / ${e.traffic.buses.count} nearby instances`;
  });
  button('Focus nearest traffic vehicle', () => {
    if (running || !e.traffic) return;
    const pose = new THREE.Matrix4(), chosen = new THREE.Matrix4();
    const position = new THREE.Vector3();
    let closest = Infinity;
    e.traffic.vehicleAssets.group.traverse((object) => {
      if (!(object instanceof THREE.InstancedMesh) || !object.visible) return;
      for (let i = 0; i < object.count; i++) {
        object.getMatrixAt(i, pose);
        position.setFromMatrixPosition(pose);
        const distance = position.distanceToSquared(e.camera.position);
        if (distance < closest) { closest = distance; chosen.copy(pose); }
      }
    });
    if (!Number.isFinite(closest)) { status.textContent = 'Traffic fleet not loaded'; return; }
    e.navigation?.setMode('orbit');
    e.applySettings({...e.settings, mode:'orbit', autoRotate:false});
    e.transition = null;
    e.camera.position.copy(new THREE.Vector3(8, 4, 16).applyMatrix4(chosen));
    e.controls.target.copy(new THREE.Vector3(0, 1, 2).applyMatrix4(chosen));
    e.camera.lookAt(e.controls.target); e.controls.update();
    selectedCase = 'traffic-lights';
    status.textContent = 'Observing a real fleet vehicle and sampled road footprint';
  });
  button('Save current view', () => {
    if (running) return;
    running = true;
    const id = `${selectedCase}-${e.clock.hour.toFixed(2).replace('.', 'p')}h${selectedCase.startsWith('sky-') ? '-' + e.skyEffects.settings.moonPhase.toLowerCase() : ''}`;
    const row = {
      kind: 'visual-check',
      streetFurniture: e.streetFurniture?.stats(),
      cityNight: {
        field: e.traffic?.streetLighting?.stats(),
        vehicles: e.traffic?.nightLights?.stats,
        cameraField: e.traffic?.streetLighting?.sample(e.camera.position.x, e.camera.position.z),
      },
      calls: e.renderer.info.render.calls,
      triangles: e.renderer.info.render.triangles,
      geometries: e.renderer.info.memory.geometries,
      textures: e.renderer.info.memory.textures,
      qualityMode: e.settings.qualityMode,
      compatible: e.compatibleGraphics,
      skySettings: { ...e.skyEffects.settings },
      skyPreviewTime: e.skyEffects.qaTime,
      id,
      quality: e.settings.quality,
      hour: e.clock.hour,
      valid: !document.hidden && !e.disposed,
      viewport: [innerWidth, innerHeight],
      render: [e.renderer.domElement.width, e.renderer.domElement.height],
      camera: e.camera.position.toArray(),
      target: e.controls.target.toArray(),
      mode: e.navigation!.mode,
      position: e.navigation!.position.toArray(),
      pedestrians: e.pedestrians?.stats(),
    };
    void fetch('/__visual-qa', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: `${row.quality}-${id}`,
        row,
        screenshot: e.screenshot(),
      }),
    })
      .then((response) => {
        if (!response.ok) throw new Error(`QA save failed: ${response.status}`);
        status.textContent = `Saved ${id}`;
      })
      .catch((error) => {
        status.textContent = String(error);
      })
      .finally(() => {
        running = false;
      });
  });
  for (const test of cases)
    button(test.id, () => {
      if (!running) apply(test.id, e.settings.quality);
    });
  button('14:00', () => e.setClock({ hour: 14, running: false }));
  button('19:00', () => e.setClock({ hour: 19, running: false }));
  button('23:00', () => e.setClock({ hour: 23, running: false }));
  button('21:00', () => e.setClock({ hour: 21, running: false }));
  button('00:00', () => e.setClock({ hour: 0, running: false }));
  button('03:00', () => e.setClock({ hour: 3, running: false }));
  const showPanel = document.createElement('button');
  showPanel.id = 'visual-qa-show';
  showPanel.type = 'button';
  showPanel.textContent = 'Show QA panel';
  showPanel.setAttribute('aria-controls', panel.id);
  showPanel.style.cssText =
    'display:none;position:fixed;z-index:10001;top:max(8px,env(safe-area-inset-top));right:max(8px,env(safe-area-inset-right));min-height:48px;padding:8px 12px;background:#102a30ed;color:white;font:12px monospace;border:1px solid #93c9c9;cursor:pointer';
  showPanel.onclick = () => {
    panel.style.display = '';
    showPanel.style.display = 'none';
  };
  button('Hide QA panel', () => {
    panel.style.display = 'none';
    showPanel.style.display = '';
  });
  panel.appendChild(output);
  const wrapper = document.createElement('div');
  wrapper.id = 'visual-qa-root';
  wrapper.style.display = 'contents';
  wrapper.appendChild(panel);
  wrapper.appendChild(showPanel);
  document.body.appendChild(wrapper);
  const gl = e.renderer.getContext(),
    ext = gl.getExtension('WEBGL_debug_renderer_info');
  void fetch('/__visual-qa', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'capabilities',
      row: {
        renderer: ext
          ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)
          : gl.getParameter(gl.RENDERER),
        userAgent: navigator.userAgent,
        landmarkGroundPlans: e.data.landmarkGroundPlans,
        createdAt: new Date().toISOString(),
      },
    }),
  });
}
