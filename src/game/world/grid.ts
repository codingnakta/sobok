// Tile occupancy, path finding and connectivity. Pure logic, no rendering.
import type { PlacedObject, Tile } from './types';

export class Grid {
  readonly w: number;
  readonly d: number;
  private cells: (string | null)[];

  constructor(w: number, d: number) {
    this.w = w;
    this.d = d;
    this.cells = new Array(w * d).fill(null);
  }

  static from(size: Tile, objects: PlacedObject[], footprint: (item: string, rot?: number) => Tile): Grid {
    const g = new Grid(size[0], size[1]);
    for (const o of objects) g.fill(o.at, footprint(o.item, o.rot ?? 0), o.id);
    return g;
  }

  inside(i: number, j: number): boolean {
    return i >= 0 && j >= 0 && i < this.w && j < this.d;
  }

  at(i: number, j: number): string | null {
    return this.inside(i, j) ? this.cells[j * this.w + i] : null;
  }

  free(i: number, j: number): boolean {
    return this.inside(i, j) && this.cells[j * this.w + i] === null;
  }

  fill(at: Tile, fp: Tile, id: string | null): void {
    for (let dj = 0; dj < fp[1]; dj++)
      for (let di = 0; di < fp[0]; di++) {
        const i = at[0] + di, j = at[1] + dj;
        if (this.inside(i, j)) this.cells[j * this.w + i] = id;
      }
  }

  fits(at: Tile, fp: Tile): boolean {
    for (let dj = 0; dj < fp[1]; dj++)
      for (let di = 0; di < fp[0]; di++) if (!this.free(at[0] + di, at[1] + dj)) return false;
    return true;
  }

  clone(): Grid {
    const g = new Grid(this.w, this.d);
    g.cells = [...this.cells];
    return g;
  }

  freeTiles(): Tile[] {
    const out: Tile[] = [];
    for (let j = 0; j < this.d; j++) for (let i = 0; i < this.w; i++) if (this.free(i, j)) out.push([i, j]);
    return out;
  }

  /** All free tiles form one connected area (4-neighbour). */
  connected(): boolean {
    const free = this.freeTiles();
    if (free.length === 0) return true;
    return this.reachable(free[0]).size === free.length;
  }

  reachable(from: Tile): Set<number> {
    const seen = new Set<number>([from[1] * this.w + from[0]]);
    const queue: Tile[] = [from];
    while (queue.length) {
      const [i, j] = queue.shift()!;
      for (const [ni, nj] of neighbours(i, j)) {
        const k = nj * this.w + ni;
        if (!seen.has(k) && this.free(ni, nj)) {
          seen.add(k);
          queue.push([ni, nj]);
        }
      }
    }
    return seen;
  }

  /** Shortest 4-neighbour path (excluding `from`), or null. */
  path(from: Tile, to: Tile): Tile[] | null {
    if (!this.free(to[0], to[1])) return null;
    const prev = new Map<number, number>();
    const start = from[1] * this.w + from[0];
    const goal = to[1] * this.w + to[0];
    prev.set(start, -1);
    const queue = [start];
    while (queue.length) {
      const k = queue.shift()!;
      if (k === goal) break;
      const i = k % this.w, j = Math.floor(k / this.w);
      for (const [ni, nj] of neighbours(i, j)) {
        const nk = nj * this.w + ni;
        if (!prev.has(nk) && this.free(ni, nj)) {
          prev.set(nk, k);
          queue.push(nk);
        }
      }
    }
    if (!prev.has(goal)) return null;
    const out: Tile[] = [];
    for (let k = goal; k !== start; k = prev.get(k)!) out.unshift([k % this.w, Math.floor(k / this.w)]);
    return out;
  }

  /** Free tiles touching the footprint, nearest to `near` first. */
  around(at: Tile, fp: Tile, near: Tile): Tile[] {
    const out: Tile[] = [];
    for (let j = at[1] - 1; j <= at[1] + fp[1]; j++)
      for (let i = at[0] - 1; i <= at[0] + fp[0]; i++) {
        const insideFp = i >= at[0] && i < at[0] + fp[0] && j >= at[1] && j < at[1] + fp[1];
        const corner = (i < at[0] || i >= at[0] + fp[0]) && (j < at[1] || j >= at[1] + fp[1]);
        if (!insideFp && !corner && this.free(i, j)) out.push([i, j]);
      }
    return out.sort((a, b) => Math.hypot(a[0] - near[0], a[1] - near[1]) - Math.hypot(b[0] - near[0], b[1] - near[1]));
  }
}

function neighbours(i: number, j: number): Tile[] {
  return [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]];
}
