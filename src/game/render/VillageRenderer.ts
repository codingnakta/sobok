// Draws a village with PixiJS and handles camera + touch input.
// It reads state from VillageSource and reports taps; it never changes rules itself.
import { Application, Container, Rectangle, Sprite, Texture, TextureStyle, type FederatedPointerEvent } from 'pixi.js';
import { loadAssets, footprintsFrom, type Assets, type ObjectSprite } from '../assets/manifest';
import { now } from '../env/clock';
import { environmentAt, toHexNumber, type Environment } from '../env/environment';
import { tileToWorld, worldToTile } from '../iso';
import { gridOf } from '../rules/placement';
import { cabinOf, footprintOf, isFloorItem, isWallItem, sceneOf, setFootprints, spriteKeyOf } from '../world/catalog';
import { seatSpot, type SeatDef } from '../world/seatMath';
import seatConfig from '@/config/seats.json';
import { DEFAULT_LOOK, type Look } from '../world/cosmetics';
import type { Grid } from '../world/grid';
import type { VillageSource } from '../world/types';
import type { PlacedObject, Scene, Tile, VillageState } from '../world/types';
import letters from '@/config/letters.json';
import { Background } from './background';
import { Character } from './character';
import { footprintTexture, gridTexture, solidTexture } from './pixels';
import { Snow } from './snow';

/** A spot on the cabin's back walls: tile k along the back wall (j = 0) or the left wall (i = 0). */
const SEATS = seatConfig as unknown as Record<string, SeatDef>;

export interface WallSpot { side: 'back' | 'left'; k: number }

export interface RendererEvents {
  /** Edit mode: a tile (and the object on it, if any) was tapped. */
  onEditTap?(tile: Tile | null, objectId: string | null, wall: WallSpot | null): void;
  /** Play mode: the character reached an object the player tapped. */
  onInteract?(obj: PlacedObject): void;
  /** Inside the cabin, the character stepped onto the doormat. */
  onExitDoor?(): void;
  onEnvironment?(env: Environment): void;
}

export interface RendererSettings {
  snow: boolean;
  reducedMotion: boolean;
  showGrid: boolean;
  /** Camera follows the character when zoomed in. */
  follow: boolean;
}

interface Display {
  obj: PlacedObject;
  /** Rugs and wall decorations: drawn behind all furniture, never block or get tapped in play. */
  floor: boolean;
  sprite: ObjectSprite;
  node: Container;
  base: Sprite;
  light?: Container;
  shadow?: Sprite;
  z: number;
  bornAt: number;
  ornaments?: { s: Sprite; glow: Sprite; phase: number; bornAt: number }[];
  star?: { glow: Sprite };
}

interface Smoke { s: Sprite; age: number; life: number; x: number; y: number }

const SHADOW_TINT = 0x8ea2d2;
const ORNAMENT_COLORS = ['red', 'gold', 'blue', 'silver'];
const ORNAMENT_BY_DECORATION = new Map(letters.decorations.map((d) => [d.key, d.ornament]));

export class VillageRenderer {
  private app = new Application();
  private assets!: Assets;
  private store: VillageSource;
  private events: RendererEvents;
  private parent: HTMLElement;
  private destroyed = false;
  private unsub: (() => void) | null = null;

  // layers
  private bg = new Background();
  private snow = new Snow();
  private screenLayer = new Container(); // background, scaled to art pixels
  private world = new Container();
  private islandSprite = new Sprite();
  /** Sky seen through the cabin windows, tinted with the time of day. */
  private skyLayer = new Container();
  /** The cabin's windows and door, laid on the plain walls. */
  private wallDeco = new Container();
  private cabinKey = '';
  private shadowWrap = new Container();
  private shadows = new Container();
  private topMask = new Sprite();
  private gridOverlay = new Sprite();
  private objects = new Container();
  private lights = new Container();
  private overlay = new Container();
  private fx = new Container();
  private frontLayer = new Container(); // foreground snow

  private character!: Character;
  private look: Look = DEFAULT_LOOK;
  private displays = new Map<string, Display>();
  private grid!: Grid;
  private state!: VillageState;
  private islandKey = '';
  private scene: Scene = 'outside';
  private outsideTile: Tile | null = null;
  private interiorBg = new Sprite();
  /** The furniture the character sits or lies on. */
  private seatId: string | null = null;
  private zzzTimer = 0;

  // camera, in art pixels
  private zoom = 1;
  private fitZoom = 1;
  private cam = { x: 0, y: 0 };
  private follow = false;
  private dpr = 1;
  /** Screen space covered by UI (CSS px), so the island is framed in what is left. */
  private insets = { top: 0, bottom: 0 };
  /** While capturing a share image the view is a virtual canvas instead of the real screen. */
  private viewOverride: { w: number; h: number } | null = null;
  private get viewW(): number { return this.viewOverride?.w ?? this.app.screen.width; }
  private get viewH(): number { return this.viewOverride?.h ?? this.app.screen.height; }
  /** Pixels per CSS pixel used to snap the camera (device pixels normally, whole art pixels in captures). */
  private get snapScale(): number { return this.viewOverride ? 1 : this.dpr; }

  // edit mode
  private mode: 'play' | 'edit' = 'play';
  private ghost = new Sprite();
  private ghostMark = new Sprite();
  private selectMark = new Sprite();
  private footprintTex = new Map<string, { texture: Texture; ox: number }>();

  // effects
  private env!: Environment;
  private envTimer = 0;
  private time = 0;
  private smoke: Smoke[] = [];
  private smokeTimer = 0;
  private sparkles: { s: Sprite; vx: number; vy: number; age: number; life: number }[] = [];
  /** Christmas reveal: lights switch on one by one, nearest the wish tree first. */
  private reveal: { start: number; delays: Map<string, number> } | null = null;
  private static readonly REVEAL_HOLD = 25;
  private pixel = solidTexture(1, 1);
  private settings: RendererSettings = { snow: true, reducedMotion: false, showGrid: false, follow: true };

  // input
  private pointers = new Map<number, { x: number; y: number; sx: number; sy: number; t: number }>();
  private panning = false;
  private pinch: { dist: number; zoom: number } | null = null;

