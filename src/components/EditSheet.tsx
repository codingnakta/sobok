'use client';
import { ECONOMY, ITEMS, isWallItem, item } from '@/game/world/catalog';
import { refundFor } from '@/game/rules/placement';
import { SPRITE_BASE } from '@/game/assets/paths';
import type { PlacedObject, Scene } from '@/game/world/types';
import PixelIcon from './PixelIcon';
import Wardrobe, { type WardrobeActions } from './Wardrobe';
import { useEffect, useState } from 'react';
import { markSeen, useNew } from '@/lib/newBadges';
import NewDot from './NewDot';
import s from './ui.module.css';

interface Props {
  /** Only items for this place are offered. */
  scene: Scene;
  snowflakes: number;
  /** Bread from friends, for bread-only things. */
  bread?: number;
  /** Operator account: show ∞ instead of the number. */
  unlimited?: boolean;
  selectedItem: string | null;
  onSelectItem(key: string | null): void;
  ghost: { at: [number, number]; error: string | null } | null;
  onConfirm(): void;
  /** Turn the item being placed, or the selected object. */
  onRotate(): void;
  /** The item being placed can be turned here (wall items only at the corner). */
  canTurnGhost: boolean;
  selectedObject: PlacedObject | null;
  onRemove(): void;
  onDeselect(): void;
  onDone(): void;
  /** Character dress-up (owner and demo). */
  wardrobe?: WardrobeActions;
  /** Island: current size and a way to grow it. */
  land?: { size: [number, number]; expand(): void; busy: boolean };
  say?(t: string): void;
}

