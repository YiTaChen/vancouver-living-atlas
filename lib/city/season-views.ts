import type { CityEngine } from './engine';
import { unproject } from './geo';
import { gallerySite, galleryYaw, plazaWorld } from './gallery-site';
import { streets, type StreetVisit } from './festival-routes';
import { VIEWS } from './types';

// Targets are absolute world positions in metres, including the height
// of each display above its plaza.
const CHRISTMAS_VIEWS = {
  gallery: {
    view: 'downtown',
    x: gallerySite.x,
    y: gallerySite.y + 12.35,
    z: gallerySite.z,
    distance: 46,
    azimuth: galleryYaw - 0.65,
    elevation: -0.165,
  },
  market: {
    view: 'harbour',
    x: 723.2,
    y: 7,
    z: -369,
    distance: 18.5,
    azimuth: 0.2,
    elevation: 0.072,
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

export type ChristmasView =
  | keyof typeof CHRISTMAS_VIEWS
  | 'walkGallery'
  | 'santa'
  | StreetVisit;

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

  if (site === 'santa') {
    if (!city.christmas) return;
    city.completeLocalMapTransition();
    city.transition = null;
    city.controls.autoRotate = false;
    const damping = city.controls.enableDamping;
    city.controls.enableDamping = false;
    city.controls.update();
    city.controls.enableDamping = damping;
    city.christmas.watchSanta();
    return 'downtown';
  }
  city.christmas?.releaseSanta();
  if (typeof site === 'object') {
    const { trip, street } = site;
    const [name, cx, cz, tx, tz, side, view] = streets[street];
    const nav = city.navigation;
    const length = Math.hypot(tx, tz);
    const dx = tx / length,
      dz = tz / length;
    const lane =
      street === 'island'
        ? 1.35
        : street === 'gastown' || street === 'village'
          ? 2
          : 2.8;
    const offset = trip === 'walk' ? side : lane;
    const starts =
      trip === 'walk'
        ? [offset, offset - Math.sign(offset) * 1.25, -offset]
        : [offset, offset * 0.62];
    for (const along of [0, -3, 4, -6, 9, 14]) {
      for (const normal of starts) {
        const x = cx + dx * along - dz * normal,
          z = cz + dz * along + dx * normal;
        // Leave space in front for the first steps or a car pulling away.
        if (
          ![-1, 0, 1.5, 3, 5].every((t) =>
            nav.clearGround(x + t * dx, z + t * dz, trip),
          ) ||
          city.christmas?.blocked(x, z, trip === 'walk' ? 0.45 : 1.4)
        )
          continue;
        city.completeLocalMapTransition();
        const y = nav.groundHeight(x, z) + 0.02;
        if (
          !nav.startAt(trip, {
            name,
            x,
            z,
            y,
            yaw: Math.atan2(dx, dz),
            surface: 'ground',
            snappedDistance: 0,
          })
        )
          return;
        city.applySettings({ ...city.settings, mode: trip, autoRotate: false });
        nav.pitch =
          trip === 'walk'
            ? -0.12
            : nav.cameraView.perspective === 'first'
              ? -0.025
              : -0.157;
        nav.snapCamera = true;
        nav.update(0);
        return view;
      }
    }
    return;
  }
  if (site === 'walkGallery') {
    const nav = city.navigation;
    // Approach from Georgia, looking past the café tables towards the star.
    for (const [px, pz] of [
      [-10.7, 23.7],
      [9.2, 21.8],
      [0, 20],
    ]) {
      const [x, z] = plazaWorld(px, pz);
      if (
        ![
          [0, 0],
          [0.4, 0],
          [-0.4, 0],
          [0, 0.4],
          [0, -0.4],
        ].every(([dx, dz]) => nav.clearGround(x + dx, z + dz, 'walk'))
      )
        continue;
      city.completeLocalMapTransition();
      city.applySettings({ ...city.settings, mode: 'walk', autoRotate: false });
      if (
        !nav.startAt('walk', {
          x,
          z,
          y: nav.groundHeight(x, z) + 1.25,
          yaw: Math.atan2(gallerySite.x - x, gallerySite.z - z),
          surface: 'ground',
          name: 'Vancouver Art Gallery',
          snappedDistance: 0,
        })
      )
        return;
      nav.pitch = nav.cameraView.perspective === 'first' ? -0.314 : -0.19;
      nav.snapCamera = true;
      nav.update(0);
      return 'downtown';
    }
    return;
  }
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
    base *
    Math.max(
      1,
      (site === 'stag' ? 0.56 : site === 'market' ? 0.72 : 0.47) /
        city.camera.aspect,
    );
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
  if (site === 'gallery') city.controls.maxPolarAngle = Math.PI * 0.56;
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
