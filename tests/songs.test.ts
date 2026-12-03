import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PLAYLISTS, SONGS, chordOf, midiOf, parseSong } from '../src/game/audio/songs.ts';

test('notes and chords parse', () => {
  assert.equal(midiOf('A4'), 69);
  assert.equal(midiOf('C4'), 60);
  assert.equal(midiOf('F#4'), 66);
  assert.deepEqual(chordOf('Am'), { root: 9, tones: [0, 3, 7] });
  assert.deepEqual(chordOf('G7'), { root: 7, tones: [0, 4, 7, 10] });
});

test('every bar of every song adds up, and there is a chord for each bar', () => {
  for (const song of Object.values(SONGS)) {
    const bars = song.melody.split('|').map((b) => b.trim()).filter(Boolean);
    bars.forEach((bar, i) => {
      const beats = bar.split(/\s+/).reduce((sum, tok) => sum + Number(tok.split('/')[1]), 0);
      assert.equal(beats, song.beatsPerBar, `${song.key} bar ${i + 1} has ${beats} beats`);
    });
    assert.equal(song.chords.split(/\s+/).filter(Boolean).length, bars.length, `${song.key} chords per bar`);
    const p = parseSong(song);
    assert.equal(p.totalBeats, bars.length * song.beatsPerBar);
  }
});

test('playlists only name songs that exist', () => {
  for (const list of Object.values(PLAYLISTS)) for (const k of list) assert.ok(SONGS[k], k);
});
