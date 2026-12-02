'use client';
import { useEffect, useState } from 'react';
import { canPromptInstall, detectPlatform, onInstallAvailable, openInExternalBrowser, promptInstall, type InstallPlatform } from '@/lib/install';
import s from './ui.module.css';

const KEY = 'sobok.install.dismissed.v1';

/** Shown once, a moment after the first visit: how to keep 소복소복 on the home screen. */
export default function InstallHint() {
  const [platform, setPlatform] = useState<InstallPlatform | null>(null);
  const [promptable, setPromptable] = useState(false);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (process.env.NEXT_PUBLIC_PREVIEW === '1') return;
    try {
      if (localStorage.getItem(KEY)) return;
    } catch {
      // storage blocked: still show it once for this visit
    }
    setPlatform(detectPlatform());
    setPromptable(canPromptInstall());
    const off = onInstallAvailable(() => setPromptable(canPromptInstall()));
    const t = setTimeout(() => setVisible(true), 1800);
    return () => { off(); clearTimeout(t); };
  }, []);

  const dismiss = () => {
    setVisible(false);
    try { localStorage.setItem(KEY, '1'); } catch { /* ignore */ }
  };

  if (!visible || !platform || platform === 'installed') return null;
  if (platform === 'other' && !promptable) return null;

  let body: React.ReactNode;
  let action: React.ReactNode = null;
  if (promptable) {
    body = '홈 화면에 소복소복을 두면 앱처럼 바로 열 수 있어요.';
    action = (
      <button className={`${s.button} ${s.small} ${s.primary}`} onClick={async () => { await promptInstall(); dismiss(); }}>
        앱 설치
      </button>
    );
  } else if (platform === 'ios-safari') {
    body = <>아래 <b>공유</b> 버튼(네모에 위쪽 화살표)을 누르고 <b>홈 화면에 추가</b>를 고르면 앱처럼 쓸 수 있어요.</>;
  } else if (platform === 'ios-other') {
    body = <>앱처럼 쓰려면 <b>사파리</b>에서 이 주소를 열고, 공유 버튼에서 <b>홈 화면에 추가</b>를 골라 주세요.</>;
  } else if (platform === 'kakaotalk') {
    body = '카카오톡 안에서는 홈 화면에 추가할 수 없어요. 기본 브라우저로 열어 주세요.';
    action = <button className={`${s.button} ${s.small}`} onClick={openInExternalBrowser}>브라우저로 열기</button>;
  } else {
    body = <>이 앱 안에서는 홈 화면에 추가할 수 없어요. 오른쪽 위 메뉴에서 <b>다른 브라우저로 열기</b>를 눌러 주세요.</>;
  }

  return (
    <div className={`${s.panel} ${s.installHint}`} role="dialog" aria-label="홈 화면에 추가하기">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/icons/icon-192.png" alt="" width={40} height={40} className={s.installIcon} />
      <p className={s.installText}>{body}</p>
      <div className={s.installActions}>
        {action}
        <button className={`${s.button} ${s.small}`} onClick={dismiss}>닫기</button>
      </div>
    </div>
  );
}
