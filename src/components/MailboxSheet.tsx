'use client';
import { useEffect, useState } from 'react';
import type { Mailbox } from '@/lib/api';
import PixelIcon, { type IconName } from './PixelIcon';
import s from './ui.module.css';

const pad = (n: number) => String(n).padStart(2, '0');

function Remaining({ unlockAt, serverOffset }: { unlockAt: string; serverOffset: number }) {
  const [now, setNow] = useState(() => Date.now() + serverOffset);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now() + serverOffset), 1000);
    return () => clearInterval(id);
  }, [serverOffset]);
  const left = Math.max(0, Math.floor((new Date(unlockAt).getTime() - now) / 1000));
  const d = Math.floor(left / 86400);
  return (
    <span className={s.doneTitle}>
      D-{d} {pad(Math.floor((left % 86400) / 3600))}:{pad(Math.floor((left % 3600) / 60))}:{pad(left % 60)}
    </span>
  );
}

export default function MailboxSheet({ load, onClose }: { load: () => Promise<Mailbox | null>; onClose(): void }) {
  const [box, setBox] = useState<Mailbox | null | 'loading' | 'error'>('loading');
  const [offset, setOffset] = useState(0);
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    load()
      .then((b) => {
        if (b) setOffset(new Date(b.serverTime).getTime() - Date.now());
        setBox(b);
      })
      .catch(() => setBox('error'));
  }, [load]);

  return (
    <div className={`${s.panel} ${s.sheet} ${s.tall}`} role="dialog" aria-label="편지함">
      <div className={s.sheetHead}>
        <span className={s.sheetTitle}><PixelIcon name="mailbox" /> 편지함</span>
        <button className={`${s.button} ${s.small}`} onClick={onClose}>닫기</button>
      </div>
      {box === 'loading' && <p className={s.hint}>편지함을 여는 중…</p>}
      {box === 'error' && <p className={s.error}>편지함을 불러오지 못했어요. 잠시 후 다시 열어 주세요.</p>}
      {box && box !== 'loading' && box !== 'error' && box.locked && (
        <div className={s.doneBox}>
          <PixelIcon name="gift_red" size={5} />
          <p className={s.doneTitle}>받은 마음 {box.count}개</p>
          <p className={s.hint}>편지는 크리스마스 12월 25일 0시에 열 수 있어요. 그때까지는 누가 보냈는지도 비밀이에요.</p>
          <Remaining unlockAt={box.unlockAt} serverOffset={offset} />
        </div>
      )}
      {box && box !== 'loading' && box !== 'error' && !box.locked && (
        <div className={s.scrollArea}>
          <p className={s.hint}>메리 크리스마스! 당신에게 도착한 마음 {box.count}개를 열어보세요.</p>
          {box.messages.length === 0 && <p className={s.hint}>아직 도착한 편지가 없어요.</p>}
          {box.messages.map((m) => (
            <button key={m.id} className={s.letter} aria-expanded={open === m.id} onClick={() => setOpen(open === m.id ? null : m.id)}>
              <span className={s.letterHead}>
                <PixelIcon name={m.decoration as IconName} size={2} />
                <b>{m.senderName ?? '익명의 누군가'}</b>
                {m.kind && <span className={s.hint}>{m.kind}</span>}
              </span>
              {open === m.id && <span className={s.letterBody}>{m.content}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
