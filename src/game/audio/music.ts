// Background music made in the browser with WebAudio: no audio files.
// By day a soft chiptune band (square lead, triangle bass, plucked chords, sleigh bells);
// at night a music box. Notes are scheduled a little ahead of time so playback stays steady.
import { PLAYLISTS, SONGS, parseSong, type ParsedSong } from './songs';

type Mood = 'day' | 'night';

const LOOKAHEAD = 0.4; // seconds scheduled ahead
const TICK_MS = 80;
const GAP = 1.6; // seconds of quiet between songs
const VOLUME = 1.0;

const freq = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);

export class MusicPlayer {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private enabled = false;
  private mood: Mood = 'day';
  private turn: Record<Mood, number> = { day: 0, night: 0 };

  // current song
  private song: ParsedSong | null = null;
  private songMood: Mood = 'day';
  private start = 0; // ctx time of beat 0
  private spb = 0.5; // seconds per beat
  private beatDone = 0; // everything before this beat is scheduled

  /** Turn music on or off. Call from a tap the first time, so the browser lets it play. */
  setEnabled(on: boolean): void {
    this.enabled = on;
    if (on) {
      this.ensure();
      void this.ctx!.resume();
      this.master!.gain.cancelScheduledValues(this.ctx!.currentTime);
      this.master!.gain.setTargetAtTime(VOLUME, this.ctx!.currentTime, 0.3);
      if (!this.timer) this.timer = setInterval(() => this.tick(), TICK_MS);
    } else if (this.ctx && this.master) {
      this.master.gain.setTargetAtTime(0, this.ctx.currentTime, 0.15);
      const ctx = this.ctx;
      setTimeout(() => { if (!this.enabled) void ctx.suspend(); }, 600);
    }
  }

  /** Browsers start audio suspended; resume after any tap if music is on. */
  unlock(): void {
    if (this.enabled && this.ctx?.state === 'suspended') void this.ctx.resume();
  }

  /** Pause while the page is hidden; resume when it comes back. */
  setVisible(visible: boolean): void {
    if (!this.ctx) return;
    if (!visible) void this.ctx.suspend();
    else if (this.enabled) void this.ctx.resume();
  }

  /** Day or night music. A song in progress finishes first, unless the mood just changed a lot. */
  setMood(mood: Mood): void {
    if (mood === this.mood) return;
    this.mood = mood;
    // fade the current song out and move on, so night does not keep playing jingle bells
    if (this.song && this.ctx && this.master && this.enabled) {
      const t = this.ctx.currentTime;
      this.master.gain.setTargetAtTime(0, t, 0.4);
      this.master.gain.setTargetAtTime(VOLUME, t + 1.6, 0.3);
      this.song = null;
      this.start = t + 1.6;
    }
  }

  get nowPlaying(): string | null {
    return this.song?.song.title ?? null;
  }

  /** Render one whole song offline (for checking the arrangement; not used in the game). */
  static async render(key: string, mood: Mood): Promise<AudioBuffer> {
    const p = new MusicPlayer();
    p.mood = mood;
    const parsed = parseSong(SONGS[key]);
    const bpm = mood === 'night' && key !== 'silent_night' ? parsed.song.bpm * 0.62 : parsed.song.bpm;
    const seconds = parsed.totalBeats * (60 / bpm) + 3;
    const off = new OfflineAudioContext(2, Math.ceil(44100 * seconds), 44100);
    p.ensure(off);
    p.song = parsed;
    p.songMood = mood;
    p.spb = 60 / bpm;
    p.start = 0.2;
    p.schedule(parsed, 0, parsed.totalBeats);
    return off.startRendering();
  }

  destroy(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    void this.ctx?.close();
    this.ctx = null;
  }

  // ----------------------------------------------------------------- engine

