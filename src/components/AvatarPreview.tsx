'use client';
// A still picture of the character in a given look (front view), drawn from the layer sheets.
import { useEffect, useRef } from 'react';
import { SPRITE_BASE } from '@/game/assets/paths';
import { layersOf, type Look } from '@/game/world/cosmetics';

const cache = new Map<string, Promise<HTMLImageElement>>();
function sheet(name: string): Promise<HTMLImageElement> {
  let p = cache.get(name);
  if (!p) {
    p = new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = `${SPRITE_BASE}avatar_${name}.png`;
    });
    cache.set(name, p);
  }
  return p;
}

export default function AvatarPreview({ look, scale = 3, back = false }: { look: Look; scale?: number; back?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let alive = true;
    const layers = layersOf(look);
    Promise.all(layers.map((l) => sheet(l.name))).then((imgs) => {
      const c = ref.current;
      if (!alive || !c) return;
      const g = c.getContext('2d')!;
      g.clearRect(0, 0, 16, 24);
      const row = back ? 3 : 0;
      imgs.forEach((img, k) => {
        const tint = layers[k].tint;
        if (tint === undefined) { g.drawImage(img, 0, row * 24, 16, 24, 0, 0, 16, 24); return; }
        // multiply the grey hair by its colour, keeping its own transparency
        const tmp = document.createElement('canvas');
        tmp.width = 16; tmp.height = 24;
        const t = tmp.getContext('2d')!;
        t.drawImage(img, 0, row * 24, 16, 24, 0, 0, 16, 24);
        t.globalCompositeOperation = 'multiply';
        t.fillStyle = `#${tint.toString(16).padStart(6, '0')}`;
        t.fillRect(0, 0, 16, 24);
        t.globalCompositeOperation = 'destination-in';
        t.drawImage(img, 0, row * 24, 16, 24, 0, 0, 16, 24);
        g.drawImage(tmp, 0, 0);
      });
    }).catch(() => {});
    return () => { alive = false; };
  }, [look, back]);
  return (
    <canvas ref={ref} width={16} height={24} aria-hidden
      style={{ width: 16 * scale, height: 24 * scale, imageRendering: 'pixelated', display: 'block' }} />
  );
}
