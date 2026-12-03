'use client';
// Christmas morning: lights come on, a gift opens, and letters are read one by one.
import { useEffect, useState } from 'react';
import type { MailboxMessage } from '@/lib/api';
import PixelIcon, { type IconName } from './PixelIcon';
import BreadNote from './BreadNote';
import s from './ui.module.css';

interface Props {
  messages: MailboxMessage[];
  onStart(): void;
  onRead(id: string): void;
  onDone(openMailbox: boolean): void;
}

type Step = 'intro' | 'gift' | 'letters';

export default function RevealOverlay({ messages, onStart, onRead, onDone }: Props) {
  const [step, setStep] = useState<Step>('intro');
  const [index, setIndex] = useState(0);

  useEffect(() => {
    onStart();
  }, [onStart]);

  useEffect(() => {
    if (step !== 'gift') return;
    const t = setTimeout(() => setStep('letters'), 1600);
    return () => clearTimeout(t);
  }, [step]);

  const current = messages[index];
  useEffect(() => {
    if (step === 'letters' && current && !current.isRead) onRead(current.id);
  }, [step, current, onRead]);

  return (
    <div className={s.reveal} role="dialog" aria-label="크리스마스 편지 열기">
      {step === 'intro' && (
        <div className={`${s.panel} ${s.revealCard}`}>
          <p className={s.revealTitle}>메리 크리스마스!</p>
          <p className={s.lead}>당신에게 도착한 마음들을 이제 열어보세요.</p>
          <p className={s.hint}>도착한 마음 {messages.length}개</p>
          <div className={s.stack}>
            <button className={`${s.button} ${s.primary}`} onClick={() => setStep(messages.length ? 'gift' : 'letters')}>
              <PixelIcon name="gift_red" /> 선물 열기
            </button>
            <button className={s.button} onClick={() => onDone(false)}>건너뛰기</button>
          </div>
        </div>
      )}

      {step === 'gift' && (
        <div className={s.giftStage} aria-hidden="true">
          <div className={s.giftLid}><PixelIcon name="gift_lid" size={12} /></div>
          <div className={s.giftBox}><PixelIcon name="gift_box" size={12} /></div>
        </div>
      )}

      {step === 'letters' && (
        <div className={`${s.panel} ${s.revealCard}`}>
          {current ? (
            <>
              <div className={s.letterHead}>
                <PixelIcon name={current.decoration as IconName} size={3} />
                <span>
                  <b>{current.senderName ?? '익명의 누군가'}</b>
                  {current.kind && <span className={s.hint}> · {current.kind}</span>}
                </span>
                <span className={s.hint} style={{ marginLeft: 'auto' }}>{index + 1} / {messages.length}</span>
              </div>
              <p className={s.letterBody}>{current.content}</p>
              <BreadNote bread={current.bread} />
              <div className={s.bar2}>
                <button className={s.button} disabled={index === 0} onClick={() => setIndex(index - 1)}>이전</button>
                {index < messages.length - 1 ? (
                  <button className={`${s.button} ${s.primary}`} onClick={() => setIndex(index + 1)}>다음 편지</button>
                ) : (
                  <button className={`${s.button} ${s.primary}`} onClick={() => onDone(true)}>편지함 보기</button>
                )}
              </div>
              <button className={`${s.button} ${s.small}`} onClick={() => onDone(false)}>마을로 돌아가기</button>
            </>
          ) : (
            <>
              <p className={s.lead}>올해는 아직 도착한 편지가 없어요.</p>
              <p className={s.hint}>마을 링크를 친구들에게 보내 보세요. 편지는 크리스마스가 지나도 계속 받을 수 있어요.</p>
              <button className={`${s.button} ${s.primary}`} onClick={() => onDone(false)}>마을로 돌아가기</button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