  private ensure(given?: BaseAudioContext): void {
    if (this.ctx) return;
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = (given ?? new Ctx()) as AudioContext;
    const master = ctx.createGain();
    master.gain.value = given ? VOLUME : 0;
    // soften the top end, then a little echo for a cosy room sound
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = 5200;
    const delay = ctx.createDelay(1);
    delay.delayTime.value = 0.27;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.28;
    const wet = ctx.createGain();
    wet.gain.value = 0.22;
    master.connect(tone);
    tone.connect(ctx.destination);
    tone.connect(delay);
    delay.connect(feedback);
    feedback.connect(delay);
    delay.connect(wet);
    wet.connect(ctx.destination);
    // a short buffer of noise for the bells
    const buf = ctx.createBuffer(1, ctx.sampleRate * 0.25, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.ctx = ctx;
    this.master = master;
    this.noise = buf;
    this.start = ctx.currentTime + 0.3;
  }

  private nextSong(): void {
    const list = PLAYLISTS[this.mood];
    const key = list[this.turn[this.mood] % list.length];
    this.turn[this.mood]++;
    const song = parseSong(SONGS[key]);
    this.song = song;
    this.songMood = this.mood;
    // night versions are slower and gentler
    const bpm = this.mood === 'night' && key !== 'silent_night' ? song.song.bpm * 0.62 : song.song.bpm;
    this.spb = 60 / bpm;
    this.beatDone = 0;
  }

  private tick(): void {
    const ctx = this.ctx;
    if (!ctx || !this.enabled || ctx.state !== 'running') return;
    const horizon = ctx.currentTime + LOOKAHEAD;
    if (!this.song) {
      if (this.start > horizon) return;
      this.start = Math.max(this.start, ctx.currentTime + 0.05);
      this.nextSong();
    }
    const song = this.song!;
    const untilBeat = Math.min(song.totalBeats, (horizon - this.start) / this.spb);
    if (untilBeat > this.beatDone) {
      this.schedule(song, this.beatDone, untilBeat);
      this.beatDone = untilBeat;
    }
    if (this.beatDone >= song.totalBeats) {
      this.start += song.totalBeats * this.spb + GAP;
      this.song = null;
    }
  }

  private at(beat: number): number {
    return this.start + beat * this.spb;
  }

  /** Schedule every note that starts in [from, to) beats. */
  private schedule(p: ParsedSong, from: number, to: number): void {
    const night = this.songMood === 'night';
    const inRange = (b: number) => b >= from && b < to;
    for (const n of p.melody) {
      if (!inRange(n.at)) continue;
      if (night) this.musicBox(n.midi, this.at(n.at), n.beats * this.spb);
      else this.lead(n.midi, this.at(n.at), n.beats * this.spb);
    }
    for (const c of p.chords) {
      // bass: root on the first beat, fifth half way through (day); one long root (night)
      // C3..G#3, A2..B2: low enough to feel like bass, high enough for phone speakers
      const bassRoot = 48 + c.root - (c.root > 8 ? 12 : 0);
      if (night) {
        if (inRange(c.at)) this.bass(bassRoot, this.at(c.at), c.beats * this.spb * 0.95, 0.14);
      } else {
        if (inRange(c.at)) this.bass(bassRoot, this.at(c.at), this.spb * 0.9, 0.26);
        const half = c.at + Math.floor(c.beats / 2);
        if (c.beats >= 2 && inRange(half)) this.bass(bassRoot + 7, this.at(half), this.spb * 0.9, 0.2);
      }
      // chord tones: one pluck per beat by day, rolling eighths at night
      const step = night ? 0.5 : 1;
      const order = night ? [0, 2, 1, 2, 0, 2] : [1, 2, 1, 2];
      for (let k = 0, b = c.at; b < c.at + c.beats - 1e-6; k++, b += step) {
        if (!inRange(b)) continue;
        if (!night && b === c.at) continue; // leave the downbeat to the bass
        const tone = c.tones[order[k % order.length] % c.tones.length];
        const midi = 60 + ((c.root + tone) % 12);
        if (night) this.musicBox(midi - 12, this.at(b), this.spb * 1.2, 0.35);
        else this.pluck(midi, this.at(b), this.spb * 0.6);
      }
    }
    if (p.song.bells && !night) {
      for (let b = Math.ceil(from * 2) / 2; b < to; b += 0.5) this.bell(this.at(b), b % 1 === 0 ? 1 : 0.5);
    }
  }

  // ----------------------------------------------------------------- voices

  private env(t: number, peak: number, attack: number, hold: number, release: number): GainNode {
    const g = this.ctx!.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.setTargetAtTime(peak * 0.6, t + attack, hold * 0.4);
    g.gain.setTargetAtTime(0, t + hold, release);
    g.connect(this.master!);
    return g;
  }

  private osc(type: OscillatorType, f: number, t: number, dur: number, out: AudioNode): void {
    const o = this.ctx!.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    o.connect(out);
    o.start(t);
    o.stop(t + dur + 0.6);
  }

  private lead(midi: number, t: number, dur: number): void {
    const g = this.env(t, 0.07, 0.01, dur * 0.85, 0.05);
    const lp = this.ctx!.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2600;
    lp.connect(g);
    this.osc('square', freq(midi), t, dur, lp);
    // a quiet octave-up sine for sparkle
    const g2 = this.env(t, 0.025, 0.01, dur * 0.6, 0.05);
    this.osc('sine', freq(midi + 12), t, dur, g2);
  }

  private musicBox(midi: number, t: number, dur: number, level = 1): void {
    const ring = Math.min(2.2, Math.max(0.8, dur * 1.6));
    const g = this.ctx!.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.16 * level, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0008, t + ring);
    g.connect(this.master!);
    this.osc('sine', freq(midi), t, ring, g);
    const g2 = this.ctx!.createGain();
    g2.gain.setValueAtTime(0, t);
    g2.gain.linearRampToValueAtTime(0.05 * level, t + 0.003);
    g2.gain.exponentialRampToValueAtTime(0.0005, t + ring * 0.35);
    g2.connect(this.master!);
    this.osc('sine', freq(midi) * 4.02, t, ring * 0.35, g2);
  }

  private bass(midi: number, t: number, dur: number, level: number): void {
    const g = this.env(t, level, 0.01, dur * 0.8, 0.06);
    this.osc('triangle', freq(midi), t, dur, g);
  }

  private pluck(midi: number, t: number, dur: number): void {
    const g = this.ctx!.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.05, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    g.connect(this.master!);
    this.osc('triangle', freq(midi), t, dur, g);
  }

  private bell(t: number, level: number): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 7000;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.05 * level, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0005, t + 0.12);
    src.connect(hp);
    hp.connect(g);
    g.connect(this.master!);
    src.start(t);
    src.stop(t + 0.2);
  }
}

let shared: MusicPlayer | null = null;
/** One player for the whole page. */
export function music(): MusicPlayer {
  shared ??= new MusicPlayer();
  return shared;
}
