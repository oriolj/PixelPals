/**
 * The music of Build a Beast: original tunes, all in F major.
 * build: marimba and pizzicato, one more layer as the figure fills up and with each figure.
 * decorate: the same tune as a music box. wake: a held breath, then a vamp. ride: a gallop. parade: a march.
 */
import { midiHz, type Partial_, type Synth } from '@shared/audio/synth.ts';
import { PARADE_BPM, WAKE, type GameState } from '../contract.ts';

export const MARIMBA: readonly Partial_[] = [
  { ratio: 1, gain: 1 }, { ratio: 3.9, gain: 0.22, decay: 0.25 }, { ratio: 9.2, gain: 0.06, decay: 0.08 },
];
export const MUSIC_BOX: readonly Partial_[] = [
  { ratio: 1, gain: 1 }, { ratio: 2, gain: 0.12, decay: 0.6 }, { ratio: 5.2, gain: 0.12, decay: 0.2 },
];

type Note = readonly [step: number, midi: number];
type Tune = readonly (readonly Note[])[];
/** `e` / `bFlat`: this chord wants E instead of F, or B flat instead of A, in the children's scale (see clickNote). */
export interface Chord { bass: number; tones: readonly [number, number, number]; e: boolean; bFlat: boolean }
const chord = (bass: number, tones: Chord['tones'], change: '' | 'e' | 'bFlat' = ''): Chord => ({ bass, tones, e: change === 'e', bFlat: change === 'bFlat' });
export const F = chord(41, [65, 69, 72]);
const Dm = chord(50, [62, 65, 69]);
const Bb = chord(46, [62, 65, 70], 'bFlat');
const Gm = chord(43, [62, 67, 70], 'bFlat');
const C = chord(48, [64, 67, 72], 'e');
const Am = chord(45, [64, 69, 72], 'e');
type Chords = readonly (readonly [Chord, Chord])[];

