// Hand-placed pixel sprites (character, ornaments, star).
// Each grid row is a string; every character maps to a colour key.
import { Img, type RGB } from '../pixel/image.ts';
import { rgb } from '../pixel/palette.ts';

export type Legend = Record<string, string>;

export function fromGrid(rows: string[], legend: Legend): Img {
  const h = rows.length;
  const w = Math.max(...rows.map((r) => r.length));
  const img = new Img(w, h);
  rows.forEach((row, y) => {
    [...row].forEach((ch, x) => {
      const hex = legend[ch];
      if (hex) img.set(x, y, rgb(hex) as RGB);
    });
  });
  return img;
}

// ------------------------------------------------------------- character
// 16 x 23, facing the viewer (down-left). Mirrored for down-right.

export const CHARACTER_LEGEND: Legend = {
  o: '#2a1e2e', // outline / eyes
  W: '#f6f9ff', // pompom & hat brim
  w: '#a3b5dc',
  H: '#dd5149', // hat
  h: '#b22b35',
  S: '#f4c09c', // skin
  s: '#d68f6c',
  B: '#f08a72', // blush
  R: '#6b3631', // hair (back view)
  r: '#472228',
  F: '#f0c84c', // scarf & mittens
  f: '#c8902a',
  C: '#4b78b8', // coat
  c: '#334f86',
  K: '#4a3040', // boots
};

const HEAD_FRONT = [
  '.......oo.......',
  '......oWWo......',
  '.....ooWwoo.....',
  '....oHHHHHHo....',
  '...oHHhHHhHHo...',
  '..oHHHHHHHHHHo..',
  '..oHhHHhHHhHHo..',
  '.oWWWWWWWWWWWWo.',
  '.owWWWWWWWWWWwo.',
  '..oSSSSSSSSSSo..',
  '..oSoSSSoSSSSo..',
  '..oSBSsSBSSSso..',
  '...oSSSSSSSso...',
];

const HEAD_BACK = [
  '.......oo.......',
  '......oWWo......',
  '.....ooWwoo.....',
  '....oHHHHHHo....',
  '...oHHhHHhHHo...',
  '..oHHHHHHHHHHo..',
  '..oHhHHhHHhHHo..',
  '.oWWWWWWWWWWWWo.',
  '.owWWWWWWWWWWwo.',
  '..oRRRRRRRRRRo..',
  '..oRRrRRRrRRro..',
  '..oRRRRRRRRRro..',
  '...oSSSSSSSso...',
];

const BODY_FRONT = [
  '..oFFFFFFFFFFo..',
  '.oCFFFFFFFFFfCo.',
  '.oCCCCCCCFfCcco.',
  '.oCCCCCCCFfCcco.',
  '.oCCCCCCCCCCcco.',
  '.oFCCCCCCCCCcFo.',
  '..oooooooooooo..',
];

const BODY_BACK = [
  '..oFFFFFFFFFFo..',
  '.oCFFFFFFFFFfCo.',
  '.oCCFfCCCCCCcco.',
  '.oCCFfCCCCCCcco.',
  '.oCCCCCCCCCCcco.',
  '.oFCCCCCCCCCcFo.',
  '..oooooooooooo..',
];

/** Legs: [leftLift, rightLift] in pixels. */
function legs(img: Img, top: number, liftL: number, liftR: number): void {
  const draw = (x0: number, lift: number) => {
    const y = top - lift;
    for (let dy = -1; dy < 2; dy++) {
      img.set(x0, y + dy, rgb('#2a1e2e'));
      img.set(x0 + 1, y + dy, rgb('#4a3040'));
      img.set(x0 + 2, y + dy, rgb('#4a3040'));
      img.set(x0 + 3, y + dy, rgb('#2a1e2e'));
    }
    img.set(x0 + 1, y + 2, rgb('#2a1e2e'));
    img.set(x0 + 2, y + 2, rgb('#2a1e2e'));
  };
  draw(3, liftL);
  draw(9, liftR);
}

/**
 * Frames: idle_0, idle_1, walk_0..walk_3. Each frame is 16x24, feet at the bottom.
 * Walk cycle: left foot lifted, pass (body up), right foot lifted, pass.
 */
export function characterFrames(view: 'front' | 'back'): Img[] {
  const head = view === 'front' ? HEAD_FRONT : HEAD_BACK;
  const body = view === 'front' ? BODY_FRONT : BODY_BACK;
  const upper = fromGrid([...head, ...body], CHARACTER_LEGEND);
  const make = (bob: number, liftL: number, liftR: number): Img => {
    const f = new Img(16, 24);
    legs(f, 21, liftL, liftR);
    for (let y = 0; y < upper.h; y++) {
      for (let x = 0; x < upper.w; x++) {
        const i = (y * upper.w + x) * 4;
        if (upper.data[i + 3] === 0) continue;
        f.set(x, y + 1 - bob, [upper.data[i], upper.data[i + 1], upper.data[i + 2]]);
      }
    }
    return f;
  };
  return [make(0, 0, 0), make(1, 0, 0), make(0, 1, 0), make(1, 0, 0), make(0, 0, 1), make(1, 0, 0)];
}

export const CHARACTER_FRAME_NAMES = ['idle_0', 'idle_1', 'walk_0', 'walk_1', 'walk_2', 'walk_3'];

// ------------------------------------------------------------- ornaments

export const ORNAMENT_COLORS = {
  red: ['#b22b35', '#ffd0c0', '#76192c'],
  gold: ['#f0c84c', '#fff6c8', '#8a5a1c'],
  blue: ['#5a8fd8', '#e0ecff', '#334f86'],
  silver: ['#d6e2f3', '#ffffff', '#6e80b5'],
  green: ['#4c9654', '#c8f0b0', '#1c4a3a'],
  brown: ['#c2743f', '#f4d0a0', '#683326'],
} as const;

export function ornament(color: keyof typeof ORNAMENT_COLORS): Img {
  const [m, hi, lo] = ORNAMENT_COLORS[color];
  return fromGrid(['.a.', 'bac', '.c.'], { a: hi, b: m, c: lo });
}

export function star(): Img {
  return fromGrid(
    [
      '...o...',
      '..oYo..',
      'ooyYyoo',
      'oyYYYyo',
      '.oyYyo.',
      '.oyoyo.',
      '.oo.oo.',
    ],
    { o: '#8a5a1c', y: '#f0c84c', Y: '#fff0a0' },
  );
}
