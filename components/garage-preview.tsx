'use client';
import { useEffect, useRef } from 'react';
import { Rotate3d } from 'lucide-react';
import { winterText } from '@/lib/i18n/winter';
import { garageProjection } from '@/lib/city/garage-projection';
import { streetCar, type StreetCarId } from '@/lib/city/street-car-specs';

const width = 800,
  height = 384;

export function GaragePreview({
  id,
  paint,
  locale = 'en',
}: {
  id: StreetCarId;
  paint: number;
  locale?: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const help = winterText(locale).rotate;
  useEffect(() => {
    const el = canvas.current,
      ctx = el?.getContext('2d', { alpha: false });
    if (!el || !ctx) return;
    const scene = garageProjection(id, paint, width, height);
    let angle = -0.855,
      anchor = 0,
      start = 0,
      frame = 0,
      draft = true;
    let settle: ReturnType<typeof setTimeout> | undefined;
    const draw = () => {
      frame = 0;
      const w = draft ? width / 2 : width,
        h = draft ? height / 2 : height;
      if (el.width !== w) {
        el.width = w;
        el.height = h;
      }
      ctx.putImageData(
        new ImageData(scene.render(angle, true, draft), w, h),
        0,
        0,
      );
    };
    // Rasterize at CSS resolution while turning. Restore full resolution and
    // multisampling immediately on release or when the rotation pauses.
    const refine = () => {
      clearTimeout(settle);
      if (!draft) return;
      draft = false;
      if (!frame) frame = requestAnimationFrame(draw);
    };
    const redraw = () => {
      draft = true;
      if (!frame) frame = requestAnimationFrame(draw);
      clearTimeout(settle);
      settle = setTimeout(refine, 120);
    };
    const down = (e: PointerEvent) => {
      if (e.button !== 0 || !e.isPrimary) return;
      el.setPointerCapture(e.pointerId);
      el.style.cursor = 'grabbing';
      anchor = e.clientX;
      start = angle;
    };
    const move = (e: PointerEvent) => {
      if (!el.hasPointerCapture(e.pointerId)) return;
      angle = start - ((e.clientX - anchor) * Math.PI * 2) / el.clientWidth;
      redraw();
    };
    const up = () => {
      el.style.cursor = 'grab';
      refine();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      angle += e.key === 'ArrowLeft' ? 0.21 : -0.21;
      redraw();
    };
    // Paint the selected vehicle before the more expensive mirror pass.
    draw();
    settle = setTimeout(refine, 50);
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('lostpointercapture', up);
    el.addEventListener('keydown', key);
    return () => {
      clearTimeout(settle);
      if (frame) cancelAnimationFrame(frame);
      el.style.cursor = 'grab';
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('lostpointercapture', up);
      el.removeEventListener('keydown', key);
      scene.dispose();
    };
  }, [id, paint]);
  return (
    <figure
      style={{
        margin: 0,
        borderRadius: 14,
        background: '#11202b',
        border: '1px solid #a9bcc62e',
        boxShadow: '0 6px 18px #050e1626',
      }}
    >
      <canvas
        ref={canvas}
        width={width}
        height={height}
        tabIndex={0}
        aria-keyshortcuts="ArrowLeft ArrowRight"
        aria-label={streetCar(id).name + ' · ' + help}
        style={{
          display: 'block',
          width: '100%',
          height: 'auto',
          aspectRatio: '800 / 384',
          position: 'static',
          cursor: 'grab',
          touchAction: 'pan-y',
          borderRadius: '13px 13px 0 0',
          outlineOffset: -3,
        }}
      />
      <figcaption
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 6,
          color: '#d3e5df',
          fontSize: 12,
          padding: '9px 12px',
          textAlign: 'center',
          lineHeight: 1.45,
        }}
      >
        <Rotate3d size={15} />
        {help}
      </figcaption>
    </figure>
  );
}