/** Sixteen bars each, in sixteenth steps. */
const BUILD: Tune = [
  [[0, 72], [3, 69], [6, 65], [8, 67], [10, 69], [12, 72]], [[0, 74], [4, 70], [8, 74], [12, 77]],
  [[0, 72], [3, 69], [6, 65], [8, 69], [12, 72]], [[0, 67], [4, 64], [8, 67]],
  [[0, 74], [3, 69], [6, 65], [8, 67], [10, 69], [12, 74]], [[0, 77], [4, 74], [8, 70], [12, 74]],
  [[0, 70], [3, 74], [6, 70], [8, 72], [10, 70], [12, 67]], [[0, 65], [4, 69], [8, 65]],
  [[0, 77], [2, 77], [6, 74], [8, 70], [12, 74]], [[0, 72], [2, 72], [6, 69], [8, 65]],
  [[0, 70], [2, 70], [6, 74], [8, 79], [12, 77]], [[0, 76], [4, 72], [8, 67]],
  [[0, 77], [2, 77], [6, 74], [8, 69], [12, 74]], [[0, 74], [4, 77], [8, 82], [12, 77]],
  [[0, 81], [3, 77], [6, 72], [8, 74], [12, 77]], [[0, 79], [4, 74], [8, 76], [12, 72]],
];
const BUILD_CHORDS: Chords = [
  [F, F], [Bb, Bb], [F, F], [C, C], [Dm, Dm], [Bb, Bb], [Gm, C], [F, F],
  [Bb, Bb], [F, F], [Gm, Gm], [C, C], [Dm, Dm], [Bb, Bb], [F, Dm], [Gm, C],
];
const RIDE: Tune = [
  [[0, 65], [2, 69], [3, 72], [4, 77], [8, 76], [10, 74], [12, 72]], [[0, 69], [4, 72], [8, 65]],
  [[0, 70], [2, 74], [3, 77], [4, 82], [8, 81], [10, 79], [12, 77]], [[0, 79], [4, 76], [8, 72]],
  [[0, 77], [2, 76], [3, 77], [4, 81], [8, 77], [12, 74]], [[0, 77], [4, 74], [8, 70], [12, 74]],
  [[0, 74], [2, 72], [3, 70], [4, 67], [8, 72], [10, 74], [12, 76]], [[0, 77], [6, 72], [8, 77]],
  [[0, 74], [4, 81], [6, 79], [8, 77], [12, 74]], [[0, 76], [4, 72], [8, 69]],
  [[0, 74], [4, 82], [6, 81], [8, 77], [12, 74]], [[0, 72], [4, 69], [8, 65]],
  [[0, 70], [2, 74], [3, 79], [8, 77], [12, 74]], [[0, 76], [4, 79], [8, 84]],
  [[0, 82], [4, 77], [8, 79], [12, 76]], [[0, 77], [4, 72], [8, 77]],
];
const RIDE_CHORDS: Chords = [
  [F, F], [F, F], [Bb, Bb], [C, C], [Dm, Dm], [Bb, Bb], [Gm, C], [F, F],
  [Dm, Dm], [Am, Am], [Bb, Bb], [F, F], [Gm, Gm], [C, C], [Bb, C], [F, F],
];
const PARADE: Tune = [
  [[0, 77], [4, 77], [6, 79], [8, 81], [12, 77]], [[0, 79], [6, 76], [8, 72]],
  [[0, 77], [4, 77], [6, 79], [8, 81], [12, 86]], [[0, 82], [6, 81], [8, 77]],
  [[0, 79], [4, 82], [8, 86], [12, 82]], [[0, 81], [4, 77], [8, 72]],
  [[0, 74], [4, 79], [8, 76], [10, 77], [12, 79]], [[0, 77], [4, 81], [8, 77]],
  [[0, 86], [3, 84], [4, 82], [8, 86], [12, 89]], [[0, 84], [6, 81], [8, 77]],
  [[0, 82], [3, 81], [4, 79], [8, 82], [12, 86]], [[0, 79], [6, 76], [8, 79]],
  [[0, 81], [4, 86], [8, 81], [12, 77]], [[0, 82], [4, 86], [8, 89], [12, 86]],
  [[0, 84], [4, 81], [8, 79], [12, 76]], [[0, 77], [4, 84], [8, 77]],
];
const PARADE_CHORDS: Chords = [
  [F, F], [C, C], [Dm, Dm], [Bb, Bb], [Gm, Gm], [F, F], [Gm, C], [F, F],
  [Bb, Bb], [F, F], [Gm, Gm], [C, C], [Dm, Dm], [Bb, Bb], [F, C], [F, F],
];
/** The first bar lasts as long as the figure takes to come alive. */
const WAKE_CHORDS: Chords = [[C, C], [F, F], [Bb, C], [F, F], [Bb, C]];

type Mood = 'join' | GameState['phase'];
export const TUNES: Record<Mood, { tune: Tune; chords: Chords; bpm: number; swing: number }> = {
  join: { tune: BUILD, chords: BUILD_CHORDS, bpm: 84, swing: 0 },
  build: { tune: BUILD, chords: BUILD_CHORDS, bpm: 104, swing: 0.14 },
  decorate: { tune: BUILD, chords: BUILD_CHORDS, bpm: 88, swing: 0.1 },
  wake: { tune: [[], [], [], [], []], chords: WAKE_CHORDS, bpm: (4 * 60) / WAKE.aliveAt, swing: 0 },
  ride: { tune: RIDE, chords: RIDE_CHORDS, bpm: 132, swing: 0 },
  parade: { tune: PARADE, chords: PARADE_CHORDS, bpm: PARADE_BPM, swing: 0 },
};
/** Layers of the build tune: 0 is melody and bass, 5 the whole band. */
export const buildLayers = (index: number, filled: number): number =>
  Math.max(0, Math.min(5, index + Math.floor(Math.min(0.999, filled) * 4))) || 0;

