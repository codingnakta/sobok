'use client';
import { CATEGORIES, ECONOMY, ITEMS, isWallItem, item } from '@/game/world/catalog';
import { SPRITE_BASE } from '@/game/assets/paths';
import type { PendingCost, PlacedObject, Scene } from '@/game/world/types';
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
  /** Cabin: room size, a way to grow it, and the door-and-windows mode. */
  room?: { size: number; expand(): void; busy: boolean; layoutMode: 'window' | 'door' | null; setLayout?(m: 'window' | 'door' | null): void };
  say?(t: string): void;
  /** How many of an item wait in the storage box (free to place). */
  stored?(key: string): number;
  /** What the things placed but not bought yet will cost. */
  pending?: PendingCost;
  /** Buy everything placed (on 완료); resolves true when done. */
  onBuy?(): Promise<boolean>;
  /** Take back everything placed but not bought. */
  onDiscard?(): void;
  /** Put everything here into the storage box. */
  onStoreAll?(): void;
}

export default function EditSheet(p: Props) {
  const [tab, setTab] = useState<'place' | 'look'>('place');
  const [newLook, seeLook] = useNew('look');
  const [newLand] = useNew('land');
  const [newRoom] = useNew('room');
  const sawRoom = p.scene === 'cabin' && !!p.room;
  useEffect(() => () => { if (sawRoom) markSeen('room'); }, [sawRoom]);
  const layout = p.scene === 'cabin' && !!p.room?.layoutMode;
  // the land row has been seen once the sheet closes
  const sawLand = p.scene === 'outside' && !!p.land;
  useEffect(() => () => { if (sawLand) markSeen('land'); }, [sawLand]);
  const stored = (k: string) => p.stored?.(k) ?? 0;
  // things in the storage box first
  const shop = ITEMS.filter((i) => !i.fixed && i.price !== null && (i.scene ?? 'outside') === p.scene);
  const [asking, setAsking] = useState<'buy' | 'storeAll' | null>(null);
  const [shopTab, setShopTab] = useState<'shop' | 'storage'>('shop');
  const inBox = shop.filter((it) => stored(it.key) > 0);
  const storedTotal = inBox.reduce((n, it) => n + stored(it.key), 0);
  const [category, setCategory] = useState<string | null>(null);
  const cats = CATEGORIES[p.scene].filter((c) => shop.some((it) => it.category === c));
  const list = shopTab === 'storage' ? inBox : category ? shop.filter((it) => it.category === category) : shop;
  const [buying, setBuying] = useState(false);
  const pending = p.pending;
  const done = () => {
    if (pending && pending.count > 0) { setAsking('buy'); p.onSelectItem(null); p.onDeselect(); return; }
    p.onDone();
  };
  const buy = async () => {
    if (!p.onBuy || buying) return;
    setBuying(true);
    const ok = await p.onBuy();
    setBuying(false);
    if (ok) { setAsking(null); p.onDone(); }
  };
  return (
    <div className={`${s.panel} ${s.sheet} ${s.lookSheet}`} role="dialog" aria-label="마을 꾸미기">
      <div className={s.sheetHead}>
        <span className={s.sheetTitle}>{tab === 'look' ? '캐릭터 꾸미기' : p.scene === 'cabin' ? '오두막 꾸미기' : '마을 꾸미기'}</span>
        <span className={s.price}>
          <PixelIcon name="snowflake" /> {p.unlimited ? '∞' : p.snowflakes}
          {shop.some((it) => it.currency === 'bread') && <> <PixelIcon name="croissant" /> {p.bread ?? 0}</>}
        </span>
        <button className={`${s.button} ${s.small} ${pending?.count ? s.primary : ''}`} onClick={done}>완료{pending?.count ? ` (${pending.count})` : ''}</button>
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

      {asking === 'buy' && pending ? (
        <div className={s.confirmBox}>
          <b>새로 놓은 물건 {pending.count}개를 살까요?</b>
          <span className={s.hint}>
            {pending.snow > 0 && <><PixelIcon name="snowflake" size={1} /> {pending.snow} </>}
            {pending.bread > 0 && <><PixelIcon name="croissant" size={1} /> {pending.bread} </>}
            {pending.snow === 0 && pending.bread === 0 && '모두 보관함에서 꺼낸 거라 무료예요.'}
            {pending.fromStorage > 0 && (pending.snow > 0 || pending.bread > 0) && ` · 보관함에서 ${pending.fromStorage}개는 무료`}
          </span>
          <span className={s.row}>
            <button className={`${s.button} ${s.small}`} onClick={() => { p.onDiscard?.(); setAsking(null); p.onDone(); }}>안 사고 빼기</button>
            <button className={`${s.button} ${s.small}`} onClick={() => setAsking(null)}>더 꾸미기</button>
            <button className={`${s.button} ${s.small} ${s.primary}`} disabled={buying} onClick={buy}>{buying ? '사는 중…' : '사기'}</button>
          </span>
        </div>
      ) : asking === 'storeAll' ? (
        <div className={s.confirmBox}>
          <b>{p.scene === 'cabin' ? '방' : '섬'}에 있는 물건을 모두 보관함에 넣을까요?</b>
          <span className={s.hint}>넣은 물건은 언제든 다시 꺼내 놓을 수 있어요(무료). 소원 트리는 그대로 있어요.</span>
          <span className={s.row}>
            <button className={`${s.button} ${s.small}`} onClick={() => setAsking(null)}>취소</button>
            <button className={`${s.button} ${s.small} ${s.primary}`} onClick={() => { setAsking(null); p.onStoreAll?.(); }}>모두 넣기</button>
          </span>
        </div>
      ) : null}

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
              {stored(p.selectedItem) > 0
                ? '놓기 (보관함)'
                : <>놓기 <PixelIcon name={item(p.selectedItem).currency === 'bread' ? 'croissant' : 'snowflake'} size={1} /> {item(p.selectedItem).price}</>}
            </button>
          </span>
        </div>
      ) : p.selectedItem ? (
        <span className={s.hint}>
          {isWallItem(p.selectedItem)
            ? '뒤쪽 벽에 붙은 바닥 칸을 누르면 그 벽에 걸려요.'
            : item(p.selectedItem).brush
            ? '칸을 톡톡 누르는 대로 바로 깔려요. 방금 깐 칸을 다시 누르면 지워져요.'
            : `${p.scene === 'cabin' ? '방' : '섬'}에서 놓을 곳을 눌러 주세요.`}
        </span>
      ) : null}

      {!p.selectedItem && !p.selectedObject && (
        <div className={s.shopTabs} role="tablist" aria-label="상점과 보관함">
          <button role="tab" aria-selected={shopTab === 'shop'} aria-pressed={shopTab === 'shop'} className={s.chipButton} onClick={() => setShopTab('shop')}>
            상점
          </button>
          <button role="tab" aria-selected={shopTab === 'storage'} aria-pressed={shopTab === 'storage'} className={s.chipButton} onClick={() => setShopTab('storage')}>
            보관함 {storedTotal > 0 ? storedTotal : ''}
          </button>
          <span className={s.hint}>{shopTab === 'shop' ? '고른 건 완료할 때 한꺼번에 사요' : '꺼내 놓는 건 무료예요'}</span>
        </div>
      )}
      {!p.ghost && !p.selectedObject && shopTab === 'shop' && !layout && (
        <div className={s.catRow} role="tablist" aria-label="종류">
          {[null, ...cats].map((c) => (
            <button key={c ?? 'all'} role="tab" aria-selected={category === c} aria-pressed={category === c} className={`${s.chipButton} ${s.catChip}`} onClick={() => setCategory(c)}>
              {c ?? '전체'}
            </button>
          ))}
        </div>
      )}


      {!p.selectedItem && !p.selectedObject && p.scene === 'cabin' && p.room && (
        <div className={s.toolRow}>
          {p.onStoreAll && !layout && (
            <button className={`${s.button} ${s.small}`} onClick={() => setAsking('storeAll')}>모두 집어넣기</button>
          )}
          {!layout && (
            <div className={s.landRow}>
              <NewDot show={newRoom} />
              <span className={s.hint}>방 {p.room.size}×{p.room.size}</span>
              {p.room.size >= ECONOMY.maxCabinSize ? (
                <span className={s.hint}>가장 커요</span>
              ) : (
                <button className={`${s.button} ${s.small}`} disabled={p.room.busy || (!p.unlimited && p.snowflakes < ECONOMY.cabinExpandPrice)} onClick={p.room.expand}>
                  넓히기 <PixelIcon name="snowflake" size={1} /> {ECONOMY.cabinExpandPrice}
                </button>
              )}
            </div>
          )}
          {p.room.setLayout && !layout && (
            <button className={`${s.button} ${s.small}`} onClick={() => p.room!.setLayout!('window')}>문·창문</button>
          )}
          {p.room.setLayout && layout && (<>
            <button className={s.chipButton} aria-pressed={p.room.layoutMode === 'window'} onClick={() => p.room!.setLayout!('window')}>창문 달기·떼기</button>
            <button className={s.chipButton} aria-pressed={p.room.layoutMode === 'door'} onClick={() => p.room!.setLayout!('door')}>문 옮기기</button>
            <button className={`${s.button} ${s.small}`} onClick={() => p.room!.setLayout!(null)}>다 됐어요</button>
          </>)}
        </div>
      )}

      {!p.selectedItem && !p.selectedObject && p.scene === 'outside' && (p.onStoreAll || p.land) && (
        <div className={s.toolRow}>
          {p.onStoreAll && (
            <button className={`${s.button} ${s.small}`} onClick={() => setAsking('storeAll')}>모두 집어넣기</button>
          )}
          {p.scene === 'outside' && p.land && (
            <div className={s.landRow}>
              <NewDot show={newLand} />
              <span className={s.hint}>땅 {p.land.size[0]}×{p.land.size[1]}</span>
              {p.land.size[0] >= ECONOMY.maxIslandSize ? (
                <span className={s.hint}>가장 커요</span>
              ) : (
                <button className={`${s.button} ${s.small}`} disabled={p.land.busy || (!p.unlimited && p.snowflakes < ECONOMY.expandPrice)} onClick={p.land.expand}>
                  넓히기 <PixelIcon name="snowflake" size={1} /> {ECONOMY.expandPrice}
                </button>
              )}
            </div>
          )}
        </div>
      )}
      {layout ? (
        <p className={`${s.hint} ${s.emptyBox}`}>{p.room?.layoutMode === 'door'
          ? '오른쪽 뒤 벽에서 문을 달 자리를 눌러요. 그 자리에 창문이 있었다면 문으로 바뀌어요.'
          : '벽을 누르면 창문이 생기고, 창문을 다시 누르면 떼어져요. 벽 장식이 걸린 자리는 먼저 장식을 옮겨 주세요.'}</p>
      ) : shopTab === 'storage' && inBox.length === 0 && !p.selectedItem ? (
        <p className={`${s.hint} ${s.emptyBox}`}>보관함이 비어 있어요. 놓인 물건을 눌러 집어넣거나 &lsquo;모두 집어넣기&rsquo;를 눌러 보세요.</p>
      ) : (
      <div className={s.items}>
        {list.map((it) => (
          <button
            key={it.key}
            className={s.item}
            aria-pressed={p.selectedItem === it.key}
            disabled={stored(it.key) === 0 && (it.price ?? 0) > (it.currency === 'bread' ? p.bread ?? 0 : p.unlimited ? Infinity : p.snowflakes) && p.selectedItem !== it.key}
            onClick={() => p.onSelectItem(p.selectedItem === it.key ? null : it.key)}
          >
            <span className={s.thumb}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`${SPRITE_BASE}${it.sprite}.png`} alt="" />
            </span>
            <span className={s.itemName}>{it.name}</span>
            {shopTab === 'storage'
              ? <span className={s.storedTag}>{stored(it.key)}개 있어요</span>
              : <span className={s.price}>
                  <PixelIcon name={it.currency === 'bread' ? 'croissant' : 'snowflake'} size={1} /> {it.price}
                  {stored(it.key) > 0 && <span className={s.storedTag}> · 보관 {stored(it.key)}</span>}
                </span>}
          </button>
        ))}
      </div>
      )}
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
            {obj.pending ? '빼기' : '집어넣기'}
          </button>
        )}
      </span>
    </div>
  );
}
