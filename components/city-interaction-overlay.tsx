'use client';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type {
  CityInteractions,
  InteractionView,
} from '@/lib/city/city-interactions';
import type { Locale } from '@/lib/i18n';
import { ProximityInteractionPrompt } from './proximity-interaction-prompt';

/** Keep moving world anchors local to this tiny overlay. Camera movement must
 * not cause the full atlas controls/page to render thirty times per second. */
export function CityInteractionOverlay({
  interactions,
  enabled,
  locale,
  touch,
}: {
  interactions: CityInteractions | null;
  enabled: boolean;
  locale: Locale;
  touch: boolean;
}) {
  const [view, setView] = useState<InteractionView>({
    snapshot: null,
    screen: null,
  });
  const anchorRef = useRef<HTMLDivElement>(null);
  const reposition = useRef<(() => void) | undefined>(undefined);
  const touchAlight =
    enabled && touch && view.snapshot?.action === 'alight' && !!view.screen;
  useLayoutEffect(() => {
    const anchor = anchorRef.current;
    const hud = anchor
      ?.closest('.atlas')
      ?.querySelector('.transit-world-status');
    if (!touchAlight || !anchor || !hud) return;
    const measure = () => {
      // offsetLeft/Top represent the original projected door target even when
      // the button has already been moved away from the HUD for this frame.
      const width = anchor.offsetWidth,
        height = anchor.offsetHeight;
      const left = anchor.offsetLeft - width / 2;
      const top = anchor.offsetTop - height / 2;
      const panel = hud.getBoundingClientRect();
      let dx = 0,
        dy = 0;
      if (
        panel.width &&
        panel.height &&
        left < panel.right &&
        left + width > panel.left &&
        top < panel.bottom &&
        top + height > panel.top
      ) {
        const gap = 8;
        const below = panel.bottom + gap - top;
        const toLeft = panel.left - gap - (left + width);
        if (
          top + below + height <= window.innerHeight - gap &&
          (left + toLeft < gap || below <= -toLeft)
        )
          dy = below;
        else if (left + toLeft >= gap) dx = toLeft;
        else dy = below;
      }
      anchor.style.translate = dx || dy ? `${dx}px ${dy}px` : '';
    };
    reposition.current = measure;
    const sizes = new ResizeObserver(measure);
    sizes.observe(hud);
    sizes.observe(anchor);
    window.addEventListener('resize', measure);
    measure();
    return () => {
      sizes.disconnect();
      window.removeEventListener('resize', measure);
      anchor.style.translate = '';
      reposition.current = undefined;
    };
  }, [touchAlight]);
  useLayoutEffect(() => {
    reposition.current?.();
  }, [view.screen?.x, view.screen?.y]);
  useEffect(() => {
    if (!interactions) return;
    const unsubscribe = interactions.subscribe(setView);
    interactions.setInputEnabled(enabled);
    interactions.update(performance.now(), true);
    return () => {
      interactions.setInputEnabled(false);
      unsubscribe();
    };
  }, [interactions, enabled]);
  return (
    <ProximityInteractionPrompt
      anchorRef={anchorRef}
      snapshot={view.snapshot}
      screen={view.screen}
      enabled={enabled}
      locale={locale}
      touch={touch}
      onInteract={() => {
        interactions?.interact(view.snapshot);
      }}
    />
  );
}