export class Music {
  private mood: Mood = 'join';
  private wanted: Mood = 'join';
  private index = 0;
  private wantedLayers = 0;
  private layers = 0;
  private readonly seq;
  /** Chords already scheduled, a moment before they are heard. */
  private readonly ahead: { at: number; chord: Chord }[] = [{ at: 0, chord: F }];

  constructor(private readonly synth: Synth) {
    const { bpm, swing } = TUNES.join;
    this.seq = synth.sequencer({ bpm, swing, onStep: (n, t, d) => this.step(n, t, d) });
    synth.whenReady(() => this.seq.start());
  }
  set(mood: Mood, index: number, layers: number): void {
    this.wanted = mood in TUNES ? mood : 'join';
    this.index = index;
    this.wantedLayers = layers;
  }
  /** The chord sounding right now. */
  get chord(): Chord {
    while (this.ahead.length > 1 && this.ahead[1].at <= this.synth.now) this.ahead.shift();
    return this.ahead[0].chord;
  }

  private step(n: number, t: number, d: number): void {
    // A new mood comes in on the next beat, from the top of its tune.
    if (this.wanted !== this.mood && n % 4 === 0) {
      this.mood = this.wanted;
      this.seq.bpm = TUNES[this.mood].bpm;
      this.seq.swing = TUNES[this.mood].swing;
      this.seq.rewind();
      n = 0;
      d = 60 / this.seq.bpm / 4;
    }
    const { tune, chords } = TUNES[this.mood];
    const whole = Math.floor(n / 16);
    // The breath before waking comes once; the vamp after it goes round.
    const bar = this.mood === 'wake' && whole > 0 ? 1 + ((whole - 1) % 4) : whole % tune.length;
    const s = n % 16;
    const c = chords[bar][s < 8 ? 0 : 1];
    if (s % 8 === 0) this.ahead.push({ at: t, chord: c });
    if (this.ahead.length > 16) this.ahead.shift();
    if (s === 0) this.layers = this.wantedLayers;
    const note = tune[bar].find(([at]) => at === s)?.[1];
    const v = 0.9 + 0.1 * Math.cos(n * 2.4); // a hand, not a machine
    switch (this.mood) {
      case 'join': return this.join(s, bar, t, d, c, note);
      case 'build': return this.build(s, bar, Math.floor(whole / tune.length), t, d, c, note, v);
      case 'decorate': return this.decorate(s, bar, t, d, c, note, v);
      case 'wake': return this.wake(s, bar, t, d, c);
      case 'ride': return this.ride(s, bar, t, d, c, note, v);
      case 'parade': return this.parade(s, bar, t, d, c, note, v);
    }
  }

  private join(s: number, bar: number, t: number, d: number, c: Chord, note?: number): void {
    if (s === 0) this.pad(t, d * 16, c, 0.016);
    if (s % 4 === 0) this.marimba(t, c.tones[[0, 1, 2, 1][s / 4]], 0.075);
    if (note && bar >= 8) this.box(t, note + 12, 0.04);
  }

  private build(s: number, bar: number, pass: number, t: number, d: number, c: Chord, note: number | undefined, v: number): void {
    const l = this.layers;
    if (s === 0 || s === 8) this.bass(t, s ? c.bass + (c.bass > 45 ? -5 : 7) : c.bass, d * 3);
    if (s % 8 === 4) this.block(t, 900, 0.05 * v);
    if (note) {
      // Every other time round a clarinet takes the first half, so minutes of it stay fresh.
      if (pass % 2 && bar < 8) this.reed(t, note, d * 3, 0.05);
      else this.marimba(t, note, 0.15 * v);
      if (l >= 3) this.box(t, note + 12, 0.026);
    }
    if (l >= 1 && s % 4 === 2) this.pizz(t, c.tones[((s - 2) / 4 + bar) % 3], 0.06 * v);
    if (l >= 2 && s % 2 === 0) this.shaker(t, (s % 4 === 2 ? 0.035 : 0.018) * v);
    if (l >= 2 && s === 14) this.block(t, 1200, 0.035);
    if (l >= 4) {
      if (s === 0 || s === 8) this.reed(t, c.tones[s ? 1 : 2], d * 6, 0.024);
      if (s % 4 === 0) this.marimba(t, c.tones[(s / 4) % 3] - 12, 0.05);
    }
    if (l >= 5) {
      if (s % 8 === 0) this.kick(t, 0.13);
      if (s % 8 === 4) this.snare(t, 0.035);
      if (s === 7 || s === 15) this.pizz(t, c.tones[2] + 12, 0.03);
    }
  }

