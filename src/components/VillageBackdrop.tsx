'use client';
// A quiet, non-interactive village behind full-screen forms (landing, create page).
import { useEffect, useMemo, useRef } from 'react';
import { VillageRenderer } from '@/game/render/VillageRenderer';
import { LocalVillageStore } from '@/game/world/store';
import s from './ui.module.css';

export default function VillageBackdrop({ bottomInset = 0.5 }: { bottomInset?: number }) {
  const holder = useRef<HTMLDivElement>(null);
  const store = useMemo(() => {
    const st = new LocalVillageStore({ persist: false });
    st.setMessageCount(14);
    return st;
  }, []);

  useEffect(() => {
    let cancelled = false;
    let r: VillageRenderer | null = null;
    VillageRenderer.create(holder.current!, store, {}).then((created) => {
      r = created;
      if (cancelled) { created.destroy(); return; }
      const frame = () => created.setInsets(24, Math.round(window.innerHeight * bottomInset));
      frame();
      window.addEventListener('resize', frame);
    }).catch(() => {});
    return () => {
      cancelled = true;
      r?.destroy();
    };
  }, [store, bottomInset]);

  return <div ref={holder} className={s.canvas} style={{ pointerEvents: 'none' }} aria-hidden="true" />;
}
