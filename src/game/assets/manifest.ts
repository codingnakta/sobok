// Loads sprites described by public/assets/sprites/manifest.json.
// Replacing a PNG (same name, same anchor) changes the art without code changes.
import { Rectangle, Texture } from 'pixi.js';
import type { Tile } from '../world/types';
import { SPRITE_BASE as BASE } from './paths';

export interface LayerRef {
  file: string;
  anchor: [number, number];
  size: [number, number];
}

export interface ObjectSprite {
  footprint: Tile;
  base: LayerRef;
  light?: LayerRef;
  shadow?: LayerRef;
  /** Window glass; tinted with the current sky colour. */
  sky?: LayerRef;
  topMask?: LayerRef;
  ornamentSlots?: [number, number][];
  starAt?: [number, number];
  emitters?: { type: 'smoke'; at: [number, number] }[];
  flicker?: boolean;
}

export interface SpriteManifest {
  version: number;
  objects: Record<string, ObjectSprite>;
  character: { file: string; frame: [number, number]; anchor: [number, number]; frames: string[]; rows: string[]; layers?: Record<string, string> };
  ornaments: Record<string, LayerRef>;
  star: LayerRef;
}

export interface LoadedTexture {
  texture: Texture;
  /** Alpha channel, for pixel-accurate tapping. */
  alpha: Uint8Array;
  w: number;
  h: number;
}

export interface Assets {
  manifest: SpriteManifest;
  get(file: string): LoadedTexture;
  /** character[row][frame] (the default look in one sheet) */
  character: Texture[][];
  /** Character layers by name (body, hair_*, top_*, hat_*): [row][frame] */
  avatar: Record<string, Texture[][]>;
}



async function loadImage(file: string): Promise<LoadedTexture> {
  const res = await fetch(BASE + file);
  if (!res.ok) throw new Error(`failed to load ${file}`);
  const bitmap = await createImageBitmap(await res.blob());
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bitmap, 0, 0);
  const data = ctx.getImageData(0, 0, bitmap.width, bitmap.height).data;
  const alpha = new Uint8Array(bitmap.width * bitmap.height);
  for (let k = 0; k < alpha.length; k++) alpha[k] = data[k * 4 + 3];
  const texture = Texture.from(canvas);
  texture.source.scaleMode = 'nearest';
  return { texture, alpha, w: bitmap.width, h: bitmap.height };
}

export async function loadAssets(): Promise<Assets> {
  const res = await fetch(BASE + 'manifest.json');
  const manifest = (await res.json()) as SpriteManifest;
  const files = new Set<string>();
  for (const o of Object.values(manifest.objects)) {
    for (const l of [o.base, o.light, o.shadow, o.sky, o.topMask]) if (l) files.add(l.file);
  }
  for (const o of Object.values(manifest.ornaments)) files.add(o.file);
  files.add(manifest.star.file);
  files.add(manifest.character.file);
  for (const f of Object.values(manifest.character.layers ?? {})) files.add(f);

  const loaded = new Map<string, LoadedTexture>();
  await Promise.all([...files].map(async (f) => loaded.set(f, await loadImage(f))));

  const [fw, fh] = manifest.character.frame;
  const cut = (file: string) => {
    const sheet = loaded.get(file)!;
    return manifest.character.rows.map((_, r) =>
      manifest.character.frames.map((_, f) => new Texture({ source: sheet.texture.source, frame: new Rectangle(f * fw, r * fh, fw, fh) })),
    );
  };
  const character = cut(manifest.character.file);
  const avatar = Object.fromEntries(Object.entries(manifest.character.layers ?? {}).map(([name, file]) => [name, cut(file)]));

  return {
    manifest,
    character,
    avatar,
    get(file) {
      const t = loaded.get(file);
      if (!t) throw new Error(`asset not loaded: ${file}`);
      return t;
    },
  };
}

export function footprintsFrom(m: SpriteManifest): Record<string, Tile> {
  return Object.fromEntries(Object.entries(m.objects).map(([k, v]) => [k, v.footprint]));
}
