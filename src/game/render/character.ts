// The visitor's character: walks tile to tile along a path and picks a facing.
import { Container, Sprite, type Texture } from 'pixi.js';
import { tileToWorld } from '../iso';
import type { Tile } from '../world/types';
import { ellipseTexture } from './pixels';

/** Sprite rows in the character sheet. */
const ROW = { downLeft: 0, downRight: 1, upLeft: 2, upRight: 3 } as const;
const SPEED = 2.4; // tiles per second

export class Character {
  readonly node = new Container();
  private body: Sprite;
  private shadow: Sprite;
  private frames: Texture[][];
  private anchor: [number, number];
  /** Continuous tile-space position of the feet (tile centre = i + 0.5). */
  pos = { i: 0, j: 0 };
  tile: Tile = [0, 0];
  private path: Tile[] = [];
  private row: number = ROW.downLeft;
  private animTime = 0;
  onArrive: (() => void) | null = null;

  constructor(frames: Texture[][], anchor: [number, number]) {
    this.frames = frames;
    this.anchor = anchor;
    this.shadow = new Sprite(ellipseTexture(4, 1));
    this.shadow.tint = 0x8ea2d2;
    this.shadow.alpha = 0.7;
    this.body = new Sprite(frames[0][0]);
    this.node.addChild(this.shadow, this.body);
  }

  place(t: Tile): void {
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
    const frames = this.frames[this.row];
    let f: number;
    if (this.path.length) f = 2 + (Math.floor(this.animTime * 8) % 4);
    else f = animate ? Math.floor(this.animTime * 1.6) % 2 : 0;
    this.body.texture = frames[f];
    this.sync();
  }

  private sync(): void {
    const w = tileToWorld(this.pos.i, this.pos.j);
    const x = Math.round(w.x), y = Math.round(w.y);
    this.body.position.set(x - this.anchor[0], y - this.anchor[1]);
    this.shadow.position.set(x - 4, y - 1);
  }
}
