/**
 * All the sound of Giant Snowball, on top of shared/web/audio/synth.ts.
 *
 * Everything is in G major. The kids' sounds only use the G pentatonic scale
 * (G A B D E), which fits every chord of the music, so mashing sounds like a tune.
 * Blue is glass (sine chime), orange is wood (kalimba): same notes, same
 * loudness, different material.
 *
 * Levels: music and rolling at the bottom, mashing sounds (snow, plain jumps,
 * empty bag) just above, pickups and bells on top, big moments duck the music.
 */
import { createRng } from '@shared/rng.ts';
import { addRing, midiHz, Synth, type Loop, type Partial_, type ToneOpts, type VoiceOpts } from '@shared/audio/synth.ts';
import {
  ITEM_KINDS, PARTY_BPM,
  BALL_R_MAX, BALL_R_MIN, HALF_WIDTH, ROUND_LENGTH,
  type CreateAudio, type GameAudio, type GameEvent, type GameState, type ItemKind, type KidIndex, type Phase, type Seat,
} from './contract.ts';

export const createAudio: CreateAudio = () => createAudioOn(new Synth(undefined, { musicLevel: MUSIC_LEVEL }));

export const MUSIC_LEVEL = 0.7;

// ---- timbres ---------------------------------------------------------------

const PENTATONIC = [62, 64, 67, 69, 71, 74, 76, 79, 81, 83, 86, 88, 91, 93, 95];
/** Where each kid's climb starts: blue on G5, orange a fourth lower on D5. */
const KID_BASE = [7, 5] as const;
const CLIMB = 7;             // notes up before it plays around the top
const CLIMB_MEMORY = 2.5;    // seconds without a pickup before it starts over

const GLASS: readonly Partial_[] = [
  { ratio: 1, gain: 1 }, { ratio: 3, gain: 0.2, decay: 0.4 }, { ratio: 6.3, gain: 0.07, decay: 0.12 },
];
const WOOD: readonly Partial_[] = [
  { ratio: 1, gain: 1, type: 'triangle' }, { ratio: 2, gain: 0.3, decay: 0.5 }, { ratio: 5.4, gain: 0.16, decay: 0.1 },
];
const CELESTA: readonly Partial_[] = [
  { ratio: 1, gain: 1 }, { ratio: 2, gain: 0.1, decay: 0.6 }, { ratio: 4, gain: 0.16, decay: 0.25 },
];
/** A cast bell: hum, prime, tierce, quint, nominal and above; the low ones ring longest.
 *  The tierce is major, so the two bells stay sweet together. */
const BELL: readonly Partial_[] = [
  { ratio: 0.5, gain: 0.4 }, { ratio: 1, gain: 0.7, decay: 0.8 }, { ratio: 1.002, gain: 0.3, decay: 0.7 },
  { ratio: 1.25, gain: 0.35, decay: 0.5 }, { ratio: 1.5, gain: 0.22, decay: 0.45 }, { ratio: 2, gain: 0.8, decay: 0.42 },
  { ratio: 2.51, gain: 0.25, decay: 0.25 }, { ratio: 3.01, gain: 0.25, decay: 0.2 }, { ratio: 4.1, gain: 0.2, decay: 0.12 },
  { ratio: 5.4, gain: 0.12, decay: 0.07 },
];
const BELL_NOTE = [86, 79] as const; // D6 and G5, a fifth apart

// ---- the tune --------------------------------------------------------------

type Note = readonly [step: number, midi: number];
/** Sixteen bars of 4/4 in sixteenth steps: eight of A, eight of B. */
const MELODY: readonly (readonly Note[])[] = [
  [[0, 86], [3, 83], [6, 79], [8, 81], [12, 83]],
  [[0, 79], [4, 76], [8, 83]],
  [[0, 84], [3, 88], [6, 86], [8, 84], [12, 79]],
  [[0, 81], [4, 78], [8, 81]],
  [[0, 86], [3, 83], [6, 79], [8, 81], [12, 83]],
  [[0, 91], [4, 88], [8, 83]],
  [[0, 84], [3, 83], [6, 81], [8, 78], [11, 81]],
  [[0, 79], [8, 74], [12, 79]],
  [[0, 88], [6, 86], [8, 84], [12, 88]],
  [[0, 86], [6, 83], [8, 79]],
  [[0, 84], [6, 83], [8, 81], [12, 84]],
  [[0, 83], [6, 79], [8, 76]],
  [[0, 79], [4, 84], [8, 88]],
  [[0, 90], [4, 86], [8, 81]],
  [[0, 83], [3, 86], [6, 83], [8, 79], [11, 83]],
  [[0, 81], [4, 84], [8, 86]],
];
type Chord = readonly [bass: number, tones: readonly [number, number, number]];
const G: Chord = [43, [67, 71, 74]];
const Em: Chord = [40, [64, 67, 71]];
const C: Chord = [48, [64, 67, 72]];
const D: Chord = [50, [66, 69, 74]];
const Am: Chord = [45, [64, 69, 72]];
const Bm: Chord = [47, [66, 71, 74]];
/** Two half-bar chords per bar. */
const CHORDS: readonly (readonly [Chord, Chord])[] = [
  [G, G], [Em, Em], [C, C], [D, D], [G, G], [Em, Em], [Am, D], [G, G],
  [C, C], [G, G], [Am, Am], [Em, Em], [C, C], [D, D], [Bm, Em], [Am, D],
];
export const TUNE_BARS = MELODY.length;

