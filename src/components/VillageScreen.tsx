'use client';
import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { Environment } from '@/game/env/environment';
import { VillageRenderer } from '@/game/render/VillageRenderer';
import { PLACE_ERROR_TEXT, checkPlacement } from '@/game/rules/placement';
import { item } from '@/game/world/catalog';
import { VillageStore } from '@/game/world/store';
import type { PlacedObject, Tile } from '@/game/world/types';
import { eulReul, ieyo } from '@/lib/korean';
import Countdown from './Countdown';
import EditSheet from './EditSheet';
import PixelIcon from './PixelIcon';
import SettingsSheet, { type Settings } from './SettingsSheet';
import s from './ui.module.css';

// Test panel only exists in development builds and the shareable test preview (NEXT_PUBLIC_TEST_PANEL=1).
const DevPanel =
  process.env.NODE_ENV === 'development' || process.env.NEXT_PUBLIC_TEST_PANEL === '1'
    ? dynamic(() => import('./DevPanel'), { ssr: false })
    : null;

type Sheet = 'none' | 'edit' | 'settings';

const SETTINGS_KEY = 'sobok.settings.v1';

function initialSettings(): Settings {
  const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  try {
    const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? 'null') as Partial<Settings> | null;
    if (saved) return { snow: true, reducedMotion: !!reduced, follow: true, ...saved };
  } catch {
    // ignore unreadable settings
  }
  return { snow: true, reducedMotion: !!reduced, follow: true };
}

