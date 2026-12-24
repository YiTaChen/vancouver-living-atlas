import type { CityEngine } from './engine';
import { unproject } from './geo';
import { VIEWS } from './types';

// Targets are absolute world positions in metres, including the height
// of each display above its plaza.
const CHRISTMAS_VIEWS = {
  gallery: {
    view: 'downtown',
    x: 575,
    y: 42.2,
    z: 304,
    distance: 45,
    azimuth: 1.12,
    elevation: 0.064,
  },
  stag: {
    view: 'harbour',
    x: 733,
    y: 5.86,
    z: -344,
    distance: 8.8,
    azimuth: -0.25,
    elevation: 0.245,
  },
};

export type ChristmasView = keyof typeof CHRISTMAS_VIEWS;

export function focusChristmasView(city: CityEngine, site: ChristmasView) {
  if (
    city.disposed ||
    city.contextLost ||
    !city.season.christmas ||
    city.settings.mode !== 'orbit' ||
    city.navigation?.mode !== 'orbit' ||
    city.skyTrainTravel?.active ||
    city.busVisit?.aboard ||
    city.placement?.mode
  )
    return;

  const {
    view,
    x,
    y,
    z,
    distance: base,
    azimuth,
    elevation,
  } = CHRISTMAS_VIEWS[site];
  // Leave room above the star for the travel controls. Narrow portrait phones
  // also need horizontal clearance for both antlers.
  const distance =
    base * Math.max(1, (site === 'stag' ? 0.56 : 0.44) / city.camera.aspect);
  // For close-ups keep the orbit centre further along the line of sight,
  // without relaxing the city's zoom limit for subsequent navigation.
  const extra = Math.max(0, city.controls.minDistance - distance);
  const tx = x - Math.sin(azimuth) * Math.cos(elevation) * extra;
  const tz = z - Math.cos(azimuth) * Math.cos(elevation) * extra;
  const ty = y - Math.sin(elevation) * extra;

  city.completeLocalMapTransition();
  city.transition = null;
  city.controls.autoRotate = false;
  const damping = city.controls.enableDamping;
  city.controls.enableDamping = false;
  city.controls.update();
  city.controls.enableDamping = damping;
  city.fly(
    {
      ...VIEWS[0],
      coord: unproject(tx, tz),
      targetHeight: ty - city.elevation(tx, tz),
      distance: distance + extra,
      azimuth,
      elevation,
    },
    false,
  );
  city.renderer.shadowMap.needsUpdate = true;
  return view;
}
