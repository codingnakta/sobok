'use client';
// One village on screen. The same screen serves three roles:
//   demo    - local sample village (landing preview, /demo, offline test link)
//   owner   - your own village: mailbox, decorating, sharing
//   visitor - a friend's village: walk around and leave a letter
import { MusicPlayer, music } from '@/game/audio/music';
import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { Environment } from '@/game/env/environment';
import { VillageRenderer, type WallSpot } from '@/game/render/VillageRenderer';
import { STORY, composeStory } from '@/game/render/story';
import { PLACE_ERROR_TEXT, checkPlacement, inStorage, pendingCost, wallRotFor } from '@/game/rules/placement';
import { cabinOf, isBrush, isWallItem, item, layerOf, sceneOf } from '@/game/world/catalog';
import { LocalVillageStore } from '@/game/world/store';
import type { PlacedObject, Scene, Tile, VillageSource } from '@/game/world/types';
import type { Mailbox, MailboxMessage } from '@/lib/api';
import { CHRISTMAS, now, onClockChange } from '@/game/env/clock';
import { eulReul } from '@/lib/korean';
import Countdown from './Countdown';
import EditSheet from './EditSheet';
import InstallHint from './InstallHint';
import LetterSheet, { type LetterInput, type LetterResult } from './LetterSheet';
import MailboxSheet from './MailboxSheet';
import RevealOverlay from './RevealOverlay';
import PixelIcon from './PixelIcon';
import SettingsSheet, { type Settings } from './SettingsSheet';
import FriendsSheet, { type FriendsActions } from './FriendsSheet';
import { normalizeLook, type Look } from '@/game/world/cosmetics';
import type { WardrobeActions } from './Wardrobe';
import { say as speak } from '@/game/world/lineBook';
import SpeechBubble, { type Speech } from './SpeechBubble';
import { markSeen, useNew } from '@/lib/newBadges';
import NewDot from './NewDot';
import WishSheet, { type WishActions } from './WishSheet';
import { DEMO_WISHES } from './demoWishes';
import BakerySheet from './BakerySheet';
import { demoBakery } from './demoBakery';
import type { BakeryAccess } from '@/game/world/types';
import CafeSheet from './CafeSheet';
import cafeConfig from '@/config/cafe.json';
import type { CafeAccess } from '@/game/world/types';
import GiftSheet, { type GiftActions } from './GiftSheet';
import SendSheet from './SendSheet';
import ShareSheet from './ShareSheet';
import ManageSheet, { type ManageActions } from './ManageSheet';
import s from './ui.module.css';

// Test panel only exists in development builds and the shareable test preview (NEXT_PUBLIC_TEST_PANEL=1).
const DevPanel =
  process.env.NODE_ENV === 'development' || process.env.NEXT_PUBLIC_TEST_PANEL === '1'
    ? dynamic(() => import('./DevPanel'), { ssr: false })
    : null;

type Sheet = 'none' | 'edit' | 'settings' | 'letter' | 'mailbox' | 'share' | 'manage' | 'send' | 'gift' | 'friends' | 'wish' | 'bakery' | 'cafe';
export type ScreenMode = 'demo' | 'owner' | 'visitor';

const SETTINGS_KEY = 'sobok.settings.v1';

function initialSettings(): Settings {
  const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  try {
    const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? 'null') as Partial<Settings> | null;
    if (saved) return { snow: true, reducedMotion: !!reduced, follow: true, music: false, ...saved };
  } catch {
    // ignore unreadable settings
  }
  return { snow: true, reducedMotion: !!reduced, follow: true, music: false };
}

export interface VillageScreenProps {
  mode: ScreenMode;
  store: VillageSource;
  /** Visitor/demo: deliver a letter to this village. */
  sendLetter?: (l: LetterInput) => Promise<LetterResult>;
  /** Owner: read the mailbox, mark letters read, hide or report them. */
  loadMailbox?: () => Promise<Mailbox | null>;
  markRead?: (id: string) => Promise<void>;
  hideMessage?: (id: string, report: boolean) => Promise<boolean>;
  /** Where "내 마을" goes (own village, or create page) and its label. */
  myVillageHref?: string;
  myVillageLabel?: string;
  /** Prefill for the letter form. */
  defaultSenderName?: string;
  /** Signed in with a village of their own (letters earn snowflakes). */
  earnsReward?: boolean;
  /** Owner: rename, privacy toggles, sign out, delete account. */
  manage?: ManageActions;
  /** Visitor with a village of their own: give snowflakes to this owner. */
  gift?: GiftActions;
  /** Owner: things to tell on arrival (gifts received). */
  loadNotices?: () => Promise<string[]>;
  /** Friend villages and recent visits (not in the demo). */
  friends?: FriendsActions;
  /** Visitor: whether this village is already a friend. */
  isFriend?: boolean;
  /** Visitor: how the viewer's own character looks. */
  viewerLook?: Look;
  /** Owner (and demo): wishes to Santa. */
  wishes?: WishActions;
  /** Anyone with a village: the bakery event. */
  bakery?: BakeryAccess;
  /** Owner: the coffee shop easter egg. */
  cafe?: CafeAccess;
}

