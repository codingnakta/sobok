'use client';
// Character dress-up: pick hair, hair colour, outfit and hat. Owned or free things are worn at once;
// others show on the character first and can be bought with snowflakes.
import { useMemo, useState } from 'react';
import { COSMETICS, HAIR_COLORS, cosmetic, isOwned, type Look, type Slot } from '@/game/world/cosmetics';
import AvatarPreview from './AvatarPreview';
import PixelIcon from './PixelIcon';
import { eulReul } from '@/lib/korean';
import s from './ui.module.css';

type Tab = Slot | 'color';
const TABS: [Tab, string][] = [['hair', '머리'], ['color', '머리색'], ['top', '옷'], ['hat', '모자'], ['face', '안경']];

export interface WardrobeActions {
  look: Look;
  owned: string[];
  snowflakes: number;
  unlimited?: boolean;
  /** Show a look on the walking character without saving (null = back to the saved look). */
  preview(look: Look | null): void;
  buy(slot: Slot, key: string): Promise<{ ok: true } | { ok: false; message: string }>;
  wear(look: Look): Promise<{ ok: true } | { ok: false; message: string }>;
}

export default function Wardrobe({ a, say }: { a: WardrobeActions; say(t: string): void }) {
  const [tab, setTab] = useState<Tab>('hair');
  const [draft, setDraft] = useState<Look>(a.look);
  const [busy, setBusy] = useState(false);

  const unowned = useMemo(
    () => (['hair', 'top', 'hat', 'face'] as const).filter((sl) => !isOwned(sl, draft[sl], a.owned)).map((sl) => cosmetic(sl, draft[sl])!),
    [draft, a.owned],
  );
  const cost = unowned.reduce((n, c) => n + c.price, 0);
  const changed = (Object.keys(draft) as (keyof Look)[]).some((k) => draft[k] !== a.look[k]);

  const choose = async (next: Look) => {
    setDraft(next);
    a.preview(next);
    // everything owned: wear it straight away
    const allOwned = (['hair', 'top', 'hat', 'face'] as const).every((sl) => isOwned(sl, next[sl], a.owned));
    if (allOwned) {
      const r = await a.wear(next);
      if (!r.ok) say(r.message);
    }
  };

  const buyAndWear = async () => {
    if (busy) return;
    setBusy(true);
    for (const c of unowned) {
      const r = await a.buy(c.slot, c.key);
      if (!r.ok) { setBusy(false); say(r.message); return; }
    }
    const r = await a.wear(draft);
    setBusy(false);
    if (!r.ok) { say(r.message); return; }
    say(`${eulReul(unowned.map((c) => c.name).join(', '))} 샀어요!`);
  };

  const revert = () => { setDraft(a.look); a.preview(null); };

  return (
    <div className={s.wardrobe}>
      <div className={s.wardrobeTop}>
        <div className={s.avatarStage}><AvatarPreview look={draft} scale={3} /></div>
        <div className={s.wardrobeInfo}>
          {unowned.length > 0 ? (
            <>
              <span className={s.hint}>입어 보는 중: {unowned.map((c) => c.name).join(', ')}</span>
              <span className={s.row}>
                <button className={`${s.button} ${s.small}`} onClick={revert}>되돌리기</button>
                <button className={`${s.button} ${s.small} ${s.primary}`} disabled={busy || (!a.unlimited && cost > a.snowflakes)} onClick={buyAndWear}>
                  <PixelIcon name="snowflake" size={1} /> {cost} 사서 입기
                </button>
              </span>
              {!a.unlimited && cost > a.snowflakes && <span className={s.error}>눈송이가 {cost - a.snowflakes}개 모자라요.</span>}
            </>
          ) : (
            <span className={s.hint}>{changed ? '입는 중…' : '내 캐릭터예요. 아래에서 골라 입혀 보세요.'}</span>
          )}
        </div>
      </div>

      <div className={s.chips} role="tablist">
        {TABS.map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} aria-pressed={tab === k} className={s.chipButton} onClick={() => setTab(k)}>{label}</button>
        ))}
      </div>

      {tab === 'color' ? (
        <div className={s.colorRow}>
          {HAIR_COLORS.map((c) => (
            <button key={c.key} className={s.colorSwatch} aria-pressed={draft.hairColor === c.key} aria-label={c.name}
              style={{ background: c.color }} onClick={() => choose({ ...draft, hairColor: c.key })} />
          ))}
        </div>
      ) : (
        <div className={s.items}>
          {COSMETICS.filter((c) => c.slot === tab).map((c) => {
            const next = { ...draft, [c.slot]: c.key } as Look;
            const own = isOwned(c.slot, c.key, a.owned);
            return (
              <button key={c.key} className={s.item} aria-pressed={draft[c.slot] === c.key} onClick={() => choose(next)}>
                <span className={`${s.thumb} ${s.thumbLook}`}><AvatarPreview look={next} scale={2} /></span>
                <span className={s.itemName}>{c.name}</span>
                <span className={s.price}>{own ? (c.price === 0 ? '기본' : '보유') : <><PixelIcon name="snowflake" size={1} /> {c.price}</>}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
