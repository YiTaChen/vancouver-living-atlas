'use client';
import { useId } from 'react';
import {
  ArrowUpRight,
  Footprints,
  Snowflake,
  Store,
  TreePine,
} from 'lucide-react';
import {
  saveSeasonSettings,
  type SeasonSettings,
} from '@/lib/city/season-settings';
import type { ChristmasView } from '@/lib/city/season-views';
import type { MessageKey } from '@/lib/i18n';
import { Slider } from './ui/slider';
import { Switch } from './ui/switch';
import './season-controls.css';

export function SeasonControls({
  value,
  onChange,
  onVisit,
  tr,
}: {
  value: SeasonSettings;
  onChange: (next: SeasonSettings) => void;
  onVisit?: (view: ChristmasView) => void;
  tr: (key: MessageKey) => string;
}) {
  const id = useId();
  const change = (patch: Partial<SeasonSettings>, commit = true) => {
    const next = { ...value, ...patch };
    onChange(next);
    if (commit) saveSeasonSettings(next);
  };

  return (
    <div className="season-controls">
      <label className="layer-row">
        <Snowflake aria-hidden size={16} />
        <span id={`${id}-snowLayer`}>{tr('snowLayer')}</span>
        <Switch
          aria-labelledby={`${id}-snowLayer`}
          checked={value.snow}
          onCheckedChange={(snow) => change({ snow })}
        />
      </label>
      {value.snow &&
        (['snowfall', 'accumulation'] as const).map((key) => (
          <div className="season-amount" key={key}>
            <span id={`${id}-${key}`}>{tr(key)}</span>
            <span>{value[key]}%</span>
            <Slider
              aria-labelledby={`${id}-${key}`}
              min={0}
              max={100}
              step={1}
              value={[value[key]]}
              onValueChange={(v) =>
                change({ [key]: Array.isArray(v) ? v[0] : v }, false)
              }
              onValueCommitted={(v) =>
                saveSeasonSettings({
                  ...value,
                  [key]: Array.isArray(v) ? v[0] : v,
                })
              }
            />
          </div>
        ))}
      <label className="layer-row">
        <TreePine aria-hidden size={16} />
        <span id={`${id}-christmasLayer`}>{tr('christmasLayer')}</span>
        <Switch
          aria-labelledby={`${id}-christmasLayer`}
          checked={value.christmas}
          onCheckedChange={(christmas) => change({ christmas })}
        />
      </label>
      {value.christmas && onVisit && (
        <div className="season-views">
          <button type="button" onClick={() => onVisit('gallery')}>
            {tr('visitGalleryTree')} <ArrowUpRight aria-hidden size={14} />
          </button>
          <button type="button" onClick={() => onVisit('stag')}>
            {tr('visitHarbourStag')} <ArrowUpRight aria-hidden size={14} />
          </button>
          <button type="button" onClick={() => onVisit('walkGallery')}>
            {tr('walkGallery')} <Footprints aria-hidden size={14} />
          </button>
          <button type="button" onClick={() => onVisit('market')}>
            {tr('visitHarbourMarket')} <Store aria-hidden size={14} />
          </button>
        </div>
      )}
    </div>
  );
}
