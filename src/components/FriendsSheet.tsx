'use client';
// Friend villages and villages you visited recently.
import { useEffect, useState } from 'react';
import type { VillageLink } from '@/lib/recent';
import { useBlizzard } from './Blizzard';
import { useNew } from '@/lib/newBadges';
import NewDot from './NewDot';
import PixelIcon from './PixelIcon';
import { eulReul } from '@/lib/korean';
import s from './ui.module.css';

const PER_PAGE = 3;
const RECENT = 2;

export interface FriendsActions {
  /** Signed in with a village: the list lives on the server and friends can be added. */
  canFriend: boolean;
  load(): Promise<VillageLink[]>;
  setFriend(slug: string, on: boolean): Promise<boolean>;
}

export default function FriendsSheet({ actions, myVillageHref, currentSlug, onClose, say }: {
  actions: FriendsActions;
  myVillageHref: string;
  /** The village on screen (the blizzard goes somewhere else). */
  currentSlug?: string;
  onClose(): void;
  say(t: string): void;
}) {
  const blizzard = useBlizzard(say, currentSlug);
  const [newBlizzard, seeBlizzard] = useNew('blizzard');
  const [list, setList] = useState<VillageLink[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    actions.load().then(setList).catch(() => setFailed(true));
  }, [actions]);

  const toggle = async (v: VillageLink) => {
    const on = !v.isFriend;
    const ok = await actions.setFriend(v.slug, on);
    if (!ok) { say('잠시 문제가 생겼어요. 다시 시도해 주세요.'); return; }
    setList((l) => l && l.map((x) => (x.slug === v.slug ? { ...x, isFriend: on } : x)));
    say(on ? `${eulReul(v.name)} 친구 마을에 추가했어요.` : `${eulReul(v.name)} 친구 마을에서 뺐어요.`);
  };

  const friends = list?.filter((v) => v.isFriend) ?? [];
  // only the two latest visits; friends three to a page
  const recent = (list?.filter((v) => !v.isFriend) ?? []).slice(0, RECENT);
  const pages = Math.max(1, Math.ceil(friends.length / PER_PAGE));
  const [page, setPage] = useState(0);
  const shown = friends.slice(Math.min(page, pages - 1) * PER_PAGE, Math.min(page, pages - 1) * PER_PAGE + PER_PAGE);
  const row = (v: VillageLink) => (
    <li key={v.slug} className={s.villageRow}>
      <a className={s.villageLink} href={`/v/${v.slug}`}>
        <b className={s.villageRowName}>{v.name}</b>
        <span className={s.hint}>
          {v.ownerNickname ? `${v.ownerNickname}의 마을` : ''}
          {v.messageCount !== undefined ? ` · 마음 ${v.messageCount}` : ''}
        </span>
      </a>
      {actions.canFriend && (
        <button className={`${s.button} ${s.small}`} aria-pressed={v.isFriend} aria-label={v.isFriend ? '친구 마을에서 빼기' : '친구 마을로 추가'} onClick={() => toggle(v)}>
          <PixelIcon name={v.isFriend ? 'star' : 'star_off'} />
        </button>
      )}
    </li>
  );

  return (
    <div className={`${s.panel} ${s.sheet} ${s.tall}`} role="dialog" aria-label="친구 마을">
      <div className={s.sheetHead}>
        <span className={s.sheetTitle}><PixelIcon name="friends" /> 친구 마을</span>
        <button className={`${s.button} ${s.small}`} onClick={onClose}>닫기</button>
      </div>
      <div className={s.scrollArea}>
        <button className={`${s.button} ${s.primary}`} onClick={() => { seeBlizzard(); void blizzard.ride(); }} disabled={blizzard.riding}>
          <NewDot show={newBlizzard} />
          <PixelIcon name="snowflake" /> 눈보라 타고 아무 마을 가기
        </button>
        {blizzard.overlay}
        {failed &&  <p className={s.error}>목록을 불러오지 못했어요.</p>}
        {!list && !failed && <p className={s.hint}>불러오는 중…</p>}
        {list && list.length === 0 && (
          <p className={s.hint}>아직 가 본 마을이 없어요. 친구가 보내 준 마을 링크를 열면 여기에 모여요.</p>
        )}
        {friends.length > 0 && (
          <>
            <h3 className={s.listTitle}>친구</h3>
            <ul className={s.villageList}>{shown.map(row)}</ul>
            {pages > 1 && (
              <div className={s.pager}>
                <button className={`${s.button} ${s.small}`} aria-label="이전 친구" disabled={page <= 0} onClick={() => setPage((p) => Math.max(0, p - 1))}>◀</button>
                <span className={s.hint}>{Math.min(page, pages - 1) + 1} / {pages}</span>
                <button className={`${s.button} ${s.small}`} aria-label="다음 친구" disabled={page >= pages - 1} onClick={() => setPage((p) => Math.min(pages - 1, p + 1))}>▶</button>
              </div>
            )}
          </>
        )}
        {recent.length > 0 && (
          <>
            <h3 className={s.listTitle}>최근에 가 본 마을</h3>
            <ul className={s.villageList}>{recent.map(row)}</ul>
          </>
        )}
        {!actions.canFriend && (
          <p className={s.hint}>
            <a className={s.inlineLink} href={myVillageHref}>내 마을을 만들면</a> 친구 마을로 추가하고, 다른 기기에서도 목록을 볼 수 있어요.
          </p>
        )}
      </div>
    </div>
  );
}
