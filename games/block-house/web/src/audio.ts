/**
 * All the sound of Block House, on top of shared/web/audio/synth.ts.
 *
 * Everything is in F major, and its sad sister D minor at night. The children's sounds only
 * use the F pentatonic scale (F G A C D), which fits every chord of the music, so mashing
 * sounds like a tune. Blue is a small harp, orange is a xylophone: same scale, same
 * loudness, different material.
 *
 * The band: a warm marimba (the tune), plucked strings, a hand drum, and a soft clarinet
 * that comes out at night to tiptoe about with the visitors.
 *
 * Levels: music, cart and crickets at the bottom, mashing sounds (chops, clacks, hops) just
 * above, pickups and calls on top, big moments duck the music.
 */
import { createRng } from '@shared/rng.ts';
import { addRing, midiHz, Synth, type Loop, type SampleOpts, type ToneOpts } from '@shared/audio/synth.ts';
import {
  PARTY_BPM, YARD,
  type Block, type CreateAudio, type GameAudio, type GameEvent, type GameState, type KidIndex, type NodeKind, type Phase, type Seat,
} from './contract.ts';

export const createAudio: CreateAudio = () => createAudioOn(new Synth(undefined, { musicLevel: MUSIC_LEVEL }));

export const MUSIC_LEVEL = 0.56;

// ---- small helpers -----------------------------------------------------------

const clamp = (v: number, lo: number, hi: number): number => (v >= lo ? Math.min(v, hi) : lo); // NaN becomes lo
const finite = (v: number): number => (Number.isFinite(v) ? v : 0);
/** Position in the yard to stereo; never fully to one side. */
const place = (x: number): number => clamp(finite(x) / YARD.maxX, -1, 1) * 0.6;

const PENTATONIC = [65, 67, 69, 72, 74, 77, 79, 81, 84, 86, 89, 91, 93, 96, 98, 101];
const scale = (i: number): number => PENTATONIC[clamp(Math.round(i), 0, PENTATONIC.length - 1)];
/** Where each child's notes start: blue on F5, orange a fourth lower on C5. */
const KID_BASE = [5, 3] as const;
const KID_VOICE = ['harp', 'xylo'] as const;
/** Makes the two voices equally loud (measured with render-audio). */
const KID_LEVEL = [1.1, 0.92] as const;
const KID_PAN = [-0.25, 0.25] as const;
/** The little tune that chopping plays, in steps of the scale. */
const CHOP_TUNE = [0, 2, 1, 3, 2, 4, 3, 1];

/** Baked instruments: which note was baked. */
const REF = { harp: 84, xylo: 84, marimba: 72, string: 60, clack: 65 } as const;
type Instrument = keyof typeof REF;

// ---- the tunes ----------------------------------------------------------------

type Note = readonly [step: number, midi: number];
type Tune = readonly (readonly Note[])[];
type Chord = readonly [bass: number, tones: readonly [number, number, number]];
const F: Chord = [41, [60, 65, 69]];
const Dm: Chord = [38, [62, 65, 69]];
const Bb: Chord = [46, [62, 65, 70]];
const C: Chord = [48, [60, 64, 67]];
const Gm: Chord = [43, [62, 67, 70]];
const Am: Chord = [45, [60, 64, 69]];

/** The building song: sixteen bars of 4/4 in sixteenth steps, eight of A and eight of B. */
const MELODY: Tune = [
  [[0, 65], [3, 69], [6, 72], [8, 74], [10, 72], [14, 69]],
  [[0, 70], [4, 74], [6, 70], [8, 65]],
  [[0, 65], [3, 69], [6, 72], [8, 77], [10, 76], [12, 72]],
  [[0, 74], [4, 72], [8, 67], [14, 70]],
  [[0, 69], [3, 72], [6, 77], [8, 79], [10, 77], [14, 72]],
  [[0, 74], [4, 77], [6, 74], [8, 69]],
  [[0, 70], [2, 69], [4, 67], [6, 70], [8, 72], [10, 76], [12, 79]],
  [[0, 77], [4, 72], [6, 69], [8, 65]],
  [[0, 81], [6, 77], [8, 74]],
  [[0, 76], [6, 72], [8, 69], [12, 72]],
  [[0, 74], [6, 77], [8, 82], [12, 81]],
  [[0, 79], [4, 76], [8, 72]],
  [[0, 81], [6, 77], [8, 74], [12, 77]],
  [[0, 82], [3, 79], [6, 77], [8, 74]],
  [[0, 70], [2, 74], [4, 77], [6, 79], [8, 76], [10, 74], [12, 72], [14, 70]],
  [[0, 69], [4, 65], [8, 67], [12, 72]],
];
/** Two half-bar chords per bar. */
const CHORDS: readonly (readonly [Chord, Chord])[] = [
  [F, F], [Bb, Bb], [F, F], [C, C], [F, F], [Dm, Dm], [Gm, C], [F, F],
  [Dm, Dm], [Am, Am], [Bb, Bb], [C, C], [Dm, Dm], [Bb, Bb], [Gm, C], [F, C],
];
/** The tiptoe song: eight bars, played twice. Short notes with holes to giggle in. */
const TIPTOE: Tune = [
  [[0, 62], [3, 65], [6, 69], [10, 70], [12, 69]],
  [[0, 67], [4, 70], [10, 67], [12, 62]],
  [[0, 64], [3, 67], [6, 72], [10, 74], [12, 72]],
  [[0, 69], [4, 65]],
  [[0, 70], [3, 69], [6, 67], [10, 65], [12, 62]],
  [[0, 67], [3, 70], [6, 74]],
  [[0, 72], [3, 69], [6, 64], [10, 67], [12, 64]],
  [[0, 62], [4, 62]],
];
const TIPTOE_CHORDS: readonly (readonly [Chord, Chord])[] = [
  [Dm, Dm], [Gm, Gm], [C, C], [F, F], [Bb, Bb], [Gm, Gm], [Am, C], [Dm, Dm],
];
export const TUNE_BARS = MELODY.length;

type Mood = 'join' | Phase;
export const BPM: Record<Mood, number> = { join: 80, day: 104, night: 92, morning: 88, choose: 96, build: 108, smash: 132, party: PARTY_BPM };
const SWING: Record<Mood, number> = { join: 0, day: 0.14, night: 0.24, morning: 0, choose: 0.2, build: 0.1, smash: 0, party: 0.12 };

/** Seconds until a beat of the party, at least `least` from now. The dancers count beats from phaseTime 0. */
export function beatDelay(phaseTime: number, least: number): number {
  const beat = 60 / PARTY_BPM, t = finite(phaseTime);
  return Math.ceil((t + least) / beat - 1e-9) * beat - t;
}

const CLARINET = [{ ratio: 1, gain: 1 }, { ratio: 3, gain: 0.26, decay: 0.8 }, { ratio: 5, gain: 0.08, decay: 0.6 }] as const;

class Music {
  private mood: Mood = 'join';
  private wanted: Mood = 'join';
  private round = 0;
  private guests = 0;
  private power = 0;
  private lift = false;
  private beatAt = 0;     // when the latest beat sounds
  private heard = false;  // something is scheduled already
  private readonly seq;
  constructor(private readonly synth: Synth) {
    this.seq = synth.sequencer({ bpm: BPM.join, swing: SWING.join, onStep: (n, t, d) => this.step(n, t, d) });
    synth.whenReady(() => this.seq.start());
  }

  set(state: GameState | null, paused: boolean): void {
    const mood: Mood = state && state.phase in BPM ? state.phase : 'join';
    this.round = clamp(state?.round ?? 0, 0, 2);
    this.guests = clamp(state?.guests ?? 0, 0, 9);
    this.lift = !!state?.complete;
    this.power = clamp(state?.smash?.power ?? 0, 0, 1);
    if (state && mood === 'party') this.march(state.phaseTime, paused);
    this.wanted = mood;
  }

  /** Everybody dances on state.phaseTime, so the party starts on its beat and stays there. */
  private march(phaseTime: number, paused: boolean): void {
    if (this.wanted !== 'party') {
      this.mood = 'party';
      this.seq.swing = SWING.party;
      this.seq.bpm = PARTY_BPM;
      const delay = beatDelay(phaseTime, this.heard ? 0.22 : 0.05);
      this.beatAt = this.synth.now + delay;
      this.seq.start(delay);
      return;
    }
    if (paused) return;
    const beat = 60 / PARTY_BPM;
    const off = finite(this.synth.now - this.beatAt - phaseTime) / beat;
    const late = (off - Math.round(off)) * beat; // seconds the music is ahead of the dancers
    this.seq.bpm = PARTY_BPM * (Math.abs(late) < 0.02 ? 1 : 1 - clamp(late * 0.4, -0.04, 0.04));
  }

