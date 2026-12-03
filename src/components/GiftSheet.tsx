'use client';
// Visitor with their own village: give some snowflakes to this village's owner.
import { useState } from 'react';
import economy from '@/config/economy.json';
import PixelIcon from './PixelIcon';
import s from './ui.module.css';

export interface GiftActions {
  /** The visitor's own snowflakes. */
  balance: number;
  send(amount: number): Promise<{ ok: true; balance: number; left: number } | { ok: false; message: string }>;
}

export default function GiftSheet({ to, actions, onClose, say }: { to: string; actions: GiftActions; onClose(): void; say(t: string): void }) {
  const [amount, setAmount] = useState<number>(economy.giftAmounts[1] ?? 1);
  const [balance, setBalance] = useState(actions.balance);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    const r = await actions.send(amount);
    setBusy(false);
    if (!r.ok) { setError(r.message); return; }
    setBalance(r.balance);
    say(`${to}님에게 눈송이 ${amount}개를 선물했어요!`);
    onClose();
  };

  return (
    <div className={`${s.panel} ${s.sheet}`} role="dialog" aria-label="눈송이 선물하기">
      <div className={s.sheetHead}>
        <span className={s.sheetTitle}><PixelIcon name="snowflake" /> 눈송이 선물하기</span>
        <button className={`${s.button} ${s.small}`} onClick={onClose}>닫기</button>
      </div>
      <p className={s.hint}>
        <b>{to}</b>님이 마을을 꾸밀 수 있게 내 눈송이를 나눠 줘요. 하루에 {economy.giftDailyLimit}개까지 선물할 수 있어요.
      </p>
      <div className={s.chips} role="radiogroup" aria-label="선물할 눈송이">
        {economy.giftAmounts.map((n) => (
          <button key={n} type="button" role="radio" aria-checked={amount === n} className={s.chipButton}
            disabled={n > balance} onClick={() => setAmount(n)}>
            <PixelIcon name="snowflake" size={1} /> {n}
          </button>
        ))}
      </div>
      <span className={s.hint}>내 눈송이 {balance}개</span>
      {error && <p className={s.error}>{error}</p>}
      <button className={`${s.button} ${s.primary}`} disabled={busy || amount > balance} onClick={send}>
        {busy ? '보내는 중…' : `눈송이 ${amount}개 선물하기`}
      </button>
    </div>
  );
}
