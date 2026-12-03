// Background music: public-domain carols, arranged here as note lists.
// Melody: "NOTE/BEATS" tokens (r = rest). Chords: one token per bar; "F,G" splits the bar.

export interface Song {
  key: string;
  title: string;
  /** Quarter notes per minute. */
  bpm: number;
  beatsPerBar: number;
  melody: string;
  chords: string;
  /** Semitones added to the melody (the chords follow on their own). */
  transpose?: number;
  /** Sleigh bells on the beat. */
  bells?: boolean;
}

export const SONGS: Record<string, Song> = {
  jingle_bells: {
    key: 'jingle_bells',
    title: 'Jingle Bells',
    bpm: 132,
    beatsPerBar: 4,
    transpose: 12,
    bells: true,
    melody: `
      E4/1 E4/1 E4/2 | E4/1 E4/1 E4/2 | E4/1 G4/1 C4/1.5 D4/.5 | E4/4 |
      F4/1 F4/1 F4/1.5 F4/.5 | F4/1 E4/1 E4/1 E4/.5 E4/.5 | E4/1 D4/1 D4/1 E4/1 | D4/2 G4/2 |
      E4/1 E4/1 E4/2 | E4/1 E4/1 E4/2 | E4/1 G4/1 C4/1.5 D4/.5 | E4/4 |
      F4/1 F4/1 F4/1.5 F4/.5 | F4/1 E4/1 E4/1 E4/.5 E4/.5 | G4/1 G4/1 F4/1 D4/1 | C4/4`,
    chords: 'C C C C F C D G C C C C F C G C',
  },
  deck_the_halls: {
    key: 'deck_the_halls',
    title: 'Deck the Halls',
    bpm: 120,
    beatsPerBar: 4,
    transpose: 12,
    melody: `
      G4/1.5 F4/.5 E4/1 D4/1 | C4/1 D4/1 E4/1 C4/1 | D4/.5 E4/.5 F4/.5 D4/.5 E4/1.5 D4/.5 | C4/1 B3/1 C4/2 |
      G4/1.5 F4/.5 E4/1 D4/1 | C4/1 D4/1 E4/1 C4/1 | D4/.5 E4/.5 F4/.5 D4/.5 E4/1.5 D4/.5 | C4/1 B3/1 C4/2 |
      D4/1.5 E4/.5 F4/1 D4/1 | E4/1.5 F4/.5 G4/1 D4/1 | E4/.5 F#4/.5 G4/1 A4/.5 B4/.5 C5/1 | B4/1 A4/1 G4/2 |
      G4/1.5 F4/.5 E4/1 D4/1 | C4/1 D4/1 E4/1 C4/1 | A4/.5 A4/.5 A4/.5 A4/.5 G4/1.5 F4/.5 | E4/1 D4/1 C4/2`,
    chords: 'C C G,C G,C C C G,C G,C G C C,D D,G C C F G,C',
  },
  we_wish: {
    key: 'we_wish',
    title: 'We Wish You a Merry Christmas',
    bpm: 150,
    beatsPerBar: 3,
    melody: `
      r/2 G4/1 | C5/1 C5/.5 D5/.5 C5/.5 B4/.5 | A4/1 A4/1 A4/1 | D5/1 D5/.5 E5/.5 D5/.5 C5/.5 | B4/1 G4/1 G4/1 |
      E5/1 E5/.5 F5/.5 E5/.5 D5/.5 | C5/1 A4/1 G4/.5 G4/.5 | A4/1 D5/1 B4/1 | C5/2 r/1`,
    chords: 'G C F D G E Am F,G C',
  },
  silent_night: {
    key: 'silent_night',
    title: 'Silent Night',
    bpm: 76,
    beatsPerBar: 3,
    transpose: 12,
    melody: `
      G4/1.5 A4/.5 G4/1 | E4/3 | G4/1.5 A4/.5 G4/1 | E4/3 | D5/2 D5/1 | B4/3 | C5/2 C5/1 | G4/3 |
      A4/2 A4/1 | C5/1.5 B4/.5 A4/1 | G4/1.5 A4/.5 G4/1 | E4/3 | A4/2 A4/1 | C5/1.5 B4/.5 A4/1 | G4/1.5 A4/.5 G4/1 | E4/3 |
      D5/2 D5/1 | F5/1.5 D5/.5 B4/1 | C5/3 | E5/3 | C5/1 G4/1 E4/1 | G4/1.5 F4/.5 D4/1 | C4/3 | r/3`,
    chords: 'C C C C G G C C F F C C F F C C G G C C C G7 C C',
  },
};

/** What plays by day and at night; the player walks each list in turn. */
export const PLAYLISTS = {
  day: ['jingle_bells', 'deck_the_halls', 'we_wish'],
  night: ['silent_night', 'we_wish', 'deck_the_halls'],
} as const;

// ----------------------------------------------------------------- parsing

const PITCH: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** "F#4" -> MIDI note number. */
export function midiOf(name: string): number {
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(name);
  if (!m) throw new Error(`bad note ${name}`);
  const acc = m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0;
  return 12 * (Number(m[3]) + 1) + PITCH[m[1]] + acc;
}

/** "Am" / "G7" / "D" -> root pitch class and the chord's intervals. */
export function chordOf(name: string): { root: number; tones: number[] } {
  const m = /^([A-G])([#b]?)(m?)(7?)$/.exec(name);
  if (!m) throw new Error(`bad chord ${name}`);
  const root = (PITCH[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12) % 12;
  const tones = [0, m[3] ? 3 : 4, 7];
  if (m[4]) tones.push(10);
  return { root, tones };
}

export interface NoteEvent {
  /** Start, in beats from the start of the song. */
  at: number;
  beats: number;
  midi: number;
}

export interface ParsedSong {
  song: Song;
  melody: NoteEvent[];
  /** One entry per chord change. */
  chords: { at: number; beats: number; root: number; tones: number[] }[];
  totalBeats: number;
}

export function parseSong(song: Song): ParsedSong {
  const melody: NoteEvent[] = [];
  let t = 0;
  for (const tok of song.melody.replace(/\|/g, ' ').split(/\s+/).filter(Boolean)) {
    const [n, b] = tok.split('/');
    const beats = Number(b);
    if (n !== 'r') melody.push({ at: t, beats, midi: midiOf(n) + (song.transpose ?? 0) });
    t += beats;
  }
  const chords: ParsedSong['chords'] = [];
  song.chords.split(/\s+/).filter(Boolean).forEach((bar, i) => {
    const parts = bar.split(',');
    const each = song.beatsPerBar / parts.length;
    parts.forEach((c, k) => chords.push({ at: i * song.beatsPerBar + k * each, beats: each, ...chordOf(c) }));
  });
  return { song, melody, chords, totalBeats: Math.max(t, chords.length ? chords[chords.length - 1].at + chords[chords.length - 1].beats : 0) };
}