  private step(n: number, t: number, d: number): void {
    this.heard = true;
    if (n % 4 === 0) this.beatAt = t;
    // A new mood comes in on the next beat, from the top of its tune.
    if (this.wanted !== this.mood && n % 4 === 0) {
      const from = this.mood;
      this.mood = this.wanted;
      this.seq.bpm = BPM[this.mood];
      this.seq.swing = SWING[this.mood];
      this.seq.rewind();
      n = 0;
      d = 60 / this.seq.bpm / 4;
      if (from !== 'join') this.drum(t, 0.09, 0.8);
    }
    const bar = Math.floor(n / 16) % TUNE_BARS;
    const pass = Math.floor(n / (16 * TUNE_BARS));
    const s = n % 16;
    const night = this.mood === 'night';
    const chord = (night ? TIPTOE_CHORDS[bar % 8] : CHORDS[this.mood === 'morning' ? (bar + 8) % 16 : bar])[s < 8 ? 0 : 1];
    const tune = night ? TIPTOE[bar % 8] : MELODY[this.mood === 'morning' ? (bar + 8) % 16 : bar];
    const note = tune.find(([at]) => at === s)?.[1];
    const vary = 0.9 + 0.1 * Math.cos(n * 2.4); // a hand, not a machine
    switch (this.mood) {
      case 'join': return this.join(s, bar, t, chord, note);
      case 'day': return this.day(s, bar, pass, t, d, chord, note, vary);
      case 'night': return this.night(s, bar, t, d, chord, note, vary);
      case 'morning': return this.morning(s, t, d, chord, note);
      case 'choose': return this.choose(s, bar, t, chord, note, vary);
      case 'build': return this.build(s, bar, t, d, chord, note, vary);
      case 'smash': return this.smash(s, bar, t, d, chord, note, vary);
      case 'party': return this.party(s, bar, t, d, chord, note, vary);
    }
  }

  private join(s: number, bar: number, t: number, chord: Chord, note?: number): void {
    if (s % 4 === 0) this.string(t, chord[1][[0, 1, 2, 1][s / 4]], 0.08);
    if (s === 0) this.string(t, chord[0] + 12, 0.09);
    if (note && bar >= 8) this.marimba(t, note, 0.1);
  }

  /** The cabin has a small band; the tower and the castle add to it. */
  private day(s: number, bar: number, pass: number, t: number, d: number, chord: Chord, note: number | undefined, vary: number): void {
    const r = this.round;
    if (s === 0) this.bass(t, chord[0], d * 5);
    if (s === 8) this.bass(t, chord === CHORDS[bar][0] ? chord[0] + (r >= 1 ? 7 : 0) : chord[0], d * 4);
    if (r >= 2 && s === 14) this.bass(t, chord[0] + 12, d * 1.5);

    // Hand drum: doum . . tak . . doum tak
    if (s === 0 || s === 10) this.drum(t, 0.1 * vary, 1);
    if (s === 6 || s === 12) this.drum(t, 0.05 * vary, 1.6);
    if (r >= 1 && s === 15) this.drum(t, 0.035 * vary, 1.9);

    // Every other time round the strings take the first half, so a long day stays fresh.
    if (note) {
      if (pass % 2 && bar < 8) this.string(t, note, 0.18 * vary);
      else this.marimba(t, note, 0.17 * vary);
      if (r >= 2 || this.lift) this.marimba(t, note + 12, 0.05);
    }
    if (r >= 1) {
      if (s % 4 === 2) this.string(t, chord[1][((s - 2) / 4 + bar) % 3], 0.075 * vary);
      if (s % 2 === 0) this.shaker(t, (s % 8 === 4 ? 0.03 : 0.014) * vary);
    }
    if (r >= 2) {
      if (s === 0 || (s === 8 && chord !== CHORDS[bar][0])) this.clarinet(t, chord[1][bar % 2 ? 2 : 1], 0.032, d * 7);
      if (s % 2 === 1) this.shaker(t, 0.008);
    }
    if (this.lift && s % 8 === 4) this.clap(t, 0.06);
  }

  private night(s: number, bar: number, t: number, d: number, chord: Chord, note: number | undefined, vary: number): void {
    // Tip, toe, tip, toe.
    if (s % 8 === 0) this.string(t, chord[0] + 12, 0.15 * vary);
    if (s % 8 === 4) this.string(t, chord[1][s === 4 ? 0 : 1], 0.095 * vary);
    if (bar % 4 === 1 && s === 14) this.string(t, chord[0] + 13, 0.09); // somebody nearly tripped
    if (note) {
      if (bar < 8) this.clarinet(t, note, 0.11 * vary, d * 1.7, true);
      else { this.string(t, note, 0.2 * vary); if (s === 0) this.clarinet(t, note - 12, 0.06, d * 2.5, true); }
    }
    if (bar % 8 === 7 && (s === 10 || s === 12)) this.block(t, s === 10 ? 1 : 1.33, 0.07);
    if (bar % 8 === 3 && (s === 10 || s === 11 || s === 12)) this.block(t, 1 + (s - 10) * 0.12, 0.05);
    if (this.guests > 0 && s % 8 === 4) this.drum(t, 0.025 + 0.004 * this.guests, 0.8); // they are dancing in there
  }

  private morning(s: number, t: number, d: number, chord: Chord, note?: number): void {
    if (s % 2 === 0 && s < 12) this.string(t, chord[1][(s / 2) % 3] + (s >= 6 ? 12 : 0), 0.075);
    if (s === 0) this.string(t, chord[0] + 12, 0.1);
    if (note) this.clarinet(t, note, 0.07, d * 4);
  }

  /** Question and answer, with room to think. */
  private choose(s: number, bar: number, t: number, chord: Chord, note: number | undefined, vary: number): void {
    if (s === 0 || s === 8) this.string(t, chord[0] + 12, 0.12);
    if (s === 4 || s === 12) for (const m of chord[1]) this.string(t, m, 0.045);
    if (s % 8 === 6) this.block(t, 1.2, 0.03);
    if (note) { if (bar % 4 < 2) this.marimba(t, note, 0.15 * vary); else this.string(t, note + 12, 0.1 * vary); }
  }

  /** Something is growing: a busy workshop under the tune. */
  private build(s: number, bar: number, t: number, d: number, chord: Chord, note: number | undefined, vary: number): void {
    if (s % 2 === 0) this.marimba(t, chord[1][[0, 1, 2, 1][(s / 2) % 4]], 0.055 * vary);
    if (s % 4 === 0) this.bass(t, chord[0] + (s % 8 === 4 ? 12 : 0), d * 2.5);
    if (s % 8 === 0) this.drum(t, 0.09, 1);
    if (s % 8 === 6) this.drum(t, 0.045, 1.6);
    if (s % 4 === 2) this.block(t, s % 8 === 2 ? 1 : 1.33, 0.035);
    if (note) { this.string(t, note, 0.17 * vary); if (bar >= 8) this.marimba(t, note + 12, 0.07); }
    if (this.lift && s % 8 === 4) this.clap(t, 0.06);
  }

  /** The building song at a gallop: the faster the creature, the more of the band joins in. */
  private smash(s: number, bar: number, t: number, d: number, chord: Chord, note: number | undefined, vary: number): void {
    const p = this.power;
    if (s % 4 === 0) { this.drum(t, 0.13 * vary, 0.75); this.bass(t, chord[0] + (s % 8 === 4 ? 12 : 0), d * 1.6); }
    if (s % 4 === 2) { this.bass(t, chord[0] + 12, d * 0.8); for (const m of chord[1]) this.string(t, m, 0.05 + 0.02 * p); }
    if (s % 8 === 4) this.clap(t, 0.06);
    if (p > 0.25 && s % 2 === 0) this.snare(t, (s % 8 === 4 ? 0.055 : 0.026) * vary);
    if (p > 0.55 && s % 4 === 3) this.drum(t, 0.07, 1.5);
    if (s === 0 && bar % 4 === 0) this.cymbal(t);
    if (note) {
      this.marimba(t, note, 0.15 * vary);
      if (p > 0.25) this.string(t, note + 12, 0.09 * vary);
      if (p > 0.55) this.clarinet(t, note, 0.05, d * 1.6);
    }
  }

  /** The building song as a jolly march. */
  private party(s: number, bar: number, t: number, d: number, chord: Chord, note: number | undefined, vary: number): void {
    if (s % 8 === 0) { this.drum(t, 0.14, 0.7); this.bass(t, chord[0] + (s === 8 && chord === CHORDS[bar][0] ? 7 : 0), d * 3); }
    if (s % 8 === 4) { for (const m of chord[1]) this.string(t, m, 0.075); this.clap(t, 0.05); }
    // A snare that rolls into every fourth bar.
    if (s % 4 === 0 || s % 8 === 6 || (bar % 4 === 3 && s >= 8)) this.snare(t, (s % 8 === 4 ? 0.06 : 0.03) * vary);
    if (s === 0 && bar % 8 === 0) this.cymbal(t);
    if (note) {
      this.marimba(t, note, 0.15 * vary);
      this.marimba(t, note + 12, 0.07 * vary);
      if (bar >= 8 || bar % 4 >= 2) this.clarinet(t, note, 0.05, d * 2.2);
    }
  }

