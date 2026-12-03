'use client';
// Wishes to Santa. Only you can see them; from Christmas, Santa's reply is under each one.
import { useEffect, useState } from 'react';
import santa from '@/config/santa.json';
import { santaReply, type SantaBook } from '@/game/world/santa';
import PixelIcon from './PixelIcon';
import s from './ui.module.css';

export interface Wish { id: string; content: string; createdAt: string }
export interface WishBox { wishes: Wish[]; serverTime: string; unlockAt: string }

export interface WishActions {
  load(): Promise<WishBox>;
  make(content: string): Promise<{ ok: true } | { ok: false; message: string }>;
  remove(id: string): Promise<{ ok: true } | { ok: false; message: string }>;
  /** How Santa addresses you. */
  nickname: string;
}

const BOOK = santa as SantaBook;

export default function WishSheet({ actions, onClose, say }: { actions: WishActions; onClose(): void; say(t: string): void }) {
  const [box, setBox] = useState<WishBox | null>(null);
  const [failed, setFailed] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [flying, setFlying] = useState(0);

  const reload = () => actions.load().then(setBox).catch(() => setFailed(true));
  useEffect(() => { void reload(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const open = !!box && new Date(box.serverTime) >= new Date(box.unlockAt);
  const full = !!box && box.wishes.length >= BOOK.maxWishes;

  const send = async () => {
    const body = text.trim();
    if (!body || busy) return;
    setBusy(true);
    const r = await actions.make(body);
    setBusy(false);
    if (!r.ok) { say(r.message); return; }
    setText('');
    setFlying((n) => n + 1);
    say('소원이 북극으로 날아갔어요! 크리스마스에 산타 할아버지가 답장해 주실 거예요.');
    void reload();
  };

  const remove = async (w: Wish) => {
    const r = await actions.remove(w.id);
    if (!r.ok) { say(r.message); return; }
    void reload();
  };

  return (
    <div className={`${s.panel} ${s.sheet} ${s.tall}`} role="dialog" aria-label="산타에게 소원 빌기">
      <div className={s.sheetHead}>
        <span className={s.sheetTitle}><PixelIcon name="star" /> 산타에게 소원 빌기</span>
        <button className={`${s.button} ${s.small}`} onClick={onClose}>닫기</button>
      </div>
      {flying > 0 && <span key={flying} className={s.wishStar} aria-hidden><PixelIcon name="star" size={3} /></span>}
      <div className={s.scrollArea}>
        <p className={s.hint}>
          {open
            ? '산타 할아버지의 답장이 도착했어요!'
            : `소원은 나만 볼 수 있어요. 크리스마스(12월 25일 0시)에 산타 할아버지가 소원마다 답장을 보내 줘요. ${BOOK.maxWishes}개까지 빌 수 있어요.`}
        </p>

        {!open && box && !full && (
          <div className={s.stack}>
            <label className={s.field} htmlFor="wish-text">
              <span className={s.label}>내 소원 <span className={s.hint}>{text.length}/{BOOK.maxLength}</span></span>
              <textarea id="wish-text" className={s.textarea} rows={3} maxLength={BOOK.maxLength} value={text}
                placeholder="예: 내년에는 우리 가족 모두 건강했으면 좋겠어요" onChange={(e) => setText(e.target.value)} />
            </label>
            <button className={`${s.button} ${s.primary}`} disabled={busy || !text.trim()} onClick={send}>
              {busy ? '보내는 중…' : '소원 보내기'}
            </button>
          </div>
        )}
        {!open && full && <p className={s.hint}>소원 {BOOK.maxWishes}개를 다 빌었어요. 하나를 거두면 새로 빌 수 있어요.</p>}

        {failed && <p className={s.error}>소원을 불러오지 못했어요.</p>}
        {!box && !failed && <p className={s.hint}>불러오는 중…</p>}

        {box && box.wishes.length > 0 && (
          <ul className={s.wishList}>
            {[...box.wishes].reverse().map((w) => (
              <li key={w.id} className={s.wishCard}>
                <p className={s.wishText}>“{w.content}”</p>
                {open ? (
                  <div className={s.santaReply}>
                    <b>{actions.nickname || '친구'}에게</b>
                    <p>{santaReply(BOOK, w).text}</p>
                    <span className={s.hint}>{BOOK.sign}</span>
                  </div>
                ) : (
                  <span className={s.row}>
                    <span className={s.hint}><PixelIcon name="letter" size={1} /> 북극으로 가는 중 · 크리스마스에 답장이 와요</span>
                    <button className={`${s.button} ${s.small}`} onClick={() => remove(w)}>거두기</button>
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
