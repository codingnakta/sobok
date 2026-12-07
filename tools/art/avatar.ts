// The character in layers so it can be dressed up: body (face, boots), top (outfit),
// hair (drawn in grey, tinted with the chosen colour in the game) and hat.
// Each layer is a 20-row "upper" grid (head rows 0-12, body rows 13-19) for the front and the back view.
import { Img } from '../pixel/image.ts';
import { rgb } from '../pixel/palette.ts';
import { fromGrid, type Legend } from './pixelmaps.ts';

type Grid = string[];
interface LayerArt { front: Grid; back: Grid; legend: Legend; legs?: boolean }

const OUT = '#2a1e2e';
const EMPTY = (n: number): Grid => Array.from({ length: n }, () => '................');

/** Put rows into a 20-row grid starting at `top`; '.' keeps what is below. */
function at(top: number, rows: Grid, base: Grid = EMPTY(20)): Grid {
  const g = [...base];
  rows.forEach((r, k) => {
    if (r.length !== 16) throw new Error(`row must be 16 wide: "${r}" (${r.length})`);
    const old = g[top + k];
    g[top + k] = [...r].map((ch, x) => (ch === '.' ? old[x] : ch)).join('');
  });
  return g;
}

// ----------------------------------------------------------------- body

const SKIN: Legend = { o: OUT, S: '#f4c09c', s: '#d68f6c', B: '#f08a72' };

const BODY: LayerArt = {
  legend: SKIN,
  legs: true,
  front: at(4, [
    '.....oooooo.....',
    '....oSSSSSSo....',
    '...oSSSSSSSSo...',
    '..oSSSSSSSSSSo..',
    '..oSSSSSSSSSSo..',
    '..oSSSSSSSSSSo..',
    '..oSoSSSoSSSSo..',
    '..oSBSsSBSSSso..',
    '...oSSSSSSSso...',
  ]),
  back: at(4, [
    '.....oooooo.....',
    '....oSSSSSSo....',
    '...oSSSSSSSSo...',
    '..oSSSSSSSSSSo..',
    '..oSSSSSSSSSSo..',
    '..oSSSSSSSSSSo..',
    '..oSSSSSSSSSSo..',
    '..oSSSSSSSSSso..',
    '...oSSSSSSSso...',
  ]),
};

// ----------------------------------------------------------------- hair (grey; tinted at runtime)

const GREY: Legend = { o: '#3a3440', H: '#ffffff', h: '#cdcdcd' };

const SHORT_FRONT = at(4, [
  '.....oooooo.....',
  '....oHHHHHHo....',
  '...oHHHHHhHHo...',
  '..oHHhHHHHHHHo..',
  '..oHHHHHHhHHHo..',
  '..ohHHHhHHHHho..',
  '...H........H...',
  '...h........h...',
]);
const SHORT_BACK = at(4, [
  '.....oooooo.....',
  '....oHHHHHHo....',
  '...oHHHHhHHHo...',
  '..oHHhHHHHHhHo..',
  '..oHHHHHHHHHHo..',
  '..oHHHhHHHHHHo..',
  '..oHHHHHHhHHHo..',
  '..ohHHHHHHHHho..',
]);
const TAILS = [
  'oHo..........oHo',
  'oHo..........oHo',
  'ohho........ohho',
  '.oo..........oo.',
];
const BUN = [
  '......oooo......',
  '.....oHHHHo.....',
  '.....oHhHHo.....',
];

