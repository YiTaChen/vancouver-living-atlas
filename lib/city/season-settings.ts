import type { ChristmasView } from './season-views';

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

function seasonParams(settings: SeasonSettings) {
  return new URLSearchParams({
    snow: settings.snow ? '1' : '0',
    christmas: settings.christmas ? '1' : '0',
    snowfall: String(settings.snowfall),
    accumulation: String(settings.accumulation),
  });
}

export function saveSeasonSettings(settings: SeasonSettings) {
  if (typeof window === 'undefined') return;
  const params = seasonParams(settings);
  try {
    window.localStorage.setItem(STORAGE_KEY, params.toString());
  } catch {
    // The URL can still preserve the current selection on reload.
  }
  updateLink(params);
}

// Only a successful destination change should replace another preset. Keep
// the live weather in the link without saving a shared preset as a preference.
export function shareChristmasView(
  settings: SeasonSettings,
  site: ChristmasView,
  hour: number,
) {
  updateLink(seasonParams(settings), site, hour);
}

function updateLink(params: URLSearchParams, site?: ChristmasView, hour = 22) {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    if (site) {
      for (const name of ['santa', 'plaza', 'street', 'trip'])
        url.searchParams.delete(name);
      if (typeof site === 'object') {
        params.set('street', site.street);
        params.set('trip', site.trip);
      } else if (site === 'santa') params.set('santa', '1');
      else {
        const gallery = hour >= 7 && hour < 17 ? 'day' : 'night';
        params.set(
          'plaza',
          site === 'gallery' ? gallery : site === 'walkGallery' ? 'walk' : site,
        );
      }
    }
    params.forEach((value, key) => url.searchParams.set(key, value));
    window.history.replaceState(window.history.state, '', url);
  } catch {
    // Embedded viewers may restrict history updates.
  }
}
