'use client';
import { useEffect, useRef, useState } from 'react';
import { Warehouse, X, Shield, HeartPulse, Car } from 'lucide-react';
import type { CityEngine } from '@/lib/city/engine';
import type { StreetPursuit } from '@/lib/city/street-pursuit';
import { winterText } from '@/lib/i18n/winter';
import { resolveLocale, translate } from '@/lib/i18n';
import { GaragePreview } from './garage-preview';
import './pursuit-hud.css';

type View = ReturnType<StreetPursuit['snapshot']>;
type PursuitProps = {
  city: CityEngine;
  locale: string;
  visible: boolean;
  onChoose: () => void;
};
export function PursuitHUD({ city, locale, visible, onChoose }: PursuitProps) {
  const [v, set] = useState<View | null>(null);
  const t = winterText(locale);
  useEffect(() => {
    if (!visible) return;
    let version = -1;
    let selected: string | null = null;
    const refresh = () => {
      if (document.hidden) return;
      const pursuit = city.pursuit;
      if (!pursuit) return;
      const current = city.navigation?.streetVehicle?.profile.id ?? null;
      if (
        !pursuit.active &&
        version === pursuit.hudVersion &&
        current === selected
      )
        return;
      version = pursuit.hudVersion;
      selected = current;
      set(pursuit.snapshot());
    };
    refresh();
    const timer = setInterval(refresh, 100);
    return () => clearInterval(timer);
  }, [city, visible]);
  if (!v || !visible) return null;
  return (
    <>
      {v.active ? (
        <section className="vla-chase glass" aria-label={t.pursuit}>
          <div className="vla-chase-title">
            <Shield size={15} />
            <strong>
              {'★'.repeat(v.stars)}
              {'☆'.repeat(3 - v.stars)}
            </strong>
            <span>
              {v.gap} {t.metre}
            </span>
          </div>
          <div>{v.separated ? t.hold : t.getClear}</div>
          {(
            [
              [t.heat, v.heat, '#ffba63'],
              [t.health, v.health, '#f88487'],
              [t.durability, v.durability, '#79decf'],
            ] as const
          ).map(([name, value, color], i) => (
            <div className="vla-meter" key={name}>
              {i === 0 ? (
                <Shield size={13} />
              ) : i === 1 ? (
                <HeartPulse size={13} />
              ) : (
                <Car size={13} />
              )}{' '}
              {name}
              <progress
                max={100}
                value={value}
                aria-label={name}
                style={{ color, accentColor: color }}
              />
              {value}
            </div>
          ))}
        </section>
      ) : (
        <Garage city={city} locale={locale} onChoose={onChoose} v={v} />
      )}
      {v.result && (
        <output className="vla-result glass">
          {v.result !== 'active' && t[v.result]}
          {!v.persistent && v.result === 'escaped' && ' · ' + t.session}
        </output>
      )}
    </>
  );
}

// Unmounting the garage when hidden or pursued also closes its modal and clears the selection.
function Garage({
  city,
  locale,
  onChoose,
  v,
}: Omit<PursuitProps, 'visible'> & { v: View }) {
  const [open, show] = useState(false),
    [index, pick] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const t = winterText(locale);
  useEffect(() => {
    const node = dialog.current;
    if (!open || !node) return;
    city.navigation?.blur();
    node.showModal();
    return () => {
      node.close();
      city.navigation?.blur();
    };
  }, [open, city]);
  const car = v.garage[index] ?? v.garage[0];
  if (!car) return null;
  return (
    <>
      <button
        type="button"
        className="vla-garage-button glass"
        onClick={() => {
          pick(
            Math.max(
              0,
              v.garage.findIndex((x) => x.id === v.selected),
            ),
          );
          show(true);
        }}
      >
        <Warehouse size={17} />
        {t.garage} · {v.garage.length}
      </button>
      {open && (
        <dialog
          ref={dialog}
          className="vla-garage"
          aria-labelledby="vla-collection"
          onKeyDown={(e) => e.stopPropagation()}
          onKeyUp={(e) => e.stopPropagation()}
          onCancel={() => show(false)}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <header>
            <div>
              <span>
                VANCOUVER · {v.garage.length} / {v.total}
              </span>
              <h2 id="vla-collection">{t.myGarage}</h2>
            </div>
            <button
              onClick={() => show(false)}
              aria-label={translate(resolveLocale(locale), 'close')}
            >
              <X />
            </button>
          </header>
          <div className="vla-garage-body">
            <div>
              <GaragePreview id={car.id} paint={car.paint} locale={locale} />
              <h3>{car.name}</h3>
              <p>
                {t.kinds[car.id]} · {Math.round(car.speed * 3.6)} {t.speedUnit}{' '}
                · {car.mass} {t.massUnit}
              </p>
              <button
                className="vla-drive"
                onClick={() => {
                  if (city.pursuit?.select(car.id)) {
                    show(false);
                    onChoose();
                  }
                }}
              >
                <Car size={18} />
                {city.settings.mode === 'orbit' ? t.choose : t.drive}
              </button>
              {!v.persistent && <p>{t.storage}</p>}
            </div>
            <div className="vla-shelf">
              {v.garage.map((c, i) => (
                <button
                  key={c.id}
                  aria-pressed={car.id === c.id}
                  onClick={() => pick(i)}
                >
                  <i
                    style={{
                      background: '#' + c.paint.toString(16).padStart(6, '0'),
                    }}
                  />
                  {c.name}
                  {c.id === v.selected ? ' ✓' : ''}
                </button>
              ))}
            </div>
          </div>
        </dialog>
      )}
    </>
  );
}