const HAIR: Record<string, LayerArt> = {
  short: { legend: GREY, front: SHORT_FRONT, back: SHORT_BACK },
  bob: {
    legend: GREY,
    front: at(10, ['.oHH........HHo.', '.oHH........HHo.', '.ohH........Hho.', '..oo........oo..'], SHORT_FRONT),
    back: at(12, ['..oHHHHHHHHHHo..', '..ohHHHHHHHHho..', '...oooooooooo...'], SHORT_BACK),
  },
  bun: { legend: GREY, front: at(1, BUN, SHORT_FRONT), back: at(1, BUN, SHORT_BACK) },
  pigtails: { legend: GREY, front: at(10, TAILS, SHORT_FRONT), back: at(10, TAILS, SHORT_BACK) },
  long: {
    legend: GREY,
    front: at(10, [
      '..oH........Ho..',
      '..oH........Ho..',
      '..oHo......oHo..',
      '..oHo......oHo..',
      '..oHo......oHo..',
      '..oho......oho..',
      '...o........o...',
    ], SHORT_FRONT),
    back: at(12, [
      '..oHHHHHHHHHHo..',
      '..oHHhHHHHhHHo..',
      '..oHHHHHHHHHHo..',
      '..oHHHHhHHHHHo..',
      '...oHHHHHHHHo...',
      '....oooooooo....',
    ], SHORT_BACK),
  },
};

// ----------------------------------------------------------------- tops

const COAT = [
  '..oFFFFFFFFFFo..',
  '.oCFFFFFFFFFfCo.',
  '.oCCCCCCCFfCcco.',
  '.oCCCCCCCFfCcco.',
  '.oCCCCCCCCCCcco.',
  '.oFCCCCCCCCCcFo.',
  '..oooooooooooo..',
];
const COAT_BACK = [
  '..oFFFFFFFFFFo..',
  '.oCFFFFFFFFFfCo.',
  '.oCCFfCCCCCCcco.',
  '.oCCFfCCCCCCcco.',
  '.oCCCCCCCCCCcco.',
  '.oFCCCCCCCCCcFo.',
  '..oooooooooooo..',
];
const top = (front: Grid, back: Grid, legend: Legend): LayerArt => ({ legend: { o: OUT, ...legend }, front: at(13, front), back: at(13, back) });