  // Instruments. Low priority: effects may steal them, never the other way round.
  private marimba(at: number, m: number, gain: number): void {
    this.synth.sample('marimba', { at, rate: rateOf('marimba', m), gain, send: 0.22, bus: 'music', pan: (m - 74) / 50 });
  }
  private string(at: number, m: number, gain: number): void {
    this.synth.sample('string', { at, rate: rateOf('string', m), gain, send: 0.18, bus: 'music', pan: -0.25 });
  }
  /** `funny` slides up into the note, like somebody trying to be quiet. */
  private clarinet(at: number, m: number, gain: number, length: number, funny = false): void {
    this.synth.tone({
      at, freq: midiHz(funny ? m - 1 : m), glideTo: funny ? midiHz(m) : undefined, glideTime: 0.05,
      partials: CLARINET, gain, attack: 0.03, hold: length * 0.5, decay: length * 0.6,
      cutoff: 1900, vibrato: funny ? undefined : { rate: 4.6, depth: 8 }, send: 0.3, bus: 'music', pan: 0.22,
    });
  }
  /** A triangle, not a sine: its third harmonic is what small TV speakers can play. */
  private bass(at: number, m: number, length: number): void {
    this.synth.tone({ at, freq: midiHz(m), type: 'triangle', gain: 0.1, attack: 0.01, hold: length * 0.25, decay: length, cutoff: 650, bus: 'music' });
  }
  private drum(at: number, gain: number, rate: number): void {
    this.synth.sample('drum', { at, gain, rate, pan: 0.12, send: 0.1, bus: 'music' });
  }
  private block(at: number, rate: number, gain: number): void {
    this.synth.sample('tok', { at, gain, rate: rate * 1.5, pan: 0.35, send: 0.25, bus: 'music', priority: 0 });
  }
  private shaker(at: number, gain: number): void {
    this.synth.noise({ at, gain, attack: 0.018, decay: 0.06, filter: 'bandpass', cutoff: 5200, q: 0.8, pan: 0.3, bus: 'music', priority: 0 });
  }
  private snare(at: number, gain: number): void {
    this.synth.noise({ at, gain, attack: 0.002, decay: 0.11, filter: 'bandpass', cutoff: 2300, q: 0.6, pan: -0.15, send: 0.1, bus: 'music', priority: 0 });
  }
  private cymbal(at: number): void {
    this.synth.noise({ at, gain: 0.045, attack: 0.002, decay: 1.1, filter: 'highpass', cutoff: 4500, send: 0.2, bus: 'music', priority: 0 });
  }
  private clap(at: number, gain: number): void {
    for (const delay of [0, 0.012]) {
      this.synth.noise({ at, delay, gain, attack: 0.001, decay: 0.09, filter: 'bandpass', cutoff: 1400, q: 1.1, send: 0.2, bus: 'music', priority: 0 });
    }
  }
}
const rateOf = (i: Instrument, midi: number): number => 2 ** ((midi - REF[i]) / 12);

// ---- effects -------------------------------------------------------------------

/** The quiet sounds that go on: the cart's wooden wheels, and crickets at night. */
class Background {
  private rumble: Loop | null = null;
  private wheels: Loop | null = null;
  private crickets: Loop | null = null;
  constructor(synth: Synth) {
    synth.whenReady(() => {
      this.rumble = synth.loop({ source: 'brown', cutoff: 220 });
      this.wheels = synth.loop({ source: { baked: 'wheels' }, cutoff: 1500 });
      this.crickets = synth.loop({ source: { baked: 'crickets' }, filter: 'bandpass', cutoff: 4300, q: 0.5, send: 0.2 });
    });
  }
  update(state: GameState | null, paused: boolean): void {
    this.crickets?.set({ gain: !paused && state?.phase === 'night' ? 0.022 : 0 }, 0.6);
    const g = state?.grownup;
    const speed = !paused && g?.mode === 'cart' && state?.phase !== 'party' ? clamp(Math.hypot(g.vx, g.vz) / 6, 0, 1.2) : 0;
    const pan = place(g?.x ?? 0);
    this.rumble?.set({ gain: 0.1 * speed, cutoff: 150 + 170 * speed, pan });
    this.wheels?.set({ gain: 0.075 * Math.min(1, speed * 1.5), rate: 0.45 + 0.6 * speed, pan });
  }
}

