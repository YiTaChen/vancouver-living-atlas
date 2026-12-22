import { ArrowUpRight, X } from 'lucide-react';
import type { PlacementPreview } from '@/lib/city/placement';
import type { TravelMode } from '@/lib/city/placement-geometry';
import { streets } from '@/lib/city/startup-destinations';
import type { MessageKey } from '@/lib/i18n';

const hints = {
  walk: 'placementWalkHint',
  drive: 'placementDriveHint',
  boat: 'placementBoatHint',
} as const;

export function MobilePlacement({
  mode,
  preview,
  tr,
  onQuick,
  onCancel,
}: {
  mode: TravelMode;
  preview: PlacementPreview | null;
  tr: (key: MessageKey) => string;
  onQuick: (street: string) => void;
  onCancel: () => void;
}) {
  const place =
    mode === 'boat'
      ? tr('coalHarbour')
      : mode === 'drive'
        ? 'Robson'
        : 'Gastown';
  const result = preview?.result;
  return (
    <div className="mobile-placement glass ui-chrome">
      <output
        aria-live="polite"
        aria-atomic="true"
        className={result && !result.valid ? 'invalid' : ''}
      >
        {tr(
          !result
            ? hints[mode]
            : result.valid
              ? 'placementReady'
              : result.reason,
        )}
      </output>
      <button
        type="button"
        className="mobile-quick-placement"
        onClick={() => onQuick(streets[mode])}
      >
        {tr('placementQuick')} · {place}
        <ArrowUpRight size={16} aria-hidden="true" />
      </button>
      <button
        type="button"
        className="mobile-cancel-placement"
        aria-label={tr('cancelPlacement')}
        title={tr('cancelPlacement')}
        onClick={onCancel}
      >
        <X size={18} aria-hidden="true" />
      </button>
    </div>
  );
}