type Mood = 'join' | 'roll' | 'arrive' | 'decorate' | 'party';
export const BPM: Record<Mood, number> = { join: 84, roll: 108, arrive: 108, decorate: 100, party: PARTY_BPM };
const SWING: Record<Mood, number> = { join: 0, roll: 0.12, arrive: 0.12, decorate: 0.2, party: 0.1 };
const moodOf = (s: GameState | null): Mood => (s ? s.phase : 'join');

class Music {
  private mood: Mood = 'join';
  private wanted: Mood = 'join';
  private round = 0;
  private readonly seq;
  constructor(private readonly synth: Synth) {
    this.seq = synth.sequencer({ bpm: BPM.join, swing: SWING.join, onStep: (n, t, d) => this.step(n, t, d) });
    synth.whenReady(() => this.seq.start());
  }
  set(mood: Mood, round: number): void { this.wanted = mood; this.round = round; }

  private step(n: number, t: number, d: number): void {
    // A new mood comes in on the next beat, from the top of the tune.
    // (arrive keeps going where the round was.)
    if (this.wanted !== this.mood && n % 4 === 0) {
      const from = this.mood;
      this.mood = this.wanted;
      this.seq.bpm = BPM[this.mood];
      this.seq.swing = SWING[this.mood];
      if (this.mood !== 'arrive') {
        this.seq.rewind();
        n = 0;
        d = 60 / this.seq.bpm / 4;
      }
      if (from !== 'join') this.sleigh(t, 0.09);
    }
    const bar = Math.floor(n / 16) % TUNE_BARS;
    const pass = Math.floor(n / (16 * TUNE_BARS));
    const s = n % 16;
    const chord = CHORDS[bar][s < 8 ? 0 : 1];
    const note = MELODY[bar].find(([at]) => at === s)?.[1];
    const vary = 0.9 + 0.1 * Math.cos(n * 2.4); // a hand, not a machine
    switch (this.mood) {
      case 'join': return this.join(s, bar, t, d, chord, note);
      case 'roll': return this.roll(s, bar, pass, t, d, chord, note, vary);
      case 'arrive': return this.arrive(s, t, d, chord);
      case 'decorate': return this.decorate(s, bar, t, d, chord, note, vary);
      case 'party': return this.party(s, bar, t, d, chord, note, vary);
    }
  }

  private join(s: number, bar: number, t: number, d: number, chord: Chord, note?: number): void {
    if (s === 0) { this.pad(t, d * 16, chord, 0.02); this.sleigh(t, 0.045); }
    if (s % 4 === 0) this.celesta(t, chord[1][[0, 1, 2, 1][s / 4]], 0.045);
    if (note && bar >= 8) this.celesta(t, note, 0.06);
  }

  private roll(s: number, bar: number, pass: number, t: number, d: number, chord: Chord, note: number | undefined, vary: number): void {
    const r = this.round;
    if (s % 4 === 0) this.sleigh(t, (s % 8 === 4 ? 0.085 : 0.055) * vary);
    else if (r >= 1 && s % 4 === 2) this.sleigh(t, 0.03 * vary);
    else if (r >= 2) this.sleigh(t, 0.014 * vary);

    if (s === 0) this.bass(t, chord[0], d * 6);
    if (s === 8) this.bass(t, r >= 1 && chord === CHORDS[bar][0] ? chord[0] + 7 : chord[0], d * 5);
    if (r >= 2 && s === 14) this.bass(t, chord[0] + 12, d * 1.5);

    // Every other time round a flute takes the first half, so a minute of it stays fresh.
    if (note) {
      if (pass % 2 && bar < 8) this.flute(t, note - 12, d * 3.5);
      else this.celesta(t, note, 0.085 * vary);
      if (r >= 2) this.celesta(t, note + 12, 0.022);
    }
    if (r >= 1) {
      if (s === 0 || s === 8) this.pad(t, d * 8, chord, 0.016);
      if (s % 4 === 2) this.pluck(t, chord[1][((s - 2) / 4 + bar) % 3] , 0.034 * vary);
      if (s % 8 === 4) this.brush(t, 0.05);
    }
    if (r >= 2 && s % 2 === 0 && s % 8 !== 4) this.tick(t, 0.02 * vary);
  }

  private arrive(s: number, t: number, d: number, chord: Chord): void {
    if (s % 2 === 0) this.sleigh(t, 0.035 + 0.003 * s);
    if (s === 0 || s === 8) { this.pad(t, d * 8, chord, 0.024); this.bass(t, chord[0], d * 6); }
    if (s % 2 === 0) this.pluck(t, chord[1][(s / 2) % 3] + (s >= 8 ? 12 : 0), 0.035);
  }

  private decorate(s: number, bar: number, t: number, d: number, chord: Chord, note: number | undefined, vary: number): void {
    if (s === 0 || s === 8) this.bass(t, chord[0], d * 2);
    if (s === 4 || s === 12) for (const m of chord[1]) this.pluck(t, m, 0.022);
    if (s % 8 === 4) this.brush(t, 0.03);
    if (s === 0) this.sleigh(t, 0.04);
    // The tune as question and answer between the two kids' timbres.
    if (note) {
      if (bar % 4 < 2) this.celesta(t, note, 0.07 * vary); else this.pluck(t, note - 12, 0.08 * vary);
    }
  }

