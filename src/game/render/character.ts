// The visitor's character: walks tile to tile along a path and picks a facing.
import { Container, Graphics, Matrix, Sprite, type Texture } from 'pixi.js';
import { tileToWorld } from '../iso';
import { DEFAULT_LOOK, layersOf, type Look } from '../world/cosmetics';
import type { Tile } from '../world/types';
import type { SeatSpot } from '../world/seatMath';
import { ellipseTexture } from './pixels';

/** Sprite rows in the character sheet. */
const ROW = { downLeft: 0, downRight: 1, upLeft: 2, upRight: 3 } as const;
const SPEED = 2.4; // tiles per second

export class Character {
  readonly node = new Container();
  private body = new Container();
  private layers: { sprite: Sprite; frames: Texture[][] }[] = [];
  private shadow: Sprite;
  private avatar: Record<string, Texture[][]>;
  private fallback: Texture[][];
  private anchor: [number, number];
  /** Continuous tile-space position of the feet (tile centre = i + 0.5). */
  pos = { i: 0, j: 0 };
  tile: Tile = [0, 0];
  private path: Tile[] = [];
  private row: number = ROW.downLeft;
  private animTime = 0;
  onArrive: (() => void) | null = null;
  /** Sitting or lying on furniture (null while standing). */
  private seat: SeatSpot | null = null;
  private crop = new Graphics();
  private blanket = new Graphics();

  constructor(fallback: Texture[][], anchor: [number, number], avatar: Record<string, Texture[][]> = {}, look: Look = DEFAULT_LOOK) {
    this.fallback = fallback;
    this.avatar = avatar;
    this.anchor = anchor;
    this.shadow = new Sprite(ellipseTexture(4, 1));
    this.shadow.tint = 0x8ea2d2;
    this.shadow.alpha = 0.7;
    this.node.addChild(this.shadow, this.body);
    // tucked in: a quilt over everything below the shoulders (only while lying)
    this.blanket.rect(0, 12, 16, 12).fill(0xb8403a).rect(0, 12, 16, 1.5).fill(0xf3e6cf).rect(0, 17, 16, 1).fill(0x8e2c2c);
    this.setLook(look);
  }

  /** Dress the character: one sprite per layer, hair tinted with its colour. */
  setLook(look: Look): void {
    this.body.removeChildren().forEach((c) => { if (c !== this.blanket && c !== this.crop) c.destroy(); });
    const wanted = layersOf(look).filter((l) => this.avatar[l.name]);
    this.layers = wanted.length
      ? wanted.map((l) => {
          const sprite = new Sprite(this.avatar[l.name][0][0]);
          if (l.tint !== undefined) sprite.tint = l.tint;
          return { sprite, frames: this.avatar[l.name] };
        })
      : [{ sprite: new Sprite(this.fallback[0][0]), frames: this.fallback }];
    for (const l of this.layers) this.body.addChild(l.sprite);
    this.body.addChild(this.blanket, this.crop);
    this.applySeat();
    this.showFrame();
  }

  get posed(): SeatSpot | null {
    return this.seat;
  }

  /** Sit or lie down on furniture; `stand` (or any walk) gets up again. */
  sitOn(spot: SeatSpot): void {
    this.path = [];
    this.onArrive = null;
    this.seat = spot;
    this.row = ROW[spot.facing];
    this.applySeat();
    this.sync();
  }

  stand(): void {
    if (!this.seat) return;
    this.seat = null;
    this.applySeat();
    this.sync();
  }

  private applySeat(): void {
    const s = this.seat;
    this.shadow.visible = !s;
    this.blanket.visible = s?.pose === 'lie';
    // hide the legs (or more, in a bath) inside the seat
    this.crop.clear();
    if (s && s.pose === 'sit') {
      this.crop.rect(0, 0, 16, 24 - s.sink).fill(0xffffff);
      this.body.mask = this.crop;
      this.crop.visible = true;
    } else {
      this.body.mask = null;
      this.crop.visible = false;
    }
    if (!s || s.pose !== 'lie') this.resetTransform();
  }

  private resetTransform(): void {
    this.body.rotation = 0;
    this.body.skew.set(0, 0);
    this.body.scale.set(1, 1);
    this.body.pivot.set(0, 0);
  }