  private decorate(s: number, bar: number, t: number, d: number, c: Chord, note: number | undefined, v: number): void {
    if (s === 0) { this.pad(t, d * 16, c, 0.013); this.bass(t, c.bass, d * 6, 0.07); }
    if (s % 4 === 2) this.pizz(t, c.tones[((s - 2) / 4) % 3], 0.035 * v);
    // The tune as question and answer.
    if (note) { if (bar % 4 < 2) this.box(t, note + 12, 0.075 * v); else this.marimba(t, note, 0.125 * v); }
  }

  private wake(s: number, bar: number, t: number, d: number, c: Chord): void {
    if (bar === 0) { // a held breath: a roll that grows
      const grow = (s + 2) / 18;
      this.pizz(t, c.tones[s % 3], 0.11 * grow);
      if (s % 2 === 0) this.kick(t, 0.1 * grow);
      if (s === 0) this.bass(t, c.bass, d * 14);
      return;
    }
    if (s % 8 === 0) this.bass(t, c.bass, d * 3);
    if (s % 8 === 4) for (const m of c.tones) this.pizz(t, m, 0.065);
    if (s % 4 === 2) this.shaker(t, 0.03);
    if (bar % 2 === 0 && s % 4 === 0) this.marimba(t, c.tones[(s / 4) % 3] + 12, 0.1);
  }

  private ride(s: number, bar: number, t: number, d: number, c: Chord, note: number | undefined, v: number): void {
    const hoof = s % 4; // da - da-dum, da - da-dum
    if (hoof !== 1) {
      this.block(t, hoof === 0 ? 520 : hoof === 2 ? 760 : 700, (hoof === 0 ? 0.07 : 0.04) * v);
      this.pizz(t, hoof === 0 ? c.tones[0] : c.tones[hoof - 1], (hoof === 0 ? 0.05 : 0.034) * v);
    }
    if (s % 8 === 0) { this.bass(t, c.bass, d * 3); this.kick(t, 0.13); }
    if (s % 8 === 4) { this.bass(t, c.bass + (c.bass > 45 ? -5 : 7), d * 2.5); this.snare(t, 0.045); }
    if (s % 8 === 0) this.pad(t, d * 8, c, 0.012);
    if (note) {
      if (bar < 8) this.reed(t, note, d * 2.5, 0.055); else this.brass(t, note, d * 2, 0.045);
      this.marimba(t, note, 0.08 * v);
      if (this.index >= 1) this.box(t, note + 12, 0.024);
    }
    if (this.index >= 2 && s % 2 === 0) this.shaker(t, 0.025 * v);
  }

  private parade(s: number, bar: number, t: number, d: number, c: Chord, note: number | undefined, v: number): void {
    if (s % 8 === 0) { this.kick(t, 0.2); this.bass(t, c.bass, d * 3, 0.12); }
    if (s % 8 === 4) { this.bass(t, c.bass + (c.bass > 45 ? -5 : 7), d * 3, 0.1); for (const m of c.tones) this.brass(t, m, d * 1.2, 0.016); }
    if (s % 4 === 0 || s === 6 || s === 14 || (bar % 4 === 3 && s > 8)) this.snare(t, (s % 8 === 4 ? 0.07 : 0.035) * v);
    if (s === 0 && bar % 4 === 0) this.cymbal(t);
    if (s % 4 === 2) for (const m of c.tones) this.pizz(t, m, 0.026);
    if (note) {
      this.brass(t, note - 12, d * 2.5, 0.085);
      this.box(t, note, 0.085 * v);
      if (bar >= 8) this.reed(t, note, d * 2.5, 0.035);
    }
  }