  private party(s: number, bar: number, t: number, d: number, chord: Chord, note: number | undefined, vary: number): void {
    if (s % 8 === 0) this.kick(t);
    if (s % 8 === 4) { this.brush(t, 0.08); this.clap(t); }
    if (s % 2 === 0) this.sleigh(t, (s % 4 === 0 ? 0.075 : 0.035) * vary);
    if (s % 4 === 0) this.bass(t, chord[0] + (s % 8 === 4 ? 12 : 0), d * 2.5);
    if (s % 4 === 2) for (const m of chord[1]) this.pluck(t, m, 0.026);
    if (s === 0 || s === 8) this.pad(t, d * 8, chord, 0.016);
    if (note) {
      this.celesta(t, note, 0.09 * vary);
      if (bar >= 8) this.flute(t, note - 12, d * 3); else this.pluck(t, note - 12, 0.05);
    }
  }

  // Instruments. Priority 1: effects may steal them, never the other way round.
  private celesta(at: number, m: number, gain: number): void {
    this.synth.tone({ at, freq: midiHz(m), partials: CELESTA, gain, attack: 0.002, decay: 1.1, send: 0.3, bus: 'music', pan: (m - 81) / 40 });
  }
  private pluck(at: number, m: number, gain: number): void {
    this.synth.tone({ at, freq: midiHz(m), partials: WOOD, gain, decay: 0.4, send: 0.2, bus: 'music', pan: -0.25 });
  }
  private flute(at: number, m: number, length: number): void {
    this.synth.tone({
      at, freq: midiHz(m), type: 'triangle', gain: 0.055, attack: 0.05, hold: length * 0.5, decay: length,
      cutoff: 1800, vibrato: { rate: 5, depth: 9 }, send: 0.35, bus: 'music', pan: 0.2,
    });
  }
  /** A triangle, not a sine: its third harmonic is what small TV speakers can play. */
  private bass(at: number, m: number, length: number): void {
    this.synth.tone({ at, freq: midiHz(m), type: 'triangle', gain: 0.1, attack: 0.012, hold: length * 0.3, decay: length, cutoff: 700, bus: 'music' });
  }
  private pad(at: number, length: number, chord: Chord, gain: number): void {
    for (const m of chord[1]) {
      this.synth.tone({ at, freq: midiHz(m), type: 'sawtooth', gain, attack: length * 0.3, hold: length * 0.45, decay: length * 0.6, cutoff: 750, send: 0.4, bus: 'music', priority: 0 });
    }
  }
  private sleigh(at: number, gain: number): void {
    this.synth.sample('sleigh', { at, gain, rate: 0.97 + ((at * 7) % 1) * 0.06, pan: 0.3, send: 0.1, bus: 'music', priority: 0 });
  }
  private brush(at: number, gain: number): void {
    this.synth.noise({ at, gain, attack: 0.03, decay: 0.16, filter: 'bandpass', cutoff: 3200, q: 0.6, pan: -0.2, bus: 'music', priority: 0 });
  }
  private tick(at: number, gain: number): void {
    this.synth.noise({ at, gain, attack: 0.002, decay: 0.05, filter: 'highpass', cutoff: 6000, pan: -0.3, bus: 'music', priority: 0 });
  }
  private kick(at: number): void {
    this.synth.tone({ at, freq: 150, glideTo: 62, glideTime: 0.09, gain: 0.2, decay: 0.22, bus: 'music' });
  }
  private clap(at: number): void {
    for (const delay of [0, 0.011, 0.024]) {
      this.synth.noise({ at, delay, gain: 0.05, attack: 0.001, decay: 0.09, filter: 'bandpass', cutoff: 1500, q: 1.1, send: 0.2, bus: 'music', priority: 0 });
    }
  }
}

// ---- effects ---------------------------------------------------------------

/** The three continuous sounds: the ball's body, the snow it crunches, and the sleds. */
class Rolling {
  private body: Loop | null = null;
  private crunch: Loop | null = null;
  private sleds: Loop[] = [];
  constructor(synth: Synth) {
    synth.whenReady(() => {
      this.body = synth.loop({ source: 'brown', cutoff: 200 });
      this.crunch = synth.loop({ source: { baked: 'crunch' }, filter: 'bandpass', cutoff: 1200, q: 0.5 });
      this.sleds = [2600, 1900].map((cutoff) => synth.loop({ source: 'white', filter: 'bandpass', cutoff, q: 0.8 }));
    });
  }
  update(state: GameState | null, paused: boolean): void {
    const moving = !!state && !paused && (state.phase === 'roll' || state.phase === 'arrive');
    if (!state || !moving) {
      for (const l of [this.body, this.crunch, ...this.sleds]) l?.set({ gain: 0 }, 0.08);
      return;
    }
    const b = state.ball;
    const speed = Math.min(1.4, Math.hypot(b.vs, b.vx) / 12);
    const size = Math.max(0, Math.min(1, (b.r - BALL_R_MIN) / (BALL_R_MAX - BALL_R_MIN)));
    // One slow "whomp" per turn of the ball, so a big ball sounds heavy.
    const turn = 1 + (0.15 + 0.25 * size) * Math.sin(b.roll / b.r);
    const pan = place(b.x) * 0.5;
    this.body?.set({
      gain: 0.21 * speed * (0.45 + 0.55 * size) * turn,
      cutoff: (430 - 210 * size) * (0.6 + 0.4 * speed), rate: 1.15 - 0.4 * size, pan,
    });
    this.crunch?.set({ gain: 0.09 * speed * turn, cutoff: 1900 - 900 * size, rate: 0.5 + 0.55 * speed, pan });
    state.sleds.forEach((k, i) => {
      const glide = k.present && !k.airborne ? 0.006 + 0.016 * Math.min(1, Math.abs(k.vx) / 8) : 0;
      this.sleds[i]?.set({ gain: glide * Math.min(1, speed), pan: place(k.x) });
    });
  }
}
/** Position on the hill to stereo; never fully to one side. */
const place = (x: number): number => Math.max(-0.6, Math.min(0.6, (x / HALF_WIDTH) * 0.6));

