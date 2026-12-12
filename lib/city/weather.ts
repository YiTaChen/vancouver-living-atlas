import * as THREE from 'three';
import type { CityEngine } from './engine';
import type { AtmosphereMode } from './atmosphere';
import { CIVIC_LANDMARK_SITES } from './civic-landmark-sites';
import { libraryFloorY } from './assets/library-interior-layout';
import { LocalPrecipitation } from './weather-precipitation';
import { WeatherSurfaces } from './weather-surfaces';
import { RainGlass } from './weather-windshield';
import {
  RAIN,
  WeatherSurfaceState,
  weatherAt,
  isWeatherMode,
  type WeatherMode,
  type WeatherKind,
} from './weather-policy';

const libraryRoof =
  CIVIC_LANDMARK_SITES['central-library'].placement.baseY + libraryFloorY(9);

/** All state belongs to one city session. Neither the forecast nor the moving
 * effects advance the game clock, change grip or alter collision meshes. */
export class CityWeather {
  private selected: WeatherMode = 'auto';
  private active: WeatherKind = 'snow';
  private readonly state = new WeatherSurfaceState();
  private readonly surfaces: WeatherSurfaces;
  private readonly precipitation: LocalPrecipitation;
  private readonly glass = new RainGlass();
  private readonly listeners = new Set<() => void>();
  private previous: number | null = null;
  private seconds = 0;
  private lastFog = NaN;
  private baseFog = 0;
  private disposed = false;

  constructor(
    private readonly city: CityEngine,
    private readonly seed = Math.floor(Math.random() * 4294967296),
  ) {
    this.surfaces = new WeatherSurfaces(city);
    this.precipitation = new LocalPrecipitation(city.scene);
    this.sync(true);
    this.update(0);
  }
  get kind() {
    return this.active;
  }
  get mode() {
    return this.selected;
  }
  get rainIntensity() {
    return RAIN[this.active];
  }
  get wetness() {
    return this.state.wetness;
  }
  get snowCover() {
    return this.state.snow;
  }

  readonly snapshot = () => this.selected + '/' + this.active;
  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  private publish() {
    for (const listener of this.listeners) listener();
  }
  setMode(mode: WeatherMode) {
    if (this.disposed || !isWeatherMode(mode) || mode === this.selected) return;
    this.selected = mode;
    this.sync(true);
  }

  /** Existing fixed-palette captures require an immediately dry city. The
   * interactive selector instead keeps thawing and drying continuous. */
  setFixedAtmosphere(mode: AtmosphereMode) {
    if (this.disposed) return;
    this.selected = this.active = mode;
    this.state.wetness =
      this.state.snow =
      this.state.mountainSnow =
      this.state.haze =
        0;
    this.surfaces.update(this.state);
    this.precipitation.mesh.visible = false;
    this.glass.update(null, 0, 0, 0, 0);
    this.restoreFog();
    this.publish();
  }

  private sync(force = false) {
    const clock = this.city.clock;
    const next = weatherAt(
      this.selected,
      clock.calendarDay,
      clock.hour,
      this.seed,
    );
    if (!force && next === this.active) return;
    this.active = next;
    this.city.setAtmosphere(
      next === 'clear' ? 'clear' : 'overcast',
      true,
      next,
    );
    this.publish();
  }
  private sheltered() {
    const e = this.city,
      p = e.camera.position;
    if (
      e.skyTrainTravel?.underground ||
      e.skyTrainTravel?.aboard ||
      e.busVisit?.aboard
    )
      return true;
    if (e.settings.mode !== 'walk') return false;
    const nav = e.navigation;
    if (
      nav?.surfaceId === 'central-library-public-floor' &&
      nav.position.y < libraryRoof - 0.2
    )
      return true;
    const eye = nav?.position ?? p;
    const floor = e.interiors?.height(eye.x, eye.z);
    return floor !== undefined && eye.y >= floor - 0.15 && eye.y < floor + 5;
  }
  private restoreFog() {
    const fog = this.city.scene.fog;
    if (fog instanceof THREE.FogExp2 && fog.density === this.lastFog)
      fog.density = this.baseFog;
    this.lastFog = NaN;
  }
  update(now: number) {
    if (this.disposed || !Number.isFinite(now)) return;
    this.sync();
    const elapsed = this.previous === null ? 0 : (now - this.previous) / 1000;
    const dt = elapsed > 0 && elapsed < 1 ? Math.min(0.25, elapsed) : 0;
    this.previous = now;
    this.seconds += dt;
    const e = this.city,
      p = e.camera.position,
      fog = e.scene.fog;
    const night = e.uniforms.night.value,
      rain = this.rainIntensity;
    this.state.update(this.active, dt);
    if (fog instanceof THREE.FogExp2) {
      // The 10 Hz solar lighting tick owns the base. Never accumulate fog on
      // top of our previous contribution when the time slider is paused.
      if (fog.density !== this.lastFog) this.baseFog = fog.density;
      const mountainView = 1 - THREE.MathUtils.smoothstep(p.y, 100, 1050);
      const height =
        this.active === 'fog'
          ? 0.11 + 0.89 * mountainView
          : 0.08 + 0.92 * mountainView;
      const overhead = Math.min(1, 5000 / Math.max(1, p.y));
      // The marine layer stays near the water. A constant street density
      // would obscure the entire peninsula in the arrival view from 6 km.
      const aerial = THREE.MathUtils.smoothstep(p.y, 550, 4800);
      const thinAir = Math.min(this.baseFog, 0.000048);
      this.lastFog = fog.density =
        THREE.MathUtils.lerp(this.baseFog, thinAir, aerial) +
        this.state.haze * height * overhead;
    }
    this.surfaces.update(this.state);
    this.precipitation.update(
      this.seconds,
      rain,
      this.active === 'snow',
      night,
      e.camera,
      e.renderer.domElement.height,
      (e.settings.mode !== 'orbit' && p.y > 1600) || this.sheltered(),
      e.compatibleGraphics || e.settings.quality === 'balanced',
      !!e.navigation?.cockpits.drive.visible,
    );
    this.glass.update(e.navigation, this.seconds, dt, rain, night);
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.restoreFog();
    this.glass.dispose();
    this.precipitation.dispose();
    this.surfaces.dispose();
    this.listeners.clear();
  }
}
