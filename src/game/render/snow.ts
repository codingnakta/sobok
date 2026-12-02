// Falling pixel snow in two depth layers (behind and in front of the village).
import { Particle, ParticleContainer, Rectangle, Texture } from 'pixi.js';
import { pixelCanvas, rng, toTexture } from './pixels';

interface Flake { p: Particle; x: number; y: number; vy: number; vx: number; sway: number; phase: number }

function flakeTextures(): Texture[] {
  // one atlas, three shapes: 1px dot, 2px square, 3px plus
  const pc = pixelCanvas(8, 3);
  pc.set(0, 0, 255, 255, 255);
  for (const [x, y] of [[2, 0], [3, 0], [2, 1], [3, 1]]) pc.set(x, y, 255, 255, 255);
  for (const [x, y] of [[6, 0], [5, 1], [6, 1], [7, 1], [6, 2]]) pc.set(x, y, 255, 255, 255);
  const atlas = toTexture(pc);
  return [
    new Texture({ source: atlas.source, frame: new Rectangle(0, 0, 1, 1) }),
    new Texture({ source: atlas.source, frame: new Rectangle(2, 0, 2, 2) }),
    new Texture({ source: atlas.source, frame: new Rectangle(5, 0, 3, 3) }),
  ];
}

export class Snow {
  readonly back = new ParticleContainer({ dynamicProperties: { position: true } });
  readonly front = new ParticleContainer({ dynamicProperties: { position: true } });
  private flakes: { back: Flake[]; front: Flake[] } = { back: [], front: [] };
  private textures = flakeTextures();
  private w = 0;
  private h = 0;
  private density = 1;
  private rand = rng(1234);

  constructor() {
    this.back.alpha = 0.55;
  }

  /** Size in art pixels; density 0..1 scales the flake count. */
  resize(w: number, h: number, density: number): void {
    this.w = Math.ceil(w);
    this.h = Math.ceil(h);
    this.density = density;
    this.rebuild();
  }

  setDensity(density: number): void {
    if (density === this.density) return;
    this.density = density;
    this.rebuild();
  }

  setColor(hex: number): void {
    this.front.tint = hex;
    this.back.tint = hex;
  }

  private rebuild(): void {
    for (const layer of ['back', 'front'] as const) {
      const c = this[layer];
      c.removeParticles();
      this.flakes[layer] = [];
      const area = this.w * this.h;
      const n = Math.round((area / (layer === 'back' ? 900 : 1600)) * this.density);
      for (let k = 0; k < n; k++) {
        const r = this.rand;
        const tex = layer === 'back' ? this.textures[0] : this.textures[r() < 0.75 ? 1 : 2];
        const p = new Particle({ texture: tex });
        const f: Flake = {
          p,
          x: r() * this.w,
          y: r() * this.h,
          vy: layer === 'back' ? 7 + r() * 6 : 14 + r() * 12,
          vx: layer === 'back' ? 1 + r() * 2 : 2 + r() * 4,
          sway: layer === 'back' ? 1 : 3 + r() * 3,
          phase: r() * Math.PI * 2,
        };
        p.x = Math.round(f.x);
        p.y = Math.round(f.y);
        c.addParticle(p);
        this.flakes[layer].push(f);
      }
    }
  }

  update(dt: number, time: number, speed: number): void {
    for (const layer of ['back', 'front'] as const) {
      for (const f of this.flakes[layer]) {
        f.y += f.vy * dt * speed;
        f.x += f.vx * dt * speed;
        if (f.y > this.h + 3) { f.y = -3; f.x = this.rand() * this.w; }
        if (f.x > this.w + 3) f.x = -3;
        f.p.x = Math.round(f.x + Math.sin(time * 0.9 + f.phase) * f.sway * speed);
        f.p.y = Math.round(f.y);
      }
    }
  }
}