  private constructor(parent: HTMLElement, store: VillageSource, events: RendererEvents) {
    this.parent = parent;
    this.store = store;
    this.events = events;
  }

  static async create(parent: HTMLElement, store: VillageSource, events: RendererEvents): Promise<VillageRenderer> {
    const r = new VillageRenderer(parent, store, events);
    await r.init();
    return r;
  }

  private async init(): Promise<void> {
    TextureStyle.defaultOptions.scaleMode = 'nearest';
    this.dpr = Math.min(3, Math.max(1, Math.round(window.devicePixelRatio || 1)));
    await this.app.init({
      resizeTo: this.parent,
      resolution: this.dpr,
      autoDensity: true,
      antialias: false,
      roundPixels: true,
      background: 0x0a0f2c,
      powerPreference: 'low-power',
    });
    if (this.destroyed) { this.app.destroy(true); return; }
    const canvas = this.app.canvas;
    canvas.style.display = 'block';
    canvas.style.touchAction = 'none';
    canvas.style.imageRendering = 'pixelated';
    this.parent.appendChild(canvas);

    this.assets = await loadAssets();
    if (this.destroyed) return;
    setFootprints(footprintsFrom(this.assets.manifest));

    const m = this.assets.manifest;
    this.character = new Character(this.assets.character, m.character.anchor, this.assets.avatar, this.look);

    this.interiorBg.texture = this.pixel;
    this.interiorBg.tint = 0x1c1418;
    this.interiorBg.visible = false;
    this.screenLayer.addChild(this.interiorBg, this.bg.container, this.snow.back);
    this.frontLayer.addChild(this.snow.front);
    this.shadows.tint = SHADOW_TINT;
    this.shadowWrap.addChild(this.shadows, this.topMask);
    this.shadowWrap.mask = this.topMask;
    this.shadowWrap.alpha = 0.65;
    this.objects.sortableChildren = true;
    this.lights.blendMode = 'add';
    this.gridOverlay.visible = false;
    this.ghost.alpha = 0.75;
    this.ghost.visible = this.ghostMark.visible = this.selectMark.visible = false;
    this.overlay.addChild(this.gridOverlay, this.ghostMark, this.selectMark);
    this.world.addChild(this.islandSprite, this.skyLayer, this.wallDeco, this.shadowWrap, this.overlay, this.objects, this.fx);
    this.objects.addChild(this.character.node, this.ghost);
    this.app.stage.addChild(this.screenLayer, this.world, this.lights, this.frontLayer);

    this.applyMotionPreference();
    this.sync(this.store.get(), true);
    this.character.place(this.store.get().spawn);
    this.unsub = this.store.subscribe(() => this.sync(this.store.get(), false));

    this.layout();
    this.app.renderer.on('resize', () => this.layout());
    this.updateEnvironment(true);
    this.bindInput();
    this.app.ticker.add((t) => this.tick(Math.min(0.1, t.deltaMS / 1000)));
    document.addEventListener('visibilitychange', this.onVisibility);
    if (process.env.NODE_ENV === 'development') (window as unknown as { __sobok?: VillageRenderer }).__sobok = this;
  }

  destroy(): void {
    this.destroyed = true;
    this.unsub?.();
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.app.canvas?.removeEventListener('wheel', this.onWheel);
    try {
      this.app.destroy(true, { children: true });
    } catch {
      // init may not have finished yet
    }
  }

  private onVisibility = () => {
    if (document.hidden) this.app.ticker.stop();
    else this.app.ticker.start();
  };

  // ------------------------------------------------------------------ settings

  setSettings(s: Partial<RendererSettings>): void {
    this.settings = { ...this.settings, ...s };
    this.gridOverlay.visible = this.settings.showGrid || this.mode === 'edit';
    this.applyMotionPreference();
  }

  private applyMotionPreference(): void {
    const density = !this.settings.snow ? 0 : this.settings.reducedMotion ? 0.3 : lowEndDevice() ? 0.6 : 1;
    this.snow.setDensity(density);
    this.snow.back.visible = this.snow.front.visible = density > 0 && this.scene === 'outside';
  }

  setMode(mode: 'play' | 'edit'): void {
    const was = this.mode;
    this.mode = mode;
    this.gridOverlay.visible = mode === 'edit' || this.settings.showGrid;
    // while decorating the character steps aside, so every tile can be used
    this.character.node.visible = mode !== 'edit';
    if (mode === 'edit' && was !== 'edit') this.character.place(this.character.headingTile);
    if (mode === 'play') {
      this.setGhost(null);
      if (was === 'edit') {
        // something may now stand where the character was
        const at = this.character.headingTile;
        if (!this.grid.free(at[0], at[1])) this.character.place(this.nearestFree(at));
      }
    }
  }

  private nearestFree(want: Tile): Tile {
    if (this.grid.free(want[0], want[1])) return want;
    return this.grid.freeTiles().sort((a, b) => Math.hypot(a[0] - want[0], a[1] - want[1]) - Math.hypot(b[0] - want[0], b[1] - want[1]))[0] ?? want;
  }

  /** Preview of an item about to be placed. */
  setGhost(g: { item: string; at: Tile; valid: boolean; rot?: number } | null): void {
    if (!g) {
      this.ghost.visible = this.ghostMark.visible = false;
      return;
    }
    const spr = this.assets.manifest.objects[spriteKeyOf(g.item, g.rot ?? 0)];
    const o = tileToWorld(g.at[0], g.at[1]);
    this.ghost.texture = this.assets.get(spr.base.file).texture;
    this.ghost.position.set(o.x - spr.base.anchor[0], o.y - spr.base.anchor[1]);
    this.ghost.zIndex = 9999;
    this.ghost.visible = true;
    this.placeMark(this.ghostMark, g.at, spr.footprint, g.valid ? 0x7fe0a0 : 0xff6a6a);
  }

  setSelected(id: string | null): void {
    const d = id ? this.displays.get(id) : null;
    if (!d) { this.selectMark.visible = false; return; }
    this.placeMark(this.selectMark, d.obj.at, d.sprite.footprint, 0xfff0a0);
  }