export function createAudioOn(synth: Synth): GameAudio {
  const random = createRng(9);
  /** Pitch factor of up to +-`cents`. */
  const wobble = (cents: number): number => 2 ** (((random() * 2 - 1) * cents) / 1200);

  bakeSounds(synth);
  const music = new Music(synth);
  const background = new Background(synth);
  const chops = [0, 0];
  let clacks = 0;
  let paused = false;
  let complained = false;
  const complain = (err: unknown): void => {
    if (!complained) console.warn('audio:', err);
    complained = true;
  };

  /** A note in a child's own voice. */
  function kidNote(kid: KidIndex, midi: number, gain: number, o: Partial<SampleOpts> = {}): void {
    synth.sample(KID_VOICE[kid], { rate: rateOf(KID_VOICE[kid], midi) * wobble(5), gain: gain * KID_LEVEL[kid], pan: KID_PAN[kid], send: 0.22, priority: 2, ...o });
  }
  /** A run up the scale in both voices. */
  function run(from: number, count: number, gap: number, gain: number, delay = 0): void {
    for (let i = 0; i < count; i++) {
      kidNote((i % 2) as KidIndex, scale(from + i), gain, { delay: delay + i * gap, pan: i % 2 ? 0.4 : -0.4, send: 0.4 });
    }
  }
  /** A warm chord of reeds. */
  function reeds(notes: readonly number[], gain: number, hold: number, delay = 0, o: Partial<ToneOpts> = {}): void {
    for (const m of notes) {
      synth.tone({ delay, freq: midiHz(m), type: 'sawtooth', gain, attack: 0.025, hold, decay: 0.32, cutoff: 1000, cutoffTo: 500, send: 0.28, priority: 3, ...o });
    }
  }
  function thump(gain: number, delay = 0, pan = 0): void {
    synth.tone({ delay, freq: 175, glideTo: 65, glideTime: 0.13, type: 'triangle', gain, decay: 0.38, pan, priority: 3 });
    synth.noise({ delay, gain: gain * 0.6, attack: 0.003, decay: 0.2, cutoff: 1000, cutoffTo: 220, pan, priority: 2 });
  }
  /** Boi-oi-oing. `p` is the pitch: 1 = a mattress. */
  function boing(p: number, gain: number, pan: number, delay = 0): void {
    synth.tone({ delay, freq: 190 * p, glideTo: 370 * p, glideTime: 0.32, type: 'triangle', vibrato: { rate: 13, depth: 280 }, gain, attack: 0.004, decay: 0.55, pan, send: 0.15, priority: 2 });
  }
  /** One toy brick on another. */
  function clack(midi: number, gain: number, pan: number, delay = 0, priority = 1): void {
    synth.sample('clack', { delay, rate: rateOf('clack', midi) * wobble(25), gain, pan, send: 0.12, priority });
  }

  function material(kind: NodeKind, block: Block, together: boolean, gain: number, pan: number): void {
    // The same block always has the same small shade of its own.
    const p = (0.94 + (String(block).length % 5) * 0.03) * wobble(70);
    const v = { pan, send: 0.1 };
    switch (kind) {
      case 'tree': // tok
        synth.sample('tok', { ...v, gain: gain * 1.5, rate: p });
        break;
      case 'rock': // tink, with a bit of grit
        synth.tone({ ...v, freq: 1480 * p, partials: [{ ratio: 1, gain: 1 }, { ratio: 2.71, gain: 0.45, decay: 0.5 }], gain: gain * 0.6, attack: 0.001, decay: 0.16 });
        synth.noise({ ...v, gain: gain * 0.9, attack: 0.001, decay: 0.06, filter: 'bandpass', cutoff: 2400 * p, q: 0.8, priority: 0 });
        break;
      case 'crate': // a hollow box: bup-bup
        for (const [delay, k] of [[0, 1], [0.07, 0.55]] as const) {
          synth.tone({ ...v, delay, freq: 270 * p, glideTo: 215 * p, glideTime: 0.05, partials: [{ ratio: 1, gain: 1, type: 'triangle' }, { ratio: 2.3, gain: 0.35, decay: 0.4 }], gain: gain * 1.3 * k, attack: 0.001, decay: 0.12 });
        }
        break;
      case 'boulder': // big and round, and bigger when both hit it
        synth.tone({ ...v, freq: 210 * p, glideTo: 130 * p, glideTime: 0.09, partials: [{ ratio: 1, gain: 1, type: 'triangle' }, { ratio: 2.6, gain: 0.3, decay: 0.4 }], gain: gain * (together ? 2.4 : 1.6), attack: 0.002, decay: together ? 0.4 : 0.25, priority: 2 });
        synth.noise({ ...v, gain: gain * 0.9, attack: 0.001, decay: 0.09, cutoff: 1800, cutoffTo: 500 });
        if (together) [77, 81, 84].forEach((m, i) => kidNote((i % 2) as KidIndex, m, 0.13, { delay: 0.03 + i * 0.045 }));
        break;
    }
  }

  function placed(e: Extract<GameEvent, { type: 'place' }>, state: GameState | null): void {
    const rush = e.by === 'rush';
    if (!synth.allow(`place-${e.by}`, rush ? 0.085 : 0.06)) return;
    const building = e.creature ? state?.creature : state?.house;
    const total = building?.plan.length || 1;
    const standing = building ? building.built.reduce((n, b) => n + (b ? 1 : 0), 0) : 0;
    const low = Math.round(clamp(standing / total, 0, 1) * 7); // the higher the house, the higher the clack
    const count = rush ? 1 : clamp(e.cells.length, 1, 6);
    const pan = place(e.x) * 0.6;
    for (let i = 0; i < count; i++) {
      const up = rush ? clacks++ % 3 : i;
      clack(scale(low + up) - 12, (rush ? 0.2 : 0.27) * (1 - 0.06 * i), pan + (rush ? 0.2 * (up - 1) : 0), rush ? 0 : 0.12 + i * 0.055, rush ? 0 : 2);
    }
    if (e.by === 0 || e.by === 1) kidNote(e.by, scale(KID_BASE[e.by] + (low >> 1)), 0.13, { delay: 0.12 + count * 0.055 });
    if (!rush && count > 3) thump(0.12, 0.1, pan);
  }

  /** Hihihi. */
  function giggle(freq: number, gain: number, pan: number, delay = 0, count = 5): void {
    for (let i = 0; i < count; i++) {
      const f = freq * (1.22 - 0.06 * i) * wobble(50);
      synth.tone({ delay: delay + i * 0.105, freq: f * 1.18, glideTo: f, glideTime: 0.06, type: 'sawtooth', gain, attack: 0.012, decay: 0.085, filter: 'bandpass', cutoff: freq * 2.4, q: 1.3, pan, send: 0.15, priority: 2 });
    }
  }
  const VOICE = [235, 520, 430] as const; // how high each seat laughs

  function honk(seat: Seat): void {
    if (!synth.allow(`honk${seat}`, 0.2)) return;
    const v = { type: 'sawtooth' as const, attack: 0.012, send: 0.15, priority: 2, pan: [0, -0.3, 0.3][seat] };
    if (seat === 0) { // the cart: two brass bulbs, baa-boop
      for (const [delay, m] of [[0, 53], [0.15, 57]] as const) synth.tone({ ...v, delay, freq: midiHz(m), gain: 0.2, hold: 0.07, decay: 0.16, cutoff: 1300 });
    } else if (seat === 1) { // a squeaky one: mip-mip
      for (const delay of [0, 0.12]) synth.tone({ ...v, delay, freq: midiHz(77), glideTo: midiHz(79), type: 'square', gain: 0.115, hold: 0.03, decay: 0.09, cutoff: 2600 });
    } else { // a round one: parp
      synth.tone({ ...v, freq: midiHz(69), glideTo: midiHz(72), glideTime: 0.08, type: 'square', gain: 0.1, hold: 0.1, decay: 0.16, cutoff: 1500 });
    }
  }

  function phase(p: Phase, round: number): void {
    switch (p) {
      case 'day': // up and at it: a call that starts higher every day
        [0, 2, 3, 5].forEach((up, i) => synth.sample('marimba', { delay: i * 0.12, rate: rateOf('marimba', scale(clamp(round, 0, 2) + up)), gain: 0.2, send: 0.25, priority: 3 }));
        reeds([60, 65, 69], 0.045, 0.3, 0.36);
        break;
      case 'night': // a sleepy slide down, and an owl
        [77, 74, 69, 65, 62].forEach((m, i) => synth.sample('string', { delay: i * 0.13, rate: rateOf('string', m), gain: 0.24, send: 0.35, priority: 3 }));
        for (const [delay, hold] of [[0.95, 0.06], [1.2, 0.25]] as const) {
          synth.tone({ delay, freq: 390, glideTo: 349, glideTime: 0.3, gain: 0.13, attack: 0.05, hold, decay: 0.2, pan: 0.4, send: 0.5, priority: 2 });
        }
        break;
      case 'morning': // two birds
        [0, 0.55].forEach((at, b) => [0, 0.09, 0.2].forEach((d, i) => synth.tone({
          delay: at + d, freq: midiHz([96, 101, 98][i] - b * 3), glideTo: midiHz([99, 98, 101][i] - b * 3), glideTime: 0.06, gain: 0.07, attack: 0.008, decay: 0.12, pan: b ? 0.4 : -0.4, send: 0.4, priority: 2,
        })));
        run(3, 6, 0.09, 0.11, 0.2);
        break;
      case 'choose': // a question
        [65, 69, 72, 74].forEach((m, i) => synth.sample('string', { delay: i * 0.14, rate: rateOf('string', m), gain: 0.28, send: 0.3, priority: 3 }));
        break;
      case 'build': // sleeves up: knock knock, ta-da
        for (const delay of [0, 0.13]) synth.sample('tok', { delay, gain: 0.3, rate: 0.9, priority: 2 });
        reeds([60, 65, 69, 72], 0.055, 0.3, 0.3);
        break;
      case 'smash': // a drum roll, and everybody climbs up
        for (let i = 0; i < 9; i++) synth.sample('drum', { delay: i * 0.07, gain: 0.08 + i * 0.02, rate: 1.5 - i * 0.05, priority: 2 });
        reeds([53, 60, 65], 0.07, 0.3, 0.68);
        break;
      case 'party':
        reeds([60, 65], 0.07, 0.08);
        reeds([62, 67], 0.07, 0.08, 0.25);
        reeds([65, 69, 72], 0.07, 0.5, 0.5);
        break;
    }
  }

  function play(e: GameEvent, state: GameState | null): void {
    switch (e.type) {
      case 'phase': return phase(e.phase, e.round);
      case 'hit': {
        if (!synth.allow(`hit${e.who}`, 0.1)) return;
        const pan = place(e.x);
        material(e.kind, e.block, e.together, e.who === 'wolf' ? 0.09 : 0.15, pan);
        if (e.who !== 'wolf') kidNote(e.who, scale(KID_BASE[e.who] + CHOP_TUNE[chops[e.who]++ % CHOP_TUNE.length]), 0.12, { delay: 0.02, pan });
        return;
      }
      case 'burst': { // it falls apart, and the blocks pop out
        if (!synth.allow('burst', 0.05)) return;
        const pan = place(e.x), big = e.kind === 'boulder';
        const stony = big || e.kind === 'rock';
        synth.sample(stony ? 'rubble' : 'crackle', { gain: big ? 0.42 : 0.3, rate: (big ? 0.7 : 1) * wobble(80), pan, send: 0.2, priority: 2 });
        if (big) { synth.duck(5, 0.8); thump(0.3, 0, pan); }
        for (let i = 0; i < (big ? 6 : 3); i++) {
          const f = 330 * (1 + i * 0.18) * wobble(40);
          synth.tone({ delay: 0.05 + i * 0.06, freq: f, glideTo: f * 2.3, glideTime: 0.06, gain: 0.13, attack: 0.004, decay: 0.1, pan });
        }
        return;
      }
      case 'pickup': { // pop! one higher for each block on the head
        const n = clamp(e.count, 1, 5) - 1;
        const pan = place(e.x);
        synth.tone({ freq: 420 * (1 + n * 0.2), glideTo: 950 * (1 + n * 0.2), glideTime: 0.05, gain: 0.09, attack: 0.003, decay: 0.08, pan });
        kidNote(e.kid, scale(KID_BASE[e.kid] + 2 + n * 2), 0.26, { delay: 0.02, pan });
        kidNote(e.kid, scale(KID_BASE[e.kid] + 2 + n * 2) + 12, 0.06, { delay: 0.08, pan });
        return;
      }
      case 'place': return placed(e, state);
      case 'hop': {
        if (!synth.allow(`hop${e.kid}`, 0.16)) return;
        const f = midiHz([72, 67][e.kid]) * wobble(40);
        synth.tone({ freq: f, glideTo: f * 1.8, glideTime: 0.11, type: 'triangle', gain: 0.16, attack: 0.008, decay: 0.18, pan: KID_PAN[e.kid] });
        return;
      }
      case 'honk': return honk(e.seat);
      case 'pieceReady': // ding, ding: come and get it
        for (const [delay, m] of [[0, 84], [0.22, 89]] as const) {
          synth.tone({ delay, freq: midiHz(m), partials: [{ ratio: 1, gain: 1 }, { ratio: 2.76, gain: 0.3, decay: 0.35 }, { ratio: 5.4, gain: 0.12, decay: 0.15 }], gain: 0.13, attack: 0.001, decay: 1, send: 0.35, priority: 2 });
        }
        return;
      case 'hook': // clank, and the winch goes trrrip
        synth.tone({ freq: 520, partials: [{ ratio: 1, gain: 1 }, { ratio: 2.32, gain: 0.6, decay: 0.7 }, { ratio: 4.1, gain: 0.3, decay: 0.4 }], gain: 0.13, attack: 0.001, decay: 0.3, send: 0.2, priority: 2 });
        for (let i = 0; i < 7; i++) synth.sample('tok', { delay: 0.12 + i * 0.05, gain: 0.12, rate: 1.3 + i * 0.12 });
        return;
      case 'dock': // pshh, clunk
        synth.noise({ gain: 0.13, attack: 0.03, decay: 0.3, filter: 'bandpass', cutoff: 3000, cutoffTo: 1200, q: 0.7, priority: 2 });
        synth.tone({ delay: 0.16, freq: 240, glideTo: 150, glideTime: 0.06, type: 'triangle', gain: 0.3, attack: 0.002, decay: 0.2, priority: 2 });
        kidNote(1, 77, 0.12, { delay: 0.2, pan: 0 });
        return;
      case 'dropMiss': { // boing: it only bounces, and a miss is funny
        const side = clamp(finite(e.sway), -1, 1);
        synth.duck(3, 0.6);
        boing(0.8, 0.34, side * 0.5);
        boing(1.15, 0.13, side * 0.5, 0.33);
        return;
      }
      case 'dropFit': { // THUNK, and one more note of the chord each time
        synth.duck(7, 0.9);
        thump(0.42);
        clack(53, 0.45, 0, 0.01, 3);
        const m = [53, 57, 60][clamp(e.piece, 0, 2)];
        reeds([m, m + 12], 0.09, 0.35, 0.06);
        kidNote(0, m + 24, 0.14, { delay: 0.12 });
        kidNote(1, m + 24, 0.14, { delay: 0.12 });
        return;
      }
      case 'complete': // it stands!
        synth.duck(7, 1.9);
        reeds([60, 65, 69], 0.065, 0.1);
        reeds([62, 65, 70], 0.065, 0.1, 0.22);
        reeds([65, 69, 72, 77], 0.065, 0.7, 0.44);
        run(3, e.creature ? 13 : 11, 0.06, 0.13, 0.44);
        thump(0.26, 0.44);
        return;
      case 'wolfFetch': // yip yip!
        if (!synth.allow('yip', 0.4)) return;
        for (const [delay, k] of [[0, 1], [0.15, 1.16]] as const) {
          synth.tone({ delay, freq: 520 * k * wobble(40), glideTo: 930 * k, glideTime: 0.07, type: 'sawtooth', gain: 0.4, attack: 0.008, decay: 0.12, filter: 'bandpass', cutoff: 1300, q: 1, pan: place(e.x), send: 0.15 });
        }
        return;
      case 'baa': {
        if (!synth.allow('baa', 0.45)) return;
        const f = 330 * wobble(200);
        synth.tone({ freq: f * 1.05, glideTo: f * 0.9, type: 'sawtooth', vibrato: { rate: 11, depth: 95 }, gain: 0.24, attack: 0.05, hold: 0.22, decay: 0.28, filter: 'bandpass', cutoff: 1050, q: 1.1, pan: place(e.x), send: 0.15 });
        return;
      }
      case 'visitor': { // "oo-ooh?" from the dark, with a yawn in it
        if (!synth.allow('visitor', 0.4)) return;
        const f = 233 * wobble(250);
        synth.tone({ freq: f, glideTo: f * 1.45, glideTime: 0.4, partials: CLARINET, gain: 0.14, attack: 0.08, hold: 0.15, decay: 0.35, cutoff: 1300, vibrato: { rate: 5.5, depth: 45 }, pan: place(e.x), send: 0.4 });
        return;
      }
      case 'bounce': {
        if (!synth.allow(`bounce${e.kid}`, 0.1)) return;
        const pan = place(e.x);
        boing((e.cushion ? 1.5 : 1.15) * wobble(150), 0.24, pan);
        synth.noise({ gain: 0.13, attack: 0.004, decay: 0.12, cutoff: 800, cutoffTo: 300, pan });
        if (e.kid === 0 || e.kid === 1) kidNote(e.kid, scale(KID_BASE[e.kid] + 5), 0.2, { delay: 0.03, pan });
        return;
      }
      case 'cushion': // pomf
        if (!synth.allow(`cushion${e.kid}`, 0.12)) return;
        synth.noise({ gain: 0.26, attack: 0.012, decay: 0.2, cutoff: 1100, cutoffTo: 300, pan: place(e.x) });
        kidNote(e.kid, scale(KID_BASE[e.kid] + 1), 0.15, { delay: 0.03, pan: place(e.x) });
        return;
      case 'tickle':
        if (!synth.allow(`tickle${e.seat}`, 0.5)) return;
        giggle(VOICE[e.seat], 0.42, place(e.x));
        return;
      case 'enter': { // the door opens on the party inside, and shuts again
        if (!synth.allow('enter', 0.5)) return;
        synth.duck(6, 1);
        const more = 1 + 0.08 * clamp(e.guests, 0, 6);
        synth.sample('tok', { gain: 0.2, rate: 0.6 });
        for (let i = 0; i < 4; i++) {
          synth.tone({ delay: 0.12 + i * 0.22, freq: 120, glideTo: 62, glideTime: 0.07, type: 'triangle', gain: 0.2 * more, decay: 0.16, cutoff: 420, priority: 2 });
          for (const m of [[65, 69], [67, 70], [69, 72], [65, 72]][i]) {
            synth.tone({ delay: 0.23 + i * 0.22, freq: midiHz(m), type: 'square', gain: 0.075 * more, attack: 0.006, decay: 0.13, cutoff: 750, send: 0.25, priority: 2 });
          }
        }
        giggle(300, 0.06, 0, 0.35, 4);
        synth.sample('tok', { delay: 1.05, gain: 0.24, rate: 0.5 });
        return;
      }
      case 'home': // a yawn, and night-night
        if (!synth.allow('home', 0.35)) return;
        synth.tone({ freq: 330 * wobble(150), glideTo: 175, glideTime: 0.55, partials: CLARINET, gain: 0.12, attack: 0.1, hold: 0.1, decay: 0.45, cutoff: 1200, pan: place(e.x), send: 0.35 });
        for (const [delay, m] of [[0.45, 69], [0.65, 65]] as const) synth.sample('string', { delay, rate: rateOf('string', m), gain: 0.15, pan: place(e.x), send: 0.35 });
        return;
      case 'light': // fff-ding: a warm little flame
        if (!synth.allow('light', 0.15)) return;
        synth.noise({ gain: 0.13, attack: 0.05, decay: 0.25, filter: 'bandpass', cutoff: 700, cutoffTo: 2200, q: 0.8 });
        synth.tone({ delay: 0.1, freq: midiHz(81), gain: 0.13, attack: 0.006, decay: 0.8, send: 0.4, priority: 2 });
        synth.tone({ delay: 0.17, freq: midiHz(84), gain: 0.1, attack: 0.006, decay: 0.8, send: 0.4, priority: 2 });
        return;
      case 'flash': // shhhing
        if (!synth.allow('flash', 0.3)) return;
        for (let i = 0; i < 5; i++) synth.tone({ delay: i * 0.035, freq: midiHz(scale(9 + i)), gain: 0.075, attack: 0.004, decay: 0.55, pan: place(e.x) + (i - 2) * 0.12, send: 0.5, priority: 2 });
        synth.noise({ gain: 0.06, attack: 0.03, decay: 0.35, filter: 'highpass', cutoff: 4000, pan: place(e.x), priority: 0 });
        return;
      case 'flick':
        if (!synth.allow(`flick${e.seat}`, 0.08)) return;
        if (e.seat === 0) synth.sample('marimba', { rate: rateOf('marimba', 65), gain: 0.18, priority: 2 });
        else kidNote((e.seat - 1) as KidIndex, scale(KID_BASE[e.seat - 1] + CHOP_TUNE[chops[e.seat - 1]++ % CHOP_TUNE.length]), 0.17);
        clack(77, 0.09, 0);
        return;
      case 'lock': // that one! click-clack and a happy pair of notes
        clack(65, 0.3, 0, 0, 2);
        if (e.seat === 0) for (const [delay, m] of [[0.06, 65], [0.17, 72]] as const) synth.sample('marimba', { delay, rate: rateOf('marimba', m), gain: 0.2, priority: 2 });
        else [0, 2, 3].forEach((up, i) => kidNote((e.seat - 1) as KidIndex, scale(KID_BASE[e.seat - 1] + 1 + up), 0.2, { delay: 0.06 + i * 0.09 }));
        return;
      case 'smash': { // toy bricks everywhere: deeper, wider and longer with speed
        if (!synth.allow(e.big ? 'smash-big' : 'smash', 0.09)) return;
        const pan = place(e.x), p = clamp(finite(e.power), 0, 1), n = finite(e.cells?.length) + finite(e.falls?.length);
        synth.sample('rubble', { gain: 0.2 + 0.18 * p, rate: (1.15 - 0.4 * p) * wobble(90), pan, send: 0.15 + 0.15 * p, priority: e.big ? 3 : 2 });
        thump(0.13 + 0.2 * p, 0, pan);
        for (let i = 0; i < Math.min(4, 1 + (n >> 2)); i++) clack(scale(8 - clacks++ % 7) - 12, 0.2, pan + 0.2 * (i - 1), 0.08 + i * 0.07);
        if (e.by === 1 || e.by === 2) kidNote((e.by - 1) as KidIndex, scale(KID_BASE[e.by - 1] + 2 + Math.round(4 * p)), 0.2, { delay: 0.02, pan });
        if (e.big) { // everything holds its breath, and then it rains bricks
          synth.duck(9, 1.6);
          thump(0.45, 0.02);
          synth.sample('rubble', { delay: 0.12, gain: 0.4, rate: 0.5, send: 0.4, priority: 3 });
          synth.tone({ freq: 880, glideTo: 220, glideTime: 0.7, type: 'triangle', gain: 0.08, attack: 0.02, decay: 0.8, send: 0.4, priority: 2 });
          for (let i = 0; i < 8; i++) clack(scale(12 - i) - 12, 0.2, (i % 3 - 1) * 0.4, 0.4 + i * 0.075, 2);
        }
        return;
      }
      case 'dash': { // whoosh, higher for a push between two moves
        if (!synth.allow(`dash${e.seat}`, 0.11)) return;
        synth.noise({ gain: e.move ? 0.1 : 0.05, attack: 0.03, decay: 0.2, filter: 'bandpass', cutoff: e.move ? 700 : 1500, cutoffTo: e.move ? 2300 : 2600, q: 0.8, pan: [0, -0.3, 0.3][e.seat] });
        if (e.seat) kidNote((e.seat - 1) as KidIndex, scale(KID_BASE[e.seat - 1] + CHOP_TUNE[chops[e.seat - 1]++ % CHOP_TUNE.length]), e.move ? 0.14 : 0.09);
        else if (e.move) boing(0.7, 0.16, 0);
        return;
      }
      case 'land':
        thump(0.42, 0, place(e.x));
        synth.duck(4, 0.4);
        return;
      case 'climb':
        if (!synth.allow('climb', 0.1)) return;
        synth.sample('marimba', { rate: rateOf('marimba', scale(4 + clamp(e.rider, 0, 5))), gain: 0.2, send: 0.2, priority: 2 });
        return giggle(300, 0.1, 0.3, 0.05, 2);
      case 'tumble': // wheee, hihi
        if (!synth.allow('tumble', 0.5)) return;
        synth.tone({ freq: 380, glideTo: 860, glideTime: 0.4, partials: CLARINET, gain: 0.12, attack: 0.03, hold: 0.1, decay: 0.35, cutoff: 1900, vibrato: { rate: 8, depth: 40 }, send: 0.3 });
        return giggle(330, 0.16, 0.3, 0.6, 4);
      case 'star': { // ting, one higher each
        const m = scale(5 + clamp(e.n, 1, 5));
        for (const [delay, up, g] of [[0, 0, 0.16], [0.06, 12, 0.07]] as const) synth.tone({ delay, freq: midiHz(m + up), partials: [{ ratio: 1, gain: 1 }, { ratio: 2.76, gain: 0.3, decay: 0.35 }], gain: g, attack: 0.001, decay: 1, send: 0.4, priority: 3 });
        return;
      }
      case 'alive': // the lamp heart beats twice, a shimmer runs through it, and it says hello
        synth.duck(9, 2.9);
        for (const delay of [0, 0.2, 0.6, 0.8]) synth.tone({ delay, freq: 130, glideTo: 70, glideTime: 0.1, type: 'triangle', gain: 0.3, decay: 0.2, priority: 3 });
        run(1, 14, 0.055, 0.13, 0.95);
        reeds([53, 60, 65, 69], 0.06, 0.7, 1.7);
        for (const [delay, a, b] of [[1.8, 175, 262], [2.15, 262, 349]] as const) {
          synth.tone({ delay, freq: a, glideTo: b, glideTime: 0.16, type: 'sawtooth', gain: 0.22, attack: 0.03, hold: 0.08, decay: 0.3, filter: 'bandpass', cutoff: 800, q: 1, send: 0.3, priority: 3 });
        }
        return;
    }
  }

  return {
    unlock: () => synth.unlock(),
    setMuted: (on) => synth.setMuted(on),
    join(seat: Seat) {
      if (seat === 0) {
        [53, 60, 65].forEach((m, i) => synth.sample('string', { delay: i * 0.12, rate: rateOf('string', m), gain: 0.3, send: 0.25, priority: 2 }));
        return clack(60, 0.25, 0, 0.36);
      }
      const kid: KidIndex = seat === 1 ? 0 : 1;
      [0, 2, 3].forEach((up, i) => kidNote(kid, scale(KID_BASE[kid] + up), 0.24, { delay: i * 0.1 }));
      clack(72, 0.12, KID_PAN[kid], 0.3);
    },
    update(state, events, nowPaused) {
      try {
        if (nowPaused !== paused) {
          paused = nowPaused;
          synth.setLevel('music', MUSIC_LEVEL * (paused ? 0.35 : 1), 0.15);
        }
        music.set(state, paused);
        background.update(state, paused);
      } catch (err) { complain(err); } // sound must never stop the game
      for (const e of events) {
        try { play(e, state); } catch (err) { complain(err); }
      }
      try { synth.tick(); } catch (err) { complain(err); }
    },
  };
}

