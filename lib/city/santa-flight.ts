import * as T from 'three';
import type { CityEngine } from './engine';
import { sleighSteps, makeGift, type makeSleigh } from './santa-sleigh';
import { withRendererState } from './renderer-state';
import { reindeerSteps, type makeReindeer } from './santa-reindeer';
import { roofMapSteps, type RoofSite, type RoofMap } from './santa-roofs';
import { makeWake, roofPatch } from './santa-lights';
import {
  clamp,
  deliveryRoute,
  ease,
  flyPast,
  journey,
  offset,
  releaseAt,
  stopSeconds,
  tossStart,
  type Leg,
} from './santa-route';

const parcelLimit = 8;
const centre = 3;
function parcel() {
  const model = makeGift(0);
  const pool = roofPatch(true);
  model.visible = pool.visible = false;
  model.add(pool);
  return { model, pool, site: null as RoofSite | null, landed: false };
}

function disposeParcel(g: ReturnType<typeof parcel>) {
  g.model.traverse((o) => {
    if (o instanceof T.Mesh) {
      o.geometry.dispose();
      o.material.dispose();
    }
  });
}

export function giftPose(age: number) {
  const u = clamp(age / 0.89);
  const h = 1.94 + 1.32 * u - 3.26 * u * u;
  const settle = clamp((age - 0.89) / 0.23);
  return {
    x: 0.16 + 0.54 * u,
    y: h + 0.082 * Math.sin(Math.PI * settle),
    z: 1.12 + 1.24 * u,
    pitch: -0.24 * Math.sin(u * Math.PI),
    yaw: 0.39 * u,
    roll: 0.18 * Math.sin(u * Math.PI * 2),
  };
}

function playerFocus(e: CityEngine) {
  const camera = e.camera,
    position = camera.position;
  if (e.settings.mode === 'orbit')
    return { x: e.controls.target.x, z: e.controls.target.z };
  const ahead = camera.getWorldDirection(new T.Vector3());
  return { x: position.x + ahead.x * 125, z: position.z + ahead.z * 125 };
}

// Tracking is opt-in. Ambient visits never write the player's view. Extend
// the orbit target along the sight line to respect OrbitControls' near stop.
function film(e: CityEngine, legs: Leg[], time: number, p: RoofSite) {
  const start = legs[0].duration,
    t = time - start;
  const aspect = e.camera.aspect;
  // Approach from in front of the lead pair, then pass behind the
  // driver's shoulder so the tossed parcel never crosses his face.
  const close = ease((t + 1.8) / 2.9) * (1 - ease((t - 3.65) / 1.95));
  const landing = ease((t + 5.1) / 5.8);
  const lift = ease((t - 4.52) / 2.2);
  const portrait = Math.max(1, 1.48 / aspect);
  const radius =
    (10.65 + 1.55 * landing - 5.58 * close + 1.5 * lift) * portrait;
  const yaw = 0.86 - 1.53 * landing - 0.21 * lift;
  const pitch = 0.232 + 0.117 * landing + 0.031 * close - 0.14 * lift;
  const focus = offset(
    p,
    0.67 - 1.36 * landing - 1.86 * close - 0.82 * lift,
    1.23 - 0.128 * close + 0.41 * lift,
    close * 1.04,
  );
  const eye = offset(
    { ...focus, yaw: p.yaw + yaw },
    0,
    radius * Math.sin(pitch),
    radius * Math.cos(pitch),
  );
  const camera = e.camera;
  camera.position.set(eye.x, eye.y, eye.z);
  const target = e.controls.target.set(focus.x, focus.y, focus.z);
  target
    .sub(camera.position)
    .setLength(Math.max(radius, e.controls.minDistance + 0.5))
    .add(camera.position);
  camera.lookAt(target);
}

