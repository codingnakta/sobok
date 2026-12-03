'use client';
// Coffee shop easter egg: buy a coffee with snowflakes; a coffee lets you bake again today.
import { useState } from 'react';
import cafe from '@/config/cafe.json';
import { eulReul } from '@/lib/korean';
import type { CafeAccess } from '@/game/world/types';
import CoffeeCup from './CoffeeCup';
import PixelIcon from './PixelIcon';
import s from './ui.module.css';

export default function CafeSheet({ access, snowflakes, unlimited, onClose, onBakery, say }: {
  access: CafeAccess;
  snowflakes: number;
  unlimited?: boolean;
  onClose(): void;
  /** Go straight to the bakery after a coffee. */
  onBakery?(): void;
  say(t: string): void;
}) {
  const [pick, setPick] = useState(cafe.menu[0].key);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const item = cafe.menu.find((m) => m.key === pick)!;
  const afford = unlimited || snowflakes >= item.price;

  const drink = async () => {
    if (busy || !afford) return;
    setBusy(true);
    const r = await access.drink(pick);
    setBusy(false);
    if (!r.ok) { say(r.message); return; }
    setDone(pick);
    say(`${eulReul(item.name)} 마셨어요! ${item.line}`);
  };

  return (
    <div className={`${s.panel} ${s.sheet} ${s.tall}`} role="dialog" aria-label="커피숍">
      <div className={s.sheetHead}>
        <span className={s.sheetTitle}><CoffeeCup drink="#6b3631" top="#f4e6c4" size={2} /> 소복 커피숍</span>
        <button className={`${s.button} ${s.small}`} onClick={onClose}>닫기</button>
      </div>
      <div className={s.scrollArea}>
        {done ? (
          <div className={s.stack}>
            <div className={s.cafeDone}><CoffeeCup drink={item.drink} top={item.top} size={6} /></div>
            <p className={s.reward}>기운이 번쩍! 오늘 빵을 다시 구울 수 있어요.</p>
            {onBakery && <button className={`${s.button} ${s.primary}`} onClick={onBakery}><PixelIcon name="croissant" /> 빵 구우러 가기</button>}
            <button className={s.button} onClick={() => setDone(null)}>한 잔 더 고르기</button>
          </div>
        ) : (
          <>
            <p className={s.hint}>쉿, 커피숍 주인만 아는 비밀! 커피를 한 잔 마시면 기운이 나서 <b>오늘 빵을 다시 처음부터 구울 수 있어요.</b></p>
            <div className={s.cafeGrid} role="radiogroup" aria-label="커피 메뉴">
              {cafe.menu.map((m) => (
                <button key={m.key} role="radio" aria-checked={pick === m.key} aria-pressed={pick === m.key} className={s.breadCard} onClick={() => setPick(m.key)}>
                  <CoffeeCup drink={m.drink} top={m.top} size={3} />
                  <span className={s.itemName}>{m.name}</span>
                  <span className={s.price}><PixelIcon name="snowflake" size={1} /> {m.price}</span>
                </button>
              ))}
            </div>
            <p className={s.hint}>{item.line}</p>
            <button className={`${s.button} ${s.primary}`} disabled={busy || !afford} onClick={drink}>
              {busy ? '내리는 중…' : afford ? `${item.name} 마시기 (눈송이 ${item.price})` : '눈송이가 모자라요'}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
