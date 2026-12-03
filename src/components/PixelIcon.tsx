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
  gift_red: {
    rows: ['..a...a..', '...a.a...', 'bbbbabbbb', 'bccbabccb', 'bbbbabbbb', '.dddadde.', '.dddadde.', '.dddadde.', '.eeeaeee.'],
    colors: { a: '#f0c84c', b: '#b22b35', c: '#dd5149', d: '#dd5149', e: '#76192c' },
  },
  gift_green: {
    rows: ['..a...a..', '...a.a...', 'bbbbabbbb', 'bccbabccb', 'bbbbabbbb', '.dddadde.', '.dddadde.', '.dddadde.', '.eeeaeee.'],
    colors: { a: '#dd5149', b: '#2c7048', c: '#4c9654', d: '#4c9654', e: '#1c4a3a' },
  },
  star: {
    rows: ['....a....', '...aba...', '...aba...', 'aaabbbaaa', '.abbbbba.', '..abbba..', '.abbabba.', '.aba.aba.', '.aa...aa.'],
    colors: { a: '#8a5a1c', b: '#f0c84c' },
  },
  bell: {
    rows: ['....a....', '...aba...', '..abbca..', '..abbca..', '.abbbbca.', '.abbbbca.', 'aaaaaaaaa', '....d....'],
    colors: { a: '#8a5a1c', b: '#f0c84c', c: '#c8902a', d: '#76192c' },
  },
  cookie: {
    rows: ['...aaa...', '..abbba..', '..ab.ba..', '...aba...', '.aabbbaa.', 'abbbcbbba', '.aabbbaa.', '..abbba..', '.abb.bba.', '.aa...aa.'],
    colors: { a: '#683326', b: '#c2743f', c: '#f6f9ff' },
  },
  sock: {
    rows: ['.aaaaa...', '.bbbbb...', '.ccccc...', '.ddddd...', '.ccccc...', '.ddddda..', '.cccccca.', '.ddddddda', '..aaaaaaa'],
    colors: { a: '#76192c', b: '#f6f9ff', c: '#dd5149', d: '#f6f9ff' },
  },
  ribbon: {
    rows: ['.aa...aa.', 'abba.abba', 'abbbabbba', '.abbcbba.', '..abcba..', '.abba.aba', '.aba..aba', '.aa....aa'],
    colors: { a: '#334f86', b: '#5a8fd8', c: '#f0c84c' },
  },
  mailbox: {
    rows: ['.aaaaaaa.', 'abbbbbbba', 'abccccbba', 'abccccbba', 'abbbbbbba', 'aaaaaaaaa', '....d....', '....d....'],
    colors: { a: '#2a1e2e', b: '#dd5149', c: '#f6f9ff', d: '#683326' },
  },
  share: {
    rows: ['......aa.', '.....abba', '..aaaabba', '.abbbbaa.', 'ab..a....', 'ab.......', 'ab.......', '.a.......'],
    colors: { a: '#2a1e2e', b: '#4b78b8' },
  },
  house: {
    rows: ['....a....', '...aba...', '..abbba..', '.abbbbba.', 'accccccca', '.cddcedc.', '.cddcedc.', '.ccccccc.'],
    colors: { a: '#76192c', b: '#dd5149', c: '#683326', d: '#ffd36b', e: '#2a1e2e' },
  },
  music: {
    rows: ['...aaaaaa', '...aaaaaa', '...a....a', '...a....a', '...a....a', '.aaa..aaa', 'abba.abba', 'abba.abba', '.aa...aa.'],
    colors: { a: '#2a1e2e', b: '#c8902a' },
  },
  music_off: {
    rows: ['c..aaaaaa', '.c.aaaaaa', '..ca....a', '...c....a', '...ac...a', '.aaa.caaa', 'aaaa.acaa', 'aaaa.aaca', '.aa...aac'],
    colors: { a: '#9a96a8', c: '#dd5149' },
  },
  friends: {
    rows: ['..aa....bb..', '.aaaa..bbbb.', '.aaaa..bbbb.', '..aa....bb..', '............', '.aaaa..bbbb.', 'aaaaaabbbbbb', 'aaaaaabbbbbb'],
    colors: { a: '#b22b35', b: '#2c7048' },
  },
  star_off: {
    rows: ['....a....', '...aba...', '...aba...', 'aaabbbaaa', '.abbbbba.', '..abbba..', '.abbabba.', '.aba.aba.', '.aa...aa.'],
    colors: { a: '#8a8496', b: '#e6e3ee' },
  },
  bungeoppang: {
    rows: ['..aaaa....', '.abbbba.a.', 'abcbbbbaba', 'abbbbbbbba', '.abbbbbaba', '..aaaa..a.'],
    colors: { a: '#6b3631', b: '#e0a040', c: '#2a1e2e' },
  },
  gingerbread: {
    rows: ['...aaa...', '..abbba..', '..bcbcb..', 'aabbbbbaa', 'abbbwbbba', '..bbwbb..', '..bbbbb..', '.bbb.bbb.', '.bb...bb.'],
    colors: { a: '#6b3631', b: '#b06a30', c: '#2a1e2e', w: '#f6f9ff' },
  },
  croissant: {
    rows: ['...aaaa...', '.aabcbcba.', 'abbcbbcbba', 'abba..abba', '.aa....aa.'],
    colors: { a: '#8a5a1c', b: '#f0b050', c: '#c87a26' },
  },
  stollen: {
    rows: ['.aaaaaaaa.', 'awwwwwwwwa', 'awbwwbwwwa', 'abbbrbbgba', 'abbbbbbbba', '.aaaaaaaa.'],
    colors: { a: '#6b3631', w: '#f6f9ff', b: '#d8902e', r: '#dd5149', g: '#4c9654' },
  },
  menu: {
    rows: ['aaaaaaaaa', 'aaaaaaaaa', '.........', 'aaaaaaaaa', 'aaaaaaaaa', '.........', 'aaaaaaaaa', 'aaaaaaaaa'],
    colors: { a: '#2a1e2e' },
  },
  gift_lid: {
    rows: ['...a...a...', '....a.a....', '.....a.....', 'bbbbbabbbbb', 'bcccbabcccb', 'bbbbbabbbbb'],
    colors: { a: '#f0c84c', b: '#b22b35', c: '#dd5149' },
  },
  gift_box: {
    rows: ['.ddddaddde.', '.ddddaddde.', '.ddddaddde.', '.ddddaddde.', '.eeeeaeeee.'],
    colors: { a: '#f0c84c', d: '#dd5149', e: '#76192c' },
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
