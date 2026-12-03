'use client';
// A pixel speech bubble that follows the thing that is talking.
import { useEffect, useRef } from 'react';
import s from './ui.module.css';

export interface Speech {
  id: string;
  text: string;
  /** Who is talking (shown small above the line). */
  name: string;
  /** Changes on every new line so the bubble restarts. */
  n: number;
}

export default function SpeechBubble({ speech, anchor, onDone }: {
  speech: Speech;
  anchor(id: string): { x: number; y: number } | null;
  onDone(): void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let raf = 0;
    const place = () => {
      const el = ref.current;
      const p = anchor(speech.id);
      if (el) {
        el.style.visibility = p ? 'visible' : 'hidden';
        if (p) {
          // keep the bubble on screen; only the tail points at the speaker
          const w = el.offsetWidth, h = el.offsetHeight;
          const left = Math.max(8, Math.min(window.innerWidth - w - 8, p.x - w / 2));
          el.style.transform = `translate(${Math.round(left)}px, ${Math.round(p.y - h)}px)`;
          el.style.setProperty('--tail', `${Math.round(Math.max(10, Math.min(w - 10, p.x - left)))}px`);
        }
      }
      raf = requestAnimationFrame(place);
    };
    raf = requestAnimationFrame(place);
    // longer lines stay a little longer
    const t = setTimeout(onDone, Math.min(7000, 2600 + speech.text.length * 70));
    return () => { cancelAnimationFrame(raf); clearTimeout(t); };
  }, [speech, anchor, onDone]);
  return (
    <div ref={ref} className={s.bubble} role="status" aria-live="polite" onClick={onDone}>
      <span className={s.bubbleName}>{speech.name}</span>
      <span>{speech.text}</span>
    </div>
  );
}
