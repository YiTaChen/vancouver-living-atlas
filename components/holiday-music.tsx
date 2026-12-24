'use client';
import { useSyncExternalStore } from 'react';
import {
  Music2,
  Pause,
  Play,
  SkipForward,
  Volume1,
  VolumeX,
} from 'lucide-react';
import { type HolidayMusic, winterAlbum } from '@/lib/city/holiday-music';
import type { MessageKey } from '@/lib/i18n';
import './holiday-music.css';

function time(s: number) {
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}

export function HolidayMusicControls({
  player,
  tr,
}: {
  player: HolidayMusic;
  tr: (k: MessageKey) => string;
}) {
  const { requested, status, volume, track, seconds } = useSyncExternalStore(
    player.subscribe,
    player.snapshot,
    player.snapshot,
  );
  const current = winterAlbum[track];
  const label = tr(requested ? 'pauseHoliday' : 'playHoliday');
  const Volume = volume ? Volume1 : VolumeX;
  return (
    <section className="holiday-player" aria-label={tr('holidayMusic')}>
      <div className="holiday-header">
        <Music2 size={14} aria-hidden />
        <span>{tr('holidayMusic')}</span>
        <small aria-hidden>
          {time(Math.min(seconds, current.duration))} / {time(current.duration)}
        </small>
      </div>
      <div className="holiday-now">
        <button
          type="button"
          aria-label={label}
          title={label}
          onClick={() => {
            if (requested) player.pause();
            else void player.play();
          }}
        >
          {requested ? (
            <Pause fill="currentColor" size={14} aria-hidden />
          ) : (
            <Play fill="currentColor" size={15} aria-hidden />
          )}
        </button>
        <div aria-live="polite" aria-busy={status === 'loading'}>
          {tr(current.title)}
          <div className="holiday-time" aria-hidden>
            <span
              style={{
                width: Math.min(100, (seconds / current.duration) * 100) + '%',
              }}
            />
          </div>
        </div>
        <button
          type="button"
          aria-label={tr('nextHoliday')}
          title={tr('nextHoliday')}
          onClick={() => player.next()}
        >
          <SkipForward size={16} aria-hidden />
        </button>
      </div>
      <label className="holiday-volume">
        <Volume aria-hidden size={16} />
        <input
          type="range"
          min={0}
          max={100}
          step={1}
          aria-label={tr('holidayVolume')}
          value={Math.round(volume * 100)}
          onChange={(evt) =>
            player.setVolume(Number(evt.currentTarget.value) / 100)
          }
        />
        <span>{Math.round(volume * 100)}%</span>
      </label>
      {status === 'error' && <p role="alert">{tr('holidayFailed')}</p>}
    </section>
  );
}
