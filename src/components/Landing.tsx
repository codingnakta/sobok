'use client';
import { useEffect, useState } from 'react';
import { api, currentUser, signInWithKakao } from '@/lib/api';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import Countdown from './Countdown';
import InstallHint from './InstallHint';
import { useBlizzard } from './Blizzard';
import { useNew } from '@/lib/newBadges';
import NewDot from './NewDot';
import PixelIcon from './PixelIcon';
import VillageBackdrop from './VillageBackdrop';
import s from './ui.module.css';

type Who = { state: 'loading' } | { state: 'guest' } | { state: 'member'; slug: string | null };

const STEPS = [
  '내 작은 마을을 만들고 링크를 SNS 프로필에 올려요.',
  '친구가 편지를 남길 때마다 소원 트리에 장식이 하나씩 걸려요.',
  '친구 마을에 편지를 보내면 눈송이를 받아 내 마을을 꾸밀 수 있어요.',
  '12월 25일 0시, 도착한 마음들이 열려요.',
];

export default function Landing() {
  const [who, setWho] = useState<Who>({ state: 'loading' });
  const [error, setError] = useState<string | null>(null);
  const configured = isSupabaseConfigured();
  const blizzard = useBlizzard((m) => setError(m));
  const [newBlizzard, seeBlizzard] = useNew('blizzard');

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get('login') === 'failed') setError('로그인하지 못했어요. 다시 시도해 주세요.');
    if (q.get('deleted') === '1') setError('계정과 마을을 삭제했어요. 그동안 함께해 주셔서 고마워요.');
    if (!configured) { setWho({ state: 'guest' }); return; }
    (async () => {
      const user = await currentUser().catch(() => null);
      if (!user) { setWho({ state: 'guest' }); return; }
      const mine = await api.myVillage().catch(() => null);
      setWho({ state: 'member', slug: mine?.slug ?? null });
    })();
  }, [configured]);

  const start = async () => {
    if (!configured) { window.location.href = '/demo'; return; }
    try {
      await signInWithKakao('/create');
    } catch {
      setError('카카오 로그인을 열지 못했어요. 잠시 후 다시 시도해 주세요.');
    }
  };

  return (
    <main className={s.screen}>
      <VillageBackdrop bottomInset={0.52} />
      <InstallHint />
      <section className={s.landing} aria-labelledby="landing-title">
        <div className={`${s.panel} ${s.landingCard}`}>
          <h1 id="landing-title" className={s.logo}>소복소복</h1>
          <p className={s.slogan}>눈이 쌓이듯, 마음도 소복소복.</p>
          <p className={s.lead}>올해 크리스마스, 당신의 마음이 모여 하나의 마을이 됩니다.</p>
          <Countdown inline />
          <ol className={s.steps}>
            {STEPS.map((t) => <li key={t}>{t}</li>)}
          </ol>
          {error && <p className={s.error}>{error}</p>}
          <div className={s.stack}>
            {who.state === 'member' ? (
              <a className={`${s.button} ${s.primary}`} href={who.slug ? `/v/${who.slug}` : '/create'}>
                <PixelIcon name="house" /> {who.slug ? '내 마을로 가기' : '내 마을 만들기'}
              </a>
            ) : (
              <button className={`${s.button} ${s.kakao}`} onClick={start} disabled={who.state === 'loading'}>
                {configured ? '카카오로 시작하기' : '마을 둘러보기'}
              </button>
            )}
            <a className={s.button} href="/letter">모르는 누군가에게 편지 보내기</a>
            {configured && (
              <button className={s.button} onClick={() => { seeBlizzard(); void blizzard.ride(); }} disabled={blizzard.riding}>
                <NewDot show={newBlizzard} />
                <PixelIcon name="snowflake" /> 눈보라 타고 아무 마을 구경하기
              </button>
            )}
            <a className={s.textLink} href="/demo">먼저 둘러보기</a>
            <a className={s.textLink} href="/privacy">개인정보 처리방침</a>
          </div>
        </div>
      </section>
      {blizzard.overlay}
    </main>
  );
}