  private placeMark(s: Sprite, at: Tile, fp: Tile, tint: number): void {
    const key = fp.join('x');
    let t = this.footprintTex.get(key);
    if (!t) { t = footprintTexture(fp[0], fp[1]); this.footprintTex.set(key, t); }
    const o = tileToWorld(at[0], at[1]);
    s.texture = t.texture;
    s.position.set(o.x - t.ox, o.y);
    s.tint = tint;
    s.visible = true;
  }

  /** Tile the character stands on (or is stepping onto). */
  characterTile(): Tile {
    return this.character.headingTile;
  }

  /**
   * Where a speech bubble for this object should point: the top middle of its sprite,
   * in CSS pixels from the canvas's top-left. Null if it is not on screen in this scene.
   */
  speechAnchor(id: string): { x: number; y: number } | null {
    const d = this.displays.get(id);
    if (!d) return null;
    const b = d.sprite.base;
    const wx = d.node.x - b.anchor[0] + b.size[0] / 2;
    const wy = d.node.y - b.anchor[1] + 2;
    return { x: wx * this.zoom + this.world.x, y: wy * this.zoom + this.world.y };
  }

  /** Dress the walking character. */
  setLook(look: Look): void {
    this.look = look;
    this.character?.setLook(look);
  }

  getScene(): Scene {
    return this.scene;
  }

  /** Switch between the island and the cabin interior. */
  setScene(scene: Scene): void {
    if (scene === this.scene) return;
    if (scene === 'cabin') this.outsideTile = this.character.headingTile;
    this.scene = scene;
    for (const d of this.displays.values()) {
      d.node.destroy({ children: true });
      d.light?.destroy({ children: true });
      d.shadow?.destroy();
    }
    this.displays.clear();
    this.islandKey = '';
    this.setGhost(null);
    this.selectMark.visible = false;
    this.sync(this.store.get(), true);
    const want = scene === 'cabin' ? cabinOf(this.store.get().cabin).spawn : this.outsideTile ?? this.store.get().spawn;
    const spot = this.nearestFree(want);
    this.character.place(spot);
    this.character.face(scene === 'cabin' ? [spot[0], spot[1] + 1] : [spot[0] + 1, spot[1]]);
    this.bg.container.visible = scene === 'outside';
    this.interiorBg.visible = scene === 'cabin';
    this.applyMotionPreference();
    this.follow = false;
    this.layout();
    this.updateEnvironment(true);
  }

  playReveal(): void {
    const tree = [...this.displays.values()].find((d) => d.star);
    const cx = tree ? tree.obj.at[0] + 1 : this.state.size[0] / 2;
    const cy = tree ? tree.obj.at[1] + 1 : this.state.size[1] / 2;
    const order = [...this.displays.values()]
      .filter((d) => d.light)
      .sort((a, b) => Math.hypot(a.obj.at[0] - cx, a.obj.at[1] - cy) - Math.hypot(b.obj.at[0] - cx, b.obj.at[1] - cy));
    const delays = new Map<string, number>();
    order.forEach((d, k) => delays.set(d.obj.id, 0.6 + k * 0.45));
    this.reveal = { start: this.time, delays };
    this.lights.alpha = 1;
    this.lights.visible = true;
  }

  /**
   * Slide the view up so the island sits above a sheet `px` tall, without zooming
   * (the village never shrinks; it just moves out from under the sheet).
   */
  setLift(px: number): void {
    if (px === this.lift) return;
    this.lift = px;
    if (this.assets) this.applyCamera();
  }
  private lift = 0;

  setInsets(top: number, bottom: number): void {
    if (top === this.insets.top && bottom === this.insets.bottom) return;
    this.insets = { top, bottom };
    if (this.assets) this.layout();
  }

  /** Dev/test helper: CSS pixel position of a tile centre. */
  debugTileToScreen(i: number, j: number): { x: number; y: number } {
    const w = tileToWorld(i + 0.5, j + 0.5);
    return { x: this.world.x + w.x * this.zoom, y: this.world.y + w.y * this.zoom };
  }

  /**
   * Renders the whole village into a canvas for a 9:16 share image.
   * `top`/`bottom` leave room (in art pixels) for text drawn on top afterwards.
   * Each art pixel becomes `scale` x `scale` image pixels, so the art stays crisp.
   */
  captureVillage(size: { w: number; h: number; top: number; bottom: number; scale: number }): HTMLCanvasElement {
    const prev = { zoom: this.zoom, cam: { ...this.cam }, follow: this.follow, insets: { ...this.insets } };
    const hidden = [this.ghost, this.ghostMark, this.selectMark, this.gridOverlay].filter((d) => d.visible);
    hidden.forEach((d) => (d.visible = false));
    try {
      this.viewOverride = { w: size.w, h: size.h };
      this.insets = { top: size.top, bottom: size.bottom };
      this.follow = false;
      this.zoom = 1;
      this.cam = this.homeCamera();
      this.screenLayer.scale.set(1);
      this.frontLayer.scale.set(1);
      this.bg.resize(size.w, size.h);
      this.snow.resize(size.w, size.h, this.settings.snow ? 0.8 : 0);
      this.applyCamera();
      this.bg.update(this.time, 0, false, 1);
      return this.app.renderer.extract.canvas({
        target: this.app.stage,
        frame: new Rectangle(0, 0, size.w, size.h),
        resolution: size.scale,
        antialias: false,
      }) as HTMLCanvasElement;
    } finally {
      this.viewOverride = null;
      this.insets = prev.insets;
      this.zoom = prev.zoom;
      this.cam = prev.cam;
      this.follow = prev.follow;
      hidden.forEach((d) => (d.visible = true));
      this.layout(false);
    }
  }

  zoomBy(steps: number): void {
    this.setZoom(this.zoom + steps / this.dpr);
  }

  // ------------------------------------------------------------------ state sync

