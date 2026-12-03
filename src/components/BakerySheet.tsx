'use client';
// The bakery event: bake a few breads a day to tuck into letters. Bread friends send you
// buys things that only bread can buy.
import { useEffect, useState } from 'react';
import bakery from '@/config/bakery.json';
import type { BakeryAccess, BakeryStatus } from '@/game/world/types';
import PixelIcon, { type IconName } from './PixelIcon';
import { iGa } from '@/lib/korean';
import s from './ui.module.css';

const BAKE_MS = 1600;

export default function BakerySheet({ access, onClose, say }: { access: BakeryAccess; onClose(): void; say(t: string): void }) {
  const [st, setSt] = useState<BakeryStatus | null>(null);
  const [kind, setKind] = useState(bakery.types[0].key);
  const [baking, setBaking] = useState(false);

  useEffect(() => { access.status().then(setSt).catch(() => say('빵집 문이 잠깐 닫혔어요. 다시 열어 주세요.')); }, [access, say]);

  const left = st ? Math.max(0, st.dailyBakes - st.bakedToday) : 0;
  const bake = async () => {
    if (baking || !left) return;
    setBaking(true);
    const [r] = await Promise.all([access.bake(kind), new Promise((res) => setTimeout(res, BAKE_MS))]);
    setBaking(false);
    if (!r.ok) { say(r.message); return; }
    setSt(r.status);
    const t = bakery.types.find((b) => b.key === kind)!;
    say(`${iGa(t.name)} 노릇노릇 구워졌어요! ${t.line}`);
  };

  return (
    <div className={`${s.panel} ${s.sheet} ${s.tall}`} role="dialog" aria-label="빵집">
      <div className={s.sheetHead}>
        <span className={s.sheetTitle}><PixelIcon name="croissant" /> 소복 빵집</span>
        <button className={`${s.button} ${s.small}`} onClick={onClose}>닫기</button>
      </div>
      <div className={s.scrollArea}>
        <p className={s.hint}>
          하루에 {bakery.dailyBakes}번 빵을 구울 수 있어요. 구운 빵은 친구에게 편지를 보낼 때 하나씩 넣을 수 있어요.
          친구가 보내 준 빵은 <b>친구들의 마음</b>이라서, 빵으로만 살 수 있는 물건을 살 때 써요.
        </p>
        {st && (
          <div className={s.breadStats}>
            <span>오늘 구울 수 있는 빵 <b>{left}</b> / {st.dailyBakes}</span>
            <span>받은 빵 <b>{st.bread}</b>개</span>
          </div>
        )}
        <div className={s.breadGrid} role="radiogroup" aria-label="구울 빵">
          {bakery.types.map((t) => (
            <button key={t.key} role="radio" aria-checked={kind === t.key} aria-pressed={kind === t.key} className={s.breadCard} onClick={() => setKind(t.key)}>
              <PixelIcon name={t.key as IconName} size={4} />
              <span className={s.itemName}>{t.name}</span>
              <span className={s.hint}>가진 빵 {st?.oven[t.key] ?? 0}</span>
            </button>
          ))}
        </div>
        {baking && <div className={s.oven} aria-hidden><span /></div>}
        <button className={`${s.button} ${s.primary}`} disabled={!st || baking || !left} onClick={bake}>
          {baking ? '오븐에서 굽는 중…' : left ? `${bakery.types.find((b) => b.key === kind)!.name} 굽기` : '오늘은 다 구웠어요. 내일 또 만나요!'}
        </button>
        <p className={s.hint}>편지를 쓸 때 <b>빵 함께 보내기</b>에서 고르면 돼요. 받은 빵은 꾸미기의 <PixelIcon name="croissant" size={1} /> 표시 물건에 써요.</p>
      </div>
    </div>
  );
}
