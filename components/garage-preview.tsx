'use client';
import { useEffect, useRef } from 'react';
import { Rotate3d } from 'lucide-react';
import { winterText } from '@/lib/i18n/winter';
import { garageProjection } from '@/lib/city/garage-projection';
import { streetCar, type StreetCarId } from '@/lib/city/street-car-specs';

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
      ctx = el?.getContext('2d');
    if (!el || !ctx) return;
    const scene = garageProjection(id, paint, el.width, el.height);
    let angle = -0.973,
      anchor = 0,
      start = 0,
      frame = 0;
    const draw = () => {
      frame = 0;
      ctx.putImageData(
        new ImageData(scene.render(angle), el.width, el.height),
        0,
        0,
      );
    };
    const redraw = () => {
      if (!frame) frame = requestAnimationFrame(draw);
    };
    const down = (e: PointerEvent) => {
      if (e.button !== 0 || !e.isPrimary) return;
      el.setPointerCapture(e.pointerId);
      anchor = e.clientX;
      start = angle;
    };
    const move = (e: PointerEvent) => {
      if (!el.hasPointerCapture(e.pointerId)) return;
      angle = start - ((e.clientX - anchor) * Math.PI * 2) / el.clientWidth;
      redraw();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      angle += e.key === 'ArrowLeft' ? 0.21 : -0.21;
      redraw();
    };
    draw();
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('keydown', key);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('keydown', key);
      scene.dispose();
    };
  }, [id, paint]);
  return (
    <figure
      style={{
        margin: 0,
        borderRadius: 14,
        background:
          'radial-gradient(ellipse at 50% 75%, #030d14aa 0%, transparent 54%), linear-gradient(165deg,#48707b,#213d4a 62%,#2a4c56)',
      }}
    >
      <canvas
        ref={canvas}
        width={800}
        height={384}
        tabIndex={0}
        aria-label={streetCar(id).name + ' · ' + help}
        style={{
          display: 'block',
          width: '100%',
          height: 'auto',
          aspectRatio: '800 / 384',
          position: 'static',
          cursor: 'grab',
          touchAction: 'pan-y',
          borderRadius: 14,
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
          padding: '0 4px 9px',
        }}
      >
        <Rotate3d size={15} />
        {help}
      </figcaption>
    </figure>
  );
}
