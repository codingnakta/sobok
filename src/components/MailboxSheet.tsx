'use client';
import { useEffect, useState } from 'react';
import type { Mailbox, MailboxMessage } from '@/lib/api';
import PixelIcon, { type IconName } from './PixelIcon';
import BreadNote from './BreadNote';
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

interface Props {
  load: () => Promise<Mailbox | null>;
  onRead?: (id: string) => Promise<void> | void;
  onHide?: (id: string, report: boolean) => Promise<boolean>;
  onClose(): void;
}

export default function MailboxSheet({ load, onRead, onHide, onClose }: Props) {
  const [box, setBox] = useState<Mailbox | null | 'loading' | 'error'>('loading');
  const [offset, setOffset] = useState(0);
  const [open, setOpen] = useState<string | null>(null);
  const [confirmReport, setConfirmReport] = useState<string | null>(null);
  const [messages, setMessages] = useState<MailboxMessage[]>([]);

  useEffect(() => {
    load()
      .then((b) => {
        if (b) setOffset(new Date(b.serverTime).getTime() - Date.now());
        if (b && !b.locked) setMessages(b.messages);
        setBox(b);
      })
      .catch(() => setBox('error'));
  }, [load]);

  const toggle = (m: MailboxMessage) => {
    setConfirmReport(null);
    if (open === m.id) { setOpen(null); return; }
    setOpen(m.id);
    if (!m.isRead) {
      setMessages((list) => list.map((x) => (x.id === m.id ? { ...x, isRead: true } : x)));
      void onRead?.(m.id);
    }
  };

  const hide = async (id: string, report: boolean) => {
    if (!onHide) return;
    if (await onHide(id, report)) {
      setMessages((list) => list.filter((x) => x.id !== id));
      setOpen(null);
      setConfirmReport(null);
    }
  };

  const unread = messages.filter((m) => !m.isRead).length;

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
          <p className={s.hint}>
            메리 크리스마스! 도착한 마음 {messages.length}개{unread ? ` · 아직 안 읽은 편지 ${unread}개` : ''}
          </p>
          {messages.length === 0 && <p className={s.hint}>아직 도착한 편지가 없어요.</p>}
          {messages.map((m) => (
            <div key={m.id} className={s.letter} data-unread={!m.isRead}>
              <button className={s.letterToggle} aria-expanded={open === m.id} onClick={() => toggle(m)}>
                <span className={s.letterHead}>
                  <PixelIcon name={m.decoration as IconName} size={2} />
                  <b>{m.senderName ?? '익명의 누군가'}</b>
                  {m.kind && <span className={s.hint}>{m.kind}</span>}
                  {m.bread && <PixelIcon name={m.bread as IconName} size={2} />}
                  {!m.isRead && <span className={s.unreadDot} aria-label="안 읽음" />}
                </span>
              </button>
              {open === m.id && (
                <>
                  <span className={s.letterBody}>{m.content}</span>
                  <BreadNote bread={m.bread} />
                  {onHide && (
                    <span className={s.letterActions}>
                      {confirmReport === m.id ? (
                        <>
                          <span className={s.hint}>이 편지를 신고하고 숨길까요?</span>
                          <button className={`${s.button} ${s.small}`} onClick={() => setConfirmReport(null)}>취소</button>
                          <button className={`${s.button} ${s.small} ${s.primary}`} onClick={() => hide(m.id, true)}>신고</button>
                        </>
                      ) : (
                        <>
                          <button className={`${s.button} ${s.small}`} onClick={() => hide(m.id, false)}>숨기기</button>
                          <button className={`${s.button} ${s.small}`} onClick={() => setConfirmReport(m.id)}>신고하기</button>
                        </>
                      )}
                    </span>
                  )}
                </>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
