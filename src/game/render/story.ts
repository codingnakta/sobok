// 9:16 share image (Instagram story): the live village plus name, letter count and link.
// Layout is in art pixels; everything is drawn at SCALE so pixel art stays crisp.

export const STORY = { w: 270, h: 480, top: 92, bottom: 118, scale: 4 } as const;

const INK = '#2a1e2e';
const PAPER = '#f6f9ff';
const SOFT = '#4a4862';
const RED = '#b22b35';
const FONT = 'Galmuri11';

export interface StoryInfo {
  villageName: string;
  ownerNickname?: string;
  messageCount: number;
  url: string;
}

function panel(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  const b = 8; // border, px
  ctx.fillStyle = INK;
  ctx.fillRect(x, y + 12, w, h); // hard offset shadow
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = PAPER;
  ctx.fillRect(x + b, y + b, w - b * 2, h - b * 2);
}

/** Breaks Korean/latin text into lines that fit `max` px (by character, keeping words when possible). */
function wrap(ctx: CanvasRenderingContext2D, text: string, max: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const tryLine = line ? `${line} ${word}` : word;
    if (ctx.measureText(tryLine).width <= max) { line = tryLine; continue; }
    if (line) lines.push(line);
    line = word;
    while (ctx.measureText(line).width > max) {
      let cut = line.length - 1;
      while (cut > 1 && ctx.measureText(line.slice(0, cut)).width > max) cut--;
      lines.push(line.slice(0, cut));
      line = line.slice(cut);
    }
  }
  if (line) lines.push(line);
  return lines;
}

export async function composeStory(scene: HTMLCanvasElement, info: StoryInfo): Promise<Blob> {
  await Promise.all([document.fonts.load(`700 48px ${FONT}`), document.fonts.load(`400 36px ${FONT}`)]).catch(() => {});
  const W = STORY.w * STORY.scale;
  const H = STORY.h * STORY.scale;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(scene, 0, 0, W, H);
  ctx.textBaseline = 'top';

  // top: village name and count
  const px = 48, pw = W - px * 2;
  const name = info.villageName;
  ctx.font = `700 72px ${FONT}`;
  const nameLines = wrap(ctx, name, pw - 96).slice(0, 2);
  const topH = 64 + 48 + 16 + nameLines.length * 88 + 56 + 32;
  panel(ctx, px, 56, pw, topH);
  let y = 56 + 40;
  ctx.fillStyle = RED;
  ctx.font = `700 36px ${FONT}`;
  ctx.fillText('소복소복', px + 48, y);
  y += 64;
  ctx.fillStyle = INK;
  ctx.font = `700 72px ${FONT}`;
  for (const l of nameLines) { ctx.fillText(l, px + 48, y); y += 88; }
  ctx.fillStyle = SOFT;
  ctx.font = `400 36px ${FONT}`;
  ctx.fillText(
    info.ownerNickname ? `${info.ownerNickname}의 마을 · 받은 마음 ${info.messageCount}개` : `받은 마음 ${info.messageCount}개`,
    px + 48,
    y + 8,
  );

  // bottom: invitation and link
  ctx.font = `700 48px ${FONT}`;
  const invite = wrap(ctx, '제 작은 마을에 크리스마스를 선물해주세요!', pw - 96);
  const botH = 48 + invite.length * 64 + 24 + 48 + 16 + 40 + 48;
  const by = H - botH - 72;
  panel(ctx, px, by, pw, botH);
  y = by + 48;
  ctx.fillStyle = INK;
  for (const l of invite) { ctx.fillText(l, px + 48, y); y += 64; }
  y += 24;
  ctx.fillStyle = RED;
  ctx.font = `700 36px ${FONT}`;
  const url = info.url.replace(/^https?:\/\//, '');
  ctx.fillText(wrap(ctx, url, pw - 96)[0], px + 48, y);
  y += 56;
  ctx.fillStyle = SOFT;
  ctx.font = `400 30px ${FONT}`;
  ctx.fillText('편지는 12월 25일 0시에 열려요', px + 48, y);

  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob failed'))), 'image/png'));
}
