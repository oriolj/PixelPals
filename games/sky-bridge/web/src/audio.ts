/**
 * All the sound of Sky Bridge, on top of shared/web/audio/synth.ts.
 *
 * Everything is in D major. What the players set off only uses the D pentatonic scale
 * (D E F# A B), which fits every chord of the music, so mashing sounds like a tune.
 * Blue is glass (sine chime), orange is a kalimba an octave lower, the grown-up is a
 * round marimba. The two children are equally loud (measured with render-audio).
 *
 * Levels: music, wheels and wind at the bottom, mashing sounds just above, the bridge
 * and the gems on top; big moments duck the music.
 */
import { createRng } from '@shared/rng.ts';
import { addRing, midiHz, Synth, type Loop, type Partial_, type ToneOpts } from '@shared/audio/synth.ts';
import {
  PARTY_BPM, SLIDE_SECONDS, TREASURE,
  type Block, type CreateAudio, type GameAudio, type GameEvent, type GameState, type KidIndex, type Phase,
  type Seat, type Stripe, type ToyKind,
} from './contract.ts';

export const createAudio: CreateAudio = () => createAudioOn(new Synth(undefined, { musicLevel: MUSIC_LEVEL }));

export const MUSIC_LEVEL = 0.7;

// ---- timbres ---------------------------------------------------------------

const DEGREES = [0, 2, 4, 7, 9];
/** Note i of the D pentatonic scale, 0 = D5. */
const penta = (i: number): number => 74 + 12 * Math.floor(i / 5) + DEGREES[((i % 5) + 5) % 5];

const GLASS: readonly Partial_[] = [
  { ratio: 1, gain: 1 }, { ratio: 2.99, gain: 0.18, decay: 0.4 }, { ratio: 6.2, gain: 0.06, decay: 0.12 },
];
const WOOD: readonly Partial_[] = [
  { ratio: 1, gain: 1, type: 'triangle' }, { ratio: 2, gain: 0.35, decay: 0.5 }, { ratio: 5.4, gain: 0.15, decay: 0.1 },
];
const MARIMBA: readonly Partial_[] = [
  { ratio: 1, gain: 1 }, { ratio: 2, gain: 0.3, decay: 0.7 }, { ratio: 3.9, gain: 0.25, decay: 0.2 },
];
const CELESTA: readonly Partial_[] = [
  { ratio: 1, gain: 1 }, { ratio: 2, gain: 0.12, decay: 0.6 }, { ratio: 4, gain: 0.14, decay: 0.25 },
];
const BELL: readonly Partial_[] = [
  { ratio: 0.5, gain: 0.35 }, { ratio: 1, gain: 0.8, decay: 0.8 }, { ratio: 1.25, gain: 0.25, decay: 0.5 },
  { ratio: 1.5, gain: 0.2, decay: 0.45 }, { ratio: 2, gain: 0.6, decay: 0.4 }, { ratio: 3.01, gain: 0.2, decay: 0.2 },
  { ratio: 4.1, gain: 0.15, decay: 0.12 },
];

/** Who makes the sound: 0 grown-up, 1 blue, 2 orange, 3 the helper bird. */
type Voice = 0 | 1 | 2 | 3;
interface Timbre { partials: readonly Partial_[]; level: number; octave: number; pan: number; decay: number }
const VOICES: readonly Timbre[] = [
  { partials: MARIMBA, level: 1.15, octave: -24, pan: 0, decay: 0.5 },
  { partials: GLASS, level: 0.9, octave: 0, pan: -0.2, decay: 0.6 },
  { partials: WOOD, level: 1.1, octave: -12, pan: 0.2, decay: 0.6 },
  { partials: [{ ratio: 1, gain: 1 }], level: 0.55, octave: 0, pan: 0, decay: 0.3 },
];
const voiceOf = (by: KidIndex | 'helper'): Voice => (by === 'helper' ? 3 : ((by + 1) as Voice));
/** Pitch of the children's noises that are not notes (hop, whistle): blue higher. */
const SIZE = [0.62, 1.2, 0.95] as const;

// ---- the tune --------------------------------------------------------------

type Note = readonly [step: number, midi: number];
/** Sixteen bars of 4/4 in sixteenth steps. A (eight bars) climbs in steps of 6 + 4 + 6, like clouds; B floats down. */
const MELODY: readonly (readonly Note[])[] = [
  [[0, 78], [6, 81], [10, 86]],
  [[0, 83], [4, 81], [10, 78]],
  [[0, 78], [6, 83], [10, 85]],
  [[0, 81], [8, 76]],
  [[0, 78], [6, 81], [10, 86]],
  [[0, 88], [4, 86], [10, 83]],
  [[0, 79], [3, 83], [6, 81], [10, 76]],
  [[0, 74], [8, 81]],
  [[0, 83], [2, 86], [6, 83], [10, 79]],
  [[0, 81], [6, 78], [12, 81]],
  [[0, 83], [2, 86], [6, 83], [10, 88]],
  [[0, 85], [8, 81]],
  [[0, 86], [2, 90], [6, 88], [10, 86]],
  [[0, 85], [6, 88], [12, 81]],
  [[0, 86], [6, 83], [8, 79], [11, 83]],
  [[0, 81], [4, 79], [8, 76]],
];
type Chord = readonly [bass: number, tones: readonly [number, number, number]];
const D: Chord = [50, [66, 69, 74]];
const G: Chord = [43, [67, 71, 74]];
const Bm: Chord = [47, [66, 71, 74]];
const A: Chord = [45, [64, 69, 73]];
const Em: Chord = [40, [64, 67, 71]];
const Fm: Chord = [42, [66, 69, 73]];
/** Two half-bar chords per bar. */
const CHORDS: readonly (readonly [Chord, Chord])[] = [
  [D, D], [G, G], [Bm, Bm], [A, A], [D, D], [G, G], [Em, A], [D, D],
  [G, G], [D, D], [Em, Em], [Fm, Fm], [G, G], [A, A], [Bm, Em], [A, A],
];
export const TUNE_BARS = MELODY.length;

type Mood = 'join' | 'travel' | 'dragon' | 'spring' | 'treasure' | 'slide' | 'party';
export const BPM: Record<Mood, number> = {
  join: 80, travel: 100, dragon: 72, spring: 120, treasure: 108, slide: 116, party: PARTY_BPM,
};
const SWING: Record<Mood, number> = { join: 0, travel: 0.1, dragon: 0, spring: 0.06, treasure: 0.08, slide: 0, party: 0.1 };
/** The treasure is short, so it starts with the part that soars. */
const FIRST_BAR: Partial<Record<Mood, number>> = { treasure: 8 };
const moodOf = (s: GameState | null): Mood => {
  if (!s) return 'join';
  if (s.phase !== 'travel') return s.phase;
  return s.leg === 4 ? 'dragon' : s.leg >= 5 ? 'spring' : 'travel';
};

class Music {
  private mood: Mood = 'join';
  private wanted: Mood = 'join';
  private leg = 0;
  private wantedLeg = 0;
  private readonly seq;
  constructor(private readonly synth: Synth) {
    this.seq = synth.sequencer({ bpm: BPM.join, swing: SWING.join, onStep: (n, t, d) => this.step(n, t, d) });
    synth.whenReady(() => this.seq.start());
  }
  set(mood: Mood, leg: number): void { this.wanted = mood; this.wantedLeg = leg; }

