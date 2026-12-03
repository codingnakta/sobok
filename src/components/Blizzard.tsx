'use client';
// "Ride the blizzard": snow whips across the screen, then we land in a random village.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { api } from '@/lib/api';
import s from './ui.module.css';

const MIN_MS = 1500;

/** Ride to a random village; `exclude` is the village you are in. Shows the storm while it runs. */
export function useBlizzard(say: (t: string) => void, exclude?: string | null) {
  const [riding, setRiding] = useState(false);
  const ride = async () => {
    if (riding) return;
    setRiding(true);
    const started = Date.now();
    const target = await api.randomVillage(exclude ?? null).catch(() => null);
    if (!target?.slug) {
      setRiding(false);
      say('지금은 눈보라가 데려다줄 마을이 없어요. 조금 뒤에 다시 타 보세요.');
      return;
    }
    const wait = Math.max(0, MIN_MS - (Date.now() - started));
    setTimeout(() => { window.location.href = `/v/${target.slug}?via=blizzard`; }, wait);
  };
  return { riding, ride, overlay: riding ? <BlizzardOverlay /> : null };
}

function BlizzardOverlay() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!;
    const g = c.getContext('2d')!;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const resize = () => { c.width = innerWidth * dpr; c.height = innerHeight * dpr; };
    resize();
    const flakes = Array.from({ length: 260 }, () => ({ x: Math.random(), y: Math.random(), z: 0.3 + Math.random() * 0.7 }));
    const t0 = performance.now();
    let raf = 0;
    const draw = (t: number) => {
      const age = (t - t0) / 1000;
      const speed = 0.4 + Math.min(age, 1.2) * 2.2; // the wind picks up
      const W = c.width, H = c.height;
      g.fillStyle = `rgba(214, 226, 243, ${Math.min(0.85, 0.25 + age * 0.45)})`;
      g.fillRect(0, 0, W, H);
      g.strokeStyle = '#ffffff';
      for (const f of flakes) {
        f.x -= speed * f.z * 0.016;
        f.y += speed * f.z * 0.007;
        if (f.x < -0.1) { f.x = 1.1; f.y = Math.random(); }
        if (f.y > 1.1) f.y = -0.1;
        const len = 6 + speed * 14 * f.z;
        g.lineWidth = Math.max(1, Math.round(2 * f.z * dpr));
        g.beginPath();
        g.moveTo(f.x * W, f.y * H);
        g.lineTo(f.x * W + len * dpr, f.y * H - len * 0.45 * dpr);
        g.stroke();
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    addEventListener('resize', resize);
    return () => { cancelAnimationFrame(raf); removeEventListener('resize', resize); };
  }, []);
  return createPortal(
    <div className={s.blizzard} role="status" aria-live="polite">
      <canvas ref={ref} className={s.blizzardCanvas} />
      <p className={s.blizzardText}>눈보라를 타고 날아가는 중…</p>
    </div>,
    document.body,
  );
}
