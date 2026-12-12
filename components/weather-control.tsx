'use client';

import { useSyncExternalStore } from 'react';
import type { Locale } from '@/lib/i18n';
import type { CityWeather } from '@/lib/city/weather';
import {
  WEATHER_MODES,
  isWeatherMode,
  type WeatherMode,
} from '@/lib/city/weather-policy';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

type Copy = readonly [
  title: string,
  auto: string,
  clear: string,
  overcast: string,
  drizzle: string,
  rain: string,
  downpour: string,
  fog: string,
  snow: string,
  note: string,
];
const strings: Record<Locale, Copy> = {
  en: [
    'Weather',
    'Auto',
    'Clear',
    'Overcast',
    'Drizzle',
    'Steady rain',
    'Heavy rain',
    'Sea fog',
    'Snow',
    'Auto starts with snow, then a clear day. Weather varies daily after that.',
  ],
  'zh-Hant': [
    '天氣',
    '自動',
    '晴天',
    '陰天',
    '毛毛雨',
    '持續降雨',
    '大雨',
    '海霧',
    '降雪',
    '自動模式首日下雪，隔天放晴，第三天起每天隨機變化。',
  ],
  'zh-Hans': [
    '天气',
    '自动',
    '晴天',
    '阴天',
    '毛毛雨',
    '持续降雨',
    '大雨',
    '海雾',
    '降雪',
    '自动模式首日下雪，次日放晴，第三天起每天随机变化。',
  ],
  fr: [
    'Météo',
    'Auto',
    'Ciel dégagé',
    'Couvert',
    'Bruine',
    'Pluie continue',
    'Forte pluie',
    'Brume de mer',
    'Neige',
    'En mode auto, il neige le premier jour. Le deuxième est ensoleillé. La météo varie ensuite chaque jour.',
  ],
  es: [
    'Tiempo',
    'Auto',
    'Despejado',
    'Nublado',
    'Llovizna',
    'Lluvia continua',
    'Lluvia fuerte',
    'Niebla marina',
    'Nieve',
    'En automático, primero nieva y al día siguiente hace sol. Después el tiempo varía cada día.',
  ],
  de: [
    'Wetter',
    'Auto',
    'Klar',
    'Bedeckt',
    'Nieselregen',
    'Dauerregen',
    'Starkregen',
    'Seenebel',
    'Schnee',
    'Automatisch schneit es am ersten Tag, am zweiten ist es klar. Danach wechselt das Wetter täglich.',
  ],
  ja: [
    '天気',
    '自動',
    '晴れ',
    '曇り',
    '霧雨',
    '雨',
    '大雨',
    '海霧',
    '雪',
    '自動では初日は雪、翌日は晴れ。3日目から毎日ランダムに変化します。',
  ],
  ko: [
    '날씨',
    '자동',
    '맑음',
    '흐림',
    '이슬비',
    '비',
    '폭우',
    '바다 안개',
    '눈',
    '자동 모드에서는 첫날 눈이 오고 다음 날은 맑습니다. 이후 매일 날씨가 무작위로 바뀝니다.',
  ],
  uk: [
    'Погода',
    'Авто',
    'Ясно',
    'Хмарно',
    'Мряка',
    'Тривалий дощ',
    'Злива',
    'Морський туман',
    'Сніг',
    'У режимі авто першого дня сніжить, другого ясно. Потім погода змінюється щодня.',
  ],
  ru: [
    'Погода',
    'Авто',
    'Ясно',
    'Пасмурно',
    'Морось',
    'Затяжной дождь',
    'Ливень',
    'Морской туман',
    'Снег',
    'В авторежиме в первый день идёт снег, во второй ясно. Затем погода меняется каждый день.',
  ],
};

const empty = () => () => {};
const initial = () => 'auto/snow';
export function WeatherControl({
  weather,
  locale,
}: {
  weather?: CityWeather | null;
  locale: Locale;
}) {
  const text = strings[locale] ?? strings.en;
  const label = (value: WeatherMode) => text[1 + WEATHER_MODES.indexOf(value)];
  useSyncExternalStore(
    weather?.subscribe ?? empty,
    weather?.snapshot ?? initial,
    initial,
  );
  const mode = weather?.mode ?? 'auto';
  return (
    <>
      <label className="clock-field-label" htmlFor="atmosphere-mode">
        {text[0]}
      </label>
      <Select
        value={mode}
        disabled={!weather}
        onValueChange={(value) => {
          if (isWeatherMode(value)) weather?.setMode(value);
        }}
      >
        <SelectTrigger id="atmosphere-mode" aria-label={text[0]}>
          <SelectValue>
            {mode === 'auto'
              ? label('auto') + ' · ' + label(weather?.kind ?? 'snow')
              : label(mode)}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          {WEATHER_MODES.map((value) => (
            <SelectItem key={value} value={value}>
              {label(value)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <p className="settings-note">{text[9]}</p>
    </>
  );
}