// ---- computed sounds -------------------------------------------------------------

/** Struck or plucked: partials are [ratio, gain, ring time in seconds]. */
function strike(d: Float32Array, rate: number, freq: number, partials: readonly (readonly [number, number, number])[], at = 0): void {
  for (const [ratio, gain, ring] of partials) {
    const w = (2 * Math.PI * freq * ratio) / rate;
    if (w < Math.PI) addRing(d, at, w, ring * rate, gain);
  }
}
/** A short burst of dull noise at `at`. */
function knock(d: Float32Array, rate: number, at: number, gain: number, seconds: number, dull: number, r: () => number): void {
  let y = 0;
  const n = Math.min(d.length - at, Math.floor(seconds * 6 * rate));
  for (let i = 0; i < n; i++) {
    y += (r() * 2 - 1 - y) * dull;
    d[at + i] += gain * y * Math.min(1, i / (0.0006 * rate)) * Math.exp(-i / (seconds * rate));
  }
}
function fadeEnd(d: Float32Array, rate: number): void {
  const n = Math.min(d.length, Math.floor(0.06 * rate));
  for (let i = 0; i < n; i++) d[d.length - 1 - i] *= i / n;
}

function bakeSounds(synth: Synth): void {
  const bake = (key: string, seconds: number, make: (d: Float32Array, rate: number, r: () => number) => void): void =>
    synth.bake(key, seconds, (d, rate) => { make(d, rate, createRng(key.length * 7 + 3)); fadeEnd(d, rate); });
  const plucked = (ring: number, where: number, count: number): [number, number, number][] =>
    Array.from({ length: count }, (_, i) => [i + 1, Math.sin((i + 1) * Math.PI * where) / (i + 1), ring / (i + 1) ** 0.8]);

  bake('harp', 1.3, (d, rate) => strike(d, rate, midiHz(REF.harp), plucked(0.2, 0.3, 7)));
  bake('xylo', 0.9, (d, rate, r) => {
    strike(d, rate, midiHz(REF.xylo), [[1, 1, 0.12], [3, 0.32, 0.045], [6.1, 0.14, 0.012]]);
    knock(d, rate, 0, 0.25, 0.003, 0.6, r);
  });
  bake('marimba', 1.4, (d, rate, r) => {
    strike(d, rate, midiHz(REF.marimba), [[1, 1, 0.2], [3.93, 0.2, 0.05], [9.3, 0.07, 0.012]]);
    knock(d, rate, 0, 0.12, 0.004, 0.3, r);
  });
  bake('string', 1.2, (d, rate, r) => {
    strike(d, rate, midiHz(REF.string), plucked(0.17, 0.23, 12));
    knock(d, rate, 0, 0.1, 0.003, 0.4, r);
  });
  // Two small ticks: the brick touches, then it sits.
  bake('clack', 0.35, (d, rate, r) => {
    const f = midiHz(REF.clack);
    const box = [[1, 0.8, 0.035], [2.7, 0.5, 0.014], [5.2, 0.28, 0.006]] as const;
    knock(d, rate, 0, 0.5, 0.0025, 0.7, r);
    strike(d, rate, f * 1.3, box.map(([a, b, c]) => [a, b * 0.4, c * 0.6] as const));
    const sit = Math.floor(0.022 * rate);
    knock(d, rate, sit, 0.9, 0.004, 0.5, r);
    strike(d, rate, f, box, sit);
  });
  // A stick on a log.
  bake('tok', 0.35, (d, rate, r) => {
    strike(d, rate, 430, [[1, 1, 0.03], [2.4, 0.5, 0.014], [4.3, 0.2, 0.006]]);
    knock(d, rate, 0, 0.7, 0.004, 0.45, r);
  });
  bake('drum', 0.6, (d, rate, r) => {
    let turn = 0;
    for (let i = 0; i < d.length; i++) {
      const t = i / rate;
      turn += (2 * Math.PI * (98 + 70 * Math.exp(-t / 0.025))) / rate;
      d[i] += Math.sin(turn) * Math.min(1, t / 0.002) * Math.exp(-t / 0.085);
    }
    strike(d, rate, 235, [[1, 0.3, 0.04], [1.6, 0.18, 0.025]]);
    knock(d, rate, 0, 0.5, 0.008, 0.25, r);
  });
  const pieces = (d: Float32Array, rate: number, r: () => number, count: number, low: number, high: number, ring: number): void => {
    for (let k = 0; k < count; k++) {
      const at = Math.floor(r() ** 1.8 * 0.7 * d.length);
      strike(d, rate, low + r() * (high - low), [[1, 0.2 + r() * 0.5, ring * (0.4 + r())]], at);
      knock(d, rate, at, 0.4 + r() * 0.6, 0.004 + r() * 0.006, 0.4, r);
    }
  };
  bake('crackle', 0.6, (d, rate, r) => { knock(d, rate, 0, 1.6, 0.02, 0.5, r); pieces(d, rate, r, 16, 350, 1300, 0.012); });
  bake('rubble', 0.8, (d, rate, r) => { knock(d, rate, 0, 2, 0.035, 0.3, r); pieces(d, rate, r, 22, 500, 2200, 0.01); });

  // Loops. Wooden wheels over the meadow: uneven small knocks.
  synth.bake('wheels', 2.1, (d, rate) => {
    const r = createRng(31);
    for (let at = 0; at < d.length - 1; at += Math.floor((0.05 + r() * 0.06) * rate)) {
      strike(d.subarray(at, Math.min(d.length, at + Math.floor(0.2 * rate))), rate, 260 + r() * 260, [[1, 0.3 + r() * 0.7, 0.014], [2.3, 0.2, 0.007]]);
      knock(d, rate, at, 0.35, 0.006, 0.3, r);
    }
  }, true);
  // Three crickets, each with its own pitch and patience.
  synth.bake('crickets', 5.3, (d, rate) => {
    const r = createRng(32);
    for (const [freq, every, gain] of [[4150, 0.83, 1], [4520, 1.27, 0.6], [3850, 1.9, 0.45]] as const) {
      for (let t = r() * every; t < d.length / rate - 0.15; t += every * (0.9 + r() * 0.2)) {
        for (let p = 0; p < 3; p++) {
          const at = Math.floor((t + p * 0.042) * rate), n = Math.floor(0.03 * rate);
          for (let i = 0; i < n && at + i < d.length; i++) d[at + i] += gain * Math.sin((2 * Math.PI * freq * i) / rate) * Math.sin((Math.PI * i) / n) ** 2;
        }
      }
    }
  }, true);
}

