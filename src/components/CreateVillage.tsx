'use client';
import { useEffect, useState } from 'react';
import letters from '@/config/letters.json';
import { api, currentUser, errorText, kakaoNickname, signInWithKakao } from '@/lib/api';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import VillageBackdrop from './VillageBackdrop';
import s from './ui.module.css';

const EXAMPLES = ['고요한 겨울마을', '산타가 길을 잃은 마을', '눈꽃이 소복한 마을'];

export default function CreateVillage() {
  const [phase, setPhase] = useState<'loading' | 'signin' | 'form'>('loading');
  const [nickname, setNickname] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isSupabaseConfigured()) { window.location.replace('/demo'); return; }
    (async () => {
      const user = await currentUser().catch(() => null);
      if (!user) { setPhase('signin'); return; }
      const mine = await api.myVillage().catch(() => null);
      if (mine) { window.location.replace(`/v/${mine.slug}`); return; }
      const nick = kakaoNickname(user);
      setNickname(nick);
      setName(nick ? `${nick}의 눈꽃마을`.slice(0, letters.limits.villageName) : '');
      setPhase('form');
    })();
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api.createVillage(name.trim(), nickname.trim());
      if (r.ok && r.village) { window.location.replace(`/v/${r.village.slug}`); return; }
      if (r.error === 'already_exists') {
        const mine = await api.myVillage();
        if (mine) { window.location.replace(`/v/${mine.slug}`); return; }
      }
      setError(errorText(r.error));
    } catch {
      setError(errorText(undefined));
    }
    setBusy(false);
  };

  return (
    <main className={s.screen}>
      <VillageBackdrop bottomInset={0.55} />
      <section className={s.landing}>
        {phase === 'signin' && (
          <div className={`${s.panel} ${s.landingCard}`}>
            <h1 className={s.logo}>내 마을 만들기</h1>
            <p className={s.lead}>마을 주인만 로그인이 필요해요. 친구들은 로그인 없이 편지를 남길 수 있어요.</p>
            <button className={`${s.button} ${s.kakao}`} onClick={() => signInWithKakao('/create').catch(() => setError('카카오 로그인을 열지 못했어요.'))}>
              카카오로 시작하기
            </button>
            {error && <p className={s.error}>{error}</p>}
          </div>
        )}
        {phase === 'form' && (
          <form className={`${s.panel} ${s.landingCard}`} onSubmit={submit}>
            <h1 className={s.logo}>내 마을 만들기</h1>
            <label className={s.field} htmlFor="owner-nickname">
              <span className={s.label}>내 닉네임 <span className={s.hint}>{nickname.length}/{letters.limits.nickname}</span></span>
              <input id="owner-nickname" className={s.input} value={nickname} maxLength={letters.limits.nickname}
                onChange={(e) => setNickname(e.target.value)} placeholder="다연" required />
            </label>
            <label className={s.field} htmlFor="village-name">
              <span className={s.label}>마을 이름 <span className={s.hint}>{name.length}/{letters.limits.villageName}</span></span>
              <input id="village-name" className={s.input} value={name} maxLength={letters.limits.villageName}
                onChange={(e) => setName(e.target.value)} placeholder={EXAMPLES[0]} required />
            </label>
            <div className={s.chips}>
              {EXAMPLES.map((ex) => (
                <button type="button" key={ex} className={s.chipButton} onClick={() => setName(ex)}>{ex}</button>
              ))}
            </div>
            <p className={s.hint}>마을 이름은 링크를 받은 누구나 볼 수 있어요. 실명이나 연락처는 적지 말아 주세요.</p>
            <p className={s.hint}>
              마을을 만들면 <a className={s.inlineLink} href="/privacy">개인정보 처리방침</a>에 동의하는 것으로 봐요. 만 14세 미만은 만들 수 없어요.
            </p>
            {error && <p className={s.error}>{error}</p>}
            <button type="submit" className={`${s.button} ${s.primary}`} disabled={busy || !name.trim() || !nickname.trim()}>
              {busy ? '마을을 짓는 중…' : '마을 만들기'}
            </button>
          </form>
        )}
      </section>
    </main>
  );
}
