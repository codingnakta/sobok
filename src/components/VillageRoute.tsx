'use client';
// /v/[slug]: decides whether you are the owner or a visitor and wires the screen to the server.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { setServerOffset } from '@/game/env/clock';
import { RemoteVillageStore } from '@/game/world/remoteStore';
import { api, currentUser, errorText, kakaoNickname, signOut, toVillageState } from '@/lib/api';
import { normalizeLook, type Look } from '@/game/world/cosmetics';
import bakeryConfig from '@/config/bakery.json';
import type { BakeryAccess, CafeAccess } from '@/game/world/types';
import type { FriendsActions } from './FriendsSheet';
import type { GiftActions } from './GiftSheet';
import type { WishActions } from './WishSheet';
import { localRecent, rememberVisit } from '@/lib/recent';
import type { ManageActions } from './ManageSheet';
import type { LetterInput, LetterResult } from './LetterSheet';
import VillageBackdrop from './VillageBackdrop';
import VillageScreen from './VillageScreen';
import s from './ui.module.css';

const BREAD_NAMES: Record<string, string> = Object.fromEntries(bakeryConfig.types.map((b) => [b.key, b.name]));

interface Loaded {
  store: RemoteVillageStore;
  isOwner: boolean;
  mySlug: string | null;
  myBalance: number;
  myAdmin: boolean;
  myLook: Look | undefined;
  senderName: string;
}

