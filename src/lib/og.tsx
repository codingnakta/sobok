// Link preview images (KakaoTalk, SNS): the night village scene with pixel-font text on top.
import { ImageResponse } from 'next/og';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export const OG_SIZE = { width: 1200, height: 630 };

const font = readFile(join(process.cwd(), 'assets/fonts/Galmuri11-Bold.ttf'));
const scene = readFile(join(process.cwd(), 'public/og/scene.png')).then((b) => `data:image/png;base64,${b.toString('base64')}`);

const INK = '#2a1e2e';
const PAPER = '#f6f9ff';

export async function ogImage({ title, lines, badge }: { title: string; lines: string[]; badge?: string }) {
  const [fontData, bg] = await Promise.all([font, scene]);
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', position: 'relative', fontFamily: 'Galmuri11' }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={bg} width={1200} height={630} alt="" style={{ position: 'absolute', left: 0, top: 0 }} />
        <div
          style={{
            position: 'absolute',
            left: 48,
            top: 48,
            maxWidth: 560,
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
            padding: '24px 28px',
            background: PAPER,
            color: INK,
            border: `6px solid ${INK}`,
            boxShadow: `0 9px 0 ${INK}`,
          }}
        >
          {badge && <div style={{ display: 'flex', fontSize: 24, color: '#b22b35' }}>{badge}</div>}
          <div style={{ display: 'flex', fontSize: 60, lineHeight: 1.15 }}>{title}</div>
          {lines.map((l) => (
            <div key={l} style={{ display: 'flex', fontSize: 28, lineHeight: 1.4, color: '#4a4862' }}>{l}</div>
          ))}
        </div>
      </div>
    ),
    { ...OG_SIZE, fonts: [{ name: 'Galmuri11', data: fontData, style: 'normal', weight: 700 }] },
  );
}
