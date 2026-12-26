'use client';
import { useEffect, useRef, useState, type RefObject } from 'react';
import type { CityEngine } from '@/lib/city/engine';

// Pointer lock is strictly opt-in. An ordinary click or drag still works.
export function useWalkLook(
  city: RefObject<CityEngine | null>,
  enabled: boolean,
  notify: (message: string) => void,
) {
  const [locked, setLocked] = useState(false);
  const trigger = useRef<(() => void) | null>(null);
  const supported =
    enabled &&
    typeof HTMLCanvasElement !== 'undefined' &&
    typeof HTMLCanvasElement.prototype.requestPointerLock === 'function';

  useEffect(() => {
    const engine = city.current;
    const nav = engine?.navigation;
    if (!supported || !engine || !nav) return;
    const canvas = engine.renderer.domElement;
    let ownsMouse = false;
    let pending = false;
    const release = () => {
      if (document.pointerLockElement === canvas) document.exitPointerLock();
    };
    const change = () => {
      const active = document.pointerLockElement === canvas;
      if (active && nav.mode !== 'walk') {
        release();
        return;
      }
      if (active) {
        nav.dragging = false;
        notify('mouseLookActive');
      } else if (ownsMouse) {
        notify('');
        nav.blur();
      }
      pending = false;
      ownsMouse = active;
      setLocked(active);
    };
    const error = () => {
      if (pending) notify('mouseLookFallback');
      pending = false;
    };
    const toggle = () => {
      if (nav.mode !== 'walk' || pending) return;
      if (document.pointerLockElement) return release();
      canvas.focus({ preventScroll: true });
      pending = true;
      try {
        // Some browsers signal the result only through document events.
        canvas.requestPointerLock()?.then(() => {
          if (trigger.current !== toggle) release();
        }, error);
      } catch {
        error();
      }
    };
    const move = (event: MouseEvent) => {
      if (nav.walkMouseLocked) nav.lookWalk(event.movementX, event.movementY);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && nav.walkMouseLocked) {
        event.preventDefault();
        event.stopPropagation();
        release();
        return;
      }
      if (
        event.code !== 'KeyL' ||
        event.defaultPrevented ||
        event.repeat ||
        event.isComposing ||
        event.ctrlKey ||
        event.altKey ||
        event.metaKey ||
        (event.target instanceof Element &&
          event.target.closest(
            'input, textarea, select, [contenteditable], [role="textbox"], [role="dialog"]',
          ))
      )
        return;
      event.preventDefault();
      toggle();
    };
    trigger.current = toggle;
    document.addEventListener('pointerlockchange', change);
    document.addEventListener('pointerlockerror', error);
    canvas.addEventListener('mousemove', move);
    window.addEventListener('keydown', key, true);
    window.addEventListener('blur', release);
    return () => {
      document.removeEventListener('pointerlockchange', change);
      document.removeEventListener('pointerlockerror', error);
      canvas.removeEventListener('mousemove', move);
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('blur', release);
      trigger.current = null;
      pending = false;
      release();
      if (ownsMouse && nav.mode === 'walk') nav.blur();
      setLocked(false);
    };
  }, [city, supported, notify]);
  return { locked, supported, toggle: () => trigger.current?.() };
}
