'use client';
// Development-only test panel. Imported only when NODE_ENV === 'development',
// so it is not part of production builds.
import { useEffect, useState } from 'react';
import { atLocalMinutes, isOverridden, localMinutes, now, onClockChange, setOverride } from '@/game/env/clock';
import type { Environment } from '@/game/env/environment';
import type { LocalVillageStore } from '@/game/world/store';

const PRESETS: [string, number][] = [
  ['새벽', 6 * 60 + 50],
  ['일출', 7 * 60 + 38],
  ['아침', 9 * 60],
  ['낮', 13 * 60],
  ['일몰', 17 * 60 + 14],
  ['밤', 21 * 60],
];

const box: React.CSSProperties = {
  position: 'absolute', left: 8, top: 'calc(env(safe-area-inset-top) + 96px)', zIndex: 20,
  width: 'min(300px, calc(100vw - 16px))', maxHeight: '60dvh', overflowY: 'auto',
  background: 'rgba(16,24,57,0.94)', color: '#f6f9ff', border: '2px solid #f0c84c', padding: 8,
  fontSize: 11, display: 'flex', flexDirection: 'column', gap: 6,
};
const btn: React.CSSProperties = { background: '#f6f9ff', color: '#2a1e2e', border: '2px solid #2a1e2e', padding: '4px 6px', cursor: 'pointer', fontWeight: 700 };
const row: React.CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center' };

export interface DevPanelProps {
  /** Only the local demo village can be changed from here. */
  store: LocalVillageStore | null;
  env: Environment | null;
  showGrid: boolean;
  onShowGrid(v: boolean): void;
  snow: boolean;
  onSnow(v: boolean): void;
}

export default function DevPanel({ store, env, showGrid, onShowGrid, snow, onSnow }: DevPanelProps) {
  const [open, setOpen] = useState(false);
  const [, force] = useState(0);
  useEffect(() => onClockChange(() => force((n) => n + 1)), []);
  const minutes = localMinutes(now());
  const setMinutes = (m: number) => setOverride(atLocalMinutes(m).getTime());

  if (!open) {
    return (
      <button style={{ ...btn, position: 'absolute', left: 8, top: 'calc(env(safe-area-inset-top) + 96px)', zIndex: 20, background: '#f0c84c' }} onClick={() => setOpen(true)}>
        DEV
      </button>
    );
  }
  return (
    <div style={box}>
      <div style={{ ...row, justifyContent: 'space-between' }}>
        <b>테스트 패널 (개발 환경 전용)</b>
        <button style={btn} onClick={() => setOpen(false)}>닫기</button>
      </div>

      <div>시간 {isOverridden() ? '(고정됨)' : '(실제 서울 시간)'} · {String(Math.floor(minutes / 60)).padStart(2, '0')}:{String(minutes % 60).padStart(2, '0')}
        {env ? ` · ${env.phase} · 해 고도 ${env.sun.elevation.toFixed(1)}°` : ''}</div>
      <div style={row}>
        {PRESETS.map(([label, m]) => <button key={label} style={btn} onClick={() => setMinutes(m)}>{label}</button>)}
        <button style={btn} onClick={() => setOverride(null)}>자동</button>
      </div>
      <input type="range" min={0} max={1439} value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} aria-label="시간" />
      <div style={row}>
        <button style={btn} onClick={() => setOverride(new Date('2026-12-24T23:59:50+09:00').getTime())}>크리스마스 10초 전</button>
        <button style={btn} onClick={() => setOverride(new Date('2026-12-25T20:00:00+09:00').getTime())}>크리스마스 밤</button>
      </div>

      {store && <>
      <div>받은 편지(소원 장식): {store.get().messageCount}</div>
      <div style={row}>
        <button style={btn} onClick={() => store.addMessages(1)}>편지 +1</button>
        <button style={btn} onClick={() => store.addMessages(10)}>+10</button>
        <button style={btn} onClick={() => store.addMessages(-1)}>-1</button>
        <button style={btn} onClick={() => store.setMessageCount(0)}>0으로</button>
        <button style={btn} onClick={() => store.setMessageCount(60)}>60으로</button>
      </div>
      <div style={row}>
        <button style={btn} onClick={() => store.addSnowflakes(10)}>눈송이 +10</button>
        <button style={btn} onClick={() => store.addSnowflakes(100)}>+100</button>
        <button style={{ ...btn, background: '#dd5149', color: '#fff' }} onClick={() => store.reset()}>마을 초기화</button>
      </div>
      </>}
      <div style={row}>
        <button style={btn} onClick={() => onSnow(!snow)}>눈 {snow ? '끄기' : '켜기'}</button>
        <button style={btn} onClick={() => onShowGrid(!showGrid)}>격자 {showGrid ? '숨기기' : '보기'}</button>
      </div>
      <div style={{ opacity: 0.8 }}>화면 {typeof window !== 'undefined' ? `${window.innerWidth}×${window.innerHeight} @${window.devicePixelRatio}x` : ''}</div>
    </div>
  );
}