  private step(n: number, t: number, d: number): void {
    // A new mood comes in on the next beat, from the top of the tune. A new leg only adds its layers.
    if (n % 4 === 0) this.leg = this.wantedLeg;
    if (this.wanted !== this.mood && n % 4 === 0) {
      this.mood = this.wanted;
      this.seq.bpm = BPM[this.mood];
      this.seq.swing = SWING[this.mood];
      this.seq.rewind();
      n = 0;
      d = 60 / this.seq.bpm / 4;
    }
    const at = Math.floor(n / 16) + (FIRST_BAR[this.mood] ?? 0);
    const bar = at % TUNE_BARS, pass = Math.floor(at / TUNE_BARS);
    const s = n % 16;
    const chord = CHORDS[bar][s < 8 ? 0 : 1];
    const note = MELODY[bar].find(([when]) => when === s)?.[1];
    const vary = 0.9 + 0.1 * Math.cos(n * 2.4); // a hand, not a machine
    switch (this.mood) {
      case 'join': return this.join(s, bar, t, d, chord, note);
      case 'travel': return this.travel(s, bar, pass, t, d, chord, note, vary);
      case 'dragon': return this.dragon(s, bar, t, d, chord, note);
      case 'spring': return this.spring(s, bar, t, d, chord, note, vary);
      case 'treasure': return this.treasure(s, t, d, chord, note, vary);
      case 'slide': return this.slide(s, t, d, chord, vary);
      case 'party': return this.party(s, bar, t, d, chord, note, vary);
    }
  }

  private join(s: number, bar: number, t: number, d: number, chord: Chord, note?: number): void {
    if (s === 0) this.pad(t, d * 16, chord, 0.02);
    if (s % 4 === 0) this.harp(t, chord[1][[0, 2, 1, 2][s / 4]], 0.045);
    if (note && bar >= 8) this.celesta(t, note, 0.055);
  }

  /** Legs 0..3: meadow, sheep, waterfall, snow. Each one adds something to the one before. */
  private travel(s: number, bar: number, pass: number, t: number, d: number, chord: Chord, note: number | undefined, vary: number): void {
    const leg = this.leg, snow = leg >= 3;
    if (s === 0) this.bass(t, chord[0], d * 5);
    if (s === 10) this.bass(t, leg >= 1 ? chord[0] + 7 : chord[0], d * 3);
    // The harp's 3 + 3 + 2 is what makes it bounce along.
    if (s % 8 === 0 || s % 8 === 3 || s % 8 === 6) this.harp(t, chord[1][(Math.floor(s / 3) + bar) % 3], 0.036 * vary);
    if (leg >= 1) {
      if (s % 4 === 2) this.shaker(t, 0.03 * vary);
      if (s === 4 || s === 12) this.block(t, s === 4 ? 1 : 1.25, 0.035);
    }
    if (leg >= 2) { // water: a run of small drops
      if (s === 0 || s === 8) this.pad(t, d * 8, chord, 0.015);
      if (s % 2 === 1 && !snow) this.harp(t, chord[1][((s - 1) / 2) % 3] + 12, 0.015 * vary);
    }
    if (snow) { // frost: high glass on the off beats
      if (s % 4 === 2) this.glass(t, chord[1][((s - 2) / 4) % 3] + 24, 0.02 * vary);
      if (s === 0 && bar % 2 === 0) this.glass(t, chord[1][2] + 24, 0.03);
    }
    if (!note) return;
    if (snow) { this.glass(t, note + 12, 0.045 * vary); this.celesta(t, note, 0.05 * vary); }
    else if (pass % 2 && bar < 8) this.flute(t, note - 12, d * 4);
    else this.celesta(t, note, 0.08 * vary);
  }

  /** Shh. Somebody sleeps under this bridge. */
  private dragon(s: number, bar: number, t: number, d: number, chord: Chord, note?: number): void {
    if (s === 0) { this.pad(t, d * 16, chord, 0.017); this.bass(t, chord[0], d * 9); }
    if (s % 4 === 0) this.harp(t, chord[1][[0, 1, 2, 1][s / 4]], 0.03);
    if (note && bar % 8 !== 7) this.flute(t, note - 12, d * 4.5, 0.04);
    if (note && bar >= 8) this.celesta(t, note, 0.03);
  }

  private spring(s: number, bar: number, t: number, d: number, chord: Chord, note: number | undefined, vary: number): void {
    if (s % 4 === 0) this.bass(t, chord[0] + (s % 8 === 4 ? 12 : 0), d * 2);
    if (s === 0 || s === 6 || s === 10) this.kick(t, 0.13);
    if (s % 8 === 4) this.brush(t, 0.07);
    if (s % 2 === 0) this.shaker(t, (s % 4 === 2 ? 0.04 : 0.02) * vary);
    if (s % 2 === 0) this.harp(t, chord[1][(s / 2 + bar) % 3] + (s >= 8 ? 12 : 0), 0.03 * vary);
    if (s === 0 || s === 8) this.pad(t, d * 8, chord, 0.014);
    if (note) { this.celesta(t, note, 0.085 * vary); this.harp(t, note - 12, 0.045); }
  }

  private treasure(s: number, t: number, d: number, chord: Chord, note: number | undefined, vary: number): void {
    if (s === 0 || s === 8) { this.pad(t, d * 8, chord, 0.024); this.bass(t, chord[0], d * 6); this.kick(t, 0.1); }
    if (s % 2 === 0) this.harp(t, chord[1][(s / 2) % 3] + 12, 0.024 * vary);
    if (s % 4 === 2) this.shaker(t, 0.03);
    if (note) { this.celesta(t, note, 0.08 * vary); this.flute(t, note - 12, d * 4, 0.045); }
  }

  /** No tune here: the riders play it on the stripes. */
  private slide(s: number, t: number, d: number, chord: Chord, vary: number): void {
    if (s === 0 || s === 8) this.pad(t, d * 8, chord, 0.02);
    if (s % 4 === 0) this.bass(t, chord[0], d * 2.5);
    if (s % 8 === 0) this.kick(t, 0.1);
    if (s % 2 === 0) this.shaker(t, (s % 4 === 2 ? 0.035 : 0.018) * vary);
    this.harp(t, chord[1][s % 3] + (s % 8 >= 4 ? 12 : 0), 0.018 * vary);
  }

  private party(s: number, bar: number, t: number, d: number, chord: Chord, note: number | undefined, vary: number): void {
    if (s % 8 === 0) this.kick(t, 0.2);
    if (s % 8 === 4) { this.brush(t, 0.08); this.clap(t); }
    if (s % 2 === 0) this.shaker(t, (s % 4 === 2 ? 0.05 : 0.025) * vary);
    if (s % 4 === 0) this.bass(t, chord[0] + (s % 8 === 4 ? 12 : 0), d * 2.5);
    if (s % 8 === 3 || s % 8 === 6) for (const m of chord[1]) this.harp(t, m, 0.024);
    if (s === 0 || s === 8) this.pad(t, d * 8, chord, 0.016);
    if (note) {
      this.celesta(t, note, 0.09 * vary);
      if (bar >= 8) this.flute(t, note - 12, d * 3); else this.harp(t, note - 12, 0.05);
    }
  }

