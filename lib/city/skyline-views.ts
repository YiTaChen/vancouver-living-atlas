import type { CityEngine } from './engine';

// A starting pose only. Keep the game's lens, movement limits, automatic
// graphics budget and ordinary orbit controls, even on a portrait screen.
const views = [
  ['dusk', 19.93, [1260, 170, 312], [822, 106, -47]],
  ['lookout', 17.72, [1166, 171, 236], [1142, 158, 149]],
  ['north', 16.35, [459, 202, 642], [510, 120, 20]],
  ['harbour', 19.55, [106, 51, -925], [290, 68, -49]],
  ['night', 21.35, [506, 134, -578], [577, 88, 42]],
] as const;

export function openSkyline(city: CityEngine, key: string | null) {
  const view = key && views.find(([slug]) => slug === key);
  if (!view) return false;
  const [slug, hour, eye, target] = view;
  city.camera.position.fromArray(eye);
  city.controls.target.fromArray(target);
  // In the wide film frame the Lookout sits in the right third. Re-centre
  // towards its crown before a narrow screen can crop it completely.
  if (slug === 'dusk' && city.camera.aspect < 1.3)
    city.controls.target.set(1140, 149, 140);
  city.controls.update();
  city.setAtmosphere('clear');
  city.setClock({ hour, running: false });
  city.applySettings({ ...city.settings, labels: false });
  return true;
}
