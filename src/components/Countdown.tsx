'use client';
import { useEffect, useState } from 'react';
import { CHRISTMAS, now, onClockChange } from '@/game/env/clock';
import s from './ui.module.css';

function parts(ms: number) {
  const sec = Math.max(0, Math.floor(ms / 1000));
  return { d: Math.floor(sec / 86400), h: Math.floor((sec % 86400) / 3600), m: Math.floor((sec % 3600) / 60), s: sec % 60 };
}
const pad = (n: number) => String(n).padStart(2, '0');

export default function Countdown({ inline = false }: { inline?: boolean }) {
  const [t, setT] = useState(() => now().getTime());
  useEffect(() => {
    const id = setInterval(() => setT(now().getTime()), 1000);
    const off = onClockChange(() => setT(now().getTime()));
    return () => { clearInterval(id); off(); };
  }, []);
  const left = CHRISTMAS.getTime() - t;
  if (left <= 0) {
    return (
      <div className={s.countdown} role="status">
        <div className={s.countdownBig}>메리 크리스마스!</div>
        <div>도착한 마음들을 열어볼 수 있어요</div>
      </div>
    );
  }
  const p = parts(left);
  if (inline) {
    return (
      <div className={s.countdownInline}>
        <span>크리스마스까지 D-{p.d}</span>
        <span className={s.hint}>{pad(p.h)}:{pad(p.m)}:{pad(p.s)}</span>
      </div>
    );
  }
  return (
    <div className={s.countdown} aria-label={`크리스마스까지 ${p.d}일 ${p.h}시간 ${p.m}분 남음`}>
      <div className={s.countdownBig}>크리스마스까지 D-{p.d}</div>
      <div>{pad(p.h)}:{pad(p.m)}:{pad(p.s)}</div>
    </div>
  );
}