  // Instruments. Priority 1 or 0: effects may steal them, never the other way round.
  private celesta(at: number, m: number, gain: number): void {
    this.synth.tone({ at, freq: midiHz(m), partials: CELESTA, gain, attack: 0.002, decay: 1.1, send: 0.35, bus: 'music', pan: (m - 81) / 40 });
  }
  private glass(at: number, m: number, gain: number): void {
    this.synth.tone({ at, freq: midiHz(m), partials: GLASS, gain, attack: 0.002, decay: 1.5, send: 0.6, bus: 'music', pan: 0.25, priority: 0 });
  }
  private harp(at: number, m: number, gain: number): void {
    this.synth.tone({ at, freq: midiHz(m), partials: WOOD, gain, decay: 0.55, send: 0.25, bus: 'music', pan: -0.25 });
  }
  private flute(at: number, m: number, length: number, gain = 0.055): void {
    this.synth.tone({
      at, freq: midiHz(m), type: 'triangle', gain, attack: 0.06, hold: length * 0.5, decay: length,
      cutoff: 1800, vibrato: { rate: 4.6, depth: 8 }, send: 0.4, bus: 'music', pan: 0.2,
    });
  }
  /** A triangle, not a sine: its third harmonic is what small TV speakers can play. */
  private bass(at: number, m: number, length: number): void {
    this.synth.tone({ at, freq: midiHz(m), type: 'triangle', gain: 0.1, attack: 0.012, hold: length * 0.3, decay: length, cutoff: 700, bus: 'music' });
  }
  private pad(at: number, length: number, chord: Chord, gain: number): void {
    for (const m of chord[1]) {
      this.synth.tone({ at, freq: midiHz(m), type: 'sawtooth', gain, attack: length * 0.3, hold: length * 0.45, decay: length * 0.6, cutoff: 800, send: 0.45, bus: 'music', priority: 0 });
    }
  }
  private shaker(at: number, gain: number): void {
    this.synth.noise({ at, gain, attack: 0.012, decay: 0.06, filter: 'highpass', cutoff: 5200, pan: 0.3, bus: 'music', priority: 0 });
  }
  private block(at: number, pitch: number, gain: number): void {
    this.synth.tone({ at, freq: 830 * pitch, type: 'triangle', gain, attack: 0.001, decay: 0.07, pan: -0.35, send: 0.2, bus: 'music', priority: 0 });
  }
  private brush(at: number, gain: number): void {
    this.synth.noise({ at, gain, attack: 0.02, decay: 0.16, filter: 'bandpass', cutoff: 3000, q: 0.6, pan: -0.2, bus: 'music', priority: 0 });
  }
  private kick(at: number, gain: number): void {
    this.synth.tone({ at, freq: 150, glideTo: 62, glideTime: 0.09, gain, decay: 0.22, bus: 'music' });
  }
  private clap(at: number): void {
    for (const delay of [0, 0.012, 0.025]) {
      this.synth.noise({ at, delay, gain: 0.05, attack: 0.001, decay: 0.09, filter: 'bandpass', cutoff: 1500, q: 1.1, send: 0.2, bus: 'music', priority: 0 });
    }
  }
}

// ---- what sounds all the time ----------------------------------------------

const TAU = Math.PI * 2;
const SNORE_RATE = 1.5; // the speed of breath() in the contract
const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

/** Wheels on wood, the brake, the wind, the rainbow, and the dragon's snore. */
class Around {
  private loops: Partial<Record<'wheels' | 'squeak' | 'wind' | 'rainbow', Loop>> = {};
  private breathNo = NaN;
  constructor(private readonly synth: Synth) {
    synth.whenReady(() => {
      this.loops = {
        wheels: synth.loop({ source: { baked: 'wheels' }, cutoff: 1500 }),
        squeak: synth.loop({ source: { baked: 'squeak' }, filter: 'bandpass', cutoff: 1500, q: 0.7 }),
        wind: synth.loop({ source: 'white', filter: 'bandpass', cutoff: 500, q: 1.6, send: 0.15 }),
        rainbow: synth.loop({ source: 'white', filter: 'bandpass', cutoff: 900, q: 0.9, send: 0.2 }),
      };
    });
  }
  update(s: GameState | null, paused: boolean): void {
    const on = !!s && !paused, { wheels, squeak, wind, rainbow } = this.loops;
    const walking = on && s.phase === 'travel' && s.cart.mode === 'walk';
    const speed = walking ? Math.min(1, Math.hypot(s.cart.vx, s.cart.vz) / 5) : 0;
    wheels?.set({ gain: 0.2 * speed ** 0.8, rate: 0.55 + 0.75 * speed, cutoff: 900 + 1500 * speed }, 0.06);
    squeak?.set({ gain: walking && s.cart.brake ? 0.06 * clamp01(speed * 2.5) : 0, rate: 0.8 + 0.35 * speed }, 0.03);

    const g = on && s.phase === 'travel' && s.gust.phase !== 'calm' ? s.gust : null;
    const blow = g?.phase === 'blow';
    const sway = g ? Math.sin(g.time * 5) : 0;
    wind?.set({
      gain: g ? (blow ? 0.3 : 0.12) * (0.4 + 0.6 * clamp01(g.strength)) : 0,
      cutoff: (blow ? 850 : 480) * (1 + 0.25 * sway), pan: g ? -0.4 * Math.sign(g.dir) : 0,
    }, blow ? 0.12 : 0.3);

    const riding = on && s.phase === 'slide';
    const twirl = riding ? Math.max(0, ...s.slide.twirl) : 0;
    const rush = riding ? Math.sin(Math.PI * clamp01(s.slide.t)) : 0; // fastest in the middle
    rainbow?.set({ gain: riding ? 0.06 + 0.1 * rush + 0.05 * twirl : 0, cutoff: 600 + 1100 * rush + 700 * twirl }, 0.2);

    this.snore(on && s.phase === 'travel' && s.leg === 4 && s.dragon.mode === 'asleep' ? s : null);
  }
  /** Once per breath, together with the back that rises and falls under the cart. */
  private snore(s: GameState | null): void {
    const n = s ? Math.floor((s.time * SNORE_RATE - s.cart.x * 0.22) / TAU + 0.25) : NaN;
    const due = !Number.isNaN(n) && n !== this.breathNo;
    this.breathNo = n;
    if (!due || !this.synth.allow('snore', 2.5)) return;
    // In: a soft purr. Out: a little whistle through the nose.
    this.synth.sample('purr', { gain: 0.22, attack: 0.5, hold: 0.7, decay: 0.7, filter: 'lowpass', cutoff: 700, send: 0.15, priority: 0 });
    this.synth.noise({ delay: 2.1, gain: 0.09, attack: 0.3, decay: 1.2, filter: 'bandpass', cutoff: 900, cutoffTo: 450, q: 1.5, send: 0.2, priority: 0 });
    this.synth.tone({ delay: 2.15, freq: 740, glideTo: 587, glideTime: 1.1, gain: 0.042, attack: 0.25, hold: 0.2, decay: 0.8, vibrato: { rate: 6, depth: 40 }, send: 0.4, priority: 0 });
  }
}

// ---- effects ---------------------------------------------------------------