  // Instruments. Priority 1 and 0: effects may steal them, never the other way round.
  private marimba(at: number, m: number, gain: number): void {
    this.synth.tone({ at, freq: midiHz(m), partials: MARIMBA, gain, attack: 0.002, decay: 0.55, send: 0.18, bus: 'music', pan: (m - 72) / 40 });
  }
  private box(at: number, m: number, gain: number): void {
    this.synth.tone({ at, freq: midiHz(m), partials: MUSIC_BOX, gain, attack: 0.002, decay: 1, send: 0.3, bus: 'music', pan: 0.25 });
  }
  private pizz(at: number, m: number, gain: number): void {
    this.synth.tone({ at, freq: midiHz(m), type: 'triangle', gain, attack: 0.003, decay: 0.22, cutoff: 2400, cutoffTo: 500, send: 0.2, bus: 'music', pan: -0.3 });
  }
  private reed(at: number, m: number, length: number, gain: number): void {
    this.synth.tone({
      at, freq: midiHz(m), partials: [{ ratio: 1, gain: 1 }, { ratio: 3, gain: 0.3 }, { ratio: 5, gain: 0.09 }], gain, attack: 0.04, hold: length * 0.5, decay: length,
      vibrato: { rate: 5, depth: 7 }, send: 0.3, bus: 'music', pan: 0.2,
    });
  }
  private brass(at: number, m: number, length: number, gain: number): void {
    this.synth.tone({ at, freq: midiHz(m), type: 'sawtooth', gain, attack: 0.02, hold: length * 0.6, decay: length, cutoff: 1900, cutoffTo: 700, send: 0.25, bus: 'music', pan: -0.1 });
  }
  /** A triangle, not a sine: its third harmonic is what small TV speakers can play. */
  private bass(at: number, m: number, length: number, gain = 0.1): void {
    this.synth.tone({ at, freq: midiHz(m), type: 'triangle', gain, attack: 0.006, decay: Math.max(0.25, length), cutoff: 800, bus: 'music' });
  }
  private pad(at: number, length: number, c: Chord, gain: number): void {
    for (const m of c.tones) {
      this.synth.tone({ at, freq: midiHz(m), type: 'sawtooth', gain, attack: length * 0.3, hold: length * 0.45, decay: length * 0.6, cutoff: 750, send: 0.4, bus: 'music', priority: 0 });
    }
  }
  private block(at: number, hz: number, gain: number): void {
    this.synth.tone({ at, freq: hz, partials: [{ ratio: 1, gain: 1 }, { ratio: 1.52, gain: 0.4, decay: 0.6 }], gain, attack: 0.001, decay: 0.07, send: 0.15, bus: 'music', pan: 0.35, priority: 0 });
  }
  private shaker(at: number, gain: number): void {
    this.synth.noise({ at, gain, attack: 0.012, decay: 0.06, filter: 'highpass', cutoff: 5200, pan: -0.35, bus: 'music', priority: 0 });
  }
  private snare(at: number, gain: number): void {
    this.synth.noise({ at, gain, attack: 0.002, decay: 0.12, filter: 'bandpass', cutoff: 2300, q: 0.6, pan: 0.1, send: 0.1, bus: 'music', priority: 0 });
  }
  private cymbal(at: number): void {
    this.synth.noise({ at, gain: 0.035, attack: 0.004, decay: 0.9, filter: 'highpass', cutoff: 4500, send: 0.2, bus: 'music', priority: 0 });
  }
  private kick(at: number, gain: number): void {
    this.synth.tone({ at, freq: 150, glideTo: 62, glideTime: 0.09, gain, decay: 0.2, bus: 'music' });
  }
}