const TOPS: Record<string, LayerArt> = {
  coat_blue: top(COAT, COAT_BACK, { C: '#4b78b8', c: '#334f86', F: '#f0c84c', f: '#c8902a' }),
  coat_red: top(COAT, COAT_BACK, { C: '#dd5149', c: '#a32b37', F: '#f6f9ff', f: '#a3b5dc' }),
  sweater_green: top(
    [
      '..oWWWWWWWWWWo..',
      '.oCCCCCCCCCCcCo.',
      '.oCWCWCWCWCWcco.',
      '.oCCCCCCCCCCcco.',
      '.oCCRCCRCCRCcco.',
      '.oRCCCCCCCCCcRo.',
      '..oooooooooooo..',
    ],
    [
      '..oWWWWWWWWWWo..',
      '.oCCCCCCCCCCcCo.',
      '.oCWCWCWCWCWcco.',
      '.oCCCCCCCCCCcco.',
      '.oCCCCCCCCCCcco.',
      '.oRCCCCCCCCCcRo.',
      '..oooooooooooo..',
    ],
    { C: '#4c9654', c: '#2c7048', W: '#f6f9ff', R: '#dd5149' },
  ),
  puffer_white: top(
    [
      '..oRRRRRRRRRRo..',
      '.oCRRRRRRRRRrCo.',
      '.occcccccRrccco.',
      '.oCCCCCCCRrCCco.',
      '.occcccccccccco.',
      '.oRCCCCCCCCCcRo.',
      '..oooooooooooo..',
    ],
    [
      '..oRRRRRRRRRRo..',
      '.oCRRRRRRRRRrCo.',
      '.occRrcccccccco.',
      '.oCCRrCCCCCCCco.',
      '.occcccccccccco.',
      '.oRCCCCCCCCCcRo.',
      '..oooooooooooo..',
    ],
    { C: '#eef1f8', c: '#b9bfd0', R: '#dd5149', r: '#a32b37' },
  ),
  santa_suit: top(
    [
      '..oWWWWWWWWWWo..',
      '.oCCCCCWWCCCCco.',
      '.oCCCCCWWCCCCco.',
      '.oKKKKKYYKKKKKo.',
      '.oCCCCCWWCCCCco.',
      '.oWWWWWWWWWWWWo.',
      '..oooooooooooo..',
    ],
    [
      '..oWWWWWWWWWWo..',
      '.oCCCCCCCCCCCco.',
      '.oCCCCCCCCCCCco.',
      '.oKKKKKKKKKKKKo.',
      '.oCCCCCCCCCCCco.',
      '.oWWWWWWWWWWWWo.',
      '..oooooooooooo..',
    ],
    { C: '#dd5149', c: '#a32b37', W: '#f6f9ff', K: '#2a1e2e', Y: '#f0c84c' },
  ),
  striped_sweater: top(
    ['..oWWWWWWWWWWo..', '.oRRRRRRRRRRRRo.', '.oWWWWWWWWWWWWo.', '.oRRRRRRRRRRRRo.', '.oWWWWWWWWWWWWo.', '.oRRRRRRRRRRRRo.', '..oooooooooooo..'],
    ['..oWWWWWWWWWWo..', '.oRRRRRRRRRRRRo.', '.oWWWWWWWWWWWWo.', '.oRRRRRRRRRRRRo.', '.oWWWWWWWWWWWWo.', '.oRRRRRRRRRRRRo.', '..oooooooooooo..'],
    { R: '#dd5149', W: '#f6f9ff' },
  ),
  elf_suit: top(
    ['..oRGRGRGRGRGo..', '.oGGGGGYGGGGGGo.', '.oGGGGGGGGGGGGo.', '.oKKKKKYYKKKKKo.', '.oGGGGGGGGGGGGo.', '.oRGGGGGGGGGGRo.', '..oooooooooooo..'],
    ['..oRGRGRGRGRGo..', '.oGGGGGGGGGGGGo.', '.oGGGGGGGGGGGGo.', '.oKKKKKKKKKKKKo.', '.oGGGGGGGGGGGGo.', '.oRGGGGGGGGGGRo.', '..oooooooooooo..'],
    { G: '#4c9654', R: '#dd5149', Y: '#f0c84c', K: '#2a1e2e' },
  ),
  reindeer_hoodie: top(
    ['..oBBBBBBBBBBo..', '.oBBBBBccBBBBBo.', '.oBBBBBccBBBBBo.', '.oBBCCCCCCCBBBo.', '.oBBCCCCCCCBBBo.', '.oBBBBBBBBBBBBo.', '..oooooooooooo..'],
    ['..oBBBBBBBBBBo..', '.oBBBBBBBBBBBBo.', '.oBBBBBBBBBBBBo.', '.oBBBBBBBBBBBBo.', '.oBBBBBBBBBBBBo.', '.oBBBBBBBBBBBBo.', '..oooooooooooo..'],
    { B: '#975030', c: '#f4e6c4', C: '#c2743f' },
  ),
  cat_hoodie: top(
    [
      '..oGGGGGGGGGGo..',
      '.oGGGgGGGGgGGGo.',
      '.oGGGggggggGGGo.',
      '.oGGGgkggkgGGGo.',
      '.oGGGggnnggGGGo.',
      '.ogGGGGGGGGGGgo.',
      '..oooooooooooo..',
    ],
    [
      '..oGgggggggggo..',
      '.oGGgggggggGGGo.',
      '.oGGGggggggGGGo.',
      '.oGGGGggggGGGGo.',
      '.oGGGGGGGGGGGGo.',
      '.ogGGGGGGGGGGgo.',
      '..oooooooooooo..',
    ],
    { G: '#ece8f2', g: '#c4bdd4', k: '#2a1e2e', n: '#f4a0b0' },
  ),
  snowman_suit: top(
    [
      '..oRRRRRRRRRRo..',
      '.oWWWWWWWWRrWWo.',
      '.oWWWWWkWWRrWWo.',
      '.oWWWWWWWWWWWWo.',
      '.oWWWWWkWWWWWwo.',
      '.owWWWWWWWWWWwo.',
      '..oooooooooooo..',
    ],
    [
      '..oRRRRRRRRRRo..',
      '.oWWRrWWWWWWWWo.',
      '.oWWRrWWWWWWWWo.',
      '.oWWWWWWWWWWWWo.',
      '.oWWWWWWWWWWWwo.',
      '.owWWWWWWWWWWwo.',
      '..oooooooooooo..',
    ],
    { W: '#f6f9ff', w: '#c8d0e4', R: '#dd5149', r: '#a32b37', k: '#2a1e2e' },
  ),
  plaid_pajama: top(
    ['..oWWWWWWWWWWo..', '.oRrRrRrRrRrRRo.', '.orRrRrRrRrRrro.', '.oRrRrRWRrRrRRo.', '.orRrRrRrRrRrro.', '.oRrRrRrRrRrRRo.', '..oooooooooooo..'],
    ['..oWWWWWWWWWWo..', '.oRrRrRrRrRrRRo.', '.orRrRrRrRrRrro.', '.oRrRrRrRrRrRRo.', '.orRrRrRrRrRrro.', '.oRrRrRrRrRrRRo.', '..oooooooooooo..'],
    { R: '#dd5149', r: '#a32b37', W: '#f6f9ff' },
  ),
  tuxedo: top(
    ['..oKKKWWWWKKKo..', '.oKKKKRRRKKKKKo.', '.oKKKKKWKKKKKKo.', '.oKKKKKWKKKKKKo.', '.oKKKKKWKKKKKKo.', '.oWKKKKKKKKKKWo.', '..oooooooooooo..'],
    ['..oKKKKKKKKKKo..', '.oKKKKKKKKKKKKo.', '.oKKKKKKKKKKKKo.', '.oKKKKKKKKKKKKo.', '.oKKKKKKKKKKKKo.', '.oWKKKKKKKKKKWo.', '..oooooooooooo..'],
    { K: '#33304a', W: '#f6f9ff', R: '#dd5149' },
  ),
  pink_puffer: top(
    ['..oWWWWWWWWWWo..', '.oCWWWWWWWWWwCo.', '.occcccccWwccco.', '.oCCCCCCCWwCCco.', '.occcccccccccco.', '.oWCCCCCCCCCcWo.', '..oooooooooooo..'],
    ['..oWWWWWWWWWWo..', '.oCWWWWWWWWWwCo.', '.occWwcccccccco.', '.oCCWwCCCCCCCco.', '.occcccccccccco.', '.oWCCCCCCCCCcWo.', '..oooooooooooo..'],
    { C: '#f8b8cc', c: '#d88aa8', W: '#f6f9ff', w: '#c8ccdc' },
  ),
  hanbok: top(
    [
      '..oPWPPPPPPWPo..',
      '.oRPPWPPPPWPPRo.',
      '.oYPPPWPPWPPPYo.',
      '.oGPPPPrrPPPPGo.',
      '.oBPPPPrPrPPPBo.',
      '.oSPPPPPPPPPPSo.',
      '..oooooooooooo..',
    ],
    [
      '..oPPPPPPPPPPo..',
      '.oRPPPPPPPPPPRo.',
      '.oYPPPPPPPPPPYo.',
      '.oGPPPPPPPPPPGo.',
      '.oBPPPPPPPPPPBo.',
      '.oSPPPPPPPPPPSo.',
      '..oooooooooooo..',
    ],
    { P: '#f58fb0', W: '#f6f9ff', R: '#dd5149', Y: '#f0c84c', G: '#4c9654', B: '#4b78b8', r: '#a32b37', S: '#f4c09c' },
  ),
};

