// Screen-space backdrop: dithered sky, stars, moon, mountains, mist and a sea of clouds.
// Shapes are white masks tinted per time of day, so only the sky needs redrawing.
import { Container, Sprite, Texture } from 'pixi.js';
import type { EnvParams, RGB } from '../env/environment';
import { toHexNumber } from '../env/environment';
import { bayer, pixelCanvas, rng, toTexture, type PixelCanvas } from './pixels';

interface Star { s: Sprite; phase: number; speed: number; twinkle: boolean }

export class Background {
  readonly container = new Container();
  private sky: PixelCanvas | null = null;
  private skySprite = new Sprite();
  private skyTexture: Texture | null = null;
  private skyKey = '';
  private stars: Star[] = [];
  private starLayer = new Container();
  private moon = new Sprite();
  private far = new Container();
  private layers: Record<'farBody' | 'farCap' | 'nearBody' | 'nearCap' | 'mist' | 'cloudHi' | 'cloudLo', Sprite> = {
    farBody: new Sprite(), farCap: new Sprite(), nearBody: new Sprite(), nearCap: new Sprite(),
    mist: new Sprite(), cloudHi: new Sprite(), cloudLo: new Sprite(),
  };
  private w = 0;
  private h = 0;
  private env: EnvParams | null = null;

  constructor() {
    this.container.addChild(this.skySprite, this.starLayer, this.moon, this.far);
    const l = this.layers;
    this.far.addChild(l.farBody, l.farCap, l.nearBody, l.nearCap, l.mist, l.cloudLo, l.cloudHi);
    this.moon.texture = moonTexture();
  }

  /** Size in art pixels. */
  resize(w: number, h: number): void {
    w = Math.ceil(w); h = Math.ceil(h);
    if (w === this.w && h === this.h) return;
    this.w = w; this.h = h;
    this.sky = pixelCanvas(w, h);
    this.skyTexture?.destroy(true);
    this.skyTexture = null;
    this.skyKey = '';

    const horizon = Math.round(h * 0.5);
    this.buildRidges(w, horizon);
    this.buildMistAndClouds(w, h, horizon);
    this.buildStars(w, Math.round(h * 0.46));
    this.moon.position.set(Math.round(w * 0.78), Math.round(h * 0.07));
    if (this.env) this.setEnv(this.env);
  }

  private buildRidges(w: number, horizon: number): void {
    const ridge = (base: number, amp: number, seed: number): [Texture, Texture, number] => {
      const r = rng(seed);
      const peaks = Array.from({ length: Math.ceil(w / 56) + 2 }, (_, k) => ({ x: k * 56 + r() * 40 - 30, h: amp * (0.5 + r() * 0.5) }));
      const top = amp + 4;
      const body = pixelCanvas(w, top + 40);
      const cap = pixelCanvas(w, top + 40);
      for (let x = 0; x < w; x++) {
        let hgt = 0;
        for (const p of peaks) hgt = Math.max(hgt, p.h - Math.abs(x - p.x) * 0.55);
        hgt += Math.sin(x * 0.3 + seed) * 1.2;
        const yTop = Math.round(top - Math.max(0, hgt));
        for (let y = yTop; y < top + 40; y++) {
          const snow = y < yTop + Math.max(2, hgt * 0.35) - (x % 3 === 0 ? 1 : 0);
          (snow ? cap : body).set(x, y, 255, 255, 255);
        }
      }
      return [toTexture(body), toTexture(cap), base - top];
    };
    const [fb, fc, fy] = ridge(horizon - 14, 60, 3);
    const [nb, nc, ny] = ridge(horizon + 4, 44, 11);
    const l = this.layers;
    l.farBody.texture = fb; l.farCap.texture = fc; l.farBody.y = l.farCap.y = fy;
    l.nearBody.texture = nb; l.nearCap.texture = nc; l.nearBody.y = l.nearCap.y = ny;
  }

  private buildMistAndClouds(w: number, h: number, horizon: number): void {
    const top = horizon - 4;
    const mist = pixelCanvas(w, h - top + 40);
    for (let y = 0; y < mist.canvas.height; y++)
      for (let x = 0; x < w; x++) if (Math.min(1, y / 36) > bayer(x, y)) mist.set(x, y, 255, 255, 255);
    this.layers.mist.texture = toTexture(mist);
    this.layers.mist.y = top;

    const ch = h - horizon;
    const hi = pixelCanvas(w, ch + 40), lo = pixelCanvas(w, ch + 40);
    const r = rng(21);
    const n = Math.round((w * ch) / 2600);
    for (let k = 0; k < n; k++) {
      const cx = r() * (w + 40) - 20, cy = ch * 0.35 + r() * ch * 0.7, rad = 10 + r() * 16;
      for (let y = -Math.ceil(rad); y <= 0; y++)
        for (let x = -Math.ceil(rad * 1.8); x <= rad * 1.8; x++) {
          if ((x / 1.8) ** 2 + y * y > rad * rad) continue;
          const px = Math.round(cx + x), py = Math.round(cy + y);
          if (y > -rad * 0.35) { lo.set(px, py, 255, 255, 255); hi.set(px, py, 0, 0, 0, 0); }
          else { hi.set(px, py, 255, 255, 255); lo.set(px, py, 0, 0, 0, 0); }
        }
    }
    this.layers.cloudHi.texture = toTexture(hi);
    this.layers.cloudLo.texture = toTexture(lo);
    this.layers.cloudHi.y = this.layers.cloudLo.y = horizon;
  }