export function createAudioOn(synth: Synth): GameAudio {
  const random = createRng(7);
  /** Pitch factor of up to +-`cents`. */
  const wobble = (cents: number): number => 2 ** (((random() * 2 - 1) * cents) / 1200);

  bakeSounds(synth);
  const music = new Music(synth);
  const around = new Around(synth);
  const danced = [0, 0, 0];
  let paused = false;
  let complained = false;
  let hereX = 0;

  /** World x to stereo, seen from the cart; never fully to one side. */
  const place = (x: number): number => {
    const p = (x - hereX) / 24;
    return Number.isFinite(p) ? Math.max(-0.5, Math.min(0.5, p)) : 0;
  };
  /** A note of the scale in somebody's own voice. */
  function say(who: Voice, i: number, gain: number, o: Partial<ToneOpts> = {}): void {
    const v = VOICES[who];
    // The ear is keener up there, where only the glass goes: ease it, so both children stay equal.
    if (who === 1 && i > 5) gain *= 1 - 0.03 * (i - 5);
    synth.tone({
      freq: midiHz(penta(i) + v.octave) * wobble(5), partials: v.partials, gain: gain * v.level,
      attack: 0.002, decay: v.decay, send: 0.22, priority: 2, pan: v.pan, ...o,
    });
  }
  /** A run up the scale that goes from one child to the other. */
  function shower(from: number, count: number, gap: number, gain: number, delay = 0): void {
    for (let i = 0; i < count; i++) say(i % 2 ? 2 : 1, from + i, gain, { delay: delay + i * gap, pan: i % 2 ? 0.4 : -0.4, send: 0.45, decay: 0.7 });
  }
  function glitter(count: number, seconds: number, gain: number, delay = 0): void {
    for (let i = 0; i < count; i++) {
      synth.tone({
        delay: delay + (i / count) * seconds + random() * 0.04, freq: midiHz(penta(7 + Math.floor(random() * 8))),
        gain, decay: 0.4, pan: random() * 1.4 - 0.7, send: 0.6, priority: 0,
      });
    }
  }
  /** A warm brass-like chord. */
  function horns(notes: readonly number[], gain: number, hold: number, delay = 0): void {
    for (const m of notes) {
      synth.tone({ delay, freq: midiHz(m), type: 'sawtooth', gain, attack: 0.03, hold, decay: 0.35, cutoff: 1100, cutoffTo: 600, send: 0.3, priority: 3 });
    }
  }
  function thump(gain: number, pitch = 1, delay = 0): void {
    synth.tone({ delay, freq: 190 * pitch, glideTo: 75 * pitch, glideTime: 0.12, type: 'triangle', gain, decay: 0.3, priority: 2 });
  }
  function giggle(pitch: number, gain: number, delay: number): void {
    [0, 0.13, 0.26, 0.42].forEach((d, i) => {
      const f = [330, 392, 349, 440][i] * pitch;
      synth.tone({ delay: delay + d, freq: f * 1.3, glideTo: f, glideTime: 0.09, type: 'sawtooth', gain, attack: 0.015, decay: 0.13, filter: 'bandpass', cutoff: 900 * pitch, q: 1.2, send: 0.2, priority: 3 });
    });
  }

  /** What the block itself is made of, quietly under the note. */
  function material(block: Block, gain: number, pan: number, delay = 0): void {
    const w = wobble(90), o = { pan, delay, priority: 0 };
    switch (block) {
      case 'stone': case 'cobble': case 'brick': case 'coal':
        synth.noise({ ...o, gain: gain * 1.6, attack: 0.001, decay: 0.06, filter: 'bandpass', cutoff: 1900 * w, q: 1.2 });
        synth.tone({ ...o, freq: 420 * w, glideTo: 260, type: 'triangle', gain, attack: 0.001, decay: 0.07 });
        return;
      case 'wood': case 'planks':
        synth.tone({ ...o, freq: 520 * w, partials: WOOD, gain: gain * 1.4, attack: 0.001, decay: 0.09 });
        return;
      case 'glass': case 'ice': case 'gold': case 'diamond': case 'ruby': case 'emerald': case 'lamp':
        synth.tone({ ...o, freq: 2350 * w, partials: GLASS, gain: gain * 0.6, attack: 0.001, decay: 0.2, send: 0.3 });
        return;
      case 'snow': case 'cloud': case 'white': case 'water':
        synth.noise({ ...o, gain: gain * 1.8, attack: 0.012, decay: 0.13, cutoff: 1500 * w, cutoffTo: 500 });
        return;
      default: // earth, leaves and wool colours: a soft crumble
        synth.noise({ ...o, gain: gain * 1.6, attack: 0.004, decay: 0.1, filter: 'bandpass', cutoff: 950 * w, cutoffTo: 500, q: 0.7 });
    }
  }

  function toy(kid: KidIndex, kind: ToyKind, pan: number): void {
    if (!synth.allow(`toy${kid}${kind}`, 0.18)) return;
    const p = SIZE[kid + 1];
    const who = voiceOf(kid);
    switch (kind) {
      case 'spring': case 'mushroom': {
        const deep = kind === 'mushroom' ? 0.7 : 1;
        synth.tone({ freq: 210 * p * deep, glideTo: 620 * p * deep, glideTime: 0.35, type: 'triangle', vibrato: { rate: 17, depth: 220 }, gain: 0.2, attack: 0.004, decay: 0.55, pan, priority: 2 });
        return say(who, kind === 'mushroom' ? 2 : 5, 0.1, { delay: 0.12, pan });
      }
      case 'geyser': // pfffff-wheee
        synth.noise({ gain: 0.2, attack: 0.05, hold: 0.15, decay: 0.5, filter: 'bandpass', cutoff: 700, cutoffTo: 3200, q: 0.8, pan, priority: 1 });
        synth.tone({ freq: 380 * p, glideTo: 1150 * p, glideTime: 0.45, gain: 0.12, attack: 0.03, decay: 0.6, pan, priority: 2 });
        return;
      case 'bell':
        synth.tone({ freq: midiHz(kid ? 81 : 86), partials: BELL, gain: 0.14 * (kid ? 1 : 0.95), attack: 0.001, decay: 2.2, pan, send: 0.3, priority: 2 });
        return;
      case 'snowman': // a snowy pat and a polite hello: hoo-hoo
        synth.noise({ gain: 0.13, attack: 0.01, decay: 0.15, cutoff: 1300, cutoffTo: 400, pan, priority: 0 });
        for (const [d, f] of [[0.06, 440], [0.24, 587]] as const) {
          synth.tone({ delay: d, freq: f * p * 0.92, glideTo: f * p, glideTime: 0.06, gain: 0.17, attack: 0.03, decay: 0.2, vibrato: { rate: 7, depth: 30 }, pan, priority: 2 });
        }
        return;
    }
  }

  function phase(p: Phase): void {
    switch (p) {
      case 'travel': // off we go
        [62, 66, 69].forEach((m, i) => horns([m, m + 12], 0.07, i === 2 ? 0.35 : 0.05, i * 0.16));
        break;
      case 'treasure': // something is about to open...
        synth.duck(6, TREASURE.openAt);
        for (let i = 0; i < 10; i++) say(i % 2 ? 2 : 1, i % 2 ? 4 + (i >> 1) : 3 + (i >> 1), 0.05 + i * 0.008, { delay: i * 0.14, decay: 0.25 });
        break;
      case 'slide': // wheeeee
        synth.duck(5, 1);
        synth.tone({ freq: 440, glideTo: 1175, glideTime: 0.6, type: 'triangle', gain: 0.13, attack: 0.05, hold: 0.4, decay: 0.7, vibrato: { rate: 7, depth: 40 }, send: 0.35, priority: 3 });
        shower(0, 10, 0.06, 0.1, 0.1);
        break;
      case 'party':
        synth.duck(4, 1);
        horns([62, 69], 0.07, 0.08);
        horns([66, 74], 0.07, 0.08, 0.18);
        horns([69, 74, 78], 0.07, 0.6, 0.36);
        glitter(12, 0.8, 0.035, 0.4);
        break;
    }
  }

  function play(e: GameEvent): void {
    switch (e.type) {
      case 'mine': { // tok, and the pile on the head gets a note taller
        if (!synth.allow(`mine${e.kid}`, 0.07)) return;
        const pan = place(e.x);
        material(e.block, 0.15, pan);
        return say(voiceOf(e.kid), Math.max(0, Math.min(6, e.count - 1)), 0.16, { delay: 0.015, decay: 0.25, pan });
      }
      case 'full': { // the pile wobbles: bup-bup
        if (!synth.allow(`full${e.kid}`, 0.3)) return;
        for (const [d, i] of [[0, 3], [0.1, 2]] as const) say(voiceOf(e.kid), i, 0.12, { delay: d, decay: 0.12, vibrato: { rate: 20, depth: 90 }, priority: 1 });
        return;
      }
      case 'pass':
        if (!synth.allow(`pass${e.from}`, 0.1)) return;
        say(voiceOf(e.from), 3, 0.12, { decay: 0.2 });
        return say(voiceOf(e.to), 5, 0.12, { delay: 0.12, decay: 0.3 });
      case 'catch':
        if (!synth.allow(`catch${e.kid}`, 0.07)) return;
        synth.tone({ freq: 330 * SIZE[e.kid + 1], glideTo: 760 * SIZE[e.kid + 1], glideTime: 0.05, gain: 0.1, attack: 0.003, decay: 0.09, priority: 0 });
        return say(voiceOf(e.kid), Math.max(0, Math.min(6, e.count - 1)), 0.1, { delay: 0.03, decay: 0.25 });
      case 'throw': { // hup: a puff of air upwards
        if (!synth.allow(`throw${e.by}`, 0.09)) return;
        const helper = e.by === 'helper', p = e.by === 'helper' ? 1.6 : SIZE[e.by + 1], level = helper ? 0.45 : 1;
        synth.noise({ gain: 0.19 * level, attack: 0.03, decay: 0.16, filter: 'bandpass', cutoff: 600 * p, cutoffTo: 2200 * p, q: 1, priority: 0 });
        synth.tone({ freq: 392 * p, glideTo: 784 * p, glideTime: 0.13, type: 'triangle', gain: 0.15 * level, attack: 0.012, decay: 0.17, priority: 1, pan: VOICES[voiceOf(e.by)].pan });
        return;
      }
      case 'snap': { // click, and one more step up the scale until the bridge is there
        if (!synth.allow(`snap${e.by}`, 0.05)) return;
        const pan = place(e.x), i = Math.round(clamp01(e.progress) * 10);
        material(e.block, 0.13, pan);
        say(voiceOf(e.by), i, 0.22, { pan });
        if (e.gold) glitter(5, 0.25, 0.035, 0.04);
        return;
      }
      case 'combo':
        if (!synth.allow('combo', 0.4)) return;
        synth.duck(4, 0.7);
        for (const [n, i] of [0, 2, 3, 5].entries()) { say(1, i + 2, 0.12, { delay: n * 0.055 }); say(2, i + 2, 0.12, { delay: n * 0.055 }); }
        return glitter(14, 0.7, 0.04, 0.15);
      case 'bridge': // ta, ta-ta, taaa! each leg a little fuller
        synth.duck(8, 1.6);
        horns([62, 69], 0.08, 0.08);
        horns([66, 69], 0.08, 0.04, 0.2);
        horns([69, 74], 0.08, 0.04, 0.33);
        horns([62, 69, 74, 78], 0.075, 0.55, 0.46);
        thump(0.22, 1, 0.46);
        shower(5, 6, 0.06, 0.11, 0.5);
        return glitter(6 + 2 * Math.max(0, Math.min(5, e.leg)), 0.9, 0.035, 0.7);
      case 'hop': {
        if (!synth.allow(`hop${e.kid}`, 0.14)) return;
        const f = 330 * SIZE[e.kid + 1] * wobble(40);
        synth.tone({ freq: f, glideTo: f * 1.8, glideTime: 0.11, type: 'triangle', gain: 0.18, attack: 0.008, decay: 0.18, pan: place(e.x) });
        return;
      }
      case 'land':
        if (!synth.allow(`land${e.kid}`, 0.14)) return;
        synth.noise({ gain: 0.11, attack: 0.004, decay: 0.1, cutoff: 1100, cutoffTo: 350, pan: place(e.x), priority: 0 });
        synth.tone({ freq: 210 * SIZE[e.kid + 1], glideTo: 130, glideTime: 0.07, type: 'triangle', gain: 0.17, decay: 0.13, pan: place(e.x), priority: 0 });
        return;
      case 'toy': return toy(e.kid, e.kind, place(e.x));
      case 'sheep': { // me-e-eh
        if (!synth.allow(`sheep${e.kid}`, 0.3)) return;
        const f = 390 * SIZE[e.kid + 1] * wobble(150);
        synth.tone({ freq: f, glideTo: f * 0.88, type: 'sawtooth', gain: 0.22, attack: 0.03, hold: 0.22, decay: 0.25, vibrato: { rate: 9, depth: 90 }, filter: 'bandpass', cutoff: 1150, q: 1.6, pan: place(e.x), send: 0.15, priority: 1 });
        return;
      }
      case 'gem': {
        const pan = place(e.x), i = 5 + ((Math.max(1, e.count) - 1) % 4);
        say(voiceOf(e.kid), i, 0.2, { pan });
        say(voiceOf(e.kid), i + 2, 0.17, { pan, delay: 0.08 });
        return say(voiceOf(e.kid), i + 5, 0.1, { pan, delay: 0.16, send: 0.5 });
      }
      case 'star':
        if (!synth.allow('star', 0.05)) return;
        [5, 8, 10].forEach((i, n) => synth.tone({ delay: n * 0.055, freq: midiHz(penta(i)), partials: CELESTA, gain: 0.1, decay: 0.45, pan: place(e.x), send: 0.45, priority: 2 }));
        return;
      case 'bump': { // the load jumps: clonk, rattle
        if (!synth.allow('bump', 0.12)) return;
        const hard = clamp01(e.hard), pan = place(e.x);
        thump(0.12 + 0.14 * hard, 1.2);
        for (const d of [0.02, 0.09, 0.15]) synth.tone({ delay: d, freq: 640 * wobble(300), partials: WOOD, gain: (0.05 + 0.07 * hard) * (1 - d * 3), attack: 0.001, decay: 0.08, pan, priority: 1 });
        return;
      }
      case 'shake': // the heap: a bump and blocks rolling out
        if (!synth.allow('shake', 0.2)) return;
        thump(0.26);
        for (let i = 0; i < 6; i++) synth.tone({ delay: 0.05 + i * 0.06, freq: midiHz(penta(i % 5) - 12), partials: WOOD, gain: 0.1 - i * 0.01, attack: 0.001, decay: 0.12, pan: place(e.x) + (i % 2 ? 0.2 : -0.2), priority: 1 });
        return;
      case 'brake': // eek! (the loop holds it)
        if (!synth.allow('brake', 0.15)) return;
        synth.tone({ freq: 1250 * wobble(60), glideTo: 930, type: 'triangle', gain: 0.085, attack: 0.012, hold: 0.05, decay: 0.18, vibrato: { rate: 28, depth: 60 }, priority: 1 });
        return;
      case 'ding':
        if (!synth.allow('ding', 0.12)) return;
        for (const d of [0, 0.11]) synth.tone({ delay: d, freq: midiHz(93), partials: BELL, gain: 0.09, attack: 0.001, decay: 0.7, send: 0.25, priority: 2 });
        return;
      case 'gust': // the loop is the wind itself; this is its voice: whooo
        synth.tone({
          freq: e.phase === 'warn' ? 392 : 494, glideTo: e.phase === 'warn' ? 587 : 370, glideTime: 0.8, gain: e.phase === 'warn' ? 0.06 : 0.075,
          attack: 0.25, hold: 0.25, decay: 0.6, vibrato: { rate: 5, depth: 35 }, pan: -0.35 * Math.sign(e.dir || 1), send: 0.45, priority: 1,
        });
        if (e.phase === 'warn') for (let i = 0; i < 5; i++) synth.noise({ delay: 0.1 + i * 0.11 + random() * 0.05, gain: 0.05, attack: 0.004, decay: 0.05, filter: 'bandpass', cutoff: 3500 * wobble(400), q: 1.5, pan: random() - 0.5, priority: 0 });
        return;
      case 'fall': { // the slide whistle, down
        const p = SIZE[e.seat];
        synth.tone({ freq: 1250 * p, glideTo: 300 * p, glideTime: 0.75, gain: 0.105, attack: 0.02, hold: 0.45, decay: 0.35, vibrato: { rate: 8, depth: 55 }, pan: place(e.x), send: 0.2, priority: 2 });
        return;
      }
      case 'boing': { // the cloud is a trampoline, and up goes the whistle
        const p = SIZE[e.seat], pan = place(e.x);
        synth.tone({ freq: 150 * p, glideTo: 420 * p, glideTime: 0.3, type: 'triangle', gain: 0.24, attack: 0.004, decay: 0.55, vibrato: { rate: 15, depth: 280 }, pan, priority: 2 });
        synth.noise({ gain: 0.1, attack: 0.01, decay: 0.2, cutoff: 1200, cutoffTo: 400, pan, priority: 0 });
        synth.tone({ delay: 0.25, freq: 420 * p, glideTo: 1300 * p, glideTime: 0.7, gain: 0.09, attack: 0.05, hold: 0.35, decay: 0.35, vibrato: { rate: 8, depth: 40 }, pan, send: 0.25, priority: 2 });
        return;
      }
      case 'back': { // pop! ta-da
        const p = SIZE[e.seat];
        synth.tone({ freq: 340 * p, glideTo: 1050 * p, glideTime: 0.045, gain: 0.18, attack: 0.002, decay: 0.08, priority: 2 });
        say(e.seat, 3, 0.12, { delay: 0.09, decay: 0.2 });
        return say(e.seat, 5, 0.14, { delay: 0.19 });
      }
      case 'arrive': { // a new island: two calls, a step higher each time
        synth.duck(4, 0.8);
        const i = Math.max(0, Math.min(6, e.island));
        horns([penta(i - 5), penta(i - 3)], 0.07, 0.08);
        horns([penta(i - 3), penta(i)], 0.07, 0.35, 0.17);
        if (i === 6) { horns([62, 69, 78], 0.06, 0.9, 0.5); shower(5, 8, 0.07, 0.09, 0.6); }
        return;
      }
      case 'launch':
        synth.duck(8, 2.2);
        synth.tone({ freq: 90, glideTo: 330, glideTime: 0.4, type: 'triangle', gain: 0.3, attack: 0.004, decay: 0.9, vibrato: { rate: 13, depth: 300 }, priority: 3 });
        synth.tone({ delay: 0.2, freq: 300, glideTo: 1400, glideTime: 1.5, gain: 0.13, attack: 0.1, hold: 1, decay: 0.8, vibrato: { rate: 8, depth: 40 }, send: 0.3, priority: 3 });
        synth.noise({ gain: 0.2, attack: 0.3, hold: 0.5, decay: 1.4, filter: 'bandpass', cutoff: 500, cutoffTo: 2600, q: 0.8, send: 0.2, priority: 2 });
        return shower(0, 14, 0.09, 0.08, 0.5);
      case 'dragon':
        switch (e.mode) {
          case 'asleep': return;
          case 'waking': // yaaawn... then it laughs
            synth.duck(8, 3);
            synth.tone({ freq: 175, glideTo: 350, glideTime: 0.7, type: 'sawtooth', gain: 0.22, attack: 0.3, hold: 0.35, decay: 0.4, filter: 'bandpass', cutoff: 420, cutoffTo: 1000, q: 1.1, vibrato: { rate: 4, depth: 30 }, send: 0.2, priority: 3 });
            synth.tone({ delay: 0.85, freq: 340, glideTo: 140, glideTime: 0.9, type: 'sawtooth', gain: 0.22, attack: 0.1, hold: 0.3, decay: 0.6, filter: 'bandpass', cutoff: 1000, cutoffTo: 380, q: 1.1, vibrato: { rate: 4, depth: 30 }, send: 0.2, priority: 3 });
            return giggle(1, 0.45, 2.05);
          case 'flying': // wings: fwup, fwup, fwup
            [0, 0.28, 0.54].forEach((delay) => synth.noise({ delay, gain: 0.45, attack: 0.06, decay: 0.2, cutoff: 900, cutoffTo: 250, priority: 2 }));
            return giggle(1.15, 0.4, 0.8);
          case 'party': return giggle(1.1, 0.42, 0.2);
        }
        return;
      case 'phase': return phase(e.phase);
      case 'open': // the lid creaks, and out comes the light
        synth.duck(8, 2);
        synth.tone({ freq: 160, glideTo: 300, glideTime: 0.4, type: 'sawtooth', gain: 0.1, attack: 0.05, decay: 0.45, filter: 'bandpass', cutoff: 900, q: 3, vibrato: { rate: 24, depth: 120 }, priority: 3 });
        horns([62, 69, 74, 78], 0.075, 0.9, 0.35);
        shower(0, 14, 0.06, 0.11, 0.35);
        return glitter(16, 1.4, 0.035, 0.7);
      case 'firework': { // it answers a press, so the bang comes at once
        if (!synth.allow(`fire${e.seat}`, 0.1)) return;
        const pan = place(e.x), big = e.big ? 1 : 0;
        thump(0.17 + 0.1 * big, 1 - 0.2 * big);
        synth.noise({ gain: 0.16 + 0.07 * big, attack: 0.002, decay: 0.3 + 0.25 * big, cutoff: 2200, cutoffTo: 300, pan, send: 0.3, priority: 1 });
        synth.sample('crackle', { delay: 0.12, gain: 0.07 + 0.04 * big, rate: wobble(200), pan, send: 0.3, priority: 0 });
        const i = Math.floor(random() * 4);
        say(e.seat, i + 3, 0.13, { pan, delay: 0.03 });
        say(e.seat, i + 5, 0.11, { pan, delay: 0.1 });
        if (big) glitter(8, 0.5, 0.035, 0.2);
        return;
      }
      case 'note': { // the rainbow's stripes: the scale, lowest first
        if (!synth.allow(`note${e.seat}`, 0.05)) return;
        const i = Math.max(0, Math.min(6, e.stripe));
        say(e.seat, i, 0.22, { decay: 0.9, send: 0.4 });
        return say(e.seat, i + 5, 0.05, { delay: 0.02, decay: 0.5, send: 0.5 });
      }
      case 'twirl': {
        if (!synth.allow(`twirl${e.seat}`, 0.15)) return;
        const p = SIZE[e.seat];
        synth.tone({ freq: 520 * p, glideTo: 1040 * p, glideTime: 0.3, gain: 0.11, attack: 0.02, decay: 0.4, vibrato: { rate: 11, depth: 160 }, send: 0.3, priority: 1, pan: VOICES[e.seat].pan });
        synth.noise({ gain: 0.06, attack: 0.08, decay: 0.25, filter: 'bandpass', cutoff: 1200, cutoffTo: 3600, q: 1, priority: 0 });
        return;
      }
      case 'dance': // the next note of that seat's little riff
        if (!synth.allow(`dance${e.seat}`, 0.1)) return;
        return say(e.seat, [0, 2, 3, 2, 4, 3, 5, 3][danced[e.seat]++ % 8], 0.18, { decay: 0.35 });
    }
  }

  /** Sound must never stop the game, and one broken thing must not silence the rest. */
  const safely = (f: () => void): void => {
    try {
      f();
    } catch (err) {
      if (!complained) console.warn('audio:', err);
      complained = true;
    }
  };

  return {
    unlock: () => synth.unlock(),
    setMuted: (on) => synth.setMuted(on),
    join: (seat) => safely(() => [0, 2, 3, 5].forEach((up, i) => say(seat, up, 0.2, { delay: i * 0.09 }))),
    update(state, events, nowPaused) {
      safely(() => {
        if (nowPaused === paused) return;
        paused = nowPaused;
        synth.setLevel('music', MUSIC_LEVEL * (paused ? 0.35 : 1), 0.15);
      });
      safely(() => { hereX = state?.cart.x ?? 0; });
      safely(() => music.set(moodOf(state), state?.leg ?? 0));
      safely(() => around.update(state, paused));
      safely(() => { for (const e of events) safely(() => play(e)); });
      safely(() => synth.tick());
    },
  };
}