  private sync(state: VillageState, initial: boolean): void {
    const m = this.assets.manifest;
    this.state = state;
    this.grid = gridOf(state, this.scene);
    const cabin = cabinOf(state.cabin);
    const size = this.scene === 'cabin' ? cabin.size : state.size;

    const islandKey = this.scene === 'cabin' ? `room_${size[0]}x${size[1]}` : `island_${size[0]}x${size[1]}`;
    if (islandKey !== this.islandKey) {
      const isl = m.objects[islandKey];
      const grew = this.islandKey !== '' && this.islandKey.slice(0, 5) === islandKey.slice(0, 5);
      this.islandKey = islandKey;
      this.islandSprite.texture = this.assets.get(isl.base.file).texture;
      this.islandSprite.position.set(-isl.base.anchor[0], -isl.base.anchor[1]);
      this.topMask.texture = this.assets.get(isl.topMask!.file).texture;
      this.topMask.position.set(-isl.topMask!.anchor[0], -isl.topMask!.anchor[1]);
      const g = gridTexture(size[0], size[1]);
      this.gridOverlay.texture = g.texture;
      this.gridOverlay.position.set(-g.ox, 0);
      // the island grew: frame it again
      if (grew) this.layout();
    }

    this.syncCabinWalls(state);

    const here = state.objects.filter((o) => sceneOf(o) === this.scene);
    const alive = new Set(here.map((o) => o.id));
    for (const [id, d] of this.displays) {
      if (!alive.has(id)) {
        d.node.destroy({ children: true });
        d.light?.destroy({ children: true });
        d.shadow?.destroy();
        this.displays.delete(id);
      }
    }
    for (const o of here) {
      const old = this.displays.get(o.id);
      if (old && ((old.obj.rot ?? 0) !== (o.rot ?? 0) || old.obj.at[0] !== o.at[0] || old.obj.at[1] !== o.at[1])) {
        // turned or moved: rebuild it at the new spot / direction
        old.node.destroy({ children: true });
        old.light?.destroy({ children: true });
        old.shadow?.destroy();
        this.displays.delete(o.id);
      }
      if (!this.displays.has(o.id)) this.displays.set(o.id, this.createDisplay(o, initial || !!old));
    }
    this.sortObjects();
    this.syncOrnaments(state.messageCount, state.ornaments ?? [], initial);
    // one cached texture so overlapping shadows do not get darker
    if (this.shadows.isCachedAsTexture) this.shadows.updateCacheTexture();
    else this.shadows.cacheAsTexture(true);

    // if the character got walled in by an edit, move it to the nearest free tile
    const t = this.character?.headingTile;
    if (t && !this.grid.free(t[0], t[1])) {
      const free = this.grid.freeTiles().sort((a, b) => Math.hypot(a[0] - t[0], a[1] - t[1]) - Math.hypot(b[0] - t[0], b[1] - t[1]));
      if (free[0]) this.character.place(free[0]);
    }
  }

  private createDisplay(o: PlacedObject, initial: boolean): Display {
    const spr = this.assets.manifest.objects[spriteKeyOf(o.item, o.rot ?? 0)];
    const origin = tileToWorld(o.at[0], o.at[1]);
    const node = new Container();
    node.position.set(origin.x, origin.y);
    const base = new Sprite(this.assets.get(spr.base.file).texture);
    base.position.set(-spr.base.anchor[0], -spr.base.anchor[1]);
    node.addChild(base);
    this.objects.addChild(node);

    const d: Display = { obj: o, sprite: spr, node, base, z: 0, floor: isFloorItem(o.item) || isWallItem(o.item), bornAt: initial ? -10 : this.time };
    if (spr.light) {
      const lc = new Container();
      lc.position.set(origin.x, origin.y);
      const ls = new Sprite(this.assets.get(spr.light.file).texture);
      ls.position.set(-spr.light.anchor[0], -spr.light.anchor[1]);
      lc.addChild(ls);
      this.lights.addChild(lc);
      d.light = lc;
    }
    if (spr.shadow) {
      const sh = new Sprite(this.assets.get(spr.shadow.file).texture);
      sh.position.set(origin.x - spr.shadow.anchor[0], origin.y - spr.shadow.anchor[1]);
      this.shadows.addChild(sh);
      d.shadow = sh;
    }
    if (spr.starAt) {
      const m = this.assets.manifest;
      const star = new Sprite(this.assets.get(m.star.file).texture);
      star.position.set(spr.starAt[0] - m.star.anchor[0], spr.starAt[1] - m.star.anchor[1] - 1);
      node.addChild(star);
      const glow = new Sprite(haloTexture(9));
      glow.position.set(spr.starAt[0] - 9, spr.starAt[1] - 10);
      const starLight = new Sprite(star.texture);
      starLight.position.copyFrom(star.position);
      (d.light ??= (() => { const c = new Container(); c.position.set(origin.x, origin.y); this.lights.addChild(c); return c; })()).addChild(glow, starLight);
      d.star = { glow };
      d.ornaments = [];
    }
    if (!initial) this.burst(origin.x, origin.y + spr.footprint[1] * 4, 18);
    return d;
  }

  private syncOrnaments(count: number, decorations: string[], initial: boolean): void {
    const m = this.assets.manifest;
    for (const d of this.displays.values()) {
      if (!d.ornaments || !d.sprite.ornamentSlots) continue;
      const want = Math.min(count, d.sprite.ornamentSlots.length);
      while (d.ornaments.length > want) {
        const o = d.ornaments.pop()!;
        o.s.destroy();
        o.glow.destroy();
      }
      while (d.ornaments.length < want) {
        const k = d.ornaments.length;
        const [sx, sy] = d.sprite.ornamentSlots[k];
        const color = ORNAMENT_BY_DECORATION.get(decorations[k]) ?? ORNAMENT_COLORS[k % ORNAMENT_COLORS.length];
        const ref = m.ornaments[color] ?? m.ornaments[ORNAMENT_COLORS[k % ORNAMENT_COLORS.length]];
        const tex = this.assets.get(ref.file).texture;
        const s = new Sprite(tex);
        s.position.set(sx - ref.anchor[0], sy - ref.anchor[1]);
        d.node.addChild(s);
        const glow = new Sprite(tex);
        glow.position.copyFrom(s.position);
        d.light!.addChild(glow);
        d.ornaments.push({ s, glow, phase: k * 1.7, bornAt: initial ? -10 : this.time });
        if (!initial) this.burst(d.node.x + sx, d.node.y + sy, 6);
      }
    }
  }

