export interface SeasonSettings {
  snow: boolean;
  christmas: boolean;
  /** Falling flakes and settled snow are independent percentages. */
  snowfall: number;
  accumulation: number;
}

export const DEFAULT_SEASON: SeasonSettings = {
  snow: true,
  christmas: true,
  snowfall: 60,
  accumulation: 78,
};

const STORAGE_KEY = 'vancouver-atlas-season';

// Shared links override only the named preferences for this visit.
export function readSeasonSettings(): SeasonSettings {
  const settings = { ...DEFAULT_SEASON };
  if (typeof window === 'undefined') return settings;
  const apply = (params: URLSearchParams) => {
    for (const key of ['snow', 'christmas'] as const) {
      const flag = params.get(key);
      if (flag === '1' || flag === '0') settings[key] = flag === '1';
    }
    for (const key of ['snowfall', 'accumulation'] as const) {
      const value = params.get(key);
      if (value && /^\d{1,3}$/.test(value) && Number(value) <= 100)
        settings[key] = Number(value);
    }
  };
  try {
    apply(new URLSearchParams(window.localStorage.getItem(STORAGE_KEY) ?? ''));
  } catch {
    // Storage may be disabled, but shared links should still work.
  }
  apply(new URLSearchParams(window.location?.search));
  return settings;
}

export function saveSeasonSettings(settings: SeasonSettings) {
  if (typeof window === 'undefined') return;
  const params = new URLSearchParams({
    snow: settings.snow ? '1' : '0',
    christmas: settings.christmas ? '1' : '0',
    snowfall: String(settings.snowfall),
    accumulation: String(settings.accumulation),
  });
  try {
    window.localStorage.setItem(STORAGE_KEY, params.toString());
  } catch {
    // The URL can still preserve the current selection on reload.
  }
  try {
    const url = new URL(window.location.href);
    params.forEach((value, key) => url.searchParams.set(key, value));
    window.history.replaceState(window.history.state, '', url);
  } catch {
    // Embedded viewers may restrict history updates.
  }
}