function bakeSounds(synth: Synth): void {
  // Wooden wheels over planks: a low rumble with soft knocks in uneven pairs.
  synth.bake('wheels', 1.6, (d, rate) => {
    const r = createRng(3);
    let low = 0;
    for (let i = 0; i < d.length; i++) {
      low = low * 0.97 + (r() * 2 - 1) * 0.03;
      d[i] = low * 0.9;
    }
    for (let k = 0; k < 16; k++) {
      const at = Math.floor(((k + (k % 2 ? -0.35 : 0) + r() * 0.12) / 16) * d.length);
      const g = 0.35 + r() * 0.25;
      addRing(d, Math.max(0, at), (TAU * (210 + r() * 60)) / rate, 0.02 * rate, g);
      addRing(d, Math.max(0, at), (TAU * (560 + r() * 160)) / rate, 0.008 * rate, g * 0.5);
    }
  }, true);
  // A brake: a tone that trembles. Whole cycles per loop, so the joint is exact.
  synth.bake('squeak', 1, (d) => {
    const n = Math.round(d.length / 1.125), fade = d.length - n;
    for (let i = 0; i < d.length; i++) {
      const w = (TAU * i) / n;
      const v = Math.sin(1130 * w + 5 * Math.sin(23 * w) + 9 * Math.sin(3 * w)) * (0.75 + 0.25 * Math.sin(31 * w));
      // seamless() folds with equal power; matching weights here make the sum exactly v.
      d[i] = i < fade ? v * Math.sin((i / fade) * (Math.PI / 2)) : i >= n ? v * Math.cos(((i - n) / fade) * (Math.PI / 2)) : v;
    }
  }, true);
  // The dragon breathing in: soft puffs, 24 a second.
  synth.bake('purr', 2, (d, rate) => {
    const r = createRng(5);
    let y = 0;
    for (let i = 0; i < d.length; i++) {
      const t = i / rate, puff = (0.5 + 0.5 * Math.sin(TAU * 24 * t)) ** 2;
      y += (r() * 2 - 1 - y) * 0.09;
      d[i] = puff * (y * 1.6 + 0.35 * Math.sin(TAU * 146.8 * t) + 0.15 * Math.sin(TAU * 293.7 * t));
    }
  });
  // Embers of a firework: tiny snaps that thin out.
  synth.bake('crackle', 0.8, (d, rate) => {
    const r = createRng(6);
    for (let k = 0; k < 70; k++) {
      const at = Math.floor(r() ** 1.4 * 0.75 * rate);
      addRing(d, at, (TAU * (1800 + r() * 3800)) / rate, (0.001 + r() * 0.003) * rate, (0.2 + r() * 0.8) * (1 - at / d.length));
    }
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

/** Enough of a GameState for the sound. */
export function soundState(over: Partial<GameState> = {}, cart: Partial<GameState['cart']> = {}): GameState {
  return {
    time: 0, phase: 'travel', phaseTime: 0, leg: 0, legTime: 0,
    cart: { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, brake: false, mode: 'walk', ...cart },
    gust: { phase: 'calm', dir: 1, strength: 0, time: 0 },
    dragon: { mode: 'asleep', modeTime: 0, tickle: 0 },
    slide: { t: 0, lean: [0, 0, 0], twirl: [0, 0, 0] },
    ...over,
  } as unknown as GameState;
}

const O = { x: 0, y: 0, z: 0 };
/** Every kind of event there is; the compiler keeps this list complete. `kid` / `seat` ones are for blue. */
export const EXAMPLES: { [T in GameEvent['type']]: Extract<GameEvent, { type: T }> } = {
  mine: { type: 'mine', kid: 0, block: 'dirt', count: 2, ...O }, full: { type: 'full', kid: 0 },
  pass: { type: 'pass', from: 0, to: 1 }, catch: { type: 'catch', kid: 0, count: 2 }, throw: { type: 'throw', by: 0 },
  snap: { type: 'snap', by: 0, block: 'dirt', gold: false, progress: 0.4, ...O }, combo: { type: 'combo', ...O },
  bridge: { type: 'bridge', leg: 2, route: 0 }, hop: { type: 'hop', kid: 0, ...O }, land: { type: 'land', kid: 0, ...O },
  toy: { type: 'toy', kid: 0, kind: 'spring', ...O }, sheep: { type: 'sheep', kid: 0, ...O }, gem: { type: 'gem', kid: 0, count: 1, ...O },
  star: { type: 'star', ...O }, bump: { type: 'bump', hard: 0.7, ...O }, shake: { type: 'shake', ...O },
  brake: { type: 'brake' }, ding: { type: 'ding' }, gust: { type: 'gust', phase: 'warn', dir: 1 },
  fall: { type: 'fall', seat: 1, ...O }, boing: { type: 'boing', seat: 1, ...O }, back: { type: 'back', seat: 1 },
  arrive: { type: 'arrive', island: 2 }, launch: { type: 'launch' }, dragon: { type: 'dragon', mode: 'waking' },
  phase: { type: 'phase', phase: 'treasure' }, open: { type: 'open' }, firework: { type: 'firework', seat: 1, big: false, ...O },
  note: { type: 'note', seat: 1, stripe: 3 }, twirl: { type: 'twirl', seat: 1 }, dance: { type: 'dance', seat: 1 },
};
/** The same event, made by the other child. */
export function asOrange(e: GameEvent): GameEvent | null {
  if ('kid' in e) return { ...e, kid: 1 };
  if ('seat' in e) return { ...e, seat: 2 };
  if (e.type === 'snap' || e.type === 'throw') return { ...e, by: 1 };
  return null;
}

export function audioCues(): AudioCue[] {
  const cues: AudioCue[] = [];
  /** Effects alone: the tool mutes the music for this group. */
  const fx = (name: string, seconds: number, events: (frame: number) => GameEvent[]): void => {
    const quiet = soundState();
    cues.push({ name, group: 'fx', seconds, drive: (a, _t, f) => a.update(quiet, events(f), false) });
  };
  const once = (name: string, seconds: number, e: GameEvent): void => fx(name, seconds, (f) => (f === 0 ? [e] : []));

  const both = (name: string, seconds: number, e: GameEvent): void => {
    const other = asOrange(e);
    if (!other) return once(name, seconds, e);
    once(`${name}-blue`, seconds, e);
    once(`${name}-orange`, seconds, other);
  };
  for (const e of Object.values(EXAMPLES)) if (!['toy', 'phase', 'dragon', 'gust'].includes(e.type)) both(e.type, 3, e);
  for (const kind of ['spring', 'geyser', 'mushroom', 'bell', 'snowman'] as const) both(`toy-${kind}`, 2.5, { ...EXAMPLES.toy, kind });
  for (const p of ['travel', 'treasure', 'slide', 'party'] as const) once(`phase-${p}`, 2.5, { type: 'phase', phase: p });
  for (const mode of ['waking', 'flying', 'party'] as const) once(`dragon-${mode}`, 3.5, { type: 'dragon', mode });
  once('arrive-castle', 3, { type: 'arrive', island: 6 });
  once('firework-big', 2, { ...EXAMPLES.firework, big: true });
  once('snap-gold', 1.5, { ...EXAMPLES.snap, gold: true });
  once('snap-helper', 1.5, { ...EXAMPLES.snap, by: 'helper' });
  once('fall-cart', 2, { type: 'fall', seat: 0, ...O });
  once('boing-cart', 2, { type: 'boing', seat: 0, ...O });

  for (const seat of [0, 1, 2] as const) {
    const who = ['grownup', 'blue', 'orange'][seat];
    cues.push({ name: `join-${who}`, group: 'fx', seconds: 1.5, drive: (a, _t, f) => { if (f === 0) a.join(seat); } });
    fx(`stripes-${who}`, 4, (f) => (f % 30 === 0 && f < 210 ? [{ type: 'note', seat, stripe: (f / 30) as Stripe }] : []));
  }
  const BUILD: readonly Block[] = ['dirt', 'stone', 'planks', 'ice', 'snow', 'gold'];
  for (const kid of [0, 1] as const) {
    const who = ['blue', 'orange'][kid];
    fx(`snap-climb-${who}`, 5, (f) => (f % 24 === 0 && f < 264 ? [{ type: 'snap', by: kid, block: BUILD[(f / 24) % 6], gold: false, progress: f / 240, ...O }] : []));
    fx(`mash-${who}`, 4, (f) => (f % 8 ? [] : [
      { type: 'mine', kid, block: BUILD[(f / 8) % 6], count: 1 + ((f / 8) % 6), ...O }, { type: 'throw', by: kid }, { type: 'hop', kid, ...O },
      { type: 'snap', by: kid, block: 'dirt', gold: false, progress: f / 240, ...O },
    ]));
  }

  // The loops, each brought up and down again.
  const loop = (name: string, seconds: number, s: (t: number) => GameState, e: (f: number) => GameEvent[] = () => []): void => {
    cues.push({ name: `loop-${name}`, group: 'fx', seconds, drive: (a, t, f) => a.update(s(t), e(f), false) });
  };
  loop('wheels', 7, (t) => soundState({}, { vx: t < 6 ? t : 0 }));
  loop('brake', 3, (t) => soundState({}, { vx: Math.max(0, 5 - 2.5 * t), brake: true }), (f) => (f === 0 ? [{ type: 'brake' }] : []));
  loop('gust', 4, (t) => soundState({
    gust: { phase: t < 1.1 ? 'warn' : t < 2.4 ? 'blow' : 'calm', dir: 1, strength: 1, time: t < 1.1 ? t : t - 1.1 },
  }), (f) => (f === 0 || f === 66 ? [{ type: 'gust', phase: f ? 'blow' : 'warn', dir: 1 }] : []));
  loop('snore', 13, (t) => soundState({ time: t, leg: 4 }));
  loop('rainbow', SLIDE_SECONDS, (t) => soundState({ phase: 'slide', slide: { t: t / SLIDE_SECONDS, lean: [0, 0, 0], twirl: [0, 0, 0] } }));

  const tune = (bpm: number): number => (TUNE_BARS * 16 * 15) / bpm;
  const song = (name: string, s: GameState | null, bpm: number, seconds = tune(bpm) + 6): void => {
    cues.push({ name: `music-${name}`, group: 'music', seconds, seams: [0.05 + tune(bpm)], drive: (a) => a.update(s, [], false) });
  };
  song('join', null, BPM.join);
  for (const leg of [0, 1, 2, 3]) song(`leg-${leg}`, soundState({ leg }), BPM.travel);
  song('dragon', soundState({ leg: 4, dragon: { mode: 'flying', modeTime: 0, tickle: 0 } }), BPM.dragon);
  song('spring', soundState({ leg: 5 }), BPM.spring);
  song('treasure', soundState({ phase: 'treasure', leg: 5 }), BPM.treasure, TREASURE.end);
  song('slide', soundState({ phase: 'slide', leg: 5 }), BPM.slide, SLIDE_SECONDS);
  song('party', soundState({ phase: 'party', leg: 5 }), BPM.party);

  // Everything at once: the last leg, a fast cart in the wind, both children mashing.
  cues.push({
    name: 'mix-busy', group: 'mix', seconds: 16,
    drive: (a, t, f) => {
      const e: GameEvent[] = [];
      if (f > 60) {
        for (const kid of [0, 1] as const) {
          if (f % 9 === kid) e.push({ type: 'mine', kid, block: 'stone', count: 1 + (f % 6), ...O }, { type: 'throw', by: kid });
          if (f % 11 === kid) e.push({ type: 'snap', by: kid, block: 'planks', gold: f % 3 === 0, progress: (f % 240) / 240, ...O });
          if (f % 70 === kid * 30) e.push({ type: 'gem', kid, count: 1 + (f % 4), ...O }, { type: 'fall', seat: (kid + 1) as Seat, ...O });
        }
        if (f % 40 === 0) e.push({ type: 'bump', hard: 1, ...O }, { type: 'star', ...O });
        if (f % 240 === 0) e.push({ type: 'combo', ...O }, { type: 'bridge', leg: 5, route: 0 }, { type: 'boing', seat: 0, ...O });
        if (f % 400 === 0) e.push({ type: 'launch' });
      }
      a.update(soundState({ leg: 5, gust: { phase: 'blow', dir: 1, strength: 1, time: t } }, { vx: 5, brake: f % 200 > 170 }), e, false);
    },
  });
  // An ordinary stretch of the waterfall leg.
  cues.push({
    name: 'mix-typical', group: 'mix', seconds: 20,
    drive: (a, t, f) => {
      const e: GameEvent[] = [], k = Math.floor(f / 45), kid = (k % 2) as KidIndex;
      if (f > 60 && f % 45 === 0) e.push({ type: 'mine', kid, block: 'stone', count: 1 + (k % 3), ...O });
      if (f > 60 && f % 45 === 15) e.push({ type: 'throw', by: kid });
      if (f > 60 && f % 45 === 44) e.push({ type: 'snap', by: kid, block: 'stone', gold: false, progress: Math.min(1, k / 24), ...O });
      if (f === 1130) e.push({ type: 'bridge', leg: 2, route: 0 });
      a.update(soundState({ leg: 2 }, { vx: 2 + 1.5 * Math.sin(t) }), e, false);
    },
  });
  return cues;
}
