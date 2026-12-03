// Character looks: hair style and colour, outfit, hat. Catalog from config/cosmetics.json.
import config from '@/config/cosmetics.json';

export type Slot = 'hair' | 'top' | 'hat' | 'face';

export interface Look {
  hair: string;
  hairColor: string;
  top: string;
  hat: string;
  /** Glasses or a red nose; 'none' for nothing. */
  face: string;
}

export interface CosmeticDef {
  key: string;
  slot: Slot;
  name: string;
  price: number;
  /** Hats that cover the top of the head (a bun would poke through). */
  coversTop?: boolean;
}

export const COSMETICS = config.items as CosmeticDef[];
export const HAIR_COLORS = config.hairColors;
export const DEFAULT_LOOK: Look = { ...config.default };

const byKey = new Map(COSMETICS.map((c) => [`${c.slot}:${c.key}`, c]));
export const cosmetic = (slot: Slot, key: string): CosmeticDef | undefined => byKey.get(`${slot}:${key}`);

/** Free things are always owned. */
export const isOwned = (slot: Slot, key: string, owned: string[]): boolean =>
  (cosmetic(slot, key)?.price ?? 1) === 0 || owned.includes(`${slot}:${key}`);

export function hairColorOf(look: Look): number {
  const c = HAIR_COLORS.find((h) => h.key === look.hairColor) ?? HAIR_COLORS[0];
  return parseInt(c.color.slice(1), 16);
}

/** Fill gaps and drop unknown keys so an old or broken look still draws. */
export function normalizeLook(l: Partial<Look> | null | undefined): Look {
  const pick = (slot: Slot, v: string | undefined) => (v && cosmetic(slot, v) ? v : DEFAULT_LOOK[slot]);
  return {
    hair: pick('hair', l?.hair),
    top: pick('top', l?.top),
    hat: pick('hat', l?.hat),
    face: pick('face', l?.face),
    hairColor: HAIR_COLORS.some((h) => h.key === l?.hairColor) ? l!.hairColor! : DEFAULT_LOOK.hairColor,
  };
}

/** Sprite layers, bottom to top. */
export function layersOf(look: Look): { name: string; tint?: number }[] {
  const hat = cosmetic('hat', look.hat);
  const hair = look.hair === 'bun' && hat?.coversTop ? 'short' : look.hair;
  return [
    { name: 'body' },
    { name: `top_${look.top}` },
    { name: `hair_${hair}`, tint: hairColorOf(look) },
    { name: `face_${look.face}` },
    { name: `hat_${look.hat}` },
  ];
}