// ---- what tools/render-audio.mjs renders (never imported by the game) --------------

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
  /** Only what the audio reads. `built` = how much of the house stands, 0..1. */
  const state = (over: Partial<GameState> = {}, built = 0, vx = 0): GameState => {
    const house = { plan: Array.from({ length: 200 }), built: Array.from({ length: 200 }, (_, i) => i < built * 200) };
    return {
      phase: 'day', phaseTime: 0, time: 0, round: 0, complete: false, guests: 0, house, creature: house,
      grownup: { mode: 'cart', x: 0, z: 5, vx, vz: 0 }, ...over,
    } as unknown as GameState;
  };
  const cues: AudioCue[] = [];
  /** Effects alone: music would hide them, so these cues mute it (see the tool). */
  const fx = (name: string, seconds: number, at: Record<number, GameEvent[]>, s = (_t: number) => state()): void => {
    const todo = Object.entries(at).map(([t, events]) => ({ frame: Math.round(Number(t) * 60), events }));
    cues.push({
      name, group: 'fx', seconds,
      drive: (a, t, frame) => a.update(s(t), todo.filter((x) => x.frame === frame).flatMap((x) => x.events), false),
    });
  };
  const every = (from: number, to: number, gap: number, e: (i: number) => GameEvent[]): Record<number, GameEvent[]> =>
    Object.fromEntries(Array.from({ length: Math.round((to - from) / gap) }, (_, i) => [from + i * gap, e(i)]));
  const o = { x: 0, z: 4 };
  const wood: Block = 'wood';
  const cells = (n: number): number[] => Array.from({ length: n }, (_, i) => i);
  const hit = (who: KidIndex | 'wolf', kind: NodeKind, together = false): GameEvent => ({ type: 'hit', who, node: 1, kind, block: wood, together, ...o });
  const put = (by: Extract<GameEvent, { type: 'place' }>['by'], n: number, x = 0): GameEvent => ({ type: 'place', by, creature: false, cells: cells(n), x, y: 0, z: 4 });
  const pickup = (kid: KidIndex, count: number, x = 0): GameEvent => ({ type: 'pickup', kid, block: wood, x, y: 0, z: 4, count });

  for (const kid of [0, 1] as const) {
    const who = ['blue', 'orange'][kid];
    const seat = (kid + 1) as Seat;
    cues.push({ name: `join-${who}`, group: 'fx', seconds: 1.5, drive: (a, _t, f) => { if (f === 0) a.join(seat); } });
    fx(`chop-${who}`, 4, every(0, 3.6, 0.3, () => [hit(kid, 'tree')]));
    fx(`pickup-${who}`, 1.2, { 0: [pickup(kid, 1)] });
    fx(`pickup-climb-${who}`, 1.8, every(0, 0.9, 0.3, (i) => [pickup(kid, i + 1)]));
    fx(`place-${who}`, 1.4, { 0: [put(kid, 4)] });
    fx(`hop-${who}`, 0.6, { 0: [{ type: 'hop', kid }] });
    fx(`honk-${who}`, 0.8, { 0: [{ type: 'honk', seat }] });
    fx(`bounce-${who}`, 1.2, { 0: [{ type: 'bounce', kid, cushion: false, ...o }] });
    fx(`cushion-${who}`, 0.8, { 0: [{ type: 'cushion', kid, ...o }] });
    fx(`tickle-${who}`, 1, { 0: [{ type: 'tickle', seat, ...o }] });
    fx(`flick-${who}`, 0.8, { 0: [{ type: 'flick', seat }] });
    fx(`lock-${who}`, 1.2, { 0: [{ type: 'lock', seat }] });
    fx(`mash-${who}`, 4, every(0, 3.6, 1 / 8, () => [hit(kid, 'tree'), { type: 'hop', kid }]));
  }
  cues.push({ name: 'join-grownup', group: 'fx', seconds: 1.5, drive: (a, _t, f) => { if (f === 0) a.join(0); } });
  fx('honk-grownup', 0.8, { 0: [{ type: 'honk', seat: 0 }] });
  fx('tickle-grownup', 1, { 0: [{ type: 'tickle', seat: 0, ...o }] });
  fx('choose-grownup', 1.8, { 0: [{ type: 'flick', seat: 0 }], 0.5: [{ type: 'lock', seat: 0 }] });
  for (const kind of ['tree', 'rock', 'crate', 'boulder'] as const) {
    fx(`hit-${kind}`, 1.8, { 0: [hit('wolf', kind)], 0.5: [hit(0, kind)], 1: [hit(1, kind, kind === 'boulder')] });
    fx(`burst-${kind}`, 1.3, { 0: [{ type: 'burst', kind, block: wood, ...o }] });
  }
  fx('place-rising', 9, every(0, 8, 1, () => [put('wolf', 4)]), (t) => state({}, t / 8));
  fx('place-rush', 3.5, every(0, 3, 0.1, () => [put('rush', 1)]), (t) => state({}, t / 3));
  fx('piece-ready', 1.6, { 0: [{ type: 'pieceReady', piece: 0 }] });
  fx('hook', 1, { 0: [{ type: 'hook' }] });
  fx('dock', 1, { 0: [{ type: 'dock' }] });
  fx('drop-miss', 1.4, { 0: [{ type: 'dropMiss', sway: 0.6 }] });
  fx('drop-fit', 6, every(0, 5.4, 1.8, (piece) => [{ type: 'dropFit', piece }, put('grownup', 30)]));
  fx('complete', 3, { 0: [{ type: 'complete', round: 0, creature: false }] });
  fx('wolf-fetch', 0.8, { 0: [{ type: 'wolfFetch', ...o }] });
  fx('baa', 1, { 0: [{ type: 'baa', ...o }] });
  fx('visitor', 1.4, { 0: [{ type: 'visitor', ...o }] });
  fx('bounce-cushion', 1.2, { 0: [{ type: 'bounce', kid: -1, cushion: true, ...o }] });
  fx('enter', 1.8, { 0: [{ type: 'enter', guests: 2 }] });
  fx('home', 1.6, { 0: [{ type: 'home', ...o }] });
  fx('light', 1.4, { 0: [{ type: 'light', lantern: 0 }] });
  fx('flash', 1.2, { 0: [{ type: 'flash', ...o }] });
  const crash = (by: Extract<GameEvent, { type: 'smash' }>['by'], power: number, n: number, big = false): GameEvent => ({ type: 'smash', by, cells: cells(n), falls: big ? cells(40) : [], x: 0, y: 2, z: 0, dx: 0, dz: -1, power, big });
  fx('smash-slow-to-fast', 5, every(0, 4.5, 0.75, (i) => [crash('body', i / 5, 2 + i)]));
  fx('smash-big', 3, { 0: [crash('body', 1, 8, true)] });
  for (const seat of [1, 2] as const) fx(`move-${['blue', 'orange'][seat - 1]}`, 1.2, { 0: [{ type: 'dash', seat, move: true }, crash(seat, 0.5, 3)] });
  fx('stomp', 1.4, { 0: [{ type: 'dash', seat: 0, move: true }], 0.4: [{ type: 'land', x: 0, z: 0 }, crash(0, 0.6, 5)] });
  fx('climb', 2, every(0, 1.5, 0.25, (rider) => [{ type: 'climb', rider }]));
  fx('tumble', 1.6, { 0: [{ type: 'tumble', rider: 0 }] });
  fx('stars', 3.4, every(0, 2.25, 0.45, (i) => [{ type: 'star', n: i + 1 }]));
  fx('alive', 4, { 0: [{ type: 'alive' }] });
  (['day', 'night', 'morning', 'choose', 'build', 'smash', 'party'] as const).forEach((p) => fx(`phase-${p}`, 2.2, { 0: [{ type: 'phase', phase: p, round: 0 }] }));
  fx('cart', 5, {}, (t) => state({}, 0, Math.min(6, t * 2)));
  fx('crickets', 6, {}, () => state({ phase: 'night', grownup: undefined }));

  const loop = (mood: Mood): number => (TUNE_BARS * 16 * 15) / BPM[mood];
  const still = { mode: 'lamp' } as unknown as GameState['grownup'];
  const song = (name: string, mood: Mood, over: Partial<GameState> = {}, seconds = loop(mood) + 6): void => {
    cues.push({
      name: `music-${name}`, group: 'music', seconds, seams: [0.05 + loop(mood)],
      // phaseTime 0.45 at the start makes the party's first beat fall at 0.05, like the others.
      drive: (a, t) => a.update(mood === 'join' ? null : state({ phase: mood, phaseTime: t + 0.45, grownup: still, ...over }), [], false),
    });
  };
  song('join', 'join');
  for (const round of [0, 1, 2]) song(`day-${round + 1}`, 'day', { round });
  song('complete', 'day', { round: 1, complete: true }, 6);
  song('night', 'night', { guests: 2 });
  song('morning', 'morning', {}, 8);
  song('choose', 'choose');
  song('build', 'build');
  song('smash', 'smash', { smash: { power: 0.8 } as GameState['smash'] });
  song('party', 'party');

  // Everything at once: the castle, both children mashing, pieces, a rush.
  cues.push({
    name: 'mix-busy', group: 'mix', seconds: 16,
    drive: (a, t, f) => {
      const e: GameEvent[] = [];
      if (f > 60) {
        const kinds = ['tree', 'rock', 'crate', 'boulder'] as const;
        if (f % 18 === 0) e.push(hit(0, kinds[(f / 18) % 4]));
        if (f % 20 === 0) e.push(hit(1, kinds[(f / 20) % 4], f % 80 === 0));
        if (f % 28 === 0) e.push(pickup(0, 1 + ((f / 28) % 3), -5));
        if (f % 32 === 0) e.push(pickup(1, 1 + ((f / 32) % 3), 5));
        if (f % 75 === 0) e.push(put(0, 4, -4), put(1, 4, 4), { type: 'burst', kind: 'rock', block: wood, ...o });
        if (f % 130 === 0) e.push({ type: 'wolfFetch', ...o }, { type: 'baa', x: 6, z: 3 }, { type: 'honk', seat: 0 });
        if (f % 240 === 0) e.push({ type: 'dropFit', piece: 1 }, put('grownup', 30), { type: 'burst', kind: 'boulder', block: wood, ...o });
        if (f > 720 && f % 6 === 0) e.push(put('rush', 1));
        if (f === 840) e.push({ type: 'complete', round: 2, creature: false });
      }
      a.update(state({ round: 2, complete: f >= 840 }, t / 16, 6), e, false);
    },
  });
  // The smash with everybody mashing.
  cues.push({
    name: 'mix-smash', group: 'mix', seconds: 16,
    drive: (a, t, f) => {
      const e: GameEvent[] = [], power = Math.min(1, t / 8);
      if (f > 60) {
        for (const seat of [1, 2] as const) if ((f + seat * 5) % 14 === 0) e.push({ type: 'dash', seat, move: f % 4 === 0 });
        if (f % 48 === 0) e.push(crash('body', power, 5));
        if (f % 50 === 7) e.push(crash(1, power, 3));
        if (f % 50 === 32) e.push(crash(2, power, 3));
        if (f % 100 === 40) e.push({ type: 'land', x: 0, z: 0 }, crash(0, power, 5));
        if (f % 90 === 20) e.push({ type: 'tumble', rider: 1 });
        if (f === 840) e.push(crash('body', 1, 8, true));
      }
      a.update(state({ phase: 'smash', grownup: still, smash: { power } as GameState['smash'] }), e, false);
    },
  });
  // An ordinary stretch of the second day.
  cues.push({
    name: 'mix-typical', group: 'mix', seconds: 20,
    drive: (a, t, f) => {
      const e: GameEvent[] = [];
      if (f > 60) {
        if (f % 200 < 80 && f % 24 === 0) e.push(hit(((f / 24) % 2) as KidIndex, 'tree'));
        if (f % 200 === 100) e.push(pickup(0, 1, -4), pickup(1, 1, 4));
        if (f % 200 === 120) e.push(pickup(0, 2, -4));
        if (f % 200 === 180) e.push(put(0, 4, -2));
        if (f % 200 === 195) e.push(put(1, 4, 2));
        if (f % 500 === 0) e.push({ type: 'baa', x: 6, z: 3 });
      }
      a.update(state({ round: 1 }, t / 20, f % 300 < 150 ? 5 : 0), e, false);
    },
  });
  // A busy night: visitors coming, bouncing, tickling and going in.
  cues.push({
    name: 'mix-night', group: 'mix', seconds: 16,
    drive: (a, _t, f) => {
      const e: GameEvent[] = [];
      if (f % 110 === 50) e.push({ type: 'visitor', x: -8, z: 7 });
      if (f % 70 === 60) e.push({ type: 'bounce', kid: ((f / 70 | 0) % 2) as KidIndex, cushion: f % 140 === 60, x: 3, z: 5 });
      if (f % 190 === 180) e.push({ type: 'tickle', seat: 1, x: -4, z: 5 });
      if (f % 260 === 250) e.push({ type: 'enter', guests: 2 });
      if (f % 150 === 140) e.push({ type: 'flash', ...o }, { type: 'light', lantern: 1 });
      a.update(state({ phase: 'night', guests: Math.floor(f / 260), grownup: still }), e, false);
    },
  });
  return cues;
}
