'use client';
// Visitor with their own village: give some snowflakes to this village's owner.
import { useState } from 'react';
import economy from '@/config/economy.json';
import PixelIcon from './PixelIcon';
import s from './ui.module.css';

export interface GiftActions {
  /** The visitor's own snowflakes. */
  balance: number;
  /** Operator account: any amount, no daily limit, never runs out. */
  unlimited?: boolean;
  send(amount: number): Promise<{ ok: true; balance: number; left: number } | { ok: false; message: string }>;
}

const ADMIN_AMOUNTS = [10, 50, 100, 500];
const ADMIN_MAX = 10000;

export default function GiftSheet({ to, actions, onClose, say }: { to: string; actions: GiftActions; onClose(): void; say(t: string): void }) {
  const unlimited = !!actions.unlimited;
  const amounts = unlimited ? ADMIN_AMOUNTS : economy.giftAmounts;
  const [amount, setAmount] = useState<number>(amounts[1] ?? amounts[0]);
  const [custom, setCustom] = useState('');
  const [balance, setBalance] = useState(actions.balance);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const chosen = unlimited && custom ? Number(custom) : amount;
  const valid = Number.isInteger(chosen) && chosen >= 1 && (unlimited ? chosen <= ADMIN_MAX : chosen <= balance);

  const send = async () => {
    if (busy || !valid) return;
    setBusy(true);
    setError(null);
    const r = await actions.send(chosen);
    setBusy(false);
    if (!r.ok) { setError(r.message); return; }
    setBalance(r.balance);
    say(`${to}님에게 눈송이 ${chosen}개를 선물했어요!`);
    onClose();
  };

  return (
    <div className={`${s.panel} ${s.sheet}`} role="dialog" aria-label="눈송이 선물하기">
      <div className={s.sheetHead}>
        <span className={s.sheetTitle}><PixelIcon name="snowflake" /> 눈송이 선물하기</span>
        <button className={`${s.button} ${s.small}`} onClick={onClose}>닫기</button>
      </div>
      <p className={s.hint}>
        <b>{to}</b>님이 마을을 꾸밀 수 있게 {unlimited ? '눈송이를 선물해요. 운영자 계정이라 제한 없이 보낼 수 있어요.' : `내 눈송이를 나눠 줘요. 하루에 ${economy.giftDailyLimit}개까지 선물할 수 있어요.`}
      </p>
      <div className={s.chips} role="radiogroup" aria-label="선물할 눈송이">
        {amounts.map((n) => (
          <button key={n} type="button" role="radio" aria-checked={!custom && amount === n} className={s.chipButton}
            disabled={!unlimited && n > balance} onClick={() => { setAmount(n); setCustom(''); }}>
            <PixelIcon name="snowflake" size={1} /> {n}
          </button>
        ))}
      </div>
      {unlimited && (
        <label className={s.field} htmlFor="gift-amount">
          <span className={s.label}>직접 입력 <span className={s.hint}>최대 {ADMIN_MAX}개</span></span>
          <input id="gift-amount" className={s.input} inputMode="numeric" pattern="[0-9]*" placeholder="예: 300" value={custom}
            onChange={(e) => setCustom(e.target.value.replace(/[^0-9]/g, '').slice(0, 5))} />
        </label>
      )}
      <span className={s.hint}>내 눈송이 {unlimited ? '∞' : `${balance}개`}</span>
      {error && <p className={s.error}>{error}</p>}
      <button className={`${s.button} ${s.primary}`} disabled={busy || !valid} onClick={send}>
        {busy ? '보내는 중…' : valid ? `눈송이 ${chosen}개 선물하기` : '보낼 개수를 확인해 주세요'}
      </button>
    </div>
  );
}