export default function VillageScreen(props: VillageScreenProps) {
  const { mode, store } = props;
  const state = useSyncExternalStore(store.subscribe, store.get, store.get);
  const stateRef = useRef(state);
  stateRef.current = state;
  const holder = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const renderer = useRef<VillageRenderer | null>(null);
  const [ready, setReady] = useState(false);
  const [env, setEnv] = useState<Environment | null>(null);
  const [sheet, setSheet] = useState<Sheet>('none');
  const [settings, setSettingsState] = useState<Settings>(initialSettings);
  const settingsRef = useRef(settings);
  // music has to start inside the tap itself, or mobile browsers keep it silent
  const setSettings = useCallback((v: Settings) => {
    if (v.music !== settingsRef.current.music) music().setEnabled(v.music);
    settingsRef.current = v;
    setSettingsState(v);
  }, []);
  const [showGrid, setShowGrid] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [busy, setBusy] = useState(false);
  const [scene, setSceneState] = useState<Scene>('outside');
  const [fading, setFading] = useState(false);

  const canEdit = mode !== 'visitor';
  const myVillageHref = props.myVillageHref ?? '/';
  const myVillageLabel = props.myVillageLabel ?? '내 마을 만들기';

  // red dots on new features (gone once opened)
  const [newEdit, seeEdit] = useNew('edit');
  const [newFriends, seeFriends] = useNew('friends');
  const [newMusic, seeMusic] = useNew('music');
  const [newSend, seeSend] = useNew('send');
  const [newGift, seeGift] = useNew('gift');
  const [newWish, seeWish] = useNew('wish');
  const [newBakery, seeBakery] = useNew('bakery');
  // the ≡ menu under the top-right buttons (events live there)
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => { if (sheet !== 'none') setMenuOpen(false); }, [sheet]);
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menuOpen) return;
    const close = (e: PointerEvent) => { if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false); };
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [menuOpen]);
  // the bakery event: the viewer's own bakery, or the demo's
  const demoBake = useMemo(() => (mode === 'demo' ? demoBakery(() => stateRef.current.bread ?? 0) : null), [mode]);
  const bakeryAccess = props.bakery ?? demoBake ?? undefined;
  const [oven, setOven] = useState<Record<string, number> | undefined>(undefined);
  // coffee shop easter egg: the owner's, or the demo's
  const cafeAccess: CafeAccess | undefined = props.cafe ?? (demoBake && store instanceof LocalVillageStore ? {
    drink: async (menu: string) => {
      const m = cafeConfig.menu.find((x) => x.key === menu);
      if (!m) return { ok: false as const, message: '없는 메뉴예요.' };
      if (stateRef.current.snowflakes < m.price) return { ok: false as const, message: '눈송이가 모자라요.' };
      store.addSnowflakes(-m.price);
      return { ok: true as const, status: demoBake.freshStart() };
    },
  } : undefined);
  useEffect(() => {
    if (sheet !== 'letter' || !bakeryAccess) return;
    bakeryAccess.status().then((st) => setOven(st.oven)).catch(() => setOven(undefined));
  }, [sheet, bakeryAccess]);
  // wishes to Santa: the owner's own, or the demo's (kept on this device)
  const wishActions = props.wishes ?? (mode === 'demo' ? DEMO_WISHES : undefined);

  // what the last tapped thing said
  const [speech, setSpeech] = useState<Speech | null>(null);
  const endSpeech = useCallback(() => setSpeech(null), []);
  const speechAnchor = useCallback((id: string) => renderer.current?.speechAnchor(id) ?? null, []);

  // edit mode state
  const [selectedItem, setSelectedItem] = useState<string | null>(null);
  const [ghostAt, setGhostAt] = useState<Tile | null>(null);
  const [ghostRot, setGhostRot] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const say = useCallback((text: string) => {
    setToast(text);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3200);
  }, []);

  // handlers the renderer calls; kept in a ref so the renderer is created once
  const handlers = useRef({
    onEditTap: (_t: Tile | null, _id: string | null, _w: WallSpot | null) => {},
    onInteract: (_o: PlacedObject) => {},
    onExitDoor: () => {},
  });
  handlers.current.onEditTap = (tile, id, wall) => {
    // moving the door and windows: only taps on the walls count
    if (layoutMode) { if (wall) void tapWall(wall); return; }
    // paths: every tap lays one tile (or takes back one just laid)
    if (selectedItem && isBrush(selectedItem)) { if (tile) void brushAt(selectedItem, tile); return; }
    // carrying furniture over a rug or pond: the tap means "put it here", not "pick up the rug"
    const hit = id ? state.objects.find((o) => o.id === id) : null;
    const carrying = selectedItem ?? state.objects.find((o) => o.id === selectedId)?.item ?? null;
    if (hit && tile && id !== selectedId && layerOf(hit.item) !== 'object' && carrying && layerOf(carrying) !== layerOf(hit.item)) id = null;
    // carrying a wall decoration: furniture standing against the wall must not get in the way
    if (tile && carrying && isWallItem(carrying) && (!hit || !isWallItem(hit.item))) id = null;
    if (id) {
      setSelectedId(id);
      setSelectedItem(null);
      setGhostAt(null);
      return;
    }
    // an object is picked up: tapping an empty spot moves it there
    if (selectedId && tile) { void moveSelected(tile); return; }
    setSelectedId(null);
    if (tile && selectedItem) setGhostAt(tile);
  };
  handlers.current.onInteract = (o) => {
    if (o.item === 'cabin') { goTo('cabin'); return; }
    const t = now();
    const line = speak(o.item, {
      night: (env?.lights ?? 0) >= 0.5,
      visitor: mode === 'visitor',
      christmas: t >= CHRISTMAS,
      owner: state.ownerNickname ?? '',
      village: state.name,
      count: state.messageCount,
      days: Math.max(0, Math.ceil((CHRISTMAS.getTime() - t.getTime()) / 86_400_000)),
    });
    setSpeech((prev) => ({ id: o.id, text: line, name: item(o.item).name, n: (prev?.n ?? 0) + 1 }));
    // easter egg: your own coffee shop serves you coffee
    if (o.item === cafeConfig.shopItem && cafeAccess && mode !== 'visitor') setTimeout(() => setSheet((sh) => (sh === 'none' ? 'cafe' : sh)), 1400);
    if (o.item === 'bakery' && bakeryAccess) setTimeout(() => setSheet((sh) => (sh === 'none' ? 'bakery' : sh)), 1400);
    if (o.item === 'postbox' && wishActions) setTimeout(() => setSheet((sh) => (sh === 'none' ? 'wish' : sh)), 1400);
    // visitors at the wish tree are offered the letter form, after a moment to read the line
    if (o.item === 'wish_tree' && mode === 'visitor' && state.acceptsMessages !== false) {
      setTimeout(() => setSheet((sh) => (sh === 'none' ? 'letter' : sh)), 1400);
    }
  };

  // walk in and out of the cabin with a short fade
  const goTo = useCallback((next: Scene) => {
    const r = renderer.current;
    if (!r || r.getScene() === next) return;
    setFading(true);
    setTimeout(() => {
      r.setScene(next);
      setSceneState(next);
      setSheet((sh) => (sh === 'edit' ? 'none' : sh));
      setFading(false);
      if (next === 'cabin') {
        const owner = stateRef.current.ownerNickname;
        say(mode === 'visitor' && owner ? `${owner}의 오두막에 들어왔어요. 문 앞 매트를 밟으면 밖으로 나가요.` : '오두막에 들어왔어요. 문 앞 매트를 밟으면 밖으로 나가요.');
      }
    }, 260);
  }, [mode, say]);
  handlers.current.onExitDoor = () => goTo('outside');

  useEffect(() => {
    let cancelled = false;
    let r: VillageRenderer | null = null;
    VillageRenderer.create(holder.current!, store, {
      onEditTap: (t, id, w) => handlers.current.onEditTap(t, id, w),
      onInteract: (o) => handlers.current.onInteract(o),
      onExitDoor: () => handlers.current.onExitDoor(),
      onEnvironment: (e) => setEnv(e),
    })
      .then((created) => {
        r = created;
        if (cancelled) { created.destroy(); return; }
        renderer.current = created;
        setReady(true);
      })
      .catch((err) => {
        console.error(err);
        say('마을을 불러오지 못했어요. 새로고침해 주세요.');
      });
    return () => {
      cancelled = true;
      r?.destroy();
      renderer.current = null;
    };
  }, [store, say]);

  // while decorating, slide the village up above the sheet (same size, just moved)
  useEffect(() => {
    const r = renderer.current;
    if (!r) return;
    if (sheet !== 'edit') { r.setLift(0); return; }
    const update = () => {
      const el = bottomRef.current;
      if (el) r.setLift(Math.round(window.innerHeight - el.getBoundingClientRect().top));
    };
    update();
    const ro = new ResizeObserver(update);
    if (bottomRef.current) ro.observe(bottomRef.current);
    return () => ro.disconnect();
  }, [sheet, ready]);

  // tell the renderer how much of the screen the UI covers: the header and the bottom button bar
  // only. Sheets and messages slide over the village and never make it shrink.
  const sheetRef = useRef(sheet);
  sheetRef.current = sheet;
  useEffect(() => {
    const update = () => {
      if (sheetRef.current !== 'none') return;
      const nav = bottomRef.current?.querySelector('nav');
      if (!nav) return;
      const top = headerRef.current?.getBoundingClientRect().bottom ?? 0;
      const bottom = window.innerHeight - nav.getBoundingClientRect().top;
      renderer.current?.setInsets(Math.round(top + 40), Math.round(bottom));
    };
    update();
    const ro = new ResizeObserver(update);
    if (bottomRef.current) ro.observe(bottomRef.current);
    if (headerRef.current) ro.observe(headerRef.current);
    window.addEventListener('resize', update);
    return () => { ro.disconnect(); window.removeEventListener('resize', update); };
  }, [ready, sheet]);

  // the walking character: the owner's look (or the visitor's own), or a look being tried on
  const lookKey = JSON.stringify(mode === 'visitor' ? props.viewerLook ?? null : state.look ?? null);
  const savedLook = useMemo(() => normalizeLook(JSON.parse(lookKey)), [lookKey]);
  const [previewLook, setPreviewLook] = useState<Look | null>(null);
  useEffect(() => { renderer.current?.setLook(previewLook ?? savedLook); }, [previewLook, savedLook, ready]);
  useEffect(() => { if (sheet !== 'edit') setPreviewLook(null); }, [sheet]);
  const wardrobe: WardrobeActions | undefined = mode !== 'visitor' && store.buyCosmetic && store.saveLook
    ? {
        look: savedLook,
        owned: state.ownedCosmetics ?? [],
        snowflakes: state.snowflakes,
        unlimited: !!state.isAdmin,
        preview: setPreviewLook,
        buy: (slot, key) => store.buyCosmetic!(slot, key),
        wear: async (l) => {
          const r = await store.saveLook!(l);
          if (r.ok) setPreviewLook(null);
          return r;
        },
      }
    : undefined;

  // visitor: add this village to friends
  const [friend, setFriend] = useState(!!props.isFriend);
  useEffect(() => setFriend(!!props.isFriend), [props.isFriend]);
  const toggleFriend = async () => {
    if (!props.friends || !state.slug) return;
    const on = !friend;
    setFriend(on);
    const ok = await props.friends.setFriend(state.slug, on);
    if (!ok) { setFriend(!on); say('잠시 문제가 생겼어요. 다시 시도해 주세요.'); return; }
    say(on ? '친구 마을에 추가했어요. 위의 친구 버튼에서 언제든 찾아올 수 있어요.' : '친구 마을에서 뺐어요.');
  };

  // first time here: tell people they can talk to things
  useEffect(() => {
    if (!ready) return;
    let fresh = false;
    try { fresh = !(JSON.parse(localStorage.getItem('sobok.seen.v1') ?? '[]') as string[]).includes('talk'); } catch { /* no storage */ }
    if (!fresh) return;
    const t = setTimeout(() => { say('눈사람이나 동물, 물건을 눌러 보세요. 말을 걸어 줘요!'); markSeen('talk'); }, 2500);
    return () => clearTimeout(t);
  }, [ready, say]);

  // arrived by blizzard: say where we landed, then tidy the address
  useEffect(() => {
    if (!ready || typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    if (url.searchParams.get('via') !== 'blizzard') return;
    url.searchParams.delete('via');
    window.history.replaceState(null, '', url.pathname + url.search);
    say(`눈보라를 타고 ${state.name}에 도착했어요!`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  // owner: tell about gifts that arrived while away
  const loadNotices = props.loadNotices;
  useEffect(() => {
    if (!loadNotices || !ready) return;
    let alive = true;
    const t = setTimeout(() => {
      loadNotices().then((list) => { if (alive && list.length) say(list.join(' ')); }).catch(() => {});
    }, 1200);
    return () => { alive = false; clearTimeout(t); };
  }, [loadNotices, ready, say]);

  // background music: saved choice, day/night mood, pause while hidden
  useEffect(() => {
    const m = music();
    if (process.env.NODE_ENV === 'development') (window as unknown as { __sobokMusic?: unknown }).__sobokMusic = { player: m, render: MusicPlayer.render };
    if (settingsRef.current.music) m.setEnabled(true);
    const unlock = () => m.unlock();
    const vis = () => m.setVisible(document.visibilityState === 'visible');
    window.addEventListener('pointerdown', unlock);
    document.addEventListener('visibilitychange', vis);
    return () => {
      window.removeEventListener('pointerdown', unlock);
      document.removeEventListener('visibilitychange', vis);
      m.setEnabled(false);
    };
  }, []);
  useEffect(() => {
    if (env) music().setMood(env.lights >= 0.5 ? 'night' : 'day');
  }, [env]);

  // push settings to the renderer
  useEffect(() => {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch { /* storage unavailable */ }
    renderer.current?.setSettings({ ...settings, showGrid });
  }, [settings, showGrid, ready]);

  // edit mode wiring
  const editing = sheet === 'edit';
  useEffect(() => {
    renderer.current?.setMode(editing ? 'edit' : 'play');
    if (!editing) { setSelectedItem(null); setGhostAt(null); setSelectedId(null); }
  }, [editing, ready]);

  // wall items hang on whichever back wall the tapped tile touches
  const placeRot = selectedItem && ghostAt && isWallItem(selectedItem) ? wallRotFor(state, ghostAt, ghostRot) ?? 0 : ghostRot;
  const canTurnGhost = !!selectedItem && (isWallItem(selectedItem)
    ? !!ghostAt && wallRotFor(state, ghostAt, 0) !== wallRotFor(state, ghostAt, 3)
    : !!item(selectedItem).rotatable);

  const ghostError = useMemo(() => {
    if (!selectedItem || !ghostAt) return null;
    const err = checkPlacement(state, selectedItem, ghostAt, undefined, placeRot);
    return err ? PLACE_ERROR_TEXT[err] : null;
  }, [state, selectedItem, ghostAt, placeRot]);

  useEffect(() => {
    renderer.current?.setGhost(selectedItem && ghostAt ? { item: selectedItem, at: ghostAt, valid: !ghostError, rot: placeRot } : null);
  }, [selectedItem, ghostAt, ghostError, placeRot, ready]);

  useEffect(() => {
    renderer.current?.setSelected(selectedId);
  }, [selectedId, state, ready]);

  const confirmPlace = async () => {
    if (!selectedItem || !ghostAt || busy) return;
    setBusy(true);
    const fromStorage = inStorage(state, selectedItem) > 0;
    const res = await store.place(selectedItem, ghostAt, undefined, placeRot);
    setBusy(false);
    if (!res.ok) { say(res.message); return; }
    say(fromStorage ? `보관함에서 ${eulReul(item(selectedItem).name)} 꺼내 놓았어요.` : `${eulReul(item(selectedItem).name)} 놓았어요. 완료를 누르면 한꺼번에 사요.`);
    setGhostAt(null);
  };

  const brushAt = async (key: string, at: Tile) => {
    if (busy) return;
    const same = state.objects.find((o) => o.item === key && sceneOf(o) === scene && o.at[0] === at[0] && o.at[1] === at[1]);
    if (same) {
      if (same.pending) await store.remove(same.id);
      return;
    }
    setBusy(true);
    const res = await store.place(key, at, undefined, 0);
    setBusy(false);
    if (!res.ok) say(res.message);
  };

  const rotate = async () => {
    if (selectedId) {
      const o = state.objects.find((x) => x.id === selectedId);
      if (!o || busy) return;
      setBusy(true);
      const res = await store.rotate(selectedId, ((o.rot ?? 0) + 1) % 4, undefined);
      setBusy(false);
      if (!res.ok) say(res.message);
      return;
    }
    // wall items only choose between the two walls (at the corner)
    setGhostRot((r) => (selectedItem && isWallItem(selectedItem) ? (placeRot === 3 ? 0 : 3) : (r + 1) % 4));
  };

  const moveSelected = async (to: Tile) => {
    if (!selectedId || busy) return;
    const o = state.objects.find((x) => x.id === selectedId);
    if (!o) return;
    const rot = isWallItem(o.item) ? wallRotFor(state, to, o.rot ?? 0) ?? undefined : undefined;
    setBusy(true);
    const res = await store.move(selectedId, to, undefined, rot);
    setBusy(false);
    if (!res.ok) { say(res.message); return; }
    say(`${eulReul(item(o.item).name)} 옮겼어요.`);
  };

  // cabin: a bigger room, and a mode where tapping a wall puts a window in or moves the door
  const [layoutMode, setLayoutMode] = useState<'window' | 'door' | null>(null);
  useEffect(() => { if (!editing || scene !== 'cabin') setLayoutMode(null); }, [editing, scene]);
  const expandCabin = async () => {
    if (!store.expandCabin || busy) return;
    setBusy(true);
    const res = await store.expandCabin();
    setBusy(false);
    if (!res.ok) { say(res.message); return; }
    const n = cabinOf(store.get().cabin).size[0];
    say(`방이 넓어졌어요! 이제 ${n}×${n} 크기예요.`);
  };
  const tapWall = async (w: WallSpot) => {
    if (!store.setCabinLayout || busy) return;
    const c = cabinOf(state.cabin).layout;
    let door = c.door;
    let back = c.windows.back;
    let left = c.windows.left;
    let done: string;
    if (layoutMode === 'door') {
      if (w.side === 'left') { say('문은 오른쪽 뒤 벽에만 달 수 있어요.'); return; }
      if (w.k === door) return;
      back = back.filter((k) => k !== w.k);
      door = w.k;
      done = '문을 옮겼어요.';
    } else if (w.side === 'back' && w.k === door) {
      say('문이 있는 자리예요. 문은 \'문 옮기기\'로 옮겨요.');
      return;
    } else {
      const list = w.side === 'back' ? back : left;
      const has = list.includes(w.k);
      const next = has ? list.filter((k) => k !== w.k) : [...list, w.k];
      if (w.side === 'back') back = next; else left = next;
      done = has ? '창문을 뗐어요.' : '창문을 달았어요.';
    }
    setBusy(true);
    const res = await store.setCabinLayout(door, { back: [...back].sort((a, b) => a - b), left: [...left].sort((a, b) => a - b) });
    setBusy(false);
    say(res.ok ? done : res.message);
  };

  const expandLand = async () => {
    if (!store.expandLand || busy) return;
    setBusy(true);
    const res = await store.expandLand();
    setBusy(false);
    if (!res.ok) { say(res.message); return; }
    say(`섬이 넓어졌어요! 이제 ${state.size[0] + 1}×${state.size[1] + 1} 크기예요.`);
  };

  // everything placed while decorating is bought at once, on 완료
  const buyPending = async (): Promise<boolean> => {
    if (!store.commitPending) return true;
    setBusy(true);
    const r = await store.commitPending();
    setBusy(false);
    if (!r.ok) { say(r.message); return false; }
    const { count, snow, bread } = r.cost;
    if (count) say(`${count}개를 샀어요!${snow ? ` 눈송이 ${snow}개` : ''}${bread ? ` 빵 ${bread}개` : ''}${!snow && !bread ? ' 모두 보관함에서 꺼냈어요.' : ''}`);
    return true;
  };
  const storeAll = async () => {
    if (!store.storeAll) return;
    setBusy(true);
    const r = await store.storeAll(scene);
    setBusy(false);
    setSelectedId(null);
    say(r.ok ? `${r.stored}개를 보관함에 넣었어요.` : r.message);
  };
  // leaving the decorate sheet some other way: things not bought are taken back
  const prevSheet = useRef(sheet);
  useEffect(() => {
    if (prevSheet.current === 'edit' && sheet !== 'edit' && stateRef.current.objects.some((o) => o.pending)) {
      store.discardPending?.();
      say('사지 않은 물건은 다시 뺐어요.');
    }
    prevSheet.current = sheet;
  }, [sheet, store, say]);

  const removeSelected = async () => {
    if (!selectedId || busy) return;
    const o = state.objects.find((x) => x.id === selectedId);
    setBusy(true);
    const res = await store.remove(selectedId);
    setBusy(false);
    if (!res.ok) { say(res.message); return; }
    if (o) say(o.pending ? `${eulReul(item(o.item).name)} 뺐어요.` : `${eulReul(item(o.item).name)} 보관함에 넣었어요. 언제든 다시 꺼낼 수 있어요.`);
    setSelectedId(null);
  };

  const share = async () => {
    const url = state.slug ? `${window.location.origin}/v/${state.slug}` : window.location.href;
    const text = '제 작은 마을에 크리스마스를 선물해주세요!';
    try {
      if (navigator.share) {
        await navigator.share({ title: state.name, text, url });
        return;
      }
    } catch {
      // cancelled or unsupported: fall back to copying
    }
    try {
      await navigator.clipboard.writeText(`${text} ${url}`);
      say('마을 링크를 복사했어요. 인스타 프로필이나 친구에게 붙여넣어 보세요.');
    } catch {
      say(`마을 주소: ${url}`);
    }
  };

  const sendLetter = async (l: LetterInput): Promise<LetterResult> => {
    if (props.sendLetter) return props.sendLetter(l);
    // demo: keep the letter locally so it shows up on Christmas
    if (store instanceof LocalVillageStore) {
      const withBread = !!l.bread && !!demoBake?.take(l.bread);
      store.keepLetter({ ...l, bread: withBread ? l.bread : null });
      if (withBread) {
        store.receiveBread();
        return { ok: true, reward: 0, masked: false, bread: l.bread! };
      }
    }
    return { ok: true, reward: 0, masked: false };
  };

  // mailbox: the server in real villages, this browser in the demo
  const local = store instanceof LocalVillageStore ? store : null;
  const loadMailbox = useMemo(() => props.loadMailbox ?? (local ? () => local.mailbox() : undefined), [props.loadMailbox, local]);
  const markRead = useMemo(() => props.markRead ?? (local ? (id: string) => local.markRead(id) : undefined), [props.markRead, local]);
  const hideMessage = useMemo(
    () => props.hideMessage ?? (local ? async (id: string) => { await local.hideMessage(id); return true; } : undefined),
    [props.hideMessage, local],
  );

  // Christmas reveal: once the letters unlock, the owner's first visit gets the show
  const [reveal, setReveal] = useState<MailboxMessage[] | null>(null);
  const revealDone = useRef(false);
  const revealKey = `sobok.reveal.seen.${state.slug ?? 'demo'}`;
  useEffect(() => {
    if (!ready || mode === 'visitor' || !loadMailbox) return;
    let busy = false;
    const check = async () => {
      if (busy || revealDone.current) return;
      if (now() < new Date(state.unlockAt ?? CHRISTMAS)) return;
      if (mode !== 'demo') {
        try { if (localStorage.getItem(revealKey)) return; } catch { /* storage blocked */ }
      }
      busy = true;
      const box = await loadMailbox().catch(() => null);
      busy = false;
      if (box && !box.locked && !revealDone.current) {
        revealDone.current = true;
        setSheet('none');
        setReveal(box.messages);
      }
    };
    void check();
    const id = setInterval(check, 15000);
    const off = onClockChange(() => { void check(); });
    return () => { clearInterval(id); off(); };
  }, [ready, mode, loadMailbox, state.unlockAt, revealKey]);

  const startReveal = useCallback(() => renderer.current?.playReveal(), []);
  const readInReveal = useCallback((id: string) => { void markRead?.(id); }, [markRead]);
  const finishReveal = (openMailbox: boolean) => {
    setReveal(null);
    if (mode !== 'demo') {
      try { localStorage.setItem(revealKey, '1'); } catch { /* ignore */ }
    }
    if (openMailbox) setSheet('mailbox');
  };

  const villageUrl = () => (stateRef.current.slug ? `${window.location.origin}/v/${stateRef.current.slug}` : window.location.href);
  const makeStoryImage = useCallback(async () => {
    const r = renderer.current;
    if (!r) throw new Error('renderer not ready');
    const st = stateRef.current;
    const scene = r.captureVillage(STORY);
    return composeStory(scene, { villageName: st.name, ownerNickname: st.ownerNickname, messageCount: st.messageCount, url: villageUrl() });
  }, []);
  useEffect(() => {
    // dev/test hook for the share image
    if (process.env.NODE_ENV === 'development') (window as unknown as { __sobokStory?: () => Promise<Blob> }).__sobokStory = makeStoryImage;
  }, [makeStoryImage]);

  const selectedObject = selectedId ? state.objects.find((o) => o.id === selectedId) ?? null : null;
  const localStore = store instanceof LocalVillageStore ? store : null;

  return (
    <main className={s.screen}>
      <div ref={holder} className={s.canvas} aria-label={`${state.name} 픽셀 마을`} role="img" />
      {speech && sheet !== 'edit' && <SpeechBubble key={speech.n} speech={speech} anchor={speechAnchor} onDone={endSpeech} />}
      {!ready && <div className={s.loading}>마을에 눈이 쌓이는 중…</div>}

      <header ref={headerRef} className={s.hud}>
        <div className={`${s.panel} ${s.title}`}>
          <div className={s.villageName}>{state.name}</div>
          <div className={s.sub}>
            <span className={s.chip} title="받은 마음">
              <PixelIcon name="ornament" size={2} /> 마음 {state.messageCount}
            </span>
            {mode === 'visitor' && state.ownerNickname ? <span>{state.ownerNickname}의 마을</span> : env && <span>{env.phase}</span>}
            {mode === 'visitor' && props.friends?.canFriend && state.slug && (
              <button className={s.friendChip} aria-pressed={friend} onClick={toggleFriend}>
                <PixelIcon name={friend ? 'star' : 'star_off'} size={1} /> {friend ? '친구' : '친구 추가'}
              </button>
            )}
          </div>
        </div>
        <div className={s.hudRight}>
          {canEdit && (
            <div className={`${s.panel} ${s.wallet}`} title="눈송이 (편지를 보내면 받아요)">
              <PixelIcon name="snowflake" /> {state.isAdmin ? '∞' : state.snowflakes}
            </div>
          )}
          {props.friends && (
            <button className={`${s.button} ${s.iconButton}`} aria-label="친구 마을" onClick={() => { seeFriends(); setSheet(sheet === 'friends' ? 'none' : 'friends'); }}>
              <NewDot show={newFriends} />
              <PixelIcon name="friends" />
            </button>
          )}
          <button className={`${s.button} ${s.iconButton}`} aria-label={settings.music ? '음악 끄기' : '음악 켜기'} aria-pressed={settings.music}
            onClick={() => { seeMusic(); setSettings({ ...settings, music: !settings.music }); }}>
            <NewDot show={newMusic} />
            <PixelIcon name={settings.music ? 'music' : 'music_off'} />
          </button>
          <button className={`${s.button} ${s.iconButton}`} aria-label="설정" onClick={() => setSheet(sheet === 'settings' ? 'none' : 'settings')}>
            <PixelIcon name="gear" />
          </button>
        </div>
      </header>

      {sheet === 'none' && !reveal && <Countdown />}
      {sheet === 'none' && !reveal && (wishActions || bakeryAccess) && (
        <div ref={menuRef} className={s.menuWrap}>
          <button className={`${s.button} ${s.iconButton}`} aria-label="이벤트 메뉴" aria-expanded={menuOpen} onClick={() => setMenuOpen((o) => !o)}>
            <NewDot show={(!!wishActions && newWish) || (!!bakeryAccess && newBakery)} />
            <PixelIcon name="menu" />
          </button>
          {menuOpen && (
            <div className={`${s.panel} ${s.menuPanel}`} role="menu">
              {wishActions && (
                <button role="menuitem" className={s.menuItem} onClick={() => { seeWish(); setMenuOpen(false); setSheet('wish'); }}>
                  <NewDot show={newWish} />
                  <PixelIcon name="star" /> 산타에게 소원 빌기
                </button>
              )}
              {bakeryAccess && (
                <button role="menuitem" className={s.menuItem} onClick={() => { seeBakery(); setMenuOpen(false); setSheet('bakery'); }}>
                  <NewDot show={newBakery} />
                  <PixelIcon name="croissant" /> 빵집 이벤트
                </button>
              )}
            </div>
          )}
        </div>
      )}
      {reveal && <RevealOverlay messages={reveal} onStart={startReveal} onRead={readInReveal} onDone={finishReveal} />}
      {mode !== 'demo' && <InstallHint />}

      {DevPanel && ready && (
        <DevPanel store={localStore} env={env} showGrid={showGrid} onShowGrid={setShowGrid} snow={settings.snow} onSnow={(v) => setSettings({ ...settings, snow: v })} />
      )}

      {scene === 'cabin' && sheet === 'none' && !reveal && (
        <button className={`${s.button} ${s.exitButton}`} onClick={() => goTo('outside')}>
          <PixelIcon name="house" /> 밖으로
        </button>
      )}
      {fading && <div className={s.fade} aria-hidden="true" />}

      {sheet === 'none' && !reveal && (
        <div className={s.zoom}>
          <button className={s.button} aria-label="확대" onClick={() => renderer.current?.zoomBy(1)}>+</button>
          <button className={s.button} aria-label="축소" onClick={() => renderer.current?.zoomBy(-1)}>−</button>
        </div>
      )}

      <div ref={bottomRef} className={s.bottom} hidden={!!reveal}>
        {toast && <div className={`${s.panel} ${s.toast}`} role="status">{toast}</div>}
        {sheet === 'edit' && (
          <EditSheet
            scene={scene}
            snowflakes={state.snowflakes}
            bread={state.bread ?? 0}
            unlimited={!!state.isAdmin}
            selectedItem={selectedItem}
            onSelectItem={(k) => { setSelectedItem(k); setGhostAt(null); setSelectedId(null); setGhostRot(0); }}
            ghost={ghostAt ? { at: ghostAt, error: ghostError } : null}
            onConfirm={confirmPlace}
            onRotate={rotate}
            canTurnGhost={canTurnGhost}
            wardrobe={wardrobe}
            land={store.expandLand ? { size: state.size, expand: expandLand, busy } : undefined}
            room={store.expandCabin ? {
              size: cabinOf(state.cabin).size[0], expand: expandCabin, busy,
              layoutMode, setLayout: store.setCabinLayout ? (m) => { setLayoutMode(m); setSelectedItem(null); setGhostAt(null); setSelectedId(null); } : undefined,
            } : undefined}
            stored={(k) => inStorage(state, k)}
            pending={pendingCost(state)}
            onBuy={buyPending}
            onDiscard={() => store.discardPending?.()}
            onStoreAll={store.storeAll ? storeAll : undefined}
            say={say}
            selectedObject={selectedObject}
            onRemove={removeSelected}
            onDeselect={() => setSelectedId(null)}
            onDone={() => setSheet('none')}
          />
        )}
        {sheet === 'settings' && (
          <SettingsSheet value={settings} onChange={setSettings} onClose={() => setSheet('none')} onManage={props.manage ? () => setSheet('manage') : undefined} />
        )}
        {sheet === 'manage' && props.manage && (
          <ManageSheet state={state} url={villageUrl()} actions={props.manage} onClose={() => setSheet('none')} say={say} />
        )}
        {sheet === 'letter' && (
          <LetterSheet
            villageName={state.name}
            defaultName={props.defaultSenderName ?? ''}
            earnsReward={!!props.earnsReward}
            onSend={sendLetter}
            onClose={() => setSheet('none')}
            onShare={share}
            myVillageHref={myVillageHref}
            myVillageLabel={myVillageLabel}
            oven={oven}
          />
        )}
        {sheet === 'mailbox' && loadMailbox && (
          <MailboxSheet load={loadMailbox} onRead={markRead} onHide={hideMessage} onClose={() => setSheet('none')} />
        )}
        {sheet === 'share' && (
          <ShareSheet url={villageUrl()} villageName={state.name} makeImage={makeStoryImage} onClose={() => setSheet('none')} say={say} />
        )}

        {sheet === 'send' && <SendSheet onClose={() => setSheet('none')} />}
        {sheet === 'wish' && wishActions && <WishSheet actions={wishActions} onClose={() => setSheet('none')} say={say} />}
        {sheet === 'bakery' && bakeryAccess && <BakerySheet access={bakeryAccess} onClose={() => setSheet('none')} say={say} />}
        {sheet === 'cafe' && cafeAccess && (
          <CafeSheet access={cafeAccess} snowflakes={state.snowflakes} unlimited={!!state.isAdmin} onClose={() => setSheet('none')}
            onBakery={bakeryAccess ? () => setSheet('bakery') : undefined} say={say} />
        )}
        {sheet === 'friends' && props.friends && (
          <FriendsSheet actions={props.friends} myVillageHref={myVillageHref} currentSlug={state.slug} onClose={() => setSheet('none')} say={say} />
        )}
        {sheet === 'gift' && props.gift && (
          <GiftSheet to={state.ownerNickname ?? state.name} actions={props.gift} onClose={() => setSheet('none')} say={say} />
        )}

        {sheet === 'none' && mode === 'owner' && (
          <nav className={s.barOwner}>
            <button className={`${s.button} ${s.primary}`} onClick={() => setSheet('mailbox')}>
              <PixelIcon name="mailbox" /> 편지함
            </button>
            <button className={s.button} onClick={() => { seeSend(); setSheet('send'); }}>
              <NewDot show={newSend} />
              <PixelIcon name="letter" /> 보내기
            </button>
            <button className={s.button} onClick={() => { seeEdit(); setSheet('edit'); }}>
              <NewDot show={newEdit} />
              <PixelIcon name="brush" /> 꾸미기
            </button>
            <button className={s.button} onClick={() => setSheet('share')}>
              <PixelIcon name="share" /> 공유
            </button>
          </nav>
        )}
        {sheet === 'none' && mode === 'visitor' && (
          <nav className={props.gift ? s.bar3 : s.bar2}>
            <button
              className={`${s.button} ${s.primary}`}
              disabled={state.acceptsMessages === false}
              onClick={() => setSheet('letter')}
            >
              <PixelIcon name="letter" /> {state.acceptsMessages === false ? '편지를 받지 않아요' : '마음 남기기'}
            </button>
            {props.gift && (
              <button className={s.button} onClick={() => { seeGift(); setSheet('gift'); }}>
                <NewDot show={newGift} />
                <PixelIcon name="snowflake" /> 선물
              </button>
            )}
            <a className={s.button} href={myVillageHref} aria-label={myVillageLabel}>
              <PixelIcon name="house" />{props.gift ? '' : ` ${myVillageLabel}`}
            </a>
          </nav>
        )}
        {sheet === 'none' && mode === 'demo' && (
          <nav className={s.bar4}>
            <button className={`${s.button} ${s.primary}`} onClick={() => setSheet('letter')}>
              <PixelIcon name="letter" /> 편지
            </button>
            <button className={s.button} onClick={() => setSheet('mailbox')}>
              <PixelIcon name="mailbox" /> 편지함
            </button>
            <button className={s.button} onClick={() => { seeEdit(); setSheet('edit'); }}>
              <NewDot show={newEdit} />
              <PixelIcon name="brush" /> 꾸미기
            </button>
            <a className={s.button} href={myVillageHref} aria-label="내 마을 만들기">
              <PixelIcon name="house" />
            </a>
          </nav>
        )}
      </div>
    </main>
  );
}
