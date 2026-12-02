// Tiny pixel icons drawn from text grids (no emoji, no icon font).
const ICONS = {
  snowflake: {
    rows: ['....a....', '.a..a..a.', '..a.a.a..', '...aba...', 'aaabbbaaa', '...aba...', '..a.a.a..', '.a..a..a.', '....a....'],
    colors: { a: '#6e80b5', b: '#2a1e2e' },
  },
  ornament: {
    rows: ['..bb..', '.aaaa.', 'acaaaa', 'aaaaaa', 'aaaaad', '.aadd.'],
    colors: { a: '#dd5149', b: '#c8902a', c: '#ffd0c0', d: '#b22b35' },
  },
  letter: {
    rows: ['aaaaaaaaa', 'abbbbbbba', 'aabbbbbaa', 'abaabaaba', 'abbbaabba', 'abbbbbbba', 'aaaaaaaaa'],
    colors: { a: '#2a1e2e', b: '#f6f9ff' },
  },
  brush: {
    rows: ['......aa', '.....aba', '....aba.', '...aba..', '..aca...', '.acca...', 'acca....', 'aaa.....'],
    colors: { a: '#2a1e2e', b: '#c2743f', c: '#4c9654' },
  },
  gear: {
    rows: ['...aa...', '.a.aa.a.', '..abba..', 'aab..baa', 'aab..baa', '..abba..', '.a.aa.a.', '...aa...'],
    colors: { a: '#2a1e2e', b: '#6d6d89' },
  },
} as const;

export type IconName = keyof typeof ICONS;

export default function PixelIcon({ name, size = 2 }: { name: IconName; size?: number }) {
  const icon = ICONS[name];
  const w = Math.max(...icon.rows.map((r) => r.length));
  const h = icon.rows.length;
  const rects: React.ReactNode[] = [];
  icon.rows.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      const fill = (icon.colors as Record<string, string>)[ch];
      if (fill) rects.push(<rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill={fill} />);
    }),
  );
  return (
    <svg width={w * size} height={h * size} viewBox={`0 0 ${w} ${h}`} shapeRendering="crispEdges" aria-hidden="true">
      {rects}
    </svg>
  );
}
