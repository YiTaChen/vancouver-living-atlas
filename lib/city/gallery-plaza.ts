import * as T from 'three';
import type { CityEngine } from './engine';
import { facadeSteps } from './gallery-facade';
import { advanceFestival } from './festival-steps';
import { makeGroveTree } from './gallery-grove';
import { makeRail } from './gallery-rail';
import { visitorSteps } from './gallery-crowd';
import { boothSteps } from './gallery-sides';
import { makeCanopy } from './gallery-canopy';
import { makeSeats } from './gallery-seats';
import { festivalFirSteps } from './gallery-tree';
import { makePaving } from './gallery-paving';
import {
  gallerySite,
  galleryYaw,
  booths,
  plazaWorld,
  seating,
  maples,
  littleFirs,
  wall,
} from './gallery-site';

export function disposeDisplay(group: T.Group) {
  group.removeFromParent();
  const resources = new Set<T.BufferGeometry | T.Texture | T.Material>();
  group.traverse((child) => {
    if (child instanceof T.InstancedMesh) child.dispose();
    if (
      !(
        child instanceof T.Mesh ||
        child instanceof T.Points ||
        child instanceof T.Line
      )
    )
      return;
    resources.add(child.geometry);
    for (const mat of Array.isArray(child.material)
      ? child.material
      : [child.material]) {
      if (resources.has(mat)) continue;
      resources.add(mat);
      for (const value of Object.values(mat))
        if (value instanceof T.Texture) resources.add(value);
    }
  });
  for (const r of resources) r.dispose();
  group.clear();
}

export function makeGallery(e: CityEngine) {
  const group = new T.Group();
  group.name = 'Georgia Street • tree lighting';
  const { x, y, z } = gallerySite;
  const nav = e.navigation;
  const height = nav?.groundSurface ? nav.groundHeight(x, z) : y;
  const floor = (px: number, pz: number) =>
    nav?.groundSurface
      ? nav.groundHeight(...plazaWorld(px, pz)) - height
      : -0.023 * pz - 0.006 * px;
  group.position.set(x, height, z);
  group.rotation.y = galleryYaw;
  const { night, depth: snow } = e.snowCover;
  const screen = { value: e.renderer.domElement.height },
    seconds = { value: 0 };
  const detail = new T.Group();
  const updates: ((night: number, seconds: number) => void)[] = [];
  let firReady = false;
  let facade: T.Group | undefined;
  let crowd: T.Group | undefined;
  function place(obj: T.Object3D, x: number, z: number, a = 0) {
    obj.position.set(x, floor(x, z), z);
    obj.rotation.y = a;
    detail.add(obj);
  }
  // Keep both the overview tree and the original courthouse until their
  // individual replacements can be attached in full.
  function* populate(): Generator<true | void, void> {
    const fir = yield* festivalFirSteps(true, night, snow, seconds, screen);
    group.add(fir, detail);
    updates.push(fir.userData.updateNight);
    firReady = true;
    e.renderer.shadowMap.needsUpdate = true;
    yield true;
    facade = yield* facadeSteps();
    facade.position.set(0, floor(0, wall + 13.6) - 0.035, wall);
    e.snowCover.watch(facade);
    group.add(facade);
    updates.push(facade.userData.updateNight);
    e.renderer.shadowMap.needsUpdate = true;
    yield true;
    detail.add(makePaving(floor, night, snow));
    yield;
    detail.add(makeRail(night, seconds, screen, floor));
    yield;
    const gold = yield* festivalFirSteps(false, night, snow, seconds, screen);
    updates.push(gold.userData.updateNight);
    for (const [x, z, h] of littleFirs) {
      const sapling = gold.clone();
      sapling.scale.setScalar(h / 23.2);
      place(sapling, x, z, h);
    }
    yield true;
    for (const [x, z, a] of booths) {
      const booth = yield* boothSteps(Math.sign(x));
      place(booth, x, z, a);
      e.snowCover.watch(booth.getObjectByName('Tensioned canvas')!);
      updates.push(booth.userData.updateNight);
      yield true;
    }
    const canopy = makeCanopy(floor, night, seconds, screen);
    detail.add(canopy);
    updates.push(canopy.userData.updateNight);
    yield;
    const seats = makeSeats();
    for (const [x, z, a] of seating) {
      const patio = seats.clone();
      place(patio, x, z, a);
      e.snowCover.watch(patio);
    }
    yield;
    for (const [i, [x, z]] of maples.entries()) {
      const tree = makeGroveTree(2046 + i, night, seconds, screen);
      place(tree, x, z, i * 4.3);
      yield;
    }
    crowd = yield* visitorSteps();
    for (const visitor of crowd.userData.visitors)
      visitor.position.y = floor(visitor.position.x, visitor.position.z);
    crowd.userData.setFloor(floor);
    detail.add(crowd);
    e.renderer.shadowMap.needsUpdate = true;
  }
  const stages = populate();
  let done = false;
  return {
    group,
    get firReady() {
      return firReady;
    },
    get facadeReady() {
      return !!facade;
    },
    update(camera: T.Camera) {
      seconds.value = performance.now() * 0.001;
      screen.value = e.renderer.domElement.height;
      if (!done) done = advanceFestival(stages);
      const d = camera.position.distanceToSquared(group.position);
      detail.visible = d < 180 ** 2;
      if (crowd) {
        crowd.visible = d < 115 ** 2;
        if (crowd.visible)
          crowd.userData.updateNight(night.value, seconds.value);
      }
      for (const fn of updates) fn(night.value, seconds.value);
      if (facade) facade.visible = e.settings.buildings;
    },
    dispose() {
      stages.return();
      done = true;
      firReady = false;
      updates.length = 0;
      crowd = undefined;
      facade = undefined;
      disposeDisplay(group);
    },
  };
}