  /** Back-to-front order from footprints (works for multi-tile objects). */
  private sortObjects(): void {
    // rugs first, then things on the back walls, then furniture
    [...this.displays.values()].filter((d) => d.floor)
      .sort((a, b) => Number(isWallItem(a.obj.item)) - Number(isWallItem(b.obj.item)))
      .forEach((d, k) => { d.z = -1; d.node.zIndex = -10000 + k; });
    const list = [...this.displays.values()].filter((d) => !d.floor);
    const box = (d: Display) => ({ i0: d.obj.at[0], j0: d.obj.at[1], i1: d.obj.at[0] + d.sprite.footprint[0], j1: d.obj.at[1] + d.sprite.footprint[1] });
    const boxes = list.map(box);
    const n = list.length;
    const indeg = new Array(n).fill(0);
    const edges: number[][] = list.map(() => []);
    for (let a = 0; a < n; a++)
      for (let b = 0; b < n; b++) {
        if (a !== b && strictlyBehind(boxes[a], boxes[b])) { edges[a].push(b); indeg[b]++; }
      }
    const centre = (k: number) => (boxes[k].i0 + boxes[k].i1 + boxes[k].j0 + boxes[k].j1) / 2;
    const ready = list.map((_, k) => k).filter((k) => indeg[k] === 0);
    let z = 0;
    const done = new Set<number>();
    while (done.size < n) {
      if (!ready.length) {
        // cycle (should not happen with non-overlapping footprints): fall back to centre depth
        const rest = list.map((_, k) => k).filter((k) => !done.has(k)).sort((a, b) => centre(a) - centre(b));
        ready.push(rest[0]);
      }
      ready.sort((a, b) => centre(a) - centre(b));
      const k = ready.shift()!;
      if (done.has(k)) continue;
      done.add(k);
      list[k].z = z;
      list[k].node.zIndex = z * 2;
      z++;
      for (const b of edges[k]) if (--indeg[b] === 0) ready.push(b);
    }
  }

  private characterZ(): number {
    const p = this.character.pos;
    const c = { i0: p.i - 0.3, i1: p.i + 0.3, j0: p.j - 0.3, j1: p.j + 0.3 };
    let z = -1;
    for (const d of this.displays.values()) {
      if (d.floor) continue;
      const b = { i0: d.obj.at[0], j0: d.obj.at[1], i1: d.obj.at[0] + d.sprite.footprint[0], j1: d.obj.at[1] + d.sprite.footprint[1] };
      if (strictlyBehind(b, c)) z = Math.max(z, d.z);
    }
    return z * 2 + 1;
  }

  // ------------------------------------------------------------------ camera

  private allowedZoom(z: number): number {
    const step = 1 / this.dpr;
    const min = Math.max(step, Math.floor(this.fitZoom * 0.75 / step) * step);
    const max = 4;
    return Math.min(max, Math.max(min, Math.round(z / step) * step));
  }

  private setZoom(z: number): void {
    const nz = this.allowedZoom(z);
    if (nz === this.zoom) return;
    this.zoom = nz;
    this.follow = nz > this.fitZoom + 1e-6;
    this.layout(false);
  }

  /** Windows and the door on the cabin's walls (rebuilt when they move or the room grows). */
  private syncCabinWalls(state: VillageState): void {
    const c = cabinOf(state.cabin).layout;
    const key = this.scene === 'cabin' ? JSON.stringify(c) : '';
    if (key === this.cabinKey) return;
    this.cabinKey = key;
    for (const layer of [this.skyLayer, this.wallDeco]) for (const ch of layer.removeChildren()) ch.destroy();
    if (this.scene !== 'cabin') return;
    const m = this.assets.manifest;
    const put = (spriteKey: string, at: Tile) => {
      const spr = m.objects[spriteKey];
      const o = tileToWorld(at[0], at[1]);
      if (spr.sky) {
        const sky = new Sprite(this.assets.get(spr.sky.file).texture);
        sky.position.set(o.x - spr.sky.anchor[0], o.y - spr.sky.anchor[1]);
        this.skyLayer.addChild(sky);
      }
      const base = new Sprite(this.assets.get(spr.base.file).texture);
      base.position.set(o.x - spr.base.anchor[0], o.y - spr.base.anchor[1]);
      this.wallDeco.addChild(base);
    };
    for (const k of c.windows.back) if (k < c.size) put('cabin_window_back', [k, 0]);
    for (const k of c.windows.left) if (k < c.size) put('cabin_window_left', [0, k]);
    put('cabin_door_back', [c.door, 0]);
  }

  private islandBounds() {
    const isl = this.assets.manifest.objects[this.islandKey];
    const x0 = -isl.base.anchor[0], y0 = -isl.base.anchor[1];
    return { x0, y0, x1: x0 + isl.base.size[0], y1: y0 + isl.base.size[1] };
  }

  private homeCamera() {
    const b = this.islandBounds();
    // leave room above for trees and the UI header
    return { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 - 18 };
  }

  private layout(refit = true): void {
    const sw = this.viewW, sh = this.viewH;
    if (refit) {
      const b = this.islandBounds();
      const step = 1 / this.dpr;
      const byW = (sw - 8) / (b.x1 - b.x0);
      const free = Math.max(120, sh - this.insets.top - this.insets.bottom);
      const byH = free / (b.y1 - b.y0 + 64);
      this.fitZoom = Math.max(step, Math.floor(Math.min(byW, byH, 4) / step) * step);
      if (!this.follow) {
        this.zoom = this.fitZoom;
        this.cam = this.homeCamera();
      }
    }
    const z = this.zoom;
    const vw = sw / z, vh = sh / z;
    this.screenLayer.scale.set(z);
    this.frontLayer.scale.set(z);
    this.bg.resize(vw, vh);
    this.interiorBg.width = Math.ceil(vw);
    this.interiorBg.height = Math.ceil(vh);
    this.snow.resize(vw, vh, this.settings.snow ? (this.settings.reducedMotion ? 0.3 : lowEndDevice() ? 0.6 : 1) : 0);
    this.applyCamera();
  }