export function createAudioOn(synth: Synth): GameAudio {
  const random = createRng(7);
  /** Pitch factor of up to +-`cents`. */
  const wobble = (cents: number): number => 2 ** (((random() * 2 - 1) * cents) / 1200);

  bakeSounds(synth);
  const music = new Music(synth);
  const rolling = new Rolling(synth);
  const climb = [{ n: 0, at: -99 }, { n: 0, at: -99 }];
  const sticks = [0, 0];
  let paused = false;
  let complained = false;

  /** A note in a kid's own voice. The gains make the two equally loud (see render-audio). */
  function kidNote(kid: KidIndex, midi: number, gain: number, o: Partial<ToneOpts> = {}): void {
    synth.tone({
      freq: midiHz(midi) * wobble(6), partials: kid === 0 ? GLASS : WOOD, gain: gain * KID_LEVEL[kid],
      attack: 0.002, decay: 0.6, send: 0.22, priority: 2, ...o,
    });
  }
  const scale = (i: number): number => PENTATONIC[Math.max(0, Math.min(PENTATONIC.length - 1, i))];

  function item(kid: KidIndex, kind: ItemKind, pan: number): void {
    const c = climb[kid];
    c.n = synth.now - c.at > CLIMB_MEMORY ? 0 : c.n + 1;
    c.at = synth.now;
    const step = c.n <= CLIMB ? c.n : CLIMB - 2 + (c.n % 3);
    const m = scale(KID_BASE[kid] + step);
    kidNote(kid, m, 0.25, { pan });
    kidNote(kid, m + 12, 0.07, { pan, delay: 0.06, decay: 0.4 });
    accent(kind, 0.055, { pan, delay: 0.05 });
  }

  /** What the thing itself says, quietly behind the note. */
  function accent(kind: ItemKind, gain: number, v: VoiceOpts): void {
    const base = { ...v, gain, priority: 0 };
    const w = wobble(60);
    switch (kind) {
      case 'duck': // quack, quack
        for (const d of [0, 0.13]) synth.tone({ ...base, delay: (v.delay ?? 0) + d, type: 'sawtooth', freq: 520 * w, glideTo: 330 * w, decay: 0.11, filter: 'bandpass', cutoff: 1100, q: 3, gain: gain * 1.8 });
        break;
      case 'banana': synth.tone({ ...base, freq: 900 * w, glideTo: 340 * w, decay: 0.28 }); break;
      case 'carrot': synth.sample('crunch', { ...base, gain: gain * 1.5, decay: 0.09, rate: 1.3 * w }); break;
      case 'button': for (const d of [0, 0.05]) synth.tone({ ...base, delay: (v.delay ?? 0) + d, freq: 2100 * w, decay: 0.03 }); break;
      case 'glasses': synth.tone({ ...base, freq: 3100 * w, decay: 0.35, gain: gain * 0.6 }); break;
      case 'star': for (let i = 0; i < 3; i++) synth.tone({ ...base, delay: (v.delay ?? 0) + i * 0.05, freq: midiHz(98 + [0, 5, 9][i]), decay: 0.25, gain: gain * 0.6, send: 0.4 }); break;
      case 'flower': synth.tone({ ...base, freq: 700 * w, glideTo: 1250 * w, attack: 0.03, decay: 0.2 }); break;
      case 'hat': synth.tone({ ...base, freq: 240 * w, glideTo: 170, decay: 0.12, type: 'triangle', gain: gain * 1.6 }); break;
      case 'scarf': case 'mitten': // soft wool
        synth.noise({ ...base, attack: 0.03, decay: 0.14, filter: 'bandpass', cutoff: kind === 'scarf' ? 1500 : 900, q: 0.9, gain: gain * 1.5 });
        break;
    }
  }

  function bump(e: Extract<GameEvent, { type: 'bump' }>): void {
    if (!synth.allow(`bump${e.who}`, 0.18)) return;
    const pan = place(e.x);
    // The ball is big and round; each kid's bump squeaks like a toy, blue higher.
    const p = (e.who === 'ball' ? 0.62 : e.who === 0 ? 1.35 : 1.05) * wobble(90);
    const gain = e.who === 'ball' ? 0.24 : 0.17;
    switch (e.what) {
      case 'tree': // boi-oi-oing, and the snow falls off the branches
        synth.tone({ freq: 210 * p, glideTo: 330 * p, glideTime: 0.3, type: 'triangle', vibrato: { rate: 15, depth: 260 }, gain: gain * 1.2, decay: 0.6, pan, priority: 2 });
        synth.noise({ delay: 0.08, gain: 0.07, attack: 0.05, decay: 0.35, cutoff: 1600, cutoffTo: 500, pan });
        break;
      case 'rock': // a coconut: bonk
        synth.tone({ freq: 620 * p, glideTo: 380 * p, glideTime: 0.05, partials: WOOD, gain: gain * 1.15, decay: 0.2, pan, send: 0.15, priority: 2 });
        synth.tone({ delay: 0.13, freq: 470 * p, glideTo: 330 * p, glideTime: 0.05, partials: WOOD, gain: gain * 0.5, decay: 0.15, pan });
        break;
      case 'wall': // ice: tonk
        synth.tone({ freq: 900 * p, partials: [{ ratio: 1, gain: 1 }, { ratio: 2.76, gain: 0.4, decay: 0.4 }], gain, decay: 0.28, pan, send: 0.25, priority: 2 });
        break;
      case 'edge': // a pillow of snow
        synth.noise({ gain: gain * 2.4, attack: 0.015, decay: 0.34, cutoff: 900, cutoffTo: 250, pan });
        break;
    }
    if (e.who !== 'ball') synth.tone({ delay: 0.03, freq: 850 * p, glideTo: 1250 * p, glideTime: 0.06, gain: 0.05, decay: 0.13, pan });
  }

  /** A run of pentatonic notes; `kids` alternates both timbres. */
  function shower(from: number, count: number, gap: number, gain: number, delay = 0): void {
    for (let i = 0; i < count; i++) {
      kidNote((i % 2) as KidIndex, scale(from + i), gain, { delay: delay + i * gap, pan: i % 2 ? 0.4 : -0.4, send: 0.45, decay: 0.7 });
    }
  }
  /** A warm brass-like chord. */
  function horns(notes: readonly number[], gain: number, hold: number, delay = 0): void {
    for (const m of notes) {
      synth.tone({ delay, freq: midiHz(m), type: 'sawtooth', gain, attack: 0.03, hold, decay: 0.35, cutoff: 900, cutoffTo: 500, send: 0.3, priority: 3 });
    }
  }
  function thump(gain: number, delay = 0): void {
    synth.tone({ delay, freq: 190, glideTo: 70, glideTime: 0.14, type: 'triangle', gain, decay: 0.4, priority: 3 });
    synth.noise({ delay, gain: gain * 0.7, attack: 0.004, decay: 0.3, cutoff: 1100, cutoffTo: 220, priority: 2 });
  }

  function phase(p: Phase, round: number): void {
    switch (p) {
      case 'roll': // off we go: three calls, higher every round
        [67, 71, 74].forEach((m, i) => horns([m + [0, 2, 5][round % 3]].map(inKey), 0.12, i === 2 ? 0.35 : 0.06, i * 0.15));
        break;
      case 'arrive':
        synth.noise({ gain: 0.26, attack: 0.9, decay: 0.7, filter: 'bandpass', cutoff: 400, cutoffTo: 2200, q: 1.2, send: 0.2 });
        break;
      case 'decorate':
        horns([67, 71, 74], 0.06, 0.4);
        shower(7, 6, 0.08, 0.1, 0.15);
        break;
      case 'party':
        horns([67, 74], 0.07, 0.1);
        horns([69, 76], 0.07, 0.1, 0.2);
        horns([71, 74, 79], 0.07, 0.6, 0.4);
        break;
    }
  }

  function play(e: GameEvent, ballR: number): void {
    switch (e.type) {
      case 'snow': { // fwump, deeper as the ball grows
        if (!synth.allow('snow', 0.1)) return;
        const deep = Math.max(0.5, 1.25 - 0.22 * ballR) * wobble(80);
        const pan = place(e.x) * 0.6;
        synth.noise({ gain: 0.26, attack: 0.012, decay: 0.24, cutoff: 1500 * deep, cutoffTo: 350, pan, priority: 0 });
        synth.tone({ freq: 190 * deep, glideTo: 300 * deep, glideTime: 0.1, gain: 0.18, attack: 0.01, decay: 0.18, pan, priority: 0 });
        return;
      }
      case 'item': return item(e.kid, e.kind, place(e.x));
      case 'bump': return bump(e);
      case 'heave': // hhhup!
        if (!synth.allow('heave', 0.15)) return;
        synth.noise({ gain: 0.26, attack: 0.07, decay: 0.3, filter: 'bandpass', cutoff: 350, cutoffTo: 1500, q: 1, priority: 2 });
        synth.tone({ freq: 120 * wobble(50), glideTo: 260, glideTime: 0.22, type: 'triangle', gain: 0.3, attack: 0.02, decay: 0.42, priority: 2 });
        return;
      case 'turbo': // fiuuum
        if (!synth.allow(`turbo-${e.who}`, 0.4)) return;
        synth.noise({ gain: 0.2, attack: 0.05, decay: 0.7, filter: 'bandpass', cutoff: 500, cutoffTo: 3200, q: 1.2, pan: place(e.x), priority: 2 });
        synth.tone({ freq: 220 * wobble(30), glideTo: 880, glideTime: 0.45, type: 'sawtooth', gain: 0.07, attack: 0.02, decay: 0.6, pan: place(e.x), send: 0.2, priority: 2 });
        return;
      case 'wallBreak':
        synth.duck(5, 0.7);
        thump(0.26);
        synth.sample('shatter', { gain: 0.3, rate: wobble(100), pan: place(e.x) * 0.5, send: 0.3, priority: 3 });
        return;
      case 'bell':
        synth.duck(4, 0.8);
        synth.tone({ freq: midiHz(BELL_NOTE[e.kid]), partials: BELL, gain: 0.13 * BELL_LEVEL[e.kid], attack: 0.001, decay: 3.2, pan: place(e.x), send: 0.3, priority: 3 });
        synth.noise({ gain: 0.05, attack: 0.001, decay: 0.03, filter: 'bandpass', cutoff: 3500, q: 1, pan: place(e.x) });
        return;
      case 'gateOpen': // the ice slides open and the way is clear
        synth.duck(5, 1);
        synth.noise({ gain: 0.09, attack: 0.25, decay: 0.7, filter: 'bandpass', cutoff: 900, cutoffTo: 5000, q: 1.5, send: 0.3 });
        [67, 71, 74, 79, 83, 86].forEach((m, i) => kidNote((i % 2) as KidIndex, m, 0.13, { delay: 0.1 + i * 0.075, decay: 0.9, send: 0.4 }));
        return;
      case 'jump': {
        const f = (e.kid === 0 ? 392 : 294) * wobble(40);
        const v = { type: 'triangle' as const, attack: 0.01, priority: 1, pan: e.kid === 0 ? -0.2 : 0.2 };
        if (e.ramp) { // wheee
          synth.tone({ ...v, freq: f, glideTo: f * 3, glideTime: 0.5, gain: 0.15, hold: 0.2, decay: 0.45, vibrato: { rate: 9, depth: 45 }, send: 0.25, priority: 2 });
        } else if (synth.allow(`jump${e.kid}`, 0.16)) {
          synth.tone({ ...v, freq: f, glideTo: f * 1.9, glideTime: 0.12, gain: 0.13, decay: 0.2 });
        }
        return;
      }
      case 'land':
        if (!synth.allow(`land${e.kid}`, 0.16)) return;
        synth.noise({ gain: 0.17, attack: 0.006, decay: 0.18, cutoff: 1300, cutoffTo: 400, pan: place(e.x), priority: 0 });
        synth.tone({ freq: (e.kid === 0 ? 235 : 196) * wobble(40), glideTo: 130, glideTime: 0.08, gain: 0.13, decay: 0.15, pan: place(e.x), priority: 0 });
        return;
      case 'twinJump':
        synth.duck(7, 1.6);
        shower(3, 12, 0.06, 0.13);
        for (let i = 0; i < 14; i++) {
          synth.tone({ delay: 0.35 + i * 0.07 + random() * 0.04, freq: midiHz(scale(9 + Math.floor(random() * 6)) + 12), gain: 0.035, decay: 0.45, pan: random() * 1.4 - 0.7, send: 0.6, priority: 0 });
        }
        return;
      case 'phase': return phase(e.phase, e.round);
      case 'stack': { // three thumps that build one chord
        synth.duck(6, 0.8);
        thump(0.36);
        const up = [55, 59, 62][e.index % 3];
        horns([up, up + 12], 0.09, 0.4, 0.05);
        kidNote(0, up + 24, 0.1, { delay: 0.12, decay: 1 });
        kidNote(1, up + 24, 0.1, { delay: 0.12, decay: 1 });
        return;
      }
      case 'stick': { // pop! and the next note of that kid's little tune
        synth.tone({ freq: 320 * wobble(60), glideTo: 950, glideTime: 0.045, gain: 0.16, attack: 0.003, decay: 0.07, priority: 2 });
        const n = sticks[e.kid]++;
        kidNote(e.kid, scale(KID_BASE[e.kid] + [0, 2, 1, 3, 2, 4, 3, 5][n % 8]), 0.17, { delay: 0.05 });
        accent(e.kind, 0.055, { delay: 0.1 });
        return;
      }
      case 'emptyBag': { // a friendly poof
        if (!synth.allow(`empty${e.kid}`, 0.3)) return;
        const f = (e.kid === 0 ? 330 : 262) * wobble(80);
        synth.noise({ gain: 0.11, attack: 0.02, decay: 0.2, cutoff: 1400, cutoffTo: 400, priority: 0 });
        synth.tone({ freq: f, glideTo: f * 1.25, type: 'triangle', gain: 0.09, attack: 0.02, decay: 0.18, vibrato: { rate: 22, depth: 120 }, priority: 0 });
        return;
      }
      case 'alive': // a shimmer, then he giggles: ho-ho-ho
        synth.duck(8, 2);
        shower(2, 13, 0.07, 0.11);
        [0, 0.2, 0.4, 0.64].forEach((d, i) => {
          const f = [294, 330, 294, 392][i];
          synth.tone({ delay: 0.95 + d, freq: f * 1.25, glideTo: f, glideTime: 0.12, type: 'sawtooth', gain: 0.17, attack: 0.02, decay: i === 3 ? 0.4 : 0.17, filter: 'bandpass', cutoff: 650, q: 1.2, send: 0.2, priority: 3 });
        });
        return;
    }
  }

  return {
    unlock: () => synth.unlock(),
    setMuted: (on) => synth.setMuted(on),
    join(seat: Seat) {
      if (seat === 0) horns([55, 62], 0.1, 0.12);
      if (seat === 0) return horns([59, 67], 0.1, 0.25, 0.16);
      const kid = (seat - 1) as KidIndex;
      [0, 2, 3].forEach((up, i) => kidNote(kid, scale(KID_BASE[kid] + up), 0.2, { delay: i * 0.1, pan: kid ? 0.3 : -0.3 }));
    },
    update(state, events, nowPaused) {
      try {
        if (nowPaused !== paused) {
          paused = nowPaused;
          synth.setLevel('music', MUSIC_LEVEL * (paused ? 0.35 : 1), 0.15);
        }
        music.set(moodOf(state), state?.round ?? 0);
        rolling.update(state, paused);
        for (const e of events) play(e, state?.ball.r ?? BALL_R_MIN);
        synth.tick();
      } catch (err) { // sound must never stop the game
        if (!complained) console.warn('audio:', err);
        complained = true;
      }
    },
  };
}

