/** Scene days come from CityClock.calendarDay. The time slider sets the hour
 * without rerolling today's weather. A manual choice lasts until Auto is selected. */
export const WEATHER_KINDS = [
  'clear',
  'overcast',
  'drizzle',
  'rain',
  'downpour',
  'fog',
  'snow',
] as const;
export type WeatherKind = (typeof WEATHER_KINDS)[number];
export type WeatherMode = WeatherKind | 'auto';
export const WEATHER_MODES = ['auto', ...WEATHER_KINDS] as const;

export function isWeatherMode(value: unknown): value is WeatherMode {
  return WEATHER_MODES.some((mode) => mode === value);
}

/** A session seed allows a reproducible forecast, even if a day is skipped.
 * Day 0 is the arrival snowstorm and day 1 always clears. */
export function dailyWeather(day: number, seed: number): WeatherKind {
  if (day < 1) return 'snow';
  if (day === 1) return 'clear';
  let x = Math.imul(Math.floor(day) ^ seed, 0x45d9f3b);
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  const n = ((x ^ (x >>> 16)) >>> 0) / 4294967296;
  if (n < 0.22) return 'clear';
  if (n < 0.32) return 'overcast';
  if (n < 0.49) return 'drizzle';
  if (n < 0.69) return 'rain';
  if (n < 0.79) return 'downpour';
  if (n < 0.91) return 'fog';
  return 'snow';
}

export function weatherAt(
  mode: WeatherMode,
  day: number,
  hour: number,
  seed: number,
): WeatherKind {
  if (mode !== 'auto') return mode;
  const forecast = dailyWeather(day, seed);
  // Automatic marine fog is a morning event. Manually selected fog stays put.
  if (forecast === 'fog')
    return hour < 4 ? 'overcast' : hour < 11 ? 'fog' : 'clear';
  // A late break in the rain gives the road time to dry before midnight.
  if ((forecast === 'drizzle' || forecast === 'downpour') && hour >= 21.5)
    return 'clear';
  return forecast;
}

export const RAIN: Readonly<Record<WeatherKind, number>> = {
  clear: 0,
  overcast: 0,
  fog: 0,
  snow: 0,
  drizzle: 0.24,
  rain: 0.65,
  downpour: 1,
};

const approach = (initial: number, goal: number, delta: number) =>
  initial < goal
    ? Math.min(goal, initial + delta)
    : Math.max(goal, initial - delta);

/** Short-lived effects use foreground seconds, independent of the day/night
 * multiplier. Weather can be previewed at a frozen time without jumping days. */
export class WeatherSurfaceState {
  wetness = 0;
  snow = 1;
  mountainSnow = 1;
  haze = 0.000056;
  update(kind: WeatherKind, elapsed: number) {
    const dt = Number.isFinite(elapsed)
      ? Math.max(0, Math.min(elapsed, 0.25))
      : 0;
    const rain = RAIN[kind];
    const snowing = kind === 'snow';
    const dryRate = kind === 'clear' ? 1 / 40 : 1 / 68;
    this.wetness = approach(
      this.wetness,
      rain === 0 ? 0 : rain < 0.3 ? 0.28 : rain < 1 ? 0.84 : 1,
      dt * (rain ? 0.14 + 0.32 * rain : dryRate),
    );
    this.snow = approach(
      this.snow,
      snowing ? 1 : 0,
      dt * (snowing ? 0.26 : rain ? 0.35 : 0.09),
    );
    this.mountainSnow = approach(
      this.mountainSnow,
      snowing ? 1 : 0,
      dt / (snowing ? 3 : 140),
    );
    const targetHaze =
      kind === 'fog'
        ? 0.00132
        : kind === 'downpour'
          ? 0.00078
          : kind === 'rain'
            ? 0.00028
            : kind === 'drizzle'
              ? 0.00012
              : snowing
                ? 0.000056
                : 0;
    this.haze = approach(this.haze, targetHaze, dt * 0.00052);
  }
}
