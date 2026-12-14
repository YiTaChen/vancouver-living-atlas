'use client';
// Alternate layout only. Keep it out of the standard Atlas entry bundle.
// Mount instead of the standard controls in a future compact surface.
import {
  ArrowUpRight,
  Car,
  Helicopter,
  PersonStanding,
  Plane,
  Rocket,
  Ship,
  X,
} from 'lucide-react';
import { flightText } from './flight-controls';
import { rocketText } from './rocket-controls';
import { FlyingCarIcon, teslaText } from './tesla-controls';
import type { Departure, TripPhase } from '@/lib/city/startup-destinations';
import { VIEWS } from '@/lib/city/types';
import { translate, viewText, type Locale, type MessageKey } from '@/lib/i18n';
import './compact-overview.css';

interface CompactOverviewProps {
  locale: Locale;
  view: string;
  queuedTool: 'tesla' | 'rocket' | null;
  openingTrip: Departure | null;
  openingPhase: TripPhase;
  loadProgress: number;
  onView(id: string): void;
  queueTool(kind: 'tesla' | 'rocket'): void;
  chooseOpening(mode: Departure | null, event?: PointerEvent): void;
  shortcut(mode: Departure): void;
  onControl(key: string, down: boolean): void;
}
export function CompactOverview({
  locale,
  view,
  queuedTool,
  openingTrip,
  openingPhase,
  loadProgress,
  onView,
  queueTool,
  chooseOpening,
  shortcut,
  onControl,
}: CompactOverviewProps) {
  const tr = (key: MessageKey) => translate(locale, key);
  return (
    <div className="compact-overview overview-controls glass">
      <div className="opening-tools">
        <select
          aria-label={tr('exploreTitle')}
          value={openingTrip || queuedTool ? '' : view}
          onChange={(event) => onView(event.target.value)}
        >
          {(openingTrip || queuedTool) && (
            <option disabled value="">
              {tr('exploreTitle')}
            </option>
          )}
          {VIEWS.map((v) => (
            <option key={v.id} value={v.id}>
              {viewText(locale, v.id, 'name')}
            </option>
          ))}
        </select>
        <button
          type="button"
          data-early-tool="tesla"
          aria-pressed={queuedTool === 'tesla'}
          onClick={() => queueTool('tesla')}
        >
          <FlyingCarIcon size={16} />
          Tesla
        </button>
        <button
          type="button"
          data-early-tool="rocket"
          aria-pressed={queuedTool === 'rocket'}
          onClick={() => queueTool('rocket')}
        >
          <Rocket size={16} />
          {rocketText(locale, 'rocket')}
        </button>
        {(openingTrip || queuedTool) && (
          <button
            type="button"
            aria-label={tr('cancelPlacement')}
            data-trip-cancel
            onClick={() => chooseOpening(null)}
          >
            <X size={16} />
          </button>
        )}
      </div>
      <output>
        {queuedTool
          ? queuedTool === 'tesla'
            ? teslaText(locale, 'preparing')
            : rocketText(locale, 'loading')
          : !openingTrip
            ? tr('overviewLoading')
            : openingPhase === 'pending'
              ? tr('preparingTrip')
              : openingPhase === 'valid'
                ? tr('placementReady')
                : openingPhase === 'invalid'
                  ? tr(
                      openingTrip === 'drive'
                        ? 'placementRoadRequired'
                        : openingTrip === 'boat' || openingTrip === 'seaplane'
                          ? 'placementWaterRequired'
                          : 'placementInvalid',
                    )
                  : openingPhase === 'moving'
                    ? tr(
                        openingTrip === 'seaplane' ||
                          openingTrip === 'helicopter'
                          ? 'placementStarted'
                          : openingTrip,
                      )
                    : tr('placementMoveHint')}
      </output>
      <fieldset className="opening-trips" aria-label={tr('placementQuick')}>
        {(
          [
            ['walk', PersonStanding, tr('walk'), 'Gastown'],
            ['drive', Car, tr('drive'), 'Robson'],
            ['boat', Ship, tr('boat'), tr('coalHarbour')],
            [
              'seaplane',
              Plane,
              flightText(locale, 'seaplane'),
              flightText(locale, 'quickPlane'),
            ],
            [
              'helicopter',
              Helicopter,
              flightText(locale, 'helicopter'),
              flightText(locale, 'quickHeli'),
            ],
          ] as const
        ).map(([id, Icon, label, place]) => (
          <div key={id} className="opening-mode">
            <button
              type="button"
              aria-label={label}
              title={tr('placementMoveHint')}
              data-start={id}
              aria-pressed={openingTrip === id}
              onPointerDown={(event) => {
                if (event.button === 0 && event.isPrimary) {
                  if (event.pointerType !== 'mouse')
                    event.currentTarget.setPointerCapture(event.pointerId);
                  chooseOpening(id, event.nativeEvent);
                }
              }}
              onClick={(event) => {
                if (event.detail === 0) chooseOpening(id);
              }}
            >
              <Icon size={16} />
              <span>{label}</span>
            </button>
            <button
              type="button"
              data-quick={id}
              data-suggested={openingTrip === id ? id : undefined}
              aria-label={tr('placementQuick') + ' · ' + label + ' · ' + place}
              title={tr('placementQuick') + ' · ' + place}
              onClick={() => shortcut(id)}
            >
              <span>{place}</span>
              <ArrowUpRight size={13} />
            </button>
          </div>
        ))}
      </fieldset>
      {openingTrip && openingPhase === 'moving' && (
        <div className="compact-choice">
          {(openingTrip === 'seaplane' || openingTrip === 'helicopter'
            ? ['R', 'F', 'A', 'D']
            : ['W', 'S', 'A', 'D']
          ).map((key) => (
            <button
              type="button"
              key={key}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                onControl(key.toLowerCase(), true);
              }}
              onLostPointerCapture={() => onControl(key.toLowerCase(), false)}
              onKeyDown={(e) => {
                if (e.key === ' ' || e.key === 'Enter')
                  onControl(key.toLowerCase(), true);
              }}
              onKeyUp={() => onControl(key.toLowerCase(), false)}
              onBlur={() => onControl(key.toLowerCase(), false)}
            >
              {key}
            </button>
          ))}
        </div>
      )}
      <progress
        max="100"
        value={loadProgress}
        aria-label={tr('loadingProgress')}
      />
    </div>
  );
}