  place(t: Tile): void {
    this.seat = null;
    this.applySeat();
    this.tile = [t[0], t[1]];
    this.pos = { i: t[0] + 0.5, j: t[1] + 0.5 };
    this.path = [];
    this.sync();
  }

  get walking(): boolean {
    return this.path.length > 0;
  }

  /** The tile the character is on or about to step onto. */
  get headingTile(): Tile {
    return this.path[0] ?? this.tile;
  }

  walk(path: Tile[], onArrive: (() => void) | null = null): void {
    this.stand();
    const head = this.path[0];
    // `path` was planned from the tile we are heading to, so keep that step first
    this.path = head ? [head, ...path] : path;
    this.onArrive = onArrive;
    if (!this.path.length) onArrive?.();
  }

  face(target: Tile): void {
    const di = target[0] + 0.5 - this.pos.i;
    const dj = target[1] + 0.5 - this.pos.j;
    this.row = Math.abs(di) > Math.abs(dj) ? (di > 0 ? ROW.downRight : ROW.upLeft) : dj > 0 ? ROW.downLeft : ROW.upRight;
  }

  update(dt: number, animate: boolean): void {
    this.animTime += dt;
    if (this.path.length) {
      const [ti, tj] = this.path[0];
      const gi = ti + 0.5, gj = tj + 0.5;
      const di = gi - this.pos.i, dj = gj - this.pos.j;
      const dist = Math.hypot(di, dj);
      this.row = Math.abs(di) > Math.abs(dj) ? (di > 0 ? ROW.downRight : ROW.upLeft) : dj > 0 ? ROW.downLeft : ROW.upRight;
      const step = SPEED * dt;
      if (dist <= step) {
        this.pos = { i: gi, j: gj };
        this.tile = [ti, tj];
        this.path.shift();
        if (!this.path.length) {
          const cb = this.onArrive;
          this.onArrive = null;
          cb?.();
        }
      } else {
        this.pos = { i: this.pos.i + (di / dist) * step, j: this.pos.j + (dj / dist) * step };
      }
    }
    if (this.path.length) this.frame = 2 + (Math.floor(this.animTime * 8) % 4);
    else if (this.seat?.pose === 'lie') this.frame = 0;
    else this.frame = animate ? Math.floor(this.animTime * 1.6) % 2 : 0;
    this.showFrame();
    this.sync();
  }

  private frame = 0;
  private showFrame(): void {
    for (const l of this.layers) l.sprite.texture = l.frames[this.row][this.frame];
  }

  /** Screen point of the seat (sitting) or the middle of the mattress (lying). */
  seatPoint(): { x: number; y: number } | null {
    const s = this.seat;
    if (!s) return null;
    const w = tileToWorld(s.i, s.j);
    return { x: Math.round(w.x), y: Math.round(w.y - s.z) };
  }

  private sync(): void {
    const sp = this.seatPoint();
    if (sp) {
      if (this.seat!.pose === 'sit') {
        // the bottom of the coat (or the water line) rests on the seat
        this.body.pivot.set(8, 24 - this.seat!.sink);
        this.body.position.set(sp.x, sp.y + 1);
      } else {
        // flat on the mattress, face up, seen from the same angle as the room:
        // the sprite's across-axis runs along the bed's width, its head-to-feet axis along its length
        const [hx, hy] = this.seat!.head;
        const scr = (dx: number, dy: number): [number, number] => [dx - dy, (dx + dy) / 2];
        const k = 0.72;
        const [a, b] = scr(-hy * k, hx * k);
        const [c, d] = scr(-hx * k, -hy * k);
        const px = 8, py = 14; // chest
        this.body.pivot.set(0, 0);
        this.body.setFromMatrix(new Matrix(a, b, c, d, sp.x - (a * px + c * py), sp.y - 2 - (b * px + d * py)));
      }
      return;
    }
    const w = tileToWorld(this.pos.i, this.pos.j);
    const x = Math.round(w.x), y = Math.round(w.y);
    this.body.position.set(x - this.anchor[0], y - this.anchor[1]);
    this.shadow.position.set(x - 4, y - 1);
  }
}
