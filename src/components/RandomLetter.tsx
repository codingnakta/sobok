'use client';
// /letter: write to someone you do not know; the server picks the village.
import { useCallback, useEffect, useState } from 'react';
import { api, currentUser, errorText, kakaoNickname } from '@/lib/api';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import LetterSheet, { type LetterInput, type LetterResult } from './LetterSheet';
import VillageBackdrop from './VillageBackdrop';
import s from './ui.module.css';

export default function RandomLetter() {
  const [me, setMe] = useState<{ name: string; slug: string | null } | null>(null);
  const [oven, setOven] = useState<Record<string, number> | undefined>(undefined);

  useEffect(() => {
    if (!isSupabaseConfigured()) { window.location.replace('/demo'); return; }
    (async () => {
      const user = await currentUser().catch(() => null);
      const mine = user ? await api.myVillage().catch(() => null) : null;
      setMe({ name: mine?.nickname ?? kakaoNickname(user), slug: mine?.slug ?? null });
      // bakery event: bread baked today can go in the letter too
      if (mine) api.bakeryStatus().then((st) => setOven(st?.oven)).catch(() => {});
    })();
  }, []);

  const send = useCallback(async (l: LetterInput): Promise<LetterResult> => {
    try {
      const r = await api.sendRandomLetter(l);
      if (!r.ok || !r.village) return { ok: false, message: errorText(r.error) };
      return { ok: true, reward: r.reward ?? 0, masked: !!r.masked, arrived: r.village, bread: r.bread };
    } catch {
      return { ok: false, message: errorText(undefined) };
    }
  }, []);

  return (
    <main className={s.screen}>
      <VillageBackdrop bottomInset={0.62} />
      {me && (
        <div className={s.sheetHost}>
          <LetterSheet
            villageName="모르는 누군가"
            toStranger
            defaultName={me.name}
            earnsReward={!!me.slug}
            onSend={send}
            onClose={() => window.location.assign(me.slug ? `/v/${me.slug}` : '/')}
            onShare={() => {}}
            myVillageHref={me.slug ? `/v/${me.slug}` : '/create'}
            myVillageLabel={me.slug ? '내 마을 가기' : '내 마을 만들기'}
            oven={oven}
          />
        </div>
      )}
    </main>
  );
}
