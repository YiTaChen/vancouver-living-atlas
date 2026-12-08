'use client';
import { useEffect, useRef, useState } from 'react';
import { ArrowUpDown, X } from 'lucide-react';
import type { CityEngine } from '@/lib/city/engine';
import type { Locale } from '@/lib/i18n';
import messages from '@/lib/i18n/library-lift.json';
import './library-lift-control.css';

export function LibraryLiftControl({
  city,
  locale,
  enabled,
  touch,
}: {
  city: CityEngine | null;
  locale: Locale;
  enabled: boolean;
  touch: boolean;
}) {
  const [level, setLevel] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const [arrived, setArrived] = useState<number | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const words = messages[locale];
  const label = (n: number) =>
    n === 1 ? words.lower : words.floor + ' ' + n + ' · ' + words.names[n - 2];

  useEffect(() => {
    setOpen(false);
    setArrived(null);
    if (!enabled || !city) {
      setLevel(null);
      return;
    }
    let last: number | null | undefined;
    function sample() {
      const current = city?.navigation?.libraryLiftLevel() ?? null;
      if (current !== last) {
        last = current;
        setLevel(current);
        if (current === null) {
          setOpen(false);
          setArrived(null);
        }
      }
    }
    sample();
    const timer = window.setInterval(sample, 180);
    return () => window.clearInterval(timer);
  }, [enabled, city]);

  useEffect(() => {
    if (!enabled || !city) return;
    function key(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.repeat ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey
      )
        return;
      if (open && event.key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
        setOpen(false);
        city?.renderer.domElement.focus({ preventScroll: true });
        return;
      }
      if (
        event.key.toLowerCase() !== 'f' ||
        open ||
        city?.navigation?.libraryLiftLevel() == null ||
        (event.target instanceof Element &&
          event.target.closest(
            'input,select,textarea,[contenteditable="true"]',
          ))
      )
        return;
      event.preventDefault();
      event.stopImmediatePropagation();
      city?.navigation?.blur();
      setArrived(null);
      setOpen(true);
    }
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [city, open, enabled]);

  useEffect(() => {
    if (open && !touch)
      list.current
        ?.querySelector<HTMLButtonElement>('button:enabled')
        ?.focus({ preventScroll: true });
  }, [open, touch]);

  if (!enabled || !city || level === null) return null;
  function close() {
    setOpen(false);
    city?.renderer.domElement.focus({ preventScroll: true });
  }
  function travel(target: number) {
    if (!city?.navigation?.useLibraryLift(target)) return;
    setLevel(target);
    setArrived(target);
    close();
  }
  return (
    <div
      className={
        open
          ? 'library-lift-control library-lift-expanded ui-chrome glass'
          : 'library-lift-control ui-chrome glass'
      }
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
    >
      {open ? (
        <section className="library-lift-menu" aria-label={words.lift}>
          <div className="library-lift-heading">
            <strong>{words.lift}</strong>
            <button type="button" aria-label={words.close} onClick={close}>
              <X size={17} />
            </button>
          </div>
          <span>
            {words.current} · {label(level)}
          </span>
          <div
            className="library-lift-floors"
            ref={list}
            role="group"
            aria-label={words.choose}
            onKeyDown={(e) => {
              const keys = [
                'ArrowRight',
                'ArrowLeft',
                'ArrowDown',
                'ArrowUp',
                'Home',
                'End',
              ];
              if (!keys.includes(e.key)) return;
              const choices = Array.from(
                e.currentTarget.querySelectorAll<HTMLButtonElement>('button'),
              );
              const columns = getComputedStyle(
                e.currentTarget,
              ).gridTemplateColumns.split(' ').length;
              const current = choices.indexOf(
                document.activeElement as HTMLButtonElement,
              );
              const stride =
                e.key === 'ArrowRight' || e.key === 'Home'
                  ? 1
                  : e.key === 'ArrowLeft' || e.key === 'End'
                    ? -1
                    : e.key === 'ArrowDown'
                      ? columns
                      : -columns;
              let target =
                e.key === 'Home'
                  ? 0
                  : e.key === 'End'
                    ? choices.length - 1
                    : current + stride;
              while (choices[target]?.disabled) target += stride;
              e.preventDefault();
              choices[target]?.focus();
            }}
          >
            {Array.from({ length: 9 }, (_, i) => i + 1).map((n) => (
              <button
                key={n}
                type="button"
                data-library-level={n}
                aria-current={n === level ? 'location' : undefined}
                disabled={n === level}
                onClick={() => travel(n)}
              >
                {label(n)}
              </button>
            ))}
          </div>
        </section>
      ) : (
        <>
          {arrived !== null && (
            <div className="library-lift-arrived" role="status">
              {words.arrived} · {label(arrived)}
            </div>
          )}
          <button
            type="button"
            className="library-lift-call"
            aria-expanded={open}
            aria-keyshortcuts={touch ? undefined : 'F'}
            onClick={() => {
              if (city.navigation?.libraryLiftLevel() == null) return;
              city.navigation.blur();
              setArrived(null);
              setOpen(true);
            }}
          >
            <ArrowUpDown size={18} />
            {words.lift}
            {!touch && <kbd>F</kbd>}
          </button>
        </>
      )}
    </div>
  );
}
