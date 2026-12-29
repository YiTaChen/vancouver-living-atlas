import type { CityEngine } from './engine';
import type { AutoQualityMode } from './auto-quality';

export interface AutoScene {
  key: string;
  interacting: boolean;
}

// Budget by the destination, never by intermediate positions on a camera flight.
// Use coarse local cells, not a trail of camera coordinates or directions.
function sceneKey(city: CityEngine, mode: AutoQualityMode) {
  const camera = city.transition?.to ?? city.camera.position;
  const focus = city.transition?.toTarget ?? city.controls.target;
  const radius = mode === 'orbit' ? camera.distanceTo(focus) : 0;
  const at = mode === 'orbit' ? focus : camera;
  const { season, settings, container } = city;
  const { clientWidth: w, clientHeight: h } = container;
  const weather = +!!season?.snow + 2 * +!!season?.christmas;
  const layers =
    +settings.buildings + 2 * +settings.trees + 4 * +settings.traffic;
  const night = (city.uniforms?.night?.value ?? 0) >= 0.5;
  const display = [
    city.compatibleGraphics ? 'mobile' : 'hdr',
    Math.ceil(w / 240),
    Math.ceil(h / 180),
    Math.min(2, Math.ceil(window.devicePixelRatio || 1)),
  ].join('.');
  let subject: string = mode;
  if (city.rocket?.active) subject = 'rocket';
  else if (city.tesla?.active) subject = 'tesla';
  else if (city.busVisit?.aboard) subject = 'bus';
  else if (city.skyTrainTravel?.active)
    subject = city.skyTrainTravel.aboard ? 'train' : 'station';
  else if (mode === 'walk') {
    const floor = city.interiors?.height(at.x, at.z);
    if (floor !== undefined && at.y < floor + 18) subject = 'interior';
  }
  const region =
    radius >= 4500 || mode === 'flight'
      ? 'wide'
      : radius >= 1800
        ? 'district'
        : radius >= 240
          ? 'local'
          : 'street';
  const size = region === 'street' ? 240 : 800;
  const cell =
    region === 'wide'
      ? ''
      : [Math.round(at.x / size), Math.round(at.z / size)].join(',');
  return [display, weather, layers, +night, mode, subject, region, cell].join(
    ':',
  );
}

export class AutoSceneTracker {
  private key = '';
  private mode?: AutoQualityMode;
  private candidate = '';
  private since = 0;
  private checkAt = 0;
  private holdUntil = 0;
  private eye?: CityEngine['camera']['position'];
  private orientation?: CityEngine['camera']['quaternion'];
  private focus?: CityEngine['camera']['position'];

  // A preset can interrupt the tail of a drag or wheel gesture.
  cut() {
    this.mode = undefined;
    this.holdUntil = 0;
  }

  // Wheel start/end can both fire between two animation frames.
  gesture(now: number) {
    this.holdUntil = now + 650;
  }

  sample(city: CityEngine, mode: AutoQualityMode, now: number): AutoScene {
    const { camera, controls, transition } = city;
    const orbit = mode === 'orbit';
    const delta = this.eye?.distanceToSquared(camera.position) ?? 0;
    const turned =
      this.orientation &&
      1 - Math.abs(this.orientation.dot(camera.quaternion)) > 1e-8;
    const targetJump =
      (this.focus?.distanceToSquared(controls.target) ?? 0) > 80 ** 2;
    const held = orbit && ((controls as { state?: number }).state ?? -1) >= 0;
    const jump =
      this.mode !== mode ||
      !!transition ||
      (!held &&
        now >= this.holdUntil &&
        (orbit ? targetJump : delta > 90 ** 2));
    if (jump) this.holdUntil = 0;
    else if (held || turned || (orbit && delta > 0.0025)) this.gesture(now);
    (this.eye ??= camera.position.clone()).copy(camera.position);
    (this.orientation ??= camera.quaternion.clone()).copy(camera.quaternion);
    (this.focus ??= controls.target.clone()).copy(controls.target);
    this.mode = mode;

    const interacting = !!transition || now < this.holdUntil;
    // Walking may cross many cells. Avoid layout reads and interior floor
    // queries every frame, especially while panning across the map.
    if (!jump && (interacting || now < this.checkAt)) {
      if (interacting) this.since = now;
      return { key: this.key, interacting };
    }
    this.checkAt = now + 200;
    const next = sceneKey(city, mode);
    if (this.candidate !== next || interacting) {
      this.candidate = next;
      this.since = now;
    }
    // A real cut takes effect before the first draw. Crossing a cell boundary
    // while panning/turning must not repeatedly swap profiles.
    if (!this.key || jump || (!interacting && now - this.since >= 850))
      this.key = next;
    return { key: this.key, interacting };
  }
}