export function makeSanta(e: CityEngine, roofs = roofMapSteps(e)) {
  const group = new T.Group();
  group.name = 'Christmas Eve';
  group.userData.sheltered = true;
  const rig = new T.Group();
  rig.name = 'Santa and his sleigh team';
  const team = new T.Group();
  team.position.x = -centre;
  rig.add(team);
  const wake = makeWake();
  const shadow = roofPatch();
  group.add(rig, wake.mesh, shadow);
  rig.visible = wake.mesh.visible = shadow.visible = false;
  let map: RoofMap | undefined;
  let sleigh: ReturnType<typeof makeSleigh> | undefined,
    deer: ReturnType<typeof makeReindeer> | undefined;
  // Assemble off camera during the countdown. The route and camera still
  // start together, only after both models and all their joints are present.
  function* prepareTeam() {
    sleigh = yield* sleighSteps();
    team.add(sleigh.group);
    yield;
    deer = yield* reindeerSteps();
    team.add(deer.group);
    yield;
    // Queue the same output variants as the next visible draw.
    const compile = () => e.renderer.compile(group, e.camera, e.scene);
    const target = e.composer?.readBuffer;
    if (target) {
      warmFrames = 6;
      withRendererState(e.renderer, () => {
        e.renderer.setRenderTarget(target);
        compile();
      });
    } else compile();
  }
  const preparation = prepareTeam();
  let prepared = false;
  let warmFrames = 0;
  let warming: AbortController | undefined;
  function stageMaterials() {
    // Let the links run before the first draw asks the driver for uniforms.
    // Use the existing post-frame budget and just one proxy per material.
    // A proxy borrows its buffers. The actual team stays in the hidden rig.
    if (!e.composer || !e.landmarkWarmup) return;
    const seen = new Set<T.Material | T.Material[]>();
    const proxies = new T.Group();
    group.traverse((o) => {
      if (
        !(o instanceof T.Mesh || o instanceof T.Points) ||
        seen.has(o.material)
      )
        return;
      seen.add(o.material);
      proxies.add(o.clone(false));
    });
    warming = new AbortController();
    void e.landmarkWarmup.prepare(proxies, warming.signal, group).catch(() => {
      // Cancellation, context loss or an unsupported warm-up target leaves
      // the regular render path responsible for the remaining uploads.
    });
  }
  let countDown = 13 + 22 * Math.random();
  let planning: ReturnType<typeof deliveryRoute> | undefined;
  let legs: Leg[] = [];
  let elapsed = 0,
    duration = 0;
  const gifts: ReturnType<typeof parcel>[] = [];
  let dropped = -1;
  let following = false;
  let fadeIn = true;
  const expected = new T.Vector3();
  const expectedTarget = new T.Vector3();
  function stopWatching() {
    following = false;
  }
  function reset() {
    const active = gifts.at(-1);
    if (active?.site && !active.landed) drop(legs[dropped].end, dropped, 1.2);
    legs = [];
    planning = undefined;
    dropped = -1;
    elapsed = 0;
    shadow.visible = rig.visible = wake.mesh.visible = false;
    wake.clear();
    countDown = 76 + Math.random() * 95;
  }
  function watch() {
    reset();
    countDown = 0;
    following = true;
    expected.copy(e.camera.position);
    expectedTarget.copy(e.controls.target);
  }
  function checkCamera() {
    if (
      following &&
      (e.settings.mode !== 'orbit' ||
        e.transition ||
        e.placement?.mode ||
        !e.controls.enabled ||
        e.controls.autoRotate ||
        e.camera.position.distanceToSquared(expected) > 0.001 ||
        e.controls.target.distanceToSquared(expectedTarget) > 0.001)
    )
      stopWatching();
  }
  function begin(route: Leg[]) {
    legs = route;
    // Releasing the camera during the first seconds must not shrink a
    // team that has already appeared at full size.
    fadeIn = !following;
    elapsed = 0;
    duration = route.reduce(
      (sum, leg) => sum + leg.duration + (leg.end.air ? 0 : stopSeconds),
      0,
    );
  }
  function drop(site: RoofSite, index: number, age: number) {
    if (dropped !== index) {
      dropped = index;
      const g = gifts.length >= parcelLimit ? gifts.shift()! : parcel();
      if (!g.model.parent) group.add(g.model);
      g.site = legs[index].end.source ?? site;
      g.landed = false;
      gifts.push(g);
    }
    const { model, pool } = gifts[gifts.length - 1];
    const p = giftPose(age);
    const at = offset(site, p.x - centre, p.y, p.z);
    model.position.set(at.x, at.y + 0.018, at.z);
    model.rotation.set(p.roll, p.yaw + site.yaw, p.pitch, 'YZX');
    pool.visible = age > 0.89;
    pool.position.y = -p.y;
    gifts[gifts.length - 1].landed = age >= 1.12;
  }
  function update(dt: number) {
    checkCamera();
    if (!map) {
      const until = performance.now() + (following ? 5 : 1.6);
      do {
        const step = roofs.next();
        if (step.done) {
          map = step.value;
          break;
        }
      } while (performance.now() < until);
      if (!map) return;
    }
    const night = e.snowCover.night.value;
    advance(dt, map, night);
    // Use the final camera and parcel positions, including on frames
    // that release a gift, interrupt a delivery or hide its roof.
    for (const { model, site, pool } of gifts) {
      model.visible =
        !!site &&
        e.settings.buildings &&
        map.intact(site) &&
        model.position.distanceToSquared(e.camera.position) < 315 ** 2;
      pool.material.uniforms.light.value = night;
    }
  }
  function advance(dt: number, map: RoofMap, night: number) {
    if (!legs.length) {
      countDown -= dt;
      if (!prepared && countDown <= 5) {
        const until = performance.now() + (following ? 6 : 1.5);
        do {
          prepared = !!preparation.next().done;
        } while (!prepared && performance.now() < until);
        return;
      }
      if (countDown > 0) {
        if (warmFrames > 0 && --warmFrames === 0 && countDown > 1)
          stageMaterials();
        return;
      }
      warmFrames = 0;
      warming?.abort();
      warming = undefined;
      if (!planning) {
        const focus = playerFocus(e);
        if (!e.settings.buildings || (!following && Math.random() < 0.36))
          begin(flyPast(focus, map, Math.random));
        else
          planning = deliveryRoute(
            map,
            focus,
            gifts.flatMap((g) => (g.site ? [g.site] : [])),
            Math.random,
            following,
          );
      }
      if (planning) {
        const step = planning.next();
        if (!step.done) return;
        planning = undefined;
        begin(step.value);
      }
    }
    if (!sleigh || !deer) return;
    elapsed += dt;
    const state = journey(legs, elapsed);
    if (
      !state ||
      (!legs[0].end.air &&
        (!e.settings.buildings ||
          legs.some((l) => !l.end.air && !map.intact(l.end.source ?? l.end))))
    ) {
      stopWatching();
      reset();
      return;
    }
    const { pose: p, stop, leg } = state;
    const time = elapsed;
    const delivery = stop < 0 ? 0 : clamp((stop - tossStart) / 2);
    if (stop >= releaseAt) drop(legs[leg].end, leg, stop - releaseAt);

    // The frame of the sleigh is centred between runners and antlers. Keep
    // the roof fixed while the hand and parcel animate in that same frame.
    const float = 0.115 * p.flight * Math.sin(3.22 * time);
    rig.position.set(p.x, p.y + 0.024 + float, p.z);
    rig.rotation.set(
      p.bank,
      p.yaw,
      p.pitch + 0.015 * p.flight * Math.cos(2.2 * time),
      'YZX',
    );
    if (following) {
      if (time > legs[0].duration + (legs[0].end.air ? -2 : stopSeconds + 2.12))
        stopWatching();
      else {
        film(e, legs, time, p);
        expected.copy(e.camera.position);
        expectedTarget.copy(e.controls.target);
      }
    }
    const distance = e.camera.position.distanceTo(rig.position);
    // A little extra scale from the panorama keeps the silhouette legible.
    // Fade in/out high in the air, never on the roof.
    const fade =
      (fadeIn ? ease(time / 1.6) : 1) * ease((duration - time) / 2.3);
    const scale =
      (1 +
        1.45 *
          ease((distance - 110) / 730) *
          ease((p.y - 58) / 60) *
          ease((p.flight - 0.95) * 20)) *
      fade;
    rig.scale.setScalar(Math.max(0.0001, scale));
    // At the furthest zoom only the golden trail is resolvable.
    rig.visible = distance < 10800 && scale > 0.001;
    wake.mesh.visible = distance < 18500 && scale > 0.001;
    const near =
      stop >= 0
        ? legs[leg].end
        : leg === 0 || legs[leg].start.air
          ? legs[leg].end
          : legs[leg].end.air ||
              Math.hypot(p.x - legs[leg].start.x, p.z - legs[leg].start.z) < 5
            ? legs[leg].start
            : legs[leg].end;
    shadow.visible =
      !near.air && Math.hypot(p.x - near.x, p.z - near.z) < 5 && distance < 230;
    if (shadow.visible) {
      shadow.position.set(near.x, near.y + 0.019, near.z);
      shadow.rotation.y = near.yaw;
      shadow.material.uniforms.alpha.value =
        1 - ease(Math.hypot(p.x - near.x, p.z - near.z) / 5);
      shadow.material.uniforms.light.value = night;
    }
    if (rig.visible) {
      sleigh.update(time, p.flight, night, delivery);
      deer.update(time, p.flight, night);
    }
    if (wake.mesh.visible) {
      team.updateWorldMatrix(true, false);
      wake.update(
        team,
        time,
        p.flight,
        e.renderer.domElement.height * 0.9,
        fade,
      );
    } else wake.clear();
  }
  return {
    group,
    update,
    watch,
    stopWatching,
    get following() {
      return following;
    },
    dispose() {
      warming?.abort();
      preparation.return();
      group.removeFromParent();
      wake.dispose();
      shadow.geometry.dispose();
      shadow.material.dispose();
      for (const gift of gifts) disposeParcel(gift);
      deer?.dispose();
      sleigh?.dispose();
      group.clear();
    },
  };
}