export default function VillageRoute({ slug }: { slug: string }) {
  const [loaded, setLoaded] = useState<Loaded | 'loading' | 'missing' | 'error'>('loading');
  const [giftBalance, setGiftBalance] = useState<number | null>(null);
  const [isFriend, setIsFriend] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        api.serverTime().then((t) => setServerOffset(new Date(t).getTime() - Date.now())).catch(() => {});
        const [view, user] = await Promise.all([api.getVillage(slug), currentUser().catch(() => null)]);
        if (!alive) return;
        if (!view) { setLoaded('missing'); return; }
        const mine = user ? await api.myVillage().catch(() => null) : null;
        const source = view.isOwner && mine ? mine : view;
        if (!alive) return;
        if (!view.isOwner) {
          rememberVisit({ slug: view.slug, name: view.name, ownerNickname: view.ownerNickname, messageCount: view.messageCount });
          if (mine) api.recordVisit(view.slug).then((r) => { if (alive && r?.ok) setIsFriend(!!r.isFriend); }).catch(() => {});
        }
        setLoaded({
          store: new RemoteVillageStore(toVillageState(source)),
          isOwner: view.isOwner,
          mySlug: mine?.slug ?? null,
          myBalance: mine?.snowflakes ?? 0,
          myAdmin: !!mine?.isAdmin,
          myLook: mine ? normalizeLook(mine.look) : undefined,
          senderName: mine?.nickname ?? kakaoNickname(user),
        });
      } catch {
        if (alive) setLoaded('error');
      }
    })();
    return () => { alive = false; };
  }, [slug]);

  const store = typeof loaded === 'object' ? loaded.store : null;
  const sendLetter = useCallback(async (l: LetterInput): Promise<LetterResult> => {
    try {
      const r = await api.sendLetter({ slug, ...l });
      if (!r.ok) return { ok: false, message: errorText(r.error) };
      store?.letterArrived(l.decoration, r.messageCount);
      return { ok: true, reward: r.reward ?? 0, masked: !!r.masked, bread: r.bread };
    } catch {
      return { ok: false, message: errorText(undefined) };
    }
  }, [slug, store]);

  const loadMailbox = useCallback(() => api.mailbox(), []);
  const manage: ManageActions | undefined = store
    ? {
        save: (p) => store.updateSettings(p),
        signOut: () => signOut(),
        deleteAccount: async () => {
          try {
            const r = await api.deleteAccount();
            if (!r.ok) return { ok: false, message: errorText(r.error) };
            await signOut().catch(() => {});
            return { ok: true };
          } catch {
            return { ok: false, message: errorText(undefined) };
          }
        },
      }
    : undefined;
  const gift: GiftActions | undefined = typeof loaded === 'object' && !loaded.isOwner && loaded.mySlug
    ? {
        balance: giftBalance ?? loaded.myBalance,
        unlimited: loaded.myAdmin,
        send: async (amount) => {
          try {
            const r = await api.giftSnowflakes(slug, amount);
            if (!r.ok) return { ok: false, message: errorText(r.error) };
            setGiftBalance(r.snowflakes ?? 0);
            return { ok: true, balance: r.snowflakes ?? 0, left: r.left ?? 0 };
          } catch {
            return { ok: false, message: errorText(undefined) };
          }
        },
      }
    : undefined;
  const loadNotices = useCallback(async () => {
    const gifts = await api.newGifts();
    if (!gifts?.length) return [];
    void store?.refresh();
    const byFrom = new Map<string, number>();
    const breads = new Map<string, number>();
    for (const g of gifts) {
      if (g.bread) breads.set(g.bread, (breads.get(g.bread) ?? 0) + g.amount);
      else byFrom.set(g.from, (byFrom.get(g.from) ?? 0) + g.amount);
    }
    const notes = [...byFrom].map(([from, n]) => (from === '소복소복' ? `소복소복에서 눈송이 ${n}개를 선물했어요!` : `${from}님이 눈송이 ${n}개를 선물했어요!`));
    // who sent bread stays a secret until the letters open on Christmas
    if (breads.size) {
      const what = [...breads].map(([k, n]) => `${BREAD_NAMES[k] ?? '빵'} ${n}개`).join(', ');
      notes.push(`누군가 편지에 ${what}를 넣어 보냈어요! 빵 가게에서 쓸 수 있어요.`);
    }
    return notes;
  }, [store]);
  const hasVillage = typeof loaded === 'object' && !!loaded.mySlug;
  const friends: FriendsActions = useMemo(() => ({
    canFriend: hasVillage,
    load: async () => (hasVillage ? (await api.villageList()) ?? [] : localRecent()),
    setFriend: async (s: string, on: boolean) => {
      const r = await api.setFriend(s, on).catch(() => null);
      return !!r?.ok;
    },
  }), [hasVillage]);
  const ownerNick = typeof loaded === 'object' ? loaded.store.get().ownerNickname ?? '' : '';
  const wishes: WishActions = useMemo(() => ({
    nickname: ownerNick,
    load: async () => (await api.myWishes()) ?? { wishes: [], serverTime: new Date().toISOString(), unlockAt: new Date().toISOString() },
    make: async (content: string) => {
      const r = await api.makeWish(content).catch(() => null);
      return r?.ok ? { ok: true as const } : { ok: false as const, message: errorText(r?.error) };
    },
    remove: async (id: string) => {
      const r = await api.deleteWish(id).catch(() => null);
      return r?.ok ? { ok: true as const } : { ok: false as const, message: errorText(r?.error) };
    },
  }), [ownerNick]);
  const bakeryAccess: BakeryAccess | undefined = useMemo(() => (hasVillage ? {
    status: async () => (await api.bakeryStatus()) ?? { oven: {}, bread: 0, bakedToday: 0, dailyBakes: bakeryConfig.dailyBakes },
    bake: async (kind: string) => {
      const r = await api.bakeBread(kind).catch(() => null);
      if (!r?.ok) return { ok: false as const, message: errorText(r?.error) };
      return { ok: true as const, status: { oven: r.oven ?? {}, bread: r.bread ?? 0, bakedToday: r.bakedToday ?? 0, dailyBakes: r.dailyBakes ?? bakeryConfig.dailyBakes } };
    },
  } : undefined), [hasVillage]);
  const cafeAccess: CafeAccess | undefined = useMemo(() => (typeof loaded === 'object' && loaded.isOwner ? {
    drink: async (menu: string) => {
      const r = await api.drinkCoffee(menu).catch(() => null);
      if (!r?.ok) return { ok: false as const, message: errorText(r?.error) };
      void loaded.store.refresh();
      return { ok: true as const, status: { oven: r.oven ?? {}, bread: r.bread ?? 0, bakedToday: r.bakedToday ?? 0, dailyBakes: r.dailyBakes ?? bakeryConfig.dailyBakes } };
    },
  } : undefined), [loaded]);
  const markRead = useCallback(async (id: string) => { await api.markRead(id).catch(() => null); }, []);
  const hideMessage = useCallback(async (id: string, report: boolean) => {
    const r = await api.hideMessage(id, report).catch(() => null);
    return !!r?.ok;
  }, []);

  if (loaded === 'loading') return <div className={s.loading}>마을에 눈이 쌓이는 중…</div>;
  if (loaded === 'missing' || loaded === 'error') {
    return (
      <main className={s.screen}>
        <VillageBackdrop bottomInset={0.5} />
        <section className={s.landing}>
          <div className={`${s.panel} ${s.landingCard}`}>
            <h1 className={s.logo}>{loaded === 'missing' ? '마을을 찾을 수 없어요' : '마을을 불러오지 못했어요'}</h1>
            <p className={s.lead}>
              {loaded === 'missing' ? '주소가 맞는지 확인해 주세요. 마을이 비공개로 바뀌었을 수도 있어요.' : '잠시 후 다시 시도해 주세요.'}
            </p>
            <a className={`${s.button} ${s.primary}`} href="/">소복소복 처음으로</a>
          </div>
        </section>
      </main>
    );
  }

  return (
    <VillageScreen
      mode={loaded.isOwner ? 'owner' : 'visitor'}
      store={loaded.store}
      sendLetter={sendLetter}
      loadMailbox={loadMailbox}
      markRead={markRead}
      hideMessage={hideMessage}
      myVillageHref={loaded.mySlug ? `/v/${loaded.mySlug}` : '/create'}
      myVillageLabel={loaded.mySlug ? '내 마을 가기' : '내 마을 만들기'}
      defaultSenderName={loaded.senderName}
      earnsReward={!!loaded.mySlug}
      manage={loaded.isOwner ? manage : undefined}
      gift={gift}
      friends={friends}
      isFriend={isFriend}
      viewerLook={loaded.myLook}
      wishes={loaded.isOwner ? wishes : undefined}
      bakery={bakeryAccess}
      cafe={cafeAccess}
      loadNotices={loaded.isOwner ? loadNotices : undefined}
    />
  );
}