// ----------------------------------------------------------------- hats

const SANTA_HAT = [
  '.......oo.......',
  '......oWWo......',
  '.....ooWwoo.....',
  '....oHHHHHHo....',
  '...oHHhHHhHHo...',
  '..oHHHHHHHHHHo..',
  '..oHhHHhHHhHHo..',
  '.oWWWWWWWWWWWWo.',
  '.owWWWWWWWWWWwo.',
];
const hat = (front: Grid, legend: Legend, back: Grid = front, top0 = 0): LayerArt => ({
  legend: { o: OUT, ...legend },
  front: at(top0, front),
  back: at(top0, back),
});

const HATS: Record<string, LayerArt> = {
  santa: hat(SANTA_HAT, { W: '#f6f9ff', w: '#a3b5dc', H: '#dd5149', h: '#b22b35' }),
  beanie: hat(
    [
      '................',
      '.......oo.......',
      '......oWWo......',
      '....ooGGGGoo....',
      '...oGGgGGgGGo...',
      '..oGGGGGGGGGGo..',
      '..oRRRRRRRRRRo..',
      '.oGGGGGGGGGGGGo.',
      '.ogGgGgGgGgGgGo.',
    ],
    { W: '#f6f9ff', G: '#4c9654', g: '#2c7048', R: '#dd5149' },
  ),
  cat_hood: hat(
    [
      '................',
      '..oo........oo..',
      '..oPo......oPo..',
      '.oGPGooooooGPGo.',
      '.oGGGGGGGGGGGGo.',
      '.oGGGGGGGGGGGGo.',
      '.oGGgGGGGGGgGGo.',
      '.oGo........oGo.',
      '.oGo........oGo.',
      '.oGo........oGo.',
      '.oGo........oGo.',
      '.oGo........oGo.',
      '..oGo......oGo..',
    ],
    { G: '#ece8f2', g: '#c4bdd4', P: '#f4a0b0' },
    [
      '................',
      '..oo........oo..',
      '..oPo......oPo..',
      '.oGPGooooooGPGo.',
      '.oGGGGGGGGGGGGo.',
      '.oGGGGGGGGGGGGo.',
      '.oGGGGGGGGGGGGo.',
      '.oGGGGGGGGGGGGo.',
      '.oGGGGGGGGGGGGo.',
      '.oGgGGGGGGGGgGo.',
      '.oGGGGGGGGGGGGo.',
      '.oGGGGGGGGGGGGo.',
      '..oGGGGGGGGGGo..',
    ],
  ),
  top_hat: hat(
    [
      '................',
      '....oooooooo....',
      '....oKKKKKKo....',
      '....oKkKKKKo....',
      '....oKkKKKKo....',
      '....oRRRRRRo....',
      '..ooKKKKKKKKoo..',
      '..oooooooooooo..',
    ],
    { K: '#33304a', k: '#55507a', R: '#dd5149' },
  ),
  antlers: hat(
    [
      '.o.o........o.o.',
      '.oAo.o....o.oAo.',
      '..oAAo....oAAo..',
      '...oAo....oAo...',
      '....oRRRRRRo....',
    ],
    { A: '#975030', R: '#dd5149' },
  ),
  earmuffs: hat(
    [
      '....oMMMMMMo....',
      '...M........M...',
      '..M..........M..',
      '..M..........M..',
      '..M..........M..',
      '..M..........M..',
      'oPPo........oPPo',
      'oPPo........oPPo',
      '.oo..........oo.',
    ],
    { M: '#635f8a', P: '#f58fb0' },
    undefined,
    3,
  ),
  crown: hat(
    [
      '.....o.oo.o.....',
      '....oYoYYoYo....',
      '....oYYYYYYo....',
      '....oYRYYBYo....',
      '....oooooooo....',
    ],
    { Y: '#f0c84c', R: '#dd5149', B: '#4b78b8' },
    undefined,
    1,
  ),
  bow: hat(
    ['..........oo.oo.', '.........oRRoRRo', '..........oo.oo.'],
    { R: '#dd5149' },
    ['.oo.oo..........', 'oRRoRRo.........', '.oo.oo..........'],
    4,
  ),
  none: { legend: {}, front: EMPTY(20), back: EMPTY(20) },
};