  private applyCamera(): void {
    const sw = this.viewW, sh = this.viewH;
    const z = this.zoom;
    const b = this.islandBounds();
    const vw = sw / z, vh = sh / z;
    // keep the island in view
    const cx = vw >= b.x1 - b.x0 ? (b.x0 + b.x1) / 2 : Math.min(b.x1 - vw / 2 + 16, Math.max(b.x0 + vw / 2 - 16, this.cam.x));
    const cy = Math.min(b.y1 - vh * 0.2, Math.max(b.y0 - vh * 0.1, this.cam.y));
    this.cam = { x: cx, y: cy };
    const snap = (v: number) => Math.round(v * this.snapScale) / this.snapScale;
    const bottom = Math.max(this.insets.bottom, this.lift);
    const centreY = this.insets.top + (sh - this.insets.top - bottom) / 2;
    // Snap to device pixels (not art pixels): sprites stay crisp and the camera glides smoothly.
    const wx = snap(sw / 2 - cx * z);
    const wy = snap(centreY - cy * z);
    for (const c of [this.world, this.lights]) {
      c.scale.set(z);
      c.position.set(wx, wy);
    }
    const home = this.homeCamera();
    this.bgParallax = -(cy - home.y) * 0.25;
  }
  private bgParallax = 0;

  /**
   * Dead-zone follow: the camera stays still while the character walks around the middle
   * of the screen and only drifts when the character nears an edge.
   */
  private followCharacter(dt: number): void {
    const sh = this.viewH;
    const z = this.zoom;
    const w = tileToWorld(this.character.pos.i, this.character.pos.j);
    const tx = w.x, ty = w.y - 12;
    const vw = this.viewW / z;
    const vh = (sh - this.insets.top - this.insets.bottom) / z;
    const dzx = vw * 0.25, dzy = vh * 0.22;
    let gx = this.cam.x, gy = this.cam.y;
    if (tx - gx > dzx) gx = tx - dzx; else if (gx - tx > dzx) gx = tx + dzx;
    if (ty - gy > dzy) gy = ty - dzy; else if (gy - ty > dzy) gy = ty + dzy;
    const dx = gx - this.cam.x, dy = gy - this.cam.y;
    if (Math.abs(dx) < 0.05 && Math.abs(dy) < 0.05) return;
    const k = 1 - Math.exp(-dt * 2.5);
    this.cam.x += dx * k;
    this.cam.y += dy * k;
    this.applyCamera();
  }

  // ------------------------------------------------------------------ input