export default function EditSheet(p: Props) {
  const [tab, setTab] = useState<'place' | 'look'>('place');
  const [newLook, seeLook] = useNew('look');
  const [newLand] = useNew('land');
  // the land row has been seen once the sheet closes
  const sawLand = p.scene === 'outside' && !!p.land;
  useEffect(() => () => { if (sawLand) markSeen('land'); }, [sawLand]);
  const shop = ITEMS.filter((i) => !i.fixed && i.price !== null && (i.scene ?? 'outside') === p.scene);
  return (
    <div className={`${s.panel} ${s.sheet} ${tab === 'look' ? s.lookSheet : ''}`} role="dialog" aria-label="마을 꾸미기">
      <div className={s.sheetHead}>
        <span className={s.sheetTitle}>{tab === 'look' ? '캐릭터 꾸미기' : p.scene === 'cabin' ? '오두막 꾸미기' : '마을 꾸미기'}</span>
        <span className={s.price}>
          <PixelIcon name="snowflake" /> {p.unlimited ? '∞' : p.snowflakes}
          {shop.some((it) => it.currency === 'bread') && <> <PixelIcon name="croissant" /> {p.bread ?? 0}</>}
        </span>
        <button className={`${s.button} ${s.small}`} onClick={p.onDone}>완료</button>
      </div>

      {p.wardrobe && (
        <div className={s.sheetTabs} role="tablist">
          <button role="tab" aria-selected={tab === 'place'} aria-pressed={tab === 'place'} className={s.chipButton} onClick={() => setTab('place')}>
            {p.scene === 'cabin' ? '방 꾸미기' : '마을 꾸미기'}
          </button>
          <button role="tab" aria-selected={tab === 'look'} aria-pressed={tab === 'look'} className={s.chipButton}
            onClick={() => { seeLook(); setTab('look'); p.onSelectItem(null); p.onDeselect(); }}>
            <NewDot show={newLook} />
            캐릭터 꾸미기
          </button>
        </div>
      )}

      {tab === 'look' && p.wardrobe ? (
        <Wardrobe a={p.wardrobe} say={p.say ?? (() => {})} />
      ) : (<>
      {p.selectedObject ? (
        <SelectedObject obj={p.selectedObject} onRemove={p.onRemove} onDeselect={p.onDeselect} onRotate={p.onRotate} />
      ) : p.selectedItem && p.ghost ? (
        <div className={s.row}>
          {p.ghost.error ? <span className={s.error}>{p.ghost.error}</span> : <span className={s.hint}>여기에 둘까요?</span>}
          <span className={s.row}>
            <button className={`${s.button} ${s.small}`} onClick={() => p.onSelectItem(null)}>취소</button>
            {p.canTurnGhost && (
              <button className={`${s.button} ${s.small}`} onClick={p.onRotate} aria-label="돌리기">돌리기</button>
            )}
            <button className={`${s.button} ${s.small} ${s.primary}`} disabled={!!p.ghost.error} onClick={p.onConfirm}>
              놓기 <PixelIcon name={item(p.selectedItem).currency === 'bread' ? 'croissant' : 'snowflake'} size={1} /> {item(p.selectedItem).price}
            </button>
          </span>
        </div>
      ) : (
        <span className={s.hint}>
          {p.selectedItem
            ? isWallItem(p.selectedItem)
              ? '뒤쪽 벽에 붙은 바닥 칸을 누르면 그 벽에 걸려요.'
              : `${p.scene === 'cabin' ? '방' : '섬'}에서 놓을 곳을 눌러 주세요.`
            : `아이템을 고르거나, ${p.scene === 'cabin' ? '방' : '섬'}의 물건을 눌러 옮기거나 치울 수 있어요.`}
        </span>
      )}

      {p.scene === 'outside' && p.land && !p.selectedItem && !p.selectedObject && (
        <div className={s.landRow}>
          <NewDot show={newLand} />
          <span className={s.hint}>
            <b>땅 넓히기</b> {p.land.size[0]}×{p.land.size[1]} → {p.land.size[0] + 1}×{p.land.size[1] + 1}
          </span>
          {p.land.size[0] >= ECONOMY.maxIslandSize ? (
            <span className={s.hint}>가장 큰 섬이에요</span>
          ) : (
            <button className={`${s.button} ${s.small}`} disabled={p.land.busy || (!p.unlimited && p.snowflakes < ECONOMY.expandPrice)} onClick={p.land.expand}>
              <PixelIcon name="snowflake" size={1} /> {ECONOMY.expandPrice} 넓히기
            </button>
          )}
        </div>
      )}
      <div className={s.items}>
        {shop.map((it) => (
          <button
            key={it.key}
            className={s.item}
            aria-pressed={p.selectedItem === it.key}
            disabled={(it.price ?? 0) > (it.currency === 'bread' ? p.bread ?? 0 : p.unlimited ? Infinity : p.snowflakes) && p.selectedItem !== it.key}
            onClick={() => p.onSelectItem(p.selectedItem === it.key ? null : it.key)}
          >
            <span className={s.thumb}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`${SPRITE_BASE}${it.sprite}.png`} alt="" />
            </span>
            <span className={s.itemName}>{it.name}</span>
            <span className={s.price}><PixelIcon name={it.currency === 'bread' ? 'croissant' : 'snowflake'} size={1} /> {it.price}</span>
          </button>
        ))}
      </div>
      </>)}
    </div>
  );
}

function SelectedObject({ obj, onRemove, onDeselect, onRotate }: { obj: PlacedObject; onRemove(): void; onDeselect(): void; onRotate(): void }) {
  const def = item(obj.item);
  return (
    <div className={s.row}>
      <span className={s.hint}>
        <b>{def.name}</b> · 옮길 곳을 눌러 주세요
      </span>
      <span className={s.row}>
        <button className={`${s.button} ${s.small}`} onClick={onDeselect}>닫기</button>
        {def.rotatable && !isWallItem(obj.item) && <button className={`${s.button} ${s.small}`} onClick={onRotate}>돌리기</button>}
        {!def.fixed && (
          <button className={`${s.button} ${s.small}`} onClick={onRemove}>
            치우기 +{refundFor(obj.item)}
          </button>
        )}
      </span>
    </div>
  );
}