// ----------------------------------------------------------------- face (glasses and noses)

const face = (front: Grid, legend: Legend, back: Grid = []): LayerArt => ({
  legend: { o: OUT, ...legend },
  front: at(9, front),
  back: back.length ? at(9, back) : EMPTY(20),
});
const ARMS = ['................', '..K..........K..'];

const FACES: Record<string, LayerArt> = {
  none: { legend: {}, front: EMPTY(20), back: EMPTY(20) },
  sunglasses: face(['................', '..oKwKoKwKo.....', '...KKK.KKK......'], { K: '#2a1e2e', w: '#8f8cb4' }, ARMS),
  heart_glasses: face(['..P.P.P.P.......', '..PPPoPPP.......', '...P...P........'], { P: '#f58fb0' }, ['................', '..P..........P..']),
  round_glasses: face(['...GGG.GGG......', '...G.GGG.G......', '...GGG.GGG......'], { G: '#c8902a' }, ['................', '..G..........G..']),
  ski_goggles: face(['..oooooooooo....', '..oYYYYoYYYo....', '..oooooooooo....'], { Y: '#f59f3f', B: '#4b78b8' }, ['..BBBBBBBBBBBB..', '..BBBBBBBBBBBB..']),
  rudolph_nose: face(['................', '................', '......RR........'], { R: '#dd5149' }),
  carrot_nose: face(['................', '................', '......CCc.......'], { C: '#f08a3c', c: '#c8602a' }),
};