  private bindInput(): void {
    const stage = this.app.stage;
    stage.eventMode = 'static';
    stage.hitArea = this.app.screen;
    stage.on('pointerdown', this.onDown);
    stage.on('globalpointermove', this.onMove);
    stage.on('pointerup', this.onUp);
    stage.on('pointerupoutside', this.onUp);
    stage.on('pointercancel', this.onUp);
    this.app.canvas.addEventListener('wheel', this.onWheel, { passive: false });
  }

  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    this.zoomBy(e.deltaY < 0 ? 1 : -1);
  };

  private onDown = (e: FederatedPointerEvent) => {
    this.pointers.set(e.pointerId, { x: e.global.x, y: e.global.y, sx: e.global.x, sy: e.global.y, t: performance.now() });
    if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      this.pinch = { dist: Math.hypot(a.x - b.x, a.y - b.y), zoom: this.zoom };
    }
  };

  private onMove = (e: FederatedPointerEvent) => {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.global.x - p.x, dy = e.global.y - p.y;
    p.x = e.global.x;
    p.y = e.global.y;
    if (this.pinch && this.pointers.size >= 2) {
      const [a, b] = [...this.pointers.values()];
      const ratio = Math.hypot(a.x - b.x, a.y - b.y) / Math.max(1, this.pinch.dist);
      this.setZoom(this.pinch.zoom * ratio);
      return;
    }
    if (!this.panning && Math.hypot(p.x - p.sx, p.y - p.sy) > 8) this.panning = true;
    if (this.panning) {
      this.follow = false;
      this.cam.x -= dx / this.zoom;
      this.cam.y -= dy / this.zoom;
      this.applyCamera();
    }
  };

  private onUp = (e: FederatedPointerEvent) => {
    const p = this.pointers.get(e.pointerId);
    this.pointers.delete(e.pointerId);
    if (this.pointers.size < 2) this.pinch = null;
    if (!p) return;
    const wasTap = !this.panning && performance.now() - p.t < 600 && Math.hypot(p.x - p.sx, p.y - p.sy) <= 8;
    if (this.pointers.size === 0) this.panning = false;
    if (wasTap) this.tap(e.global.x, e.global.y);
  };

  private toWorld(gx: number, gy: number): { x: number; y: number } {
    return { x: (gx - this.world.x) / this.zoom, y: (gy - this.world.y) / this.zoom };
  }

  /** Front-most object whose opaque pixels are under the point. */
  private hitObject(wx: number, wy: number): Display | null {
    // furniture first; floor items (rugs) only matter while decorating
    // things on the cabin walls can be tapped to hear what they say
    const list = [...this.displays.values()].filter((d) => !d.floor || isWallItem(d.obj.item) || this.mode === 'edit').sort((a, b) => b.z - a.z);
    for (const d of list) {
      const t = this.assets.get(d.sprite.base.file);
      const lx = Math.floor(wx - d.node.x + d.sprite.base.anchor[0]);
      const ly = Math.floor(wy - d.node.y + d.sprite.base.anchor[1]);
      if (lx < 0 || ly < 0 || lx >= t.w || ly >= t.h) continue;
      if (t.alpha[ly * t.w + lx] > 0) return d;
    }
    return null;
  }

  /**
   * A tap on one of the cabin's back walls lands on the floor tile in front of that spot.
   * (A point on the wall projects to floor coordinates just outside the room.)
   */
  private wallTile(i: number, j: number): Tile | null {
    const w = this.wallSpot(i, j);
    return w ? (w.side === 'back' ? [w.k, 0] : [0, w.k]) : null;
  }

  /** Which wall tile a point just outside the room's floor lies on (screen-wise, on the wall). */
  private wallSpot(i: number, j: number): WallSpot | null {
    const [w, d] = cabinOf(this.state.cabin).size;
    const tallest = 44 / 16; // wall height in tiles
    if (j < 0 && j >= -tallest && j <= i) {
      const x = Math.floor(i - j);
      if (x >= 0 && x < w) return { side: 'back', k: x };
    }
    if (i < 0 && i >= -tallest) {
      const y = Math.floor(j - i);
      if (y >= 0 && y < d) return { side: 'left', k: y };
    }
    return null;
  }

  private tap(gx: number, gy: number): void {
    const w = this.toWorld(gx, gy);
    const hit = this.hitObject(w.x, w.y);
    const tt = worldToTile(w.x, w.y);
    let tile: Tile | null = this.grid.inside(Math.floor(tt.i), Math.floor(tt.j)) ? [Math.floor(tt.i), Math.floor(tt.j)] : null;
    const wall = !tile && this.scene === 'cabin' ? this.wallSpot(tt.i, tt.j) : null;
    if (!tile && this.scene === 'cabin') tile = this.wallTile(tt.i, tt.j);

    if (this.mode === 'edit') {
      this.events.onEditTap?.(tile, hit ? hit.obj.id : null, wall);
      return;
    }
    const from = this.character.headingTile;
    if (hit) {
      const target = this.grid.around(hit.obj.at, hit.sprite.footprint, from).find((t) => t[0] === from[0] && t[1] === from[1] || this.grid.path(from, t));
      if (!target) return;
      const path = target[0] === from[0] && target[1] === from[1] ? [] : this.grid.path(from, target) ?? [];
      this.follow = this.zoom > this.fitZoom + 1e-6;
      this.character.walk(path, () => {
        this.character.face([hit.obj.at[0] + Math.floor(hit.sprite.footprint[0] / 2), hit.obj.at[1] + Math.floor(hit.sprite.footprint[1] / 2)]);
        // chairs, sofas and beds: sit down or lie down on them
        const def = SEATS[hit.obj.item];
        if (def && !hit.obj.pending) {
          this.character.sitOn(seatSpot(def, hit.obj.at, hit.obj.rot ?? 0, footprintOf(hit.obj.item, 0), this.character.tile));
          this.seatId = hit.obj.id;
          this.zzzTimer = 0;
        }
        this.events.onInteract?.(hit.obj);
      });
      return;
    }
    if (!tile || !this.grid.free(tile[0], tile[1])) return;
    const path = this.grid.path(from, tile);
    if (!path) return;
    this.follow = this.zoom > this.fitZoom + 1e-6;
    const door = cabinOf(this.state.cabin).door;
    const exiting = this.scene === 'cabin' && tile[0] === door[0] && tile[1] === door[1];
    this.character.walk(path, exiting ? () => this.events.onExitDoor?.() : null);
    this.marker(tile);
  }

  private marker(t: Tile): void {
    const o = tileToWorld(t[0] + 0.5, t[1] + 0.5);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      this.spark(o.x, o.y, Math.cos(a) * 14, Math.sin(a) * 7, 0.35, 0xffffff);
    }
  }

  // ------------------------------------------------------------------ effects

  private burst(x: number, y: number, n: number): void {
    for (let k = 0; k < n; k++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 10 + Math.random() * 22;
      this.spark(x + (Math.random() - 0.5) * 10, y - Math.random() * 8, Math.cos(a) * sp, Math.sin(a) * sp * 0.6 - 18, 0.5 + Math.random() * 0.5, Math.random() < 0.3 ? 0xfff0a0 : 0xffffff);
    }
  }

  private spark(x: number, y: number, vx: number, vy: number, life: number, tint: number): void {
    const s = new Sprite(this.pixel);
    s.tint = tint;
    s.position.set(Math.round(x), Math.round(y));
    this.fx.addChild(s);
    this.sparkles.push({ s, vx, vy, age: 0, life });
  }

  private updateEnvironment(force = false): void {
    const env = environmentAt(now());
    const changed = force || !this.env || env.phase !== this.env.phase || Math.abs(env.sun.elevation - this.env.sun.elevation) > 0.05;
    this.env = env;
    if (!changed) return;
    if (this.scene === 'cabin') {
      // indoors: always warm; a little dimmer at night so the fire and lamps glow
      const n = env.lights;
      this.world.tint = toHexNumber([255 - 90 * n, 248 - 104 * n, 240 - 70 * n]);
      // around the room: a muted version of the sky, so day reads as day and night as night
      const [r, g, bl] = env.sky[1];
      this.interiorBg.tint = toHexNumber([r * 0.42 + 6, g * 0.42 + 4, bl * 0.42 + 8]);
      // the windows show the real sky: near the horizon, so take a lower stop of the gradient
      this.skyLayer.tint = toHexNumber(env.sky[Math.min(3, env.sky.length - 1)]);
      if (!this.reveal) {
        this.lights.alpha = 0.5 + 0.5 * n;
        this.lights.visible = true;
      }
      this.bg.setEnv(env);
      this.events.onEnvironment?.(env);
      return;
    }
    this.world.tint = toHexNumber(env.tint);
    if (!this.reveal) {
      this.lights.alpha = env.lights;
      this.lights.visible = env.lights > 0.01;
    }
    this.bg.setEnv(env);
    this.snow.setColor(toHexNumber(env.flake));
    this.events.onEnvironment?.(env);
  }

  private tick(dt: number): void {
    if (this.destroyed) return;
    this.time += dt;
    const animate = !this.settings.reducedMotion;

    if (this.reveal && this.time - this.reveal.start > VillageRenderer.REVEAL_HOLD) {
      this.reveal = null;
      this.updateEnvironment(true);
    }
    this.envTimer += dt;
    if (this.envTimer > 0.5) { this.envTimer = 0; this.updateEnvironment(); }

    this.character.update(dt, animate);
    const seat = this.character.posed ? this.displays.get(this.seatId ?? '') : undefined;
    // the furniture went away (or moved) under the character: stand up
    if (this.character.posed && !seat) this.character.stand();
    this.character.node.zIndex = seat ? seat.z * 2 + 1 : this.characterZ();
    if (seat && this.character.posed?.pose === 'lie' && animate) {
      this.zzzTimer -= dt;
      const p = this.character.seatPoint();
      if (this.zzzTimer <= 0 && p) {
        this.zzzTimer = 0.9;
        const dir = this.character.posed.headRight ? 1 : -1;
        this.spark(p.x + dir * 9, p.y - 6, dir * 3, -9, 1.6, 0xffffff);
      }
    }

    if (this.follow && this.settings.follow) this.followCharacter(dt);

    this.bg.update(this.time, this.bgParallax * this.zoom * this.dpr, animate, this.zoom * this.dpr);
    if (this.snow.front.visible) this.snow.update(dt, this.time, this.settings.reducedMotion ? 0.4 : 1);

    // appear effect: blink in over ~0.4s (stepped, so it stays pixel-crisp)
    for (const d of this.displays.values()) {
      const age = this.time - d.bornAt;
      // not bought yet: a little see-through
      const full = d.obj.pending ? 0.72 : 1;
      d.node.alpha = age < 0.45 ? (Math.floor(age * 16) % 2 === 0 ? 0.35 : full) : full;
      let lightAlpha = 1;
      if (d.light && d.sprite.flicker && animate) {
        lightAlpha = 0.9 + 0.1 * Math.sin(this.time * 7.3 + d.obj.at[0]) * Math.sin(this.time * 3.1 + d.obj.at[1]);
      }
      if (d.light && this.reveal) {
        const since = this.time - this.reveal.start - (this.reveal.delays.get(d.obj.id) ?? 0);
        // switch on with a short stepped flicker, like a real bulb
        lightAlpha *= since < 0 ? 0 : since < 0.3 ? (Math.floor(since * 20) % 2 ? 1 : 0.3) : 1;
      }
      if (d.light) d.light.alpha = lightAlpha;
      if (d.ornaments) {
        for (const o of d.ornaments) {
          const oa = this.time - o.bornAt;
          o.s.alpha = oa < 0.6 ? (Math.floor(oa * 14) % 2 === 0 ? 0 : 1) : 1;
          o.glow.alpha = animate ? 0.55 + 0.45 * Math.sin(this.time * 1.6 + o.phase) : 0.8;
        }
      }
      if (d.star) d.star.glow.alpha = animate ? 0.75 + 0.25 * Math.sin(this.time * (this.reveal ? 6 : 2.2)) : 0.9;
      if (d.star && this.reveal && animate && Math.random() < dt * 6) {
        const at = d.sprite.starAt!;
        this.spark(d.node.x + at[0] + (Math.random() - 0.5) * 10, d.node.y + at[1] + (Math.random() - 0.5) * 8,
          (Math.random() - 0.5) * 30, -10 - Math.random() * 20, 0.6, Math.random() < 0.5 ? 0xfff0a0 : 0xffffff);
      }
    }

    // chimney smoke
    if (animate) {
      this.smokeTimer += dt;
      if (this.smokeTimer > 0.55) {
        this.smokeTimer = 0;
        for (const d of this.displays.values()) {
          for (const e of d.sprite.emitters ?? []) {
            if (e.type !== 'smoke') continue;
            const s = new Sprite(this.pixel);
            s.width = s.height = 2;
            s.tint = 0xe8edf6;
            s.zIndex = 100000;
            this.objects.addChild(s);
            this.smoke.push({ s, age: 0, life: 3.2 + Math.random(), x: d.node.x + e.at[0] - 1, y: d.node.y + e.at[1] - 1 });
          }
        }
      }
    }
    this.smoke = this.smoke.filter((p) => {
      p.age += dt;
      if (p.age > p.life || !animate) { p.s.destroy(); return false; }
      const t = p.age / p.life;
      p.s.position.set(Math.round(p.x + Math.sin(p.age * 1.4) * 1.5 + p.age * 2.5), Math.round(p.y - p.age * 7));
      const size = t < 0.35 ? 2 : 3;
      p.s.width = p.s.height = size;
      p.s.alpha = t < 0.7 ? 0.8 : 0.8 * (1 - (t - 0.7) / 0.3);
      return true;
    });

    this.sparkles = this.sparkles.filter((p) => {
      p.age += dt;
      if (p.age > p.life) { p.s.destroy(); return false; }
      p.vy += 40 * dt;
      p.s.x += p.vx * dt;
      p.s.y += p.vy * dt;
      p.s.position.set(Math.round(p.s.x), Math.round(p.s.y));
      p.s.alpha = p.age > p.life * 0.6 ? 0.5 : 1;
      return true;
    });
  }
}