const KID_LEVEL = [0.9, 1.1] as const;
const BELL_LEVEL = [0.94, 1.06] as const;
/** The nearest note up that is in G major. */
const inKey = (m: number): number => ([1, 3, 5, 8, 10].includes(m % 12) ? m + 1 : m);

function bakeSounds(synth: Synth): void {
  // Sleigh bells: a handful of tiny bells, none of them struck at quite the same time.
  synth.bake('sleigh', 0.32, (d, rate) => {
    const r = createRng(3);
    for (let k = 0; k < 26; k++) {
      const at = Math.floor(r() * r() * 0.05 * rate);
      const w = (2 * Math.PI * (3400 + r() * 5200)) / rate;
      const tau = (0.02 + r() * 0.045) * rate;
      const g = 0.4 + r() * 0.6;
      addRing(d, at, w, tau, g);
    }
  });
  // Packed snow under the ball: thousands of soft little cracks.
  synth.bake('crunch', 2.3, (d, rate) => {
    const r = createRng(4);
    for (let k = 0; k < d.length / 220; k++) {
      const at = Math.floor(r() * d.length);
      const n = Math.min(d.length - at, Math.floor((0.002 + r() * 0.008) * rate));
      const g = r() ** 2;
      let y = 0;
      for (let i = 0; i < n; i++) {
        y += (r() * 2 - 1 - y) * 0.35;
        d[at + i] += g * y * Math.sin((Math.PI * i) / n);
      }
    }
  }, true);
  // An ice wall: one crack, then glassy pieces tinkling down.
  synth.bake('shatter', 1.1, (d, rate) => {
    const r = createRng(5);
    for (let i = 0; i < 0.12 * rate; i++) d[i] += (r() * 2 - 1) * 1.4 * Math.exp(-i / (0.018 * rate));
    for (let k = 0; k < 46; k++) {
      const at = Math.floor(r() ** 1.7 * 0.75 * rate);
      const w = (2 * Math.PI * (1500 + r() * 4200)) / rate;
      const tau = (0.012 + r() * 0.05) * rate;
      const g = (0.15 + r() * 0.5) * (1 - at / d.length);
      addRing(d, at, w, tau, g);
    }
    const fade = Math.floor(0.1 * rate);
    for (let i = 0; i < fade; i++) d[d.length - 1 - i] *= i / fade;
  });
}

