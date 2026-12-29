import * as T from 'three';
import { makeSpill } from './festival-spill';
import type { CityEngine } from './engine';
import { indexStreets, festivalIntensity } from './festival-districts';
import { makeCanopy } from './festival-canopy';
import { makeFixtures } from './festival-fixtures';
import { makeShopfronts } from './festival-shops';
import { makeStreetTrees } from './festival-trees';

interface LocalDisplay {
  group: T.Group;
  update(camera: T.Camera): void;
  blocked?(x: number, z: number, r: number): boolean;
  dispose(): void;
}

// Only request the precision models in their own neighbourhood. A late
// import cannot attach to a removed Christmas layer or recreate it on reset.
function local(
  parent: T.Group,
  x: number,
  z: number,
  radius: number,
  load: () => Promise<() => LocalDisplay>,
) {
  let child: LocalDisplay | undefined;
  let disposed = false,
    pending = false,
    failed = false;
  return {
    update(camera: T.Camera) {
      const near =
        (camera.position.x - x) ** 2 + (camera.position.z - z) ** 2 <
        radius ** 2;
      if (!near) {
        failed = false;
        if (child) child.group.visible = false;
        return;
      }
      if (child) {
        child.group.visible = true;
        child.update(camera);
      } else if (!disposed && !pending && !failed) {
        pending = true;
        void load()
          .then((build) => {
            if (disposed) return;
            child = build();
            child.group.visible = false;
            parent.add(child.group);
          })
          .catch((error) => {
            if (!disposed) {
              failed = true;
              console.warn('Local display unavailable', error);
            }
          })
          .finally(() => {
            pending = false;
          });
      }
    },
    blocked(px: number, pz: number, r: number) {
      return !!(child?.group.visible && child.blocked?.(px, pz, r));
    },
    dispose() {
      disposed = true;
      child?.dispose();
    },
  };
}

export function makeStreets(e: CityEngine) {
  const group = new T.Group();
  group.name = 'Neighbourhood lights';
  group.userData.sheltered = true;
  indexStreets(e.data.roads.features);
  const canopy = makeCanopy(e);
  const trees = makeStreetTrees(e);
  const shops = makeShopfronts(e);
  const layers = [canopy, makeFixtures(e), trees, shops];
  let shoppers:
    | ReturnType<typeof import('./festival-shoppers').makeShoppers>
    | undefined;
  let pending = false,
    disposed = false;
  const spill = makeSpill(e);
  group.add(...layers.map((layer) => layer.group));
  const clock = local(group, 1405, 175, 165, async () => {
    const { makeWaterClock } = await import('./festival-clock');
    return () => makeWaterClock(e);
  });
  const island = local(group, -505, 1570, 285, async () => {
    const { makeIsland } = await import('./festival-island');
    return () => makeIsland(e);
  });
  function update(camera: T.Camera) {
    const { x, y, z } = camera.position;
    group.visible = y < 175 && y - e.elevation(x, z) < 56;
    if (group.visible) {
      for (const layer of layers) layer.update(camera);
      clock.update(camera);
      island.update(camera);
      if (shoppers)
        shoppers.update(camera, shops.group.visible ? shops.selected : []);
      else if (shops.group.visible && !pending) {
        pending = true;
        void import('./festival-shoppers')
          .then(({ makeShoppers }) => {
            if (disposed) return;
            shoppers = makeShoppers(e, true);
            group.add(shoppers.group);
          })
          .catch((error) => {
            if (!disposed) console.warn('Window shoppers unavailable', error);
          });
      }
    } else trees.suspend();
    spill.update(camera, group.visible, trees.lit);
  }
  return {
    group,
    update,
    festivalIntensity,
    blocked(x: number, z: number, r: number) {
      return canopy.blocked(x, z, r) || island.blocked(x, z, r);
    },
    dispose() {
      disposed = true;
      shoppers?.dispose();
      spill.dispose();
      clock.dispose();
      island.dispose();
      group.removeFromParent();
      for (const layer of layers) layer.dispose();
      group.clear();
    },
  };
}