// ----------------------------------------------------------------- frames

function legs(img: Img, topY: number, liftL: number, liftR: number): void {
  const draw = (x0: number, lift: number) => {
    const y = topY - lift;
    for (let dy = -1; dy < 2; dy++) {
      img.set(x0, y + dy, rgb(OUT));
      img.set(x0 + 1, y + dy, rgb('#4a3040'));
      img.set(x0 + 2, y + dy, rgb('#4a3040'));
      img.set(x0 + 3, y + dy, rgb(OUT));
    }
    img.set(x0 + 1, y + 2, rgb(OUT));
    img.set(x0 + 2, y + 2, rgb(OUT));
  };
  draw(3, liftL);
  draw(9, liftR);
}

/** idle_0, idle_1, walk_0..walk_3, each 16x24 with the feet at the bottom. */
function frames(art: LayerArt, view: 'front' | 'back'): Img[] {
  const upper = fromGrid(view === 'front' ? art.front : art.back, art.legend);
  const make = (bob: number, liftL: number, liftR: number): Img => {
    const f = new Img(16, 24);
    if (art.legs) legs(f, 21, liftL, liftR);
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

export interface AvatarLayer { name: string; front: Img[]; back: Img[] }

/** Every layer sheet the game needs: body, hair_*, top_*, hat_*. */
export function avatarLayers(): AvatarLayer[] {
  const out: AvatarLayer[] = [{ name: 'body', front: frames(BODY, 'front'), back: frames(BODY, 'back') }];
  for (const [k, a] of Object.entries(HAIR)) out.push({ name: `hair_${k}`, front: frames(a, 'front'), back: frames(a, 'back') });
  for (const [k, a] of Object.entries(TOPS)) out.push({ name: `top_${k}`, front: frames(a, 'front'), back: frames(a, 'back') });
  for (const [k, a] of Object.entries(HATS)) out.push({ name: `hat_${k}`, front: frames(a, 'front'), back: frames(a, 'back') });
  for (const [k, a] of Object.entries(FACES)) out.push({ name: `face_${k}`, front: frames(a, 'front'), back: frames(a, 'back') });
  return out;
}

export const AVATAR_KEYS = { hair: Object.keys(HAIR), top: Object.keys(TOPS), hat: Object.keys(HATS), face: Object.keys(FACES) };