// ---- what tools/render-audio.mjs renders (never imported by the game) --------

export interface AudioCue {
  name: string;
  group: string;
  seconds: number;
  /** Called about 60 times per second of audio, first at t = 0. */
  drive: (audio: GameAudio, t: number, frame: number) => void;
  /** Where a loop starts over, to inspect the joint. */
  seams?: number[];
}

export function audioCues(): AudioCue[] {
  const state = (over: Partial<GameState> = {}, speed = 0, r = 2): GameState => ({
    seed: 1, time: 0, phase: 'roll', phaseTime: 0, round: 0, things: [],
    ball: { s: 0, x: 0, vs: speed, vx: 0, r, roll: 0, heave: 0, heaveCooldown: 0, bump: 0, turbo: 0 },
    sleds: [0, 1].map(() => ({ present: true, s: 0, x: 0, h: 0, vx: 0, vh: 0, airborne: false, spin: 0, turbo: 0, wobble: 0, bag: [] })) as unknown as GameState['sleds'],
    snowman: { radii: [], turn: 0, stuck: [], cursor: [{ x: 0, v: 0 }, { x: 0, v: 0 }] }, stars: 0, heaps: 0, done: false, ...over,
  });
  const cues: AudioCue[] = [];
  /** Effects alone: music would hide them, so these cues mute it (see the tool). */
  const fx = (name: string, seconds: number, at: Record<number, GameEvent[]>): void => {
    const todo = Object.entries(at).map(([t, events]) => ({ t: Number(t), events }));
    cues.push({
      name, group: 'fx', seconds,
      drive: (a, t, frame) => a.update(state(), todo.filter((x) => Math.round(x.t * 60) === frame && t >= 0).flatMap((x) => x.events), false),
    });
  };
  const every = (from: number, to: number, gap: number, e: (i: number) => GameEvent[]): Record<number, GameEvent[]> =>
    Object.fromEntries(Array.from({ length: Math.round((to - from) / gap) }, (_, i) => [from + i * gap, e(i)]));
  const at = { s: 0, x: 0, h: 0 };

  for (const kid of [0, 1] as const) {
    const who = ['blue', 'orange'][kid];
    cues.push({ name: `join-${who}`, group: 'fx', seconds: 1.5, drive: (a, _t, f) => { if (f === 0) a.join((kid + 1) as Seat); } });
    fx(`item-${who}`, 1.2, { 0: [{ type: 'item', kid, kind: 'mitten', ...at }] });
    fx(`item-climb-${who}`, 5, every(0, 4, 0.4, (i) => [{ type: 'item', kid, kind: ITEM_KINDS[i % ITEM_KINDS.length], ...at }]));
    fx(`bell-${who}`, 3.5, { 0: [{ type: 'bell', kid, s: 0, x: 0 }] });
    fx(`jump-${who}`, 0.6, { 0: [{ type: 'jump', kid, ramp: false }] });
    fx(`ramp-${who}`, 1.2, { 0: [{ type: 'jump', kid, ramp: true }] });
    fx(`land-${who}`, 0.6, { 0: [{ type: 'land', kid, s: 0, x: 0 }] });
    fx(`stick-${who}`, 1.2, { 0: [{ type: 'stick', kid, kind: 'mitten' }] });
    fx(`empty-${who}`, 0.6, { 0: [{ type: 'emptyBag', kid }] });
    fx(`mash-${who}`, 4, every(0, 3.5, 1 / 7, () => [{ type: 'jump', kid, ramp: false }, { type: 'land', kid, s: 0, x: 0 }, { type: 'emptyBag', kid }]));
  }
  cues.push({ name: 'join-grownup', group: 'fx', seconds: 1.5, drive: (a, _t, f) => { if (f === 0) a.join(0); } });
  for (const what of ['tree', 'rock', 'wall', 'edge'] as const) {
    fx(`bump-${what}`, 3, Object.fromEntries((['ball', 0, 1] as const).map((who, i) => [i * 0.9, [{ type: 'bump', what, who, s: 0, x: 0 }]])));
  }
  fx('item-kinds', 10.5, every(0, 10, 1, (i) => [{ type: 'item', kid: (i % 2) as KidIndex, kind: ITEM_KINDS[i], ...at }]));
  cues.push({ // a heap every 0.4 s, under a growing ball
    name: 'snow', group: 'fx', seconds: 2.5,
    drive: (a, _t, f) => a.update(state({}, 0, 0.9 + Math.floor(f / 24) * 0.6), f % 24 === 0 && f < 120 ? [{ type: 'snow', s: 0, x: 0, r: 0.9 }] : [], false),
  });
  fx('heave', 1, { 0: [{ type: 'heave' }] });
  fx('wall-break', 2, { 0: [{ type: 'wallBreak', s: 0, x: 0 }] });
  fx('gate-open', 2.5, { 0: [{ type: 'gateOpen', s: 0 }] });
  fx('turbo', 1.5, { 0: [{ type: 'turbo', who: 'ball', s: 0, x: 0 }] });
  fx('twin-jump', 3, { 0: [{ type: 'twinJump', s: 0 }] });
  fx('stack', 5, every(0, 4.5, 1.5, (index) => [{ type: 'stack', index }]));
  fx('alive', 3.5, { 0: [{ type: 'alive' }] });
  (['roll', 'arrive', 'decorate', 'party'] as const).forEach((p) => fx(`phase-${p}`, 2.5, { 0: [{ type: 'phase', phase: p, round: 0 }] }));

  for (const [name, r] of [['small', 0.9], ['big', 3.2]] as const) {
    cues.push({
      name: `rolling-${name}`, group: 'fx', seconds: 8, // speeds up from 0 to full
      drive: (a, t) => { const s = state({}, Math.min(12, t * 2.4), r); s.ball.roll = t * t * 1.2; a.update(s, [], false); },
    });
  }

  const loop = (bpm: number): number => (TUNE_BARS * 16 * 15) / bpm;
  const song = (name: string, s: GameState | null, bpm: number, seconds = loop(bpm) + 6): void => {
    cues.push({ name: `music-${name}`, group: 'music', seconds, seams: [0.05 + loop(bpm)], drive: (a) => a.update(s, [], false) });
  };
  song('join', null, BPM.join);
  for (const round of [0, 1, 2]) song(`roll-${round + 1}`, state({ round }), BPM.roll);
  song('arrive', state({ phase: 'arrive' }), BPM.arrive, 6);
  song('decorate', state({ phase: 'decorate' }), BPM.decorate);
  song('party', state({ phase: 'party' }), BPM.party);

  // Everything at once: last round, big fast ball, both kids mashing.
  cues.push({
    name: 'mix-busy', group: 'mix', seconds: 16,
    drive: (a, t, f) => {
      const s = state({ round: 2 }, 13, 3.2);
      s.ball.roll = t * 13;
      const e: GameEvent[] = [];
      if (f > 60) {
        if (f % 14 === 0) e.push({ type: 'item', kid: 0, kind: ITEM_KINDS[(f / 14) % 10], s: 0, x: -5, h: 0 });
        if (f % 16 === 0) e.push({ type: 'item', kid: 1, kind: ITEM_KINDS[(f / 16) % 10], s: 0, x: 5, h: 0 });
        if (f % 11 === 0) e.push({ type: 'snow', s: 0, x: 0, r: 3 });
        if (f % 20 === 0) e.push({ type: 'jump', kid: 0, ramp: f % 60 === 0 }, { type: 'land', kid: 1, s: 0, x: 4 });
        if (f % 70 === 0) e.push({ type: 'bump', what: 'tree', who: 'ball', s: 0, x: 2 }, { type: 'bump', what: 'rock', who: 1, s: 0, x: 4 });
        if (f % 240 === 0) e.push({ type: 'heave' }, { type: 'wallBreak', s: 0, x: 0 }, { type: 'twinJump', s: 0 });
        if (f % 300 === 0) e.push({ type: 'bell', kid: 0, s: 0, x: -6 }, { type: 'bell', kid: 1, s: 0, x: 6 }, { type: 'gateOpen', s: 0 });
      }
      a.update(s, e, false);
    },
  });
  // An ordinary stretch of round 2, the way it plays most of the time.
  cues.push({
    name: 'mix-typical', group: 'mix', seconds: 20,
    drive: (a, t, f) => {
      const s = state({ round: 1 }, ROUND_LENGTH / 60, 2);
      s.ball.roll = t * 10.7;
      const e: GameEvent[] = [];
      if (f > 60 && f % 80 === 0) e.push({ type: 'item', kid: ((f / 80) % 2) as KidIndex, kind: ITEM_KINDS[(f / 80) % 10], s: 0, x: f % 160 ? 5 : -5, h: 0 });
      if (f % 95 === 0) e.push({ type: 'snow', s: 0, x: 0, r: 2 });
      if (f % 330 === 329) e.push({ type: 'bump', what: 'tree', who: 'ball', s: 0, x: 2 });
      a.update(s, e, false);
    },
  });
  return cues;
}