function strictlyBehind(a: { i0: number; i1: number; j0: number; j1: number }, b: { i0: number; i1: number; j0: number; j1: number }): boolean {
  const aBefore = a.i1 <= b.i0 || a.j1 <= b.j0;
  const bBefore = b.i1 <= a.i0 || b.j1 <= a.j0;
  if (aBefore && !bBefore) return true;
  if (aBefore && bBefore) return (a.i0 + a.i1 + a.j0 + a.j1) < (b.i0 + b.i1 + b.j0 + b.j1);
  return false;
}

function lowEndDevice(): boolean {
  const cores = navigator.hardwareConcurrency || 4;
  return cores <= 4;
}

const haloCache = new Map<number, Texture>();
function haloTexture(r: number): Texture {
  let t = haloCache.get(r);
  if (t) return t;
  const size = r * 2 + 1;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const B = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x - r, y - r) / r + ((B[y & 3][x & 3] + 0.5) / 16 - 0.5) * 0.15;
      if (d >= 1) continue;
      const i = (y * size + x) * 4;
      img.data[i] = 0xf5; img.data[i + 1] = 0x9f; img.data[i + 2] = 0x3f;
      img.data[i + 3] = d < 0.5 ? 80 : 36;
    }
  ctx.putImageData(img, 0, 0);
  t = Texture.from(canvas);
  t.source.scaleMode = 'nearest';
  haloCache.set(r, t);
  return t;
}
