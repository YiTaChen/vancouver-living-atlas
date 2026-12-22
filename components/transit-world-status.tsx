'use client';
import { useState } from 'react';
import { BusFront, TrainFront } from 'lucide-react';
import { PanelToggle, panelText } from './panel-toggle';
import type { Locale } from '@/lib/i18n';
import type { SkyTrainTravelSnapshot } from '@/lib/city/skytrain-travel-types';
import type { BusVisitSnapshot } from '@/lib/city/bus-visit';
import { SKYTRAIN_STATIONS } from '@/lib/city/skytrain-network';
import messages from '@/lib/i18n/skytrain-travel.json';
import interactions from '@/lib/i18n/interactions.json';
import './transit-world-status.css';

/** Context only: walking and F/tap are the same world interactions on both
 * devices. This HUD cannot summon a vehicle, change a floor or teleport. */
export function TransitWorldStatus({
  locale,
  train,
  bus,
  visible,
  touch,
  onRetry,
}: {
  locale: Locale;
  train: SkyTrainTravelSnapshot;
  bus: BusVisitSnapshot | null;
  visible: boolean;
  touch: boolean;
  onRetry: () => void;
}) {
  const [expanded, setExpanded] = useState(true);
  const trainActive = train.phase === 'station' || train.phase === 'riding',
    aboard = train.phase === 'riding' || Boolean(bus?.aboard),
    active = trainActive || Boolean(bus?.aboard),
    seated = trainActive ? train.seated : bus?.seated;
  if (!visible) return null;
  const t = messages[locale];
  if (!active && train.error === 'service-unavailable')
    return (
      <section
        className="transit-world-status glass ui-chrome collapsible-panel"
        data-panel-collapsed={!expanded}
        aria-label={t.title}
      >
        <PanelToggle
          dockId="transit"
          icon={<TrainFront size={18} />}
          locale={locale}
          title={t.title}
          expanded={expanded}
          onToggle={() => setExpanded((value) => !value)}
        />
        <strong>
          <TrainFront size={18} /> {t.title}
        </strong>
        <output>{train.busy ? t.loading : t.error}</output>
        <button
          type="button"
          className="transit-world-retry"
          disabled={train.busy}
          onClick={onRetry}
        >
          {t.retry}
        </button>
      </section>
    );
  if (!active) return null;
  const name = trainActive
    ? SKYTRAIN_STATIONS.find((s) => s.id === train.stationId)?.name
    : bus?.serviceHeadsign;
  const currentStop =
    train.phase === 'riding'
      ? (SKYTRAIN_STATIONS.find((s) => s.id === train.atStop)?.name ??
        train.atStopName)
      : undefined;
  // A nearby open door can be behind the passenger. Retain its bearing
  // until the player has turned far enough to see the actual Board button.
  const terminalArrival = Boolean(
    train.atStop && train.atStop === train.nextStationId,
  );
  const boardingDeparture = train.canBoard && !terminalArrival;
  const openTrainNext = boardingDeparture
    ? train.nextStopName?.split(' @ ')[0].replace(/ Station$/, '')
    : undefined;
  const sides =
    train.phase === 'station' && train.level === 'platform'
      ? train.platformSides?.filter(
          (side) => !openTrainNext || side.next === openTrainNext,
        )
      : undefined;
  return (
    <>
      <section
        className="transit-world-status glass ui-chrome collapsible-panel"
        data-panel-collapsed={!expanded}
        aria-label={trainActive ? t.title : 'Bus'}
        aria-live="polite"
      >
        <PanelToggle
          dockId="transit"
          icon={trainActive ? <TrainFront size={18} /> : <BusFront size={18} />}
          locale={locale}
          title={trainActive ? t.title : panelText(locale, 'status')}
          expanded={expanded}
          onToggle={() => setExpanded((value) => !value)}
        />
        <strong>
          {trainActive ? <TrainFront size={18} /> : <BusFront size={18} />}{' '}
          {currentStop
            ? t.currentStop + ' · ' + currentStop
            : train.headsign && aboard
              ? train.headsign
              : name || t.title}
        </strong>
        {trainActive &&
          !currentStop &&
          !terminalArrival &&
          train.nextStopName &&
          !sides?.length && (
            <span>
              {t.nextStop}: {train.nextStopName.replace(' @ ', ' · ')}
            </span>
          )}
        {sides?.length ? (
          <div className="transit-platform-guide">
            <small>
              {boardingDeparture && train.doorsOpen
                ? t.doorsOpen
                : t.waitingMark}
            </small>
            {sides.map((side) => (
              <div
                className="transit-platform-side"
                key={side.number || side.terminus}
              >
                <span className="transit-platform-bearing">{side.arrow}</span>
                <span>
                  <b>
                    {side.number
                      ? t.platformLevel + ' ' + side.number + ' · '
                      : ''}
                    {side.terminus}
                  </b>
                  <span>
                    {t.nextStop}: {side.next}
                  </span>
                </span>
                <span className="transit-platform-distance">
                  {side.ready
                    ? side.arrow === '↑'
                      ? boardingDeparture
                        ? t.board
                        : t.waitHere
                      : t.faceDoor
                    : side.distance + ' m'}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <span>
            {aboard && !currentStop
              ? `${Math.round((trainActive ? train.speedMps : (bus?.speedMps ?? 0)) * 3.6)} km/h · `
              : ''}
            {trainActive
              ? train.doorsOpen
                ? t.doorsOpen
                : train.phase === 'station'
                  ? train.level === 'platform'
                    ? t.platformLevel
                    : t.concourse
                  : t.riding
              : bus?.doorsOpen
                ? t.doorsOpen
                : t.riding}
          </span>
        )}
        {currentStop && train.doorsOpen && train.alightingArrow && (
          <small>
            {train.alightingArrow} {t.faceDoor} · {t.alight}
          </small>
        )}
        {!touch && !sides?.length && (
          <small>
            {seated
              ? interactions[locale].shortcut.replace(
                  '{action}',
                  interactions[locale].stand,
                )
              : t.desktopHint}
          </small>
        )}
      </section>
    </>
  );
}