export default function VillageScreen() {
  const store = useMemo(() => new VillageStore(), []);
  const state = useSyncExternalStore(store.subscribe, store.get, store.get);
  const holder = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const renderer = useRef<VillageRenderer | null>(null);
  const [ready, setReady] = useState(false);
  const [env, setEnv] = useState<Environment | null>(null);
  const [sheet, setSheet] = useState<Sheet>('none');
  const [settings, setSettings] = useState<Settings>(initialSettings);
  const [showGrid, setShowGrid] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // edit mode state
  const [selectedItem, setSelectedItem] = useState<string | null>(null);
  const [ghostAt, setGhostAt] = useState<Tile | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const say = useCallback((text: string) => {
    setToast(text);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2800);
  }, []);

  // handlers the renderer calls; kept in a ref so the renderer is created once
  const handlers = useRef({
    onEditTap: (_t: Tile | null, _id: string | null) => {},
    onInteract: (_o: PlacedObject) => {},
  });
  handlers.current.onEditTap = (tile, id) => {
    if (id) {
      setSelectedId(id);
      setSelectedItem(null);
      setGhostAt(null);
      return;
    }
    setSelectedId(null);
    if (tile && selectedItem) setGhostAt(tile);
  };
  handlers.current.onInteract = (o) => {
    const def = item(o.item);
    if (o.item === 'wish_tree') {
      say(`소원 트리에 마음 ${state.messageCount}개가 걸려 있어요. 크리스마스에 열어볼 수 있어요.`);
    } else if (o.item === 'cabin') {
      say('따뜻한 오두막이에요. 굴뚝에서 연기가 피어올라요.');
    } else {
      say(`${ieyo(def.name)}.`);
    }
  };

  useEffect(() => {
    let cancelled = false;
    let r: VillageRenderer | null = null;
    VillageRenderer.create(holder.current!, store, {
      onEditTap: (t, id) => handlers.current.onEditTap(t, id),
      onInteract: (o) => handlers.current.onInteract(o),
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

  // tell the renderer how much of the screen the UI covers
  useEffect(() => {
    const update = () => {
      const top = headerRef.current?.getBoundingClientRect().bottom ?? 0;
      const bottomEl = bottomRef.current;
      const bottom = bottomEl ? window.innerHeight - bottomEl.getBoundingClientRect().top : 0;
      renderer.current?.setInsets(Math.round(top + 40), Math.round(bottom));
    };
    update();
    const ro = new ResizeObserver(update);
    if (bottomRef.current) ro.observe(bottomRef.current);
    if (headerRef.current) ro.observe(headerRef.current);
    window.addEventListener('resize', update);
    return () => { ro.disconnect(); window.removeEventListener('resize', update); };
  }, [ready, sheet]);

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

  const ghostError = useMemo(() => {
    if (!selectedItem || !ghostAt) return null;
    const err = checkPlacement(state, selectedItem, ghostAt, renderer.current?.characterTile());
    return err ? PLACE_ERROR_TEXT[err] : null;
  }, [state, selectedItem, ghostAt]);

  useEffect(() => {
    renderer.current?.setGhost(selectedItem && ghostAt ? { item: selectedItem, at: ghostAt, valid: !ghostError } : null);
  }, [selectedItem, ghostAt, ghostError, ready]);

  useEffect(() => {
    renderer.current?.setSelected(selectedId);
  }, [selectedId, state, ready]);

  const confirmPlace = () => {
    if (!selectedItem || !ghostAt) return;
    const res = store.place(selectedItem, ghostAt, renderer.current?.characterTile());
    if (typeof res === 'string') { say(PLACE_ERROR_TEXT[res]); return; }
    say(`${eulReul(item(selectedItem).name)} 놓았어요!`);
    setGhostAt(null);
  };

  const removeSelected = () => {
    if (!selectedId) return;
    const o = state.objects.find((x) => x.id === selectedId);
    const refund = store.remove(selectedId);
    if (o) say(`${eulReul(item(o.item).name)} 치웠어요. 눈송이 ${refund}개를 돌려받았어요.`);
    setSelectedId(null);
  };

  const selectedObject = selectedId ? state.objects.find((o) => o.id === selectedId) ?? null : null;

  return (
    <main className={s.screen}>
      <div ref={holder} className={s.canvas} aria-label={`${state.name} 픽셀 마을`} role="img" />
      {!ready && <div className={s.loading}>마을에 눈이 쌓이는 중…</div>}

      <header ref={headerRef} className={s.hud}>
        <div className={`${s.panel} ${s.title}`}>
          <div className={s.villageName}>{state.name}</div>
          <div className={s.sub}>
            <span className={s.chip} title="받은 마음">
              <PixelIcon name="ornament" size={2} /> 마음 {state.messageCount}
            </span>
            {env && <span>{env.phase}</span>}
          </div>
        </div>
        <div className={`${s.panel} ${s.wallet}`} title="눈송이 (편지를 보내면 받아요)">
          <PixelIcon name="snowflake" /> {state.snowflakes}
        </div>
      </header>

      {sheet === 'none' && <Countdown />}

      {DevPanel && ready && (
        <DevPanel store={store} env={env} showGrid={showGrid} onShowGrid={setShowGrid} snow={settings.snow} onSnow={(v) => setSettings({ ...settings, snow: v })} />
      )}

      {sheet === 'none' && (
        <div className={s.zoom}>
          <button className={s.button} aria-label="확대" onClick={() => renderer.current?.zoomBy(1)}>+</button>
          <button className={s.button} aria-label="축소" onClick={() => renderer.current?.zoomBy(-1)}>−</button>
        </div>
      )}

      <div ref={bottomRef} className={s.bottom}>
        {toast && <div className={`${s.panel} ${s.toast}`} role="status">{toast}</div>}
        {sheet === 'edit' && (
          <EditSheet
            snowflakes={state.snowflakes}
            selectedItem={selectedItem}
            onSelectItem={(k) => { setSelectedItem(k); setGhostAt(null); setSelectedId(null); }}
            ghost={ghostAt ? { at: ghostAt, error: ghostError } : null}
            onConfirm={confirmPlace}
            selectedObject={selectedObject}
            onRemove={removeSelected}
            onDeselect={() => setSelectedId(null)}
            onDone={() => setSheet('none')}
          />
        )}
        {sheet === 'settings' && <SettingsSheet value={settings} onChange={setSettings} onClose={() => setSheet('none')} />}
        {sheet === 'none' && (
          <nav className={s.bar}>
            <button className={`${s.button} ${s.primary}`} onClick={() => say('편지 쓰기는 다음 단계(서버 연결)에서 열려요.')}>
              <PixelIcon name="letter" /> 편지
            </button>
            <button className={s.button} onClick={() => setSheet('edit')}>
              <PixelIcon name="brush" /> 꾸미기
            </button>
            <button className={s.button} onClick={() => setSheet('settings')}>
              <PixelIcon name="gear" /> 설정
            </button>
          </nav>
        )}
      </div>
    </main>
  );
}
