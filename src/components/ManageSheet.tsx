'use client';
import { useState } from 'react';
import letters from '@/config/letters.json';
import type { VillageState } from '@/game/world/types';
import s from './ui.module.css';

export interface ManageActions {
  save(p: { name?: string; isPublic?: boolean; acceptsMessages?: boolean; acceptsRandom?: boolean }): Promise<{ ok: true } | { ok: false; message: string }>;
  signOut(): Promise<void>;
  deleteAccount(): Promise<{ ok: boolean; message?: string }>;
}

interface Props {
  state: VillageState;
  url: string;
  actions: ManageActions;
  onClose(): void;
  say(text: string): void;
}

const CONFIRM_WORD = '삭제';

export default function ManageSheet({ state, url, actions, onClose, say }: Props) {
  const [name, setName] = useState(state.name);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [confirmText, setConfirmText] = useState('');

  const run = async (p: Parameters<ManageActions['save']>[0], done: string) => {
    setBusy(true);
    const r = await actions.save(p);
    setBusy(false);
    say(r.ok ? done : r.message);
  };

  const toggle = (label: string, value: boolean | undefined, key: 'isPublic' | 'acceptsMessages' | 'acceptsRandom', hint: string) => (
    <div className={s.toggle}>
      <span>
        {label}
        <br />
        <span className={s.hint}>{hint}</span>
      </span>
      <button
        className={s.switch}
        role="switch"
        aria-checked={value !== false}
        disabled={busy}
        onClick={() => run({ [key]: value === false }, `${label}: ${value === false ? '켬' : '끔'}`)}
      >
        {value === false ? '끔' : '켬'}
      </button>
    </div>
  );

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      say('마을 링크를 복사했어요.');
    } catch {
      say(`마을 주소: ${url}`);
    }
  };

  const remove = async () => {
    setBusy(true);
    const r = await actions.deleteAccount();
    setBusy(false);
    if (!r.ok) { say(r.message ?? '삭제하지 못했어요. 잠시 후 다시 시도해 주세요.'); return; }
    window.location.replace('/?deleted=1');
  };

  return (
    <div className={`${s.panel} ${s.sheet} ${s.tall}`} role="dialog" aria-label="마을 관리">
      <div className={s.sheetHead}>
        <span className={s.sheetTitle}>마을 관리</span>
        <button className={`${s.button} ${s.small}`} onClick={onClose}>닫기</button>
      </div>
      <div className={s.scrollArea}>
        <form
          className={s.field}
          onSubmit={(e) => { e.preventDefault(); if (name.trim() && name.trim() !== state.name) void run({ name: name.trim() }, '마을 이름을 바꿨어요.'); }}
        >
          <label className={s.label} htmlFor="manage-name">
            마을 이름 <span className={s.hint}>{name.length}/{letters.limits.villageName}</span>
          </label>
          <div className={s.row}>
            <input id="manage-name" className={s.input} value={name} maxLength={letters.limits.villageName} onChange={(e) => setName(e.target.value)} />
            <button type="submit" className={`${s.button} ${s.small}`} disabled={busy || !name.trim() || name.trim() === state.name}>저장</button>
          </div>
        </form>

        <div className={s.field}>
          <span className={s.label}>공유 링크</span>
          <div className={s.row}>
            <input className={s.input} value={url} readOnly aria-label="공유 링크" onFocus={(e) => e.currentTarget.select()} />
            <button className={`${s.button} ${s.small}`} onClick={copy}>복사</button>
          </div>
        </div>

        {toggle('마을 공개', state.isPublic, 'isPublic', '끄면 링크가 있어도 다른 사람이 들어올 수 없어요.')}
        {toggle('편지 받기', state.acceptsMessages, 'acceptsMessages', '끄면 새 편지를 받지 않아요. 받은 편지는 그대로예요.')}
        {toggle('모르는 사람의 편지 받기', state.acceptsRandom, 'acceptsRandom', '끄면 랜덤 편지가 내 마을로 오지 않아요.')}

        <p className={s.hint}>
          받은 편지 중 불편한 편지는 크리스마스에 편지함이 열린 뒤 숨기거나 신고할 수 있어요.{' '}
          <a className={s.inlineLink} href="/privacy">개인정보 처리방침</a>
        </p>

        <button className={s.button} disabled={busy} onClick={async () => { await actions.signOut(); window.location.replace('/'); }}>
          로그아웃
        </button>

        {!confirming ? (
          <button className={`${s.button} ${s.danger}`} onClick={() => setConfirming(true)}>계정과 마을 삭제</button>
        ) : (
          <div className={`${s.field} ${s.dangerBox}`}>
            <p className={s.error}>
              마을, 꾸민 물건, 받은 편지, 눈송이가 모두 지워지고 되돌릴 수 없어요. 내가 다른 마을에 보낸 편지는 받은 사람에게 남아요.
            </p>
            <label className={s.label} htmlFor="confirm-delete">계속하려면 &ldquo;{CONFIRM_WORD}&rdquo;를 입력해 주세요</label>
            <input id="confirm-delete" className={s.input} value={confirmText} onChange={(e) => setConfirmText(e.target.value)} />
            <div className={s.bar2}>
              <button className={`${s.button} ${s.danger}`} disabled={busy || confirmText.trim() !== CONFIRM_WORD} onClick={remove}>영구 삭제</button>
              <button className={s.button} onClick={() => { setConfirming(false); setConfirmText(''); }}>취소</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