  private buildStars(w: number, h: number): void {
    this.starLayer.removeChildren().forEach((c) => c.destroy());
    this.stars = [];
    const dot = pixelCanvas(1, 1); dot.set(0, 0, 255, 255, 255);
    const plus = pixelCanvas(3, 3);
    for (const [x, y, a] of [[1, 1, 255], [0, 1, 120], [2, 1, 120], [1, 0, 120], [1, 2, 120]]) plus.set(x, y, 255, 255, 255, a);
    const dotT = toTexture(dot), plusT = toTexture(plus);
    const r = rng(7);
    const count = Math.round((w * h) / 520);
    for (let k = 0; k < count; k++) {
      const big = r() < 0.12;
      const s = new Sprite(big ? plusT : dotT);
      s.position.set(Math.floor(r() * w) - (big ? 1 : 0), Math.floor(r() * h) - (big ? 1 : 0));
      s.tint = r() < 0.3 ? 0xfff3b0 : 0xe6ecff;
      this.starLayer.addChild(s);
      this.stars.push({ s, phase: r() * Math.PI * 2, speed: 0.6 + r() * 1.6, twinkle: r() < 0.35 });
    }
  }

  setEnv(env: EnvParams): void {
    this.env = env;
    const l = this.layers;
    l.farBody.tint = toHexNumber(env.mountainFar[0]);
    l.farCap.tint = toHexNumber(env.mountainFar[1]);
    l.nearBody.tint = toHexNumber(env.mountainNear[0]);
    l.nearCap.tint = toHexNumber(env.mountainNear[1]);
    l.mist.tint = toHexNumber(env.mist);
    l.cloudHi.tint = toHexNumber(env.cloud[0]);
    l.cloudLo.tint = toHexNumber(env.cloud[1]);
    this.starLayer.alpha = env.stars;
    this.starLayer.visible = env.stars > 0.01;
    this.moon.alpha = Math.max(0, Math.min(1, (env.stars - 0.2) / 0.6));
    this.moon.visible = this.moon.alpha > 0;
    this.drawSky(env.sky);
  }

  private drawSky(colors: RGB[]): void {
    const key = colors.map((c) => c.map((v) => Math.round(v / 3)).join(',')).join('|');
    if (key === this.skyKey || !this.sky) return;
    this.skyKey = key;
    const sky = this.sky;
    const horizon = this.h * 0.45;
    for (let y = 0; y < this.h; y++) {
      const t = Math.min(0.999, y / horizon) * (colors.length - 1);
      const i = Math.floor(t), f = t - i;
      for (let x = 0; x < this.w; x++) {
        const c = f > bayer(x, y) && i + 1 < colors.length ? colors[i + 1] : colors[i];
        sky.set(x, y, c[0], c[1], c[2]);
      }
    }
    sky.commit();
    if (!this.skyTexture) {
      this.skyTexture = Texture.from(sky.canvas);
      this.skyTexture.source.scaleMode = 'nearest';
      this.skySprite.texture = this.skyTexture;
    } else {
      this.skyTexture.source.update();
    }
  }

  /** parallaxY is in device pixels; devicePerArt converts back to this layer's art-pixel units. */
  update(time: number, parallaxY: number, animate: boolean, devicePerArt = 1): void {
    this.far.y = Math.round(parallaxY) / devicePerArt;
    if (!animate || !this.starLayer.visible) return;
    for (const st of this.stars) {
      if (!st.twinkle) continue;
      st.s.alpha = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(time * st.speed + st.phase));
    }
  }
}

function moonTexture(): Texture {
  const r = 10, pad = 4, size = (r + pad) * 2 + 1;
  const pc = pixelCanvas(size, size);
  const c = r + pad;
  for (let y = -c; y <= c; y++)
    for (let x = -c; x <= c; x++) {
      const d = Math.hypot(x, y);
      if (d <= r) {
        const crater = Math.hypot(x + 3, y + 2) < 2.5 || Math.hypot(x - 4, y + 4) < 1.6 || Math.hypot(x - 1, y - 5) < 1.8;
        const col = crater ? [0xd9, 0xdc, 0xc8] : d > r - 1.2 ? [0xe8, 0xe6, 0xcf] : [0xfb, 0xf8, 0xe4];
        pc.set(x + c, y + c, col[0], col[1], col[2]);
      } else if (d <= r + pad && bayer(x + c, y + c) < 0.35 * (1 - (d - r) / pad)) {
        pc.set(x + c, y + c, 0x3c, 0x4a, 0x80);
      }
    }
  return toTexture(pc);
}
