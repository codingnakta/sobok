'use client';
// A tiny pixel coffee cup in the colours of a drink (and its topping, if any).
export default function CoffeeCup({ drink, top, size = 3 }: { drink: string; top?: string | null; size?: number }) {
  const rows = [
    top ? '..tttttt..' : '..........',
    '.oddddddo.',
    '.owwwwwwoo',
    '.owwwwwwo.o',
    '.owwwwwwoo',
    '..owwwwo..',
    '.oooooooo.',
  ];
  const colors: Record<string, string> = { o: '#2a1e2e', w: '#f6f9ff', d: drink, t: top ?? 'transparent' };
  const rects: React.ReactNode[] = [];
  rows.forEach((r, y) => [...r].forEach((ch, x) => { if (colors[ch] && ch !== '.') rects.push(<rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill={colors[ch]} />); }));
  return (
    <svg width={11 * size} height={7 * size} viewBox="0 0 11 7" shapeRendering="crispEdges" aria-hidden>
      {rects}
    </svg>
  );
}
