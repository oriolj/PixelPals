/**
 * All the sound of Treasure Mine, on top of shared/web/audio/synth.ts.
 *
 * Every tune is our own. Each place has its key, metre and instruments, and the children's
 * notes always come from the pentatonic scale of the tune that is playing, so mashing fits.
 * Blue is glass (sine chime), orange is wood (kalimba): same notes, same loudness,
 * different material. The grown-up is warm brass and iron.
 *
 * Levels: loops and music at the bottom, digging just above, finds on top; the big
 * rewards duck the music.
 */
import { createRng } from '@shared/rng.ts';
import { addRing, midiHz, Synth, type Loop, type Partial_, type SampleOpts, type ToneOpts } from '@shared/audio/synth.ts';
import { lookOf, PARTY_BPM,
  BLAST, COLS, DEPTHS, FOSSILS, LAMPS, MINERALS, PIECES, STONE, WATER,
  type AnimalKind, type BoneKind, type CaveKind, type GameAudio, type GameEvent, type GameState, type GemKind,
  type KidIndex, type Phase, type Seat, type Zone,
} from './contract.ts';

export const createAudio = (): GameAudio => createAudioOn(new Synth(undefined, { musicLevel: MUSIC_LEVEL }));

export const MUSIC_LEVEL = 0.7;

// ---- timbres ---------------------------------------------------------------

const GLASS: readonly Partial_[] = [
  { ratio: 1, gain: 1 }, { ratio: 3, gain: 0.2, decay: 0.4 }, { ratio: 6.3, gain: 0.07, decay: 0.12 },
];
const WOOD: readonly Partial_[] = [
  { ratio: 1, gain: 1, type: 'triangle' }, { ratio: 2, gain: 0.3, decay: 0.5 }, { ratio: 5.4, gain: 0.16, decay: 0.1 },
];
const CRYSTAL: readonly Partial_[] = [
  { ratio: 1, gain: 1 }, { ratio: 2, gain: 0.22, decay: 0.7 }, { ratio: 4, gain: 0.16, decay: 0.3 },
];
const IRON: readonly Partial_[] = [
  { ratio: 1, gain: 1 }, { ratio: 2.76, gain: 0.45, decay: 0.5 }, { ratio: 5.4, gain: 0.2, decay: 0.2 },
];
const BONE: readonly Partial_[] = [
  { ratio: 1, gain: 1, type: 'triangle' }, { ratio: 3.9, gain: 0.35, decay: 0.25 }, { ratio: 9.2, gain: 0.12, decay: 0.08 },
];
const KID_LEVEL = [0.9, 1.1] as const;

// ---- the tunes -------------------------------------------------------------

export type Mood = 'join' | 'depth0' | 'depth1' | 'depth2' | 'lift' | 'ride' | 'room' | 'party';
type Chord = readonly [bass: number, tones: readonly [number, number, number]];
const CHORDS: Record<string, Chord> = {
  G: [43, [67, 71, 74]], Em: [40, [64, 67, 71]], C: [48, [64, 67, 72]], D: [38, [66, 69, 74]], Am: [45, [64, 69, 72]],
  Bm: [47, [66, 71, 74]], A: [45, [64, 69, 73]], E: [40, [64, 68, 71]], 'F#m': [42, [66, 69, 73]], Cmaj7: [36, [64, 67, 71]],
};
interface Bar { chords: readonly [Chord, Chord]; notes: readonly (number | null)[] }
interface Song { bpm: number; swing: number; steps: number; key: 'G' | 'D' | 'A'; bars: readonly Bar[] }

const LETTER: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
function midi(name: string): number {
  const m = /^([A-G])(#?)(\d)$/.exec(name);
  if (!m) throw new Error(`not a note: ${name}`);
  return 12 * (Number(m[3]) + 1) + LETTER[m[1]] + (m[2] ? 1 : 0);
}
/** One line per bar: "chord: notes" or "first half,second half: notes"; the notes share the bar evenly. */
function song(bpm: number, swing: number, beats: number, key: Song['key'], text: string): Song {
  const steps = beats * 4;
  const bars = text.trim().split('\n').map((line): Bar => {
    const [names, tune] = line.split(':');
    const chords = names.trim().split(',').map((n) => CHORDS[n]);
    const tokens = tune.trim().split(/\s+/);
    if (chords.some((c) => !c) || tokens.length * 2 !== steps) throw new Error(`bad bar: ${line}`);
    return { chords: [chords[0], chords[1] ?? chords[0]], notes: tokens.map((t) => (t === '.' ? null : midi(t))) };
  });
  return { bpm, swing, steps, key, bars };
}

export const SONGS: Record<Mood, Song> = {
  join: song(88, 0.1, 4, 'G', `
    G:  B4 .  D5 .  G5 .  .  .
    D:  F#5 . .  .  D5 .  .  .
    C:  E5 .  G5 .  C6 .  .  .
    G:  B5 .  .  .  G5 .  .  .
    Am: A5 .  .  G5 E5 .  .  .
    Em: G5 .  .  .  B4 .  .  .
    Am: C5 .  E5 .  A5 .  .  .
    D:  F#5 . .  .  .  .  .  .
    G:  .  .  .  .  .  .  D5 .
    Em: .  .  .  .  .  .  G5 .
    C:  .  .  .  .  .  .  E5 .
    D:  .  .  .  .  .  .  A5 .
    G:  B5 .  .  .  .  .  D5 .
    Em: E5 .  .  .  .  .  .  .
    Am,D: C5 . E5 .  D5 .  F#5 .
    G:  G5 .  .  .  .  .  .  .`),
  // Something small and busy with a home under the roots: it hops in just after the beat.
  depth0: song(112, 0.18, 4, 'G', `
    G:  .  D5 G5 D5 B4 .  A4 .
    C,G: C5 . E5 .  D5 .  .  .
    Am: .  E5 A5 E5 C5 .  B4 .
    D:  A4 .  D5 .  F#5 . .  .
    G:  .  D5 G5 D5 B4 .  A4 .
    C:  C5 .  E5 .  G5 .  E5 .
    D:  D5 .  .  F#5 A5 . F#5 .
    G:  G5 .  D5 .  G4 .  .  .
    Em: E5 .  .  G5 .  .  F#5 .
    G:  D5 .  B4 .  .  .  .  .
    C:  C5 .  .  E5 .  .  D5 .
    G:  B4 .  G4 .  .  .  .  .
    Em: E5 .  .  G5 .  .  B5 .
    Am: A5 .  E5 .  .  .  .  .
    C:  G5 F#5 E5 . D5 .  C5 .
    D:  D5 .  .  .  A4 .  D5 .
    G:  G5 .  B5 .  .  .  D5 .
    G:  .  .  G4 .  B4 .  .  .
    C:  G5 .  A5 .  .  .  E5 .
    C:  .  .  G4 .  C5 .  .  .
    Em: B5 .  A5 .  G5 .  E5 .
    D:  F#5 . .  A5 .  .  D5 .
    C,D: E5 . G5 .  F#5 . A5 .
    G:  G5 .  .  .  .  .  .  .`),
  // A slow three, drifting; the raised fourth (F# over C) keeps it wondering, never dark.
  depth1: song(80, 0, 3, 'G', `
    Cmaj7: E5 . .  .  B5 .
    D:  .  .  A5 .  F#5 .
    Em: G5 .  .  .  .  .
    Em: .  .  .  .  D5 .
    Cmaj7: E5 . .  .  B4 .
    G:  .  .  D5 .  G5 .
    D:  A5 .  .  .  .  .
    D:  .  .  .  .  .  .
    Em: B5 .  G5 .  E5 .
    Am: C6 .  .  .  .  .
    G:  B5 .  G5 .  D5 .
    D:  F#5 . .  .  .  .
    Cmaj7: G5 . E5 . C5 .
    Em: B4 .  .  .  E5 .
    Am: A5 .  .  .  G5 .
    G:  B5 .  .  .  .  .
    Em: E5 .  F#5 . G5 .
    G:  B5 .  .  .  .  .
    Am: A5 .  G5 .  E5 .
    Cmaj7: C5 . .  .  .  .
    D:  D5 .  E5 .  F#5 .
    Am: A5 .  .  .  G5 .
    Cmaj7: E5 . .  .  B4 .
    Cmaj7: . . .  .  .  .`),
  depth2: song(100, 0, 4, 'D', `
    D:  F#5 . .  A5 D6 .  .  .
    A:  C#6 . .  B5 A5 .  .  .
    Bm: B5 .  .  D6 F#6 . .  .
    G:  E6 .  D6 .  B5 .  .  .
    D:  A5 .  .  F#5 D5 . .  .
    Em: E5 .  .  G5 B5 .  .  .
    A:  A5 .  B5 .  C#6 . E6 .
    D:  D6 .  .  .  .  .  .  .
    G:  G5 .  B5 .  D6 .  .  B5
    D:  A5 .  .  .  F#5 . .  .
    Em: G5 .  B5 .  E6 .  .  D6
    A:  C#6 . .  .  A5 .  .  .
    Bm: B5 .  D6 .  F#6 . .  D6
    G:  D6 .  .  .  B5 .  .  .
    Em: E6 .  F#6 . G6 .  E6 .
    A:  C#6 . .  .  E6 .  A5 .
    D:  D6 .  .  .  .  .  A5 .
    Bm: B5 .  .  .  .  .  F#5 .
    G:  G5 .  .  .  A5 .  B5 .
    A:  A5 .  .  .  .  .  .  .
    D:  D6 .  .  .  .  .  F#6 .
    Em: E6 .  .  .  .  .  B5 .
    G:  D6 .  B5 .  G5 .  B5 .
    A:  C#6 . .  .  .  .  .  .`),
  // Only the chords matter: the winch plays them downwards.
  lift: song(120, 0, 4, 'G', `
    G:  .  .  .  .  .  .  .  .
    Em: .  .  .  .  .  .  .  .
    C:  .  .  .  .  .  .  .  .
    D:  .  .  .  .  .  .  .  .`),
  ride: song(156, 0, 4, 'A', `
    A:  A5 .  E5 .  A5 .  B5 .
    A:  C#6 . B5 .  A5 .  .  .
    G:  G5 .  D5 .  G5 .  A5 .
    G:  B5 .  A5 .  G5 .  .  .
    D:  F#5 . A5 .  D6 .  A5 .
    D:  F#5 . E5 .  D5 .  .  .
    E:  E5 .  G#5 . B5 .  D6 .
    A,E: C#6 . .  .  B5 .  .  .
    A:  E6 .  .  C#6 . .  A5 .
    A:  E6 .  .  C#6 . .  E6 .
    G:  D6 .  .  B5 .  .  G5 .
    G:  D6 .  .  B5 .  .  D6 .
    F#m: C#6 . A5 . F#5 . A5 .
    Bm: B5 .  .  .  .  .  F#5 .
    D:  A5 .  D6 .  F#6 . D6 .
    E:  E6 .  .  .  .  .  .  .
    A:  A5 .  .  .  A5 C#6 E6 .
    A:  .  .  .  .  .  .  .  .
    G:  G5 .  .  .  G5 B5 D6 .
    G:  .  .  .  .  .  .  .  .
    D:  F#5 . .  .  F#5 A5 D6 .
    D:  .  .  .  .  .  .  .  .
    E:  E5 G#5 B5 . E6 .  D6 .
    E:  B5 .  .  .  E6 .  .  .`),
  room: song(118, 0, 4, 'G', `
    D:  D5 .  .  D5 E5 .  .  .
    G:  G5 .  .  E5 D5 .  .  .
    C:  E5 .  .  E5 G5 .  .  .
    Am: A5 .  .  G5 E5 .  .  .
    Em: B5 .  .  A5 G5 .  .  .
    Am: C6 .  .  B5 A5 .  .  .
    D:  D6 .  C6 .  B5 .  A5 .
    D:  A5 .  .  .  .  .  D5 .`),
  party: song(PARTY_BPM, 0.1, 4, 'G', `
    G:  G5 .  B5 .  D6 .  B5 .
    Am: C6 .  B5 .  A5 .  .  .
    D:  F#5 . A5 .  C6 .  A5 .
    G:  B5 .  A5 .  G5 .  .  .
    C:  E5 .  G5 .  C6 .  G5 .
    C,G: E6 . D6 .  B5 .  .  .
    Am,D: A5 . B5 . C6 .  D6 .
    G:  G5 .  .  D6 G6 .  .  .
    C:  E6 .  .  D6 .  C6 .  .
    G:  D6 .  .  B5 .  G5 .  .
    Am: C6 .  .  B5 .  A5 .  .
    Em: B5 .  .  G5 .  E5 .  .
    C:  E6 .  .  D6 .  C6 .  .
    G:  D6 .  .  B5 .  D6 .  .
    Am: C6 .  B5 .  A5 .  B5 .
    D:  A5 .  C6 .  F#6 . D6 .`),
};
export const BPM = Object.fromEntries(Object.entries(SONGS).map(([k, s]) => [k, s.bpm])) as Record<Mood, number>;
/** Seconds until a tune starts over. */
export const tuneSeconds = (m: Mood): number => (SONGS[m].bars.length * SONGS[m].steps * 15) / SONGS[m].bpm;

const ROOT = { G: 7, D: 2, A: 9 } as const;
/** The children's notes in each key, from D4 up: 0 2 4 7 9 of the major scale. */
const PENTATONIC = Object.fromEntries(Object.entries(ROOT).map(([key, root]) => [
  key, Array.from({ length: 36 }, (_, i) => 62 + i).filter((m) => [0, 2, 4, 7, 9].includes((m - root + 12) % 12)),
])) as Record<Song['key'], number[]>;
/** One note per lamp, from the fifth below up to the octave: home with the last one. */
const LAMP_STEPS = [-8, -7, -5, -3, -1, 0, 2, 4, 5, 7, 11, 12] as const;

const finite = (v: number, or = 0): number => (Number.isFinite(v) ? v : or);
const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, finite(v, a)));

function moodOf(s: GameState | null): Mood {
  if (!s) return 'join';
  switch (s.phase) {
    case 'dig': return `depth${lookOf(s.depth)}`;
    // Between two floors of one look the tune just goes on.
    case 'descend': return s.depth < DEPTHS - 1 && lookOf(s.depth) === lookOf(s.depth + 1) ? `depth${lookOf(s.depth)}` : 'lift';
    default: return s.phase;
  }
}
function zoneAt(s: GameState): Zone {
  let zone: Zone = 'burrow';
  for (const g of s.ride.segments) { if (g.s > s.ride.s) break; zone = g.zone; }
  return zone;
}
/** How much of the crown is there, 0..1. */
function crownPart(s: GameState): number {
  let all = 0, set = 0;
  for (const seat of s.room.cells) for (const c of seat) { all++; if (c.at >= 0) set++; }
  return all ? set / all : 0;
}

/** One moment of a tune, as the arrangements see it. */
interface Step { s: number; bar: number; pass: number; t: number; d: number; chord: Chord; note: number | null; vary: number }

class Music {
  mood: Mood = 'join';
  zone: Zone = 'burrow';
  build = 0; // the room fills up with the crown, 0..1
  private playing: Mood = 'join';
  private readonly seq;
  constructor(private readonly synth: Synth) {
    this.seq = synth.sequencer({ bpm: BPM.join, swing: SONGS.join.swing, onStep: (n, t, d) => this.step(n, t, d) });
    synth.whenReady(() => this.seq.start());
  }
  get key(): Song['key'] { return SONGS[this.mood].key; }

  private step(n: number, t: number, d: number): void {
    if (this.mood !== this.playing && n % 4 === 0) { // the next place starts on the next beat, from the top
      this.playing = this.mood;
      this.seq.bpm = BPM[this.playing];
      this.seq.swing = SONGS[this.playing].swing;
      this.seq.rewind();
      n = 0;
      d = 15 / this.seq.bpm;
    }
    const { steps, bars } = SONGS[this.playing];
    const at = Math.floor(n / steps);
    const bar = at % bars.length;
    const s = n % steps;
    const x: Step = {
      s, bar, pass: Math.floor(at / bars.length), t, d, chord: bars[bar].chords[s < steps / 2 ? 0 : 1],
      note: s % 2 ? null : bars[bar].notes[s / 2], vary: 0.9 + 0.1 * Math.cos(n * 2.4), // a hand, not a machine
    };
    this[this.playing](x);
  }

  private join({ s, t, d, chord, note }: Step): void {
    if (s === 0) { this.pad(t, d * 16, chord, 0.02); this.bass(t, chord[0], d * 7, 0.08); }
    if (s % 4 === 2) this.wood(t, chord[1][[0, 1, 2, 1][(s - 2) / 4]], 0.05);
    if (note) this.crystal(t, note, 0.075);
  }

  /** Pizzicato: everything is plucked, and the tune changes hands. */
  private depth0({ s, bar, pass, t, d, chord, note, vary }: Step): void {
    if (s === 0 || s === 8) this.bass(t, chord[0] + (s && bar % 2 ? 7 : 0), d * 2.2, 0.12);
    if (s === 14 && bar % 4 === 3) this.bass(t, chord[0] + 12, d * 1.5, 0.08);
    if (s === 4 || s === 12) for (const m of chord[1]) this.wood(t, m, 0.024);
    if (s % 4 === 2) this.shaker(t, 0.028 * vary);
    if (s === 4 || s === 12) this.brush(t, 0.035);
    if (pass % 2 && s === 10) this.wood(t, chord[1][bar % 3] + 12, 0.03);
    if (!note) return;
    const second = Math.floor(bar / 8) === 1;
    if (second !== (pass % 2 === 1)) this.reed(t, note, d * 2.2, 0.08);
    else this.wood(t, note, 0.15 * vary);
    if (bar >= 16) this.crystal(t, note + 12, 0.018);
  }

  /** Glass over water: long tails, an echo, drops. No drums. */
  private depth1({ s, bar, pass, t, d, chord, note, vary }: Step): void {
    if (s === 0) { this.pad(t, d * 12, chord, 0.023); this.bass(t, chord[0] + 12, d * 8, 0.075); }
    if (s % 4 === 2 && (bar % 2 || pass % 2)) this.glass(t, chord[1][((s - 2) / 4 + bar) % 3], 0.028 * vary, 1.2);
    if ((bar * 5 + s) % 17 === 0) this.drop(t, chord[1][(bar + s) % 3] + 24);
    if (!note) return;
    if (pass % 2 && bar < 8) this.reed(t, note - 12, d * 6, 0.05); else this.glass(t, note, 0.085 * vary);
    this.glass(t + d * 3, note, 0.026, 1.2);
    this.glass(t + d * 6, note + 12, 0.01, 0.8);
  }

  /** A clockwork of crystal: a running figure under a bright bell tune. */
  private depth2({ s, bar, pass, t, d, chord, note, vary }: Step): void {
    const run = [0, 1, 2, 4, 3, 2, 1, 2][(s + (bar % 2) * 2) % 8];
    this.crystal(t, chord[1][run % 3] + (run >= 3 ? 12 : 0) + (pass % 2 ? 12 : 0), (s % 4 ? 0.019 : 0.03) * vary, 0.45);
    if (s === 0) { this.pad(t, d * 16, chord, 0.018); this.bass(t, chord[0] + (chord[0] < 40 ? 12 : 0), d * 7, 0.1); }
    if (s === 10) this.bass(t, chord[0] + 12, d * 3, 0.065);
    if (bar >= 8 && s % 8 === 4) this.shaker(t, 0.03);
    if (bar >= 8 && s === 0) this.kick(t, 0.1);
    if (s === 0 && bar % 4 === 0) this.synth.sample('sparkle', { at: t, gain: 0.05, pan: 0.3, send: 0.4, bus: 'music', priority: 0 });
    if (note) {
      this.crystal(t, note, 0.085 * vary);
      if (bar >= 16 || pass % 2) this.reed(t, note - 12, d * 4, 0.035);
    }
  }

  private lift({ s, bar, t, d, chord }: Step): void {
    if (s % 2 === 0) {
      const k = 7 - s / 2;
      this.wood(t, chord[1][k % 3] + 12 * Math.floor(k / 3), 0.06);
      this.synth.tone({ at: t, freq: 760 - bar * 60, partials: IRON, gain: 0.02, decay: 0.05, bus: 'music', priority: 0 });
    }
    if (s % 8 === 0) { this.bass(t, chord[0], d * 5, 0.11); this.kick(t, 0.09); }
    if (s === 0) this.pad(t, d * 16, chord, 0.02);
  }

  /** Gallop. The lead changes material with the tunnel. */
  private ride({ s, bar, pass, t, d, chord, note, vary }: Step): void {
    const low = chord[0] + (chord[0] < 40 ? 12 : 0);
    if (s % 4 !== 1) this.bass(t, low + (s % 8 === 6 ? 12 : 0), d * 1.1, (s % 4 ? 0.06 : 0.11) * vary);
    if (s % 8 === 0) this.kick(t, 0.2);
    if (s % 8 === 4) { this.brush(t, 0.075); this.clap(t, 0.035); }
    if (s % 2 === 0) this.shaker(t, (s % 4 === 2 ? 0.05 : 0.025) * vary);
    if (bar % 8 === 7 && s >= 12) this.snare(t, 0.03 + 0.012 * (s - 12));
    if (s === 0 && (bar >= 8 || this.zone === 'sky')) this.pad(t, d * 16, chord, 0.02);
    if (s % 4 === 2) this.wood(t, chord[1][((s - 2) / 4 + bar) % 3], 0.04);
    if (!note) return;
    switch (this.zone) {
      case 'burrow': this.wood(t, note, 0.13 * vary); this.reed(t, note - 12, d * 1.8, 0.035); break;
      case 'mushrooms': case 'lake': this.glass(t, note, 0.1 * vary); this.wood(t, note - 12, 0.05); break;
      case 'crystals': case 'kingdom': this.crystal(t, note, 0.1 * vary); this.crystal(t, note + 12, 0.025); break;
      case 'sky': this.reed(t, note, d * 2.5, 0.08); this.crystal(t, note, 0.05); break;
    }
    if (pass % 2 && bar >= 8 && bar < 16) this.horn(t, note - 12, d * 1.6, 0.03);
  }

  /** The tension of an unfinished crown: a D that never leaves, and one more layer at each fifth. */
  private room({ s, bar, t, d, chord, note, vary }: Step): void {
    const k = this.build;
    if (s % 4 === 0) this.bass(t, 50, d * 1.6, 0.075 + 0.03 * k);
    if (s === 0) this.pad(t, d * 16, chord, 0.02);
    if (s % 4 === 0) this.kick(t, 0.06 + 0.09 * k);
    if (k > 0.2 && s % 4 === 2) this.shaker(t, 0.04 * vary);
    if (k > 0.4 && s % 2 === 0) this.wood(t, chord[1][(s / 2) % 3] + (s >= 8 ? 12 : 0), 0.034);
    if (k > 0.6 && s % 8 === 4) this.brush(t, 0.07);
    if (k > 0.8) this.snare(t, 0.01 + 0.0012 * s + (bar % 2) * 0.004);
    if (note) {
      this.crystal(t, note, 0.08 * vary);
      if (k > 0.3) this.horn(t, note - 12, d * 2, 0.026);
      if (k > 0.6) this.crystal(t, note + 12, 0.03);
    }
  }

  private party({ s, bar, pass, t, d, chord, note, vary }: Step): void {
    if (s % 8 === 0) this.kick(t, 0.2);
    if (s % 8 === 4) { this.brush(t, 0.07); this.clap(t, 0.05); }
    if (s % 2 === 0) this.shaker(t, (s % 4 === 2 ? 0.05 : 0.025) * vary);
    if (s % 4 === 0) this.bass(t, chord[0] + (s % 8 === 4 ? 12 : 0) + (chord[0] < 40 ? 12 : 0), d * 2.2, 0.11);
    if (s % 4 === 2) for (const m of chord[1]) this.wood(t, m, 0.027);
    if (s === 0) this.pad(t, d * 16, chord, 0.016);
    if (!note) return;
    if ((bar >= 8) !== (pass % 2 === 1)) this.reed(t, note, d * 2.2, 0.065); else this.wood(t, note, 0.08 * vary);
    this.crystal(t, note, 0.06 * vary);
    if (bar >= 8) this.horn(t, note - 12, d * 1.6, 0.03);
  }

  // Instruments. Low priority: effects may steal them, never the other way round.
  private crystal(at: number, m: number, gain: number, decay = 0.9): void {
    this.synth.tone({ at, freq: midiHz(m), partials: CRYSTAL, gain, attack: 0.002, decay, send: 0.3, bus: 'music', priority: decay < 0.9 ? 0 : 1, pan: (m - 81) / 40 });
  }
  private glass(at: number, m: number, gain: number, decay = 2.2): void {
    this.synth.tone({ at, freq: midiHz(m), partials: GLASS, gain, attack: 0.006, decay, send: 0.6, bus: 'music', priority: decay < 2.2 ? 0 : 1, pan: (m - 79) / 30 });
  }
  private wood(at: number, m: number, gain: number): void {
    this.synth.tone({ at, freq: midiHz(m), partials: WOOD, gain, decay: 0.35, send: 0.15, bus: 'music', pan: -0.2 });
  }
  private reed(at: number, m: number, length: number, gain: number): void {
    this.synth.tone({
      at, freq: midiHz(m), type: 'triangle', gain, attack: 0.04, hold: length * 0.5, decay: length,
      cutoff: 1900, vibrato: { rate: 5, depth: 9 }, send: 0.3, bus: 'music', pan: 0.2,
    });
  }
  private horn(at: number, m: number, length: number, gain: number): void {
    this.synth.tone({ at, freq: midiHz(m), type: 'sawtooth', gain, attack: 0.02, hold: length * 0.6, decay: length * 0.6, cutoff: 1500, send: 0.2, bus: 'music', pan: 0.15 });
  }
  /** A triangle, not a sine: its third harmonic is what small TV speakers can play. */
  private bass(at: number, m: number, length: number, gain: number): void {
    this.synth.tone({ at, freq: midiHz(m), type: 'triangle', gain, attack: 0.008, hold: length * 0.3, decay: length, cutoff: 700, bus: 'music' });
  }
  private pad(at: number, length: number, chord: Chord, gain: number): void {
    for (const m of chord[1]) {
      this.synth.tone({ at, freq: midiHz(m), type: 'sawtooth', gain, attack: length * 0.3, hold: length * 0.45, decay: length * 0.5, cutoff: 750, send: 0.4, bus: 'music', priority: 0 });
    }
  }
  private drop(at: number, m: number): void {
    this.synth.tone({ at, freq: midiHz(m) * 0.8, glideTo: midiHz(m), glideTime: 0.05, gain: 0.02, decay: 0.14, send: 0.9, bus: 'music', pan: Math.sin(m * 3) * 0.6, priority: 0 });
  }
  private hiss(at: number, gain: number, decay: number, filter: BiquadFilterType, cutoff: number, attack = 0.002): void {
    this.synth.noise({ at, gain, attack, decay, filter, cutoff, q: 0.7, bus: 'music', priority: 0 });
  }
  private shaker(at: number, gain: number): void { this.hiss(at, gain, 0.06, 'highpass', 5500, 0.008); }
  private brush(at: number, gain: number): void { this.hiss(at, gain, 0.16, 'bandpass', 3000, 0.02); }
  private snare(at: number, gain: number): void { this.hiss(at, gain, 0.09, 'bandpass', 2100); }
  private clap(at: number, gain: number): void { for (const d of [0, 0.011, 0.024]) this.hiss(at + d, gain, 0.09, 'bandpass', 1500, 0.001); }
  private kick(at: number, gain: number): void {
    this.synth.tone({ at, freq: 150, glideTo: 62, glideTime: 0.09, gain, decay: 0.22, bus: 'music' });
  }
}

// ---- continuous sounds -----------------------------------------------------

const DIG_SPEED = 4.4;   // cells per second that count as "fast"
const RIDE_SPEED = 12;  // blocks per second
const SLEEPER = 3;      // blocks between two clacks of the ride's rails

/** Wheels on iron, in the dig and on the ride, and the water of the lake. */
class Rolling {
  private body: Loop | null = null;
  private iron: Loop | null = null;
  private wind: Loop | null = null;
  private water: Loop | null = null;
  private clack = 0;
  constructor(private readonly synth: Synth) {
    synth.whenReady(() => {
      this.body = synth.loop({ source: 'brown', cutoff: 240 });
      this.iron = synth.loop({ source: { baked: 'wheels' }, filter: 'bandpass', cutoff: 1500, q: 0.6 });
      this.wind = synth.loop({ source: 'white', filter: 'bandpass', cutoff: 900, q: 0.8 });
      this.water = synth.loop({ source: 'brown', filter: 'bandpass', cutoff: 520, q: 0.9, send: 0.3 });
    });
  }
  update(state: GameState | null, paused: boolean): void {
    let speed = 0, tilt = 0, ground = 1, pan = 0, clack = this.clack, ride = false, water = 0;
    if (state && !paused) {
      if (state.phase === 'dig') {
        speed = clamp(Math.abs(state.cart.speed) / DIG_SPEED, 0, 1.3);
        pan = place(state.cart.x);
        clack = Math.floor(finite(state.cart.wheel));
        if (state.depth === 3) water = 0.09;
      } else if (state.phase === 'ride') {
        ride = true;
        speed = clamp(state.ride.speed / RIDE_SPEED, 0, 1.4);
        tilt = clamp(state.ride.tilt, -1, 1);
        ground = state.ride.hop > 0.05 ? 0.15 : 1; // in the air it goes quiet: that is what a jump sounds like
        pan = clamp(state.ride.x, -1, 1) * 0.4;
        clack = Math.floor(finite(state.ride.s) / SLEEPER);
        if (zoneAt(state) === 'lake') water = 0.12;
      }
    }
    const lean = Math.abs(tilt);
    const smooth = ground < 1 ? 0.03 : 0.08;
    this.body?.set({ gain: (ride ? 0.24 : 0.11) * speed * ground * (1 - 0.4 * lean), cutoff: 170 + 220 * speed, rate: 0.7 + 0.5 * speed, pan }, smooth);
    this.iron?.set({ gain: (ride ? 0.06 : 0.05) * speed * ground * (1 + lean), cutoff: 1100 + 700 * speed + 900 * lean, rate: 0.6 + 0.5 * speed + 0.25 * lean, pan: pan + tilt * 0.4 }, smooth);
    this.wind?.set({ gain: ride ? 0.035 * speed * speed * (2 - ground) : 0, cutoff: 500 + 900 * speed, pan: -tilt * 0.3 }, 0.15);
    this.water?.set({ gain: water * (0.8 + 0.2 * Math.sin(this.synth.now * 0.9)), cutoff: 520 + 120 * Math.sin(this.synth.now * 0.53) }, 0.4);
    if (clack !== this.clack && speed > 0.05 && ground === 1 && this.synth.allow('clack', 0.13)) {
      for (const [delay, f] of [[0, 430], [0.055, 370]]) {
        this.synth.tone({ delay, freq: f * (ride ? 0.85 : 1), partials: IRON, gain: (ride ? 0.045 : 0.032) * Math.min(1, 0.4 + speed), decay: 0.06, pan, priority: 0 });
      }
    }
    this.clack = clack;
  }
}
/** A column of the mountain to stereo; never fully to one side. */
const place = (c: number): number => clamp(finite(c, COLS / 2) / COLS * 2 - 1, -1, 1) * 0.55;

// ---- effects ---------------------------------------------------------------

/** Where each child's climb starts in the pentatonic: blue a fourth or so above orange. */
const KID_BASE = [7, 5] as const;
const CLIMB = 7;             // notes up before it plays around the top
const CLIMB_MEMORY = 2.5;    // seconds without a find before it starts over
const GEM_UP: Record<GemKind, number> = { gold: 0, ruby: 1, emerald: 2, amber: 0, diamond: 3, moonstone: 2, geode: 1, crystal: 4, rainbow: 5 };
/** The first note of each bone in the scale: big ones are low. */
const BONE_UP: Record<BoneKind, number> = { skull: 2, ribs: 3, tail: 8, foot: 1, shell: 4, wing: 6, sail: 5, horns: 0, egg: 9, neck: 7 };

export function createAudioOn(synth: Synth): GameAudio {
  const random = createRng(7);
  /** Pitch factor of up to +-`cents`. */
  const wobble = (cents: number): number => 2 ** (((random() * 2 - 1) * cents) / 1200);

  bakeSounds(synth);
  const music = new Music(synth);
  const rolling = new Rolling(synth);
  const climb = [{ n: 0, at: -99 }, { n: 0, at: -99 }];
  const strokes = [0, 0];
  let paused = false;
  let complained = false;

  const scale = (i: number): number => { const p = PENTATONIC[music.key]; return p[clamp(i, 0, p.length - 1)]; };
  const root = (): number => 60 + ROOT[music.key] - (music.key === 'D' ? 0 : 12);
  const side = (kid: KidIndex): number => (kid ? 0.3 : -0.3);

  /** A note in a child's own voice. The gains make the two equally loud (see render-audio). */
  function kidNote(kid: KidIndex, m: number, gain: number, o: Partial<ToneOpts> = {}): void {
    synth.tone({
      freq: midiHz(m) * wobble(6), partials: kid === 0 ? GLASS : WOOD, gain: gain * KID_LEVEL[kid],
      attack: 0.002, decay: 0.6, send: music.mood === 'depth1' ? 0.45 : 0.22, priority: 2, ...o,
    });
  }
  /** A child's next find: higher each time while they keep coming. */
  function kidFind(kid: KidIndex, gain: number, pan: number): void {
    const c = climb[kid];
    c.n = synth.now - c.at > CLIMB_MEMORY ? 0 : c.n + 1;
    c.at = synth.now;
    const m = scale(KID_BASE[kid] + (c.n <= CLIMB ? c.n : CLIMB - 2 + (c.n % 3)));
    kidNote(kid, m, gain, { pan });
    kidNote(kid, m + 12, gain * 0.28, { pan, delay: 0.06, decay: 0.4 });
  }
  /** A run up the scale in both children's voices. */
  function shower(from: number, count: number, gap: number, gain: number, delay = 0): void {
    for (let i = 0; i < count; i++) {
      kidNote((i % 2) as KidIndex, scale(from + i), gain, { delay: delay + i * gap, pan: i % 2 ? 0.4 : -0.4, send: 0.45, decay: 0.7 });
    }
  }
  function horns(notes: readonly number[], gain: number, hold: number, delay = 0): void {
    for (const m of notes) {
      synth.tone({ delay, freq: midiHz(m), type: 'sawtooth', gain, attack: 0.025, hold, decay: 0.35, cutoff: 1000, cutoffTo: 550, send: 0.3, priority: 3 });
    }
  }
  function thump(gain: number, delay = 0, pan = 0): void {
    synth.tone({ delay, freq: 190, glideTo: 70, glideTime: 0.14, type: 'triangle', gain, decay: 0.35, pan, priority: 2 });
    synth.noise({ delay, gain: gain * 0.7, attack: 0.004, decay: 0.25, cutoff: 1100, cutoffTo: 220, pan, priority: 1 });
  }
  function sparkle(gain: number, v: SampleOpts = {}): void {
    synth.sample('sparkle', { gain, rate: wobble(120), send: 0.4, priority: 1, ...v });
  }
  function boing(f: number, gain: number, pan = 0): void {
    synth.tone({ freq: f, glideTo: f * 1.7, glideTime: 0.28, type: 'triangle', vibrato: { rate: 14, depth: 200 }, gain, decay: 0.5, pan, send: 0.15, priority: 2 });
  }
  function splash(gain: number, pan = 0, delay = 0): void {
    synth.noise({ delay, gain, attack: 0.012, decay: 0.4, filter: 'bandpass', cutoff: 1500, cutoffTo: 500, q: 0.6, pan, send: 0.2 });
    for (let i = 0; i < 4; i++) {
      const f = 380 + random() * 420;
      synth.tone({ delay: delay + 0.08 + i * 0.06, freq: f, glideTo: f * 1.7, glideTime: 0.05, gain: gain * 0.35, decay: 0.08, pan, send: 0.3, priority: 0 });
    }
  }

  // The pick. `who` 1 and 2 are the children; the drill and the mole are lower.
  function strike(e: Extract<GameEvent, { type: 'hit' | 'dig' }>): void {
    const broke = e.type === 'dig';
    if (!synth.allow(`${e.type}${e.who}`, broke ? 0.09 : 0.1)) return;
    const pan = place(e.c + 0.5);
    const kid = e.who === 1 || e.who === 2 ? ((e.who - 1) as KidIndex) : null;
    const p = (kid === null ? 0.72 : kid === 0 ? 1.12 : 0.94) * wobble(140);
    const g = 0.85 + random() * 0.15;
    if (e.cell === STONE) { // a clear little tick, then pebbles
      synth.tone({ freq: 980 * p, partials: IRON, gain: 0.062 * g, attack: 0.001, decay: broke ? 0.1 : 0.07, pan, priority: 1 });
      synth.tone({ freq: 330 * p, glideTo: 210 * p, glideTime: 0.05, type: 'triangle', gain: 0.13 * g, decay: 0.1, pan, priority: 1 });
      if (broke) synth.sample('pebbles', { gain: 0.2 * g, rate: p * 1.05, pan, priority: 1 });
    } else { // earth: soft and round
      synth.tone({ freq: 230 * p, glideTo: 120 * p, glideTime: 0.07, type: 'triangle', gain: 0.17 * g, decay: 0.12, pan, priority: 1 });
      synth.noise({ gain: 0.12 * g, attack: 0.003, decay: 0.08, cutoff: 1300 * p, cutoffTo: 400, pan, priority: 0 });
      if (broke) synth.sample('crumble', { gain: 0.24 * g, rate: p, pan, priority: 1 });
    }
    if (broke && kid !== null) { // a child digging hums a wandering low line
      const n = strokes[kid]++;
      kidNote(kid, scale(KID_BASE[kid] - 4 + [0, 2, 1, 3, 1, 4, 2, 3, 0, 1][n % 10]), 0.085, { pan, decay: 0.28, delay: 0.02, priority: 1 });
    }
  }

  function call(kind: AnimalKind, kid: KidIndex, delay: number, gain: number): void {
    const p = (kid === 0 ? 1.08 : 0.95) * wobble(30);
    const v = { pan: side(kid), send: 0.15, priority: 3 };
    switch (kind) {
      case 'chicken': // bok, bok, b'gaaw
        for (const d of [0, 0.15, 0.3]) synth.tone({ ...v, delay: delay + d, type: 'sawtooth', freq: 560 * p, glideTo: 400 * p, decay: 0.09, filter: 'bandpass', cutoff: 1300, q: 2, gain: gain * 1.2 });
        synth.tone({ ...v, delay: delay + 0.44, type: 'sawtooth', freq: 520 * p, glideTo: 900 * p, glideTime: 0.12, attack: 0.02, hold: 0.08, decay: 0.28, filter: 'bandpass', cutoff: 1500, q: 1.6, gain: gain * 1.3 });
        return;
      case 'sheep': // meeeh
        for (const [d, hold] of [[0, 0.3], [0.62, 0.12]]) synth.tone({ ...v, delay: delay + d, type: 'sawtooth', freq: 430 * p, glideTo: 370 * p, attack: 0.04, hold, decay: 0.25, vibrato: { rate: 9, depth: 110 }, filter: 'bandpass', cutoff: 1100, q: 1.2, gain: gain * 1.1 });
        return;
      case 'wolf': // a cub's first howl, more song than wolf
        synth.tone({ ...v, delay, type: 'triangle', freq: 400 * p, glideTo: 640 * p, glideTime: 0.3, attack: 0.04, hold: 0.5, decay: 0.45, vibrato: { rate: 5.5, depth: 25 }, gain: gain * 0.68, send: 0.4 });
        for (const d of [1.05, 1.2]) synth.tone({ ...v, delay: delay + d, type: 'triangle', freq: 620 * p, glideTo: 420 * p, decay: 0.1, gain: gain * 0.7 });
        return;
    }
  }

  function cave(kind: CaveKind): void {
    synth.duck(8, 1.8);
    const notes = (from: number, ups: readonly number[], gap: number, partials: readonly Partial_[], gain: number, decay: number): void =>
      ups.forEach((u, i) => synth.tone({ delay: i * gap, freq: midiHz(scale(from + u)), partials, gain, decay, send: 0.55, pan: i % 2 ? 0.35 : -0.35, priority: 3 }));
    switch (kind) {
      case 'burrow': // somebody's front door: a knock and a cosy tune
        for (const d of [0, 0.13]) synth.tone({ delay: d, freq: 210, partials: BONE, gain: 0.2, decay: 0.09, priority: 3 });
        [0, 2, 1, 3, 5].forEach((u, i) => synth.tone({ delay: 0.32 + i * 0.12, freq: midiHz(scale(4 + u)), partials: WOOD, gain: 0.2, decay: 0.5, send: 0.3, priority: 3 }));
        return;
      case 'mushrooms': // each cap lights up with a soft bloop
        notes(3, [0, 2, 4, 3, 5, 7], 0.15, GLASS, 0.15, 1.3);
        for (let i = 0; i < 6; i++) synth.tone({ delay: i * 0.15, freq: 170 + i * 28, glideTo: 330 + i * 45, glideTime: 0.09, gain: 0.12, attack: 0.01, decay: 0.16, send: 0.4 });
        return;
      case 'lake':
        splash(0.24);
        notes(9, [0, -2, -4, -3, -5, 0], 0.17, GLASS, 0.14, 1.8);
        return;
      case 'crystals':
        notes(6, [0, 1, 2, 3, 4, 5, 6, 7, 8], 0.065, CRYSTAL, 0.09, 1.3);
        sparkle(0.16, { delay: 0.3 });
        return;
      case 'kingdom': // small trumpets from a small castle
        horns([scale(5), scale(7)], 0.08, 0.05);
        horns([scale(5), scale(7)], 0.08, 0.05, 0.17);
        horns([scale(7), scale(9), scale(10)], 0.075, 0.6, 0.34);
        sparkle(0.15, { delay: 0.4 });
        return;
    }
  }

  function phase(p: Phase, depth: number): void {
    switch (p) {
      case 'dig': // here we are
        horns([[67, 74], [64, 71], [69, 74]][lookOf(depth)], 0.06, 0.25);
        shower(5, 4, 0.1, 0.1, 0.12);
        return;
      case 'descend': // the brake lets go, and down it winds
        for (const d of [0, 0.09]) synth.tone({ delay: d, freq: 300 - d * 900, partials: IRON, gain: 0.12, decay: 0.18, priority: 3 });
        synth.tone({ delay: 0.2, freq: 520, glideTo: 170, glideTime: 1.6, type: 'triangle', gain: 0.09, attack: 0.2, hold: 0.8, decay: 0.7, vibrato: { rate: 7, depth: 35 }, send: 0.3 });
        return;
      case 'ride': // two whistles and off
        for (const [d, hold] of [[0, 0.06], [0.24, 0.45]]) for (const f of [659, 831, 988]) {
          synth.tone({ delay: d, freq: f * 0.97, glideTo: f, glideTime: 0.07, type: 'triangle', gain: 0.075, attack: 0.03, hold, decay: 0.2, send: 0.4, priority: 3 });
        }
        synth.noise({ gain: 0.12, attack: 0.5, decay: 0.7, filter: 'bandpass', cutoff: 400, cutoffTo: 2600, q: 1 });
        return;
      case 'room': // the doors of the hall
        thump(0.26);
        horns([50, 57, 62], 0.06, 0.8, 0.12);
        shower(4, 8, 0.09, 0.08, 0.3);
        return;
      case 'party':
        horns([67, 74], 0.065, 0.07);
        horns([67, 76], 0.065, 0.07, 0.18);
        horns([71, 74, 79], 0.065, 0.6, 0.36);
        return;
    }
  }

  /** What it is made of: each kind is known by its sound before anybody has looked. */
  function mineral(gem: GemKind, pan: number): void {
    const v = { pan, priority: 2 };
    const ring = (i: number, delay: number, partials: readonly Partial_[], gain: number, decay: number, send = 0.35): void =>
      synth.tone({ ...v, delay, freq: midiHz(scale(i)), partials, gain, attack: 0.002, decay, send });
    if (gem !== 'geode') synth.sample('pebbles', { gain: 0.16, rate: 0.8, ...v });
    switch (gem) {
      case 'gold': // heavy: a clunk, and a coin that settles
        synth.tone({ ...v, freq: 210, glideTo: 130, glideTime: 0.06, type: 'triangle', gain: 0.2, decay: 0.16 });
        for (const [i, d] of [0.05, 0.13, 0.18, 0.21].entries()) synth.tone({ ...v, delay: d, freq: 1480, partials: IRON, gain: 0.05 - i * 0.008, attack: 0.001, decay: 0.22, send: 0.2 });
        return;
      case 'ruby': // two warm steps up
        ring(4, 0.02, WOOD, 0.16, 0.4); ring(8, 0.11, CRYSTAL, 0.12, 0.7);
        return;
      case 'emerald': // one clear stroke with its fifth
        ring(6, 0.02, CRYSTAL, 0.13, 1); ring(9, 0.02, CRYSTAL, 0.07, 1);
        return;
      case 'amber': // a thick drop of honey
        for (const [d, f] of [[0.02, 210], [0.16, 290]]) synth.tone({ ...v, delay: d, freq: f, glideTo: f * 1.9, glideTime: 0.11, gain: 0.17, attack: 0.02, decay: 0.2, send: 0.3 });
        return;
      case 'diamond': // a flash, very high
        ring(12, 0.02, CRYSTAL, 0.09, 0.9); ring(15, 0.07, GLASS, 0.05, 1.1); sparkle(0.2, { ...v, rate: 1.25 });
        return;
      case 'moonstone': // a slow breath of light
        for (const [k, i] of [5, 7, 9].entries()) synth.tone({ ...v, delay: k * 0.05, freq: midiHz(scale(i)), partials: GLASS, gain: 0.08, attack: 0.18, decay: 1.6, send: 0.7 });
        return;
      case 'geode': // knock, crack, and a cave of tiny bells inside
        synth.tone({ ...v, freq: 170, partials: BONE, gain: 0.2, decay: 0.09 });
        synth.noise({ ...v, delay: 0.1, gain: 0.16, attack: 0.001, decay: 0.07, filter: 'bandpass', cutoff: 1900, q: 0.8 });
        synth.sample('pebbles', { ...v, delay: 0.11, gain: 0.2, rate: 0.65 });
        [8, 10, 9, 12].forEach((i, k) => ring(i, 0.2 + k * 0.05, CRYSTAL, 0.07, 0.8, 0.6));
        return;
      case 'crystal': // a finger along all its towers
        [6, 8, 10, 11, 13].forEach((i, k) => ring(i, 0.02 + k * 0.035, CRYSTAL, 0.08, 0.6, 0.5));
        return;
      case 'rainbow': // every note there is
        for (let i = 0; i < 8; i++) ring(4 + i, 0.02 + i * 0.055, i % 2 ? GLASS : CRYSTAL, 0.1, 0.9, 0.5);
        sparkle(0.18, { ...v, delay: 0.3 });
    }
  }

  /** The hiss of a fuse, and ticks that hurry. The barrel wakes with a hiccup. */
  function fuse(seconds: number, chain: number, pan: number): void {
    const long = clamp(seconds, 0.1, 3), v = { pan, priority: 2 };
    synth.tone({ ...v, freq: 330 + 50 * Math.min(4, chain), glideTo: 760 + 90 * Math.min(4, chain), glideTime: 0.09, type: 'triangle', gain: 0.15, attack: 0.01, decay: 0.12 });
    synth.noise({ ...v, delay: 0.05, gain: 0.05, attack: 0.05, hold: long * 0.7, decay: long * 0.3, filter: 'highpass', cutoff: 3200, cutoffTo: 6000 });
    let step = 0.24;
    for (let t = 0.2, i = 0; t < long - 0.03 && i < 14; t += step, step = Math.max(0.055, step * 0.84), i++) {
      synth.tone({ ...v, delay: t, freq: 520 + 620 * (t / long), partials: WOOD, gain: 0.17, attack: 0.001, decay: 0.05, priority: 1 });
    }
  }
  /** Big, round and warm: a drum and a cushion of air, then pebbles and bells raining down. Nothing sharp. */
  function boom(chain: number, pan: number): void {
    if (!synth.allow('boom', 0.07)) return;
    const g = chain ? 0.8 : 1, p = 1 + 0.07 * Math.min(4, chain); // each one in a chain a little higher
    synth.duck(9, 1.3);
    synth.tone({ freq: 175 * p, glideTo: 46 * p, glideTime: 0.3, type: 'triangle', gain: 0.42 * g, attack: 0.003, hold: 0.05, decay: 0.75, pan, priority: 3 });
    synth.tone({ freq: 330 * p, glideTo: 95 * p, glideTime: 0.16, type: 'triangle', gain: 0.22 * g, attack: 0.002, decay: 0.3, pan, priority: 3 });
    synth.noise({ color: 'brown', gain: 0.5 * g, attack: 0.004, hold: 0.06, decay: 0.7, cutoff: 1500, cutoffTo: 160, pan, priority: 3 });
    synth.noise({ gain: 0.1 * g, attack: 0.002, decay: 0.16, filter: 'bandpass', cutoff: 1400, cutoffTo: 500, q: 0.6, pan, priority: 2 });
    for (const [delay, rate] of [[0.18, 0.7], [0.36, 0.9], [0.58, 1.1]]) synth.sample('pebbles', { delay, gain: 0.16 * g, rate: rate * wobble(80), pan: clamp(pan + rate - 0.9, -1, 1), priority: 1 });
    sparkle(0.13 * g, { delay: 0.3, pan });
  }

  function play(e: GameEvent): void {
    switch (e.type) {
      case 'hit': case 'dig': return e.cell === WATER ? undefined : strike(e);
      case 'clonk': { // bedrock: tonk, and the pick hums in your hands
        if (!synth.allow(`clonk${e.kid}`, 0.22)) return;
        const f = (e.kid === 0 ? 720 : 600) * wobble(100), pan = place(e.c + 0.5);
        synth.tone({ freq: f, partials: IRON, gain: 0.14, attack: 0.001, decay: 0.2, pan, send: 0.15 });
        synth.tone({ delay: 0.03, freq: f * 0.5, type: 'triangle', vibrato: { rate: 24, depth: 130 }, gain: 0.08, decay: 0.24, pan, priority: 0 });
        return;
      }
      case 'whack': {
        if (!synth.allow(`whack${e.kid}`, 0.2)) return;
        const pan = place(e.x);
        synth.noise({ gain: 0.1, attack: 0.05, decay: 0.09, filter: 'bandpass', cutoff: 700, cutoffTo: 2200, q: 1, pan });
        thump(0.26, 0.07, pan);
        kidNote(e.kid, scale(KID_BASE[e.kid] - 3), 0.12, { delay: 0.07, pan, decay: 0.35 });
        return;
      }
      case 'jump': {
        if (!synth.allow(`jump${e.kid}`, 0.16)) return;
        const f = (e.kid === 0 ? 392 : 294) * wobble(40);
        synth.tone({ freq: f, glideTo: f * 1.9, glideTime: 0.12, type: 'triangle', gain: 0.15, attack: 0.01, decay: 0.2, pan: side(e.kid) });
        return;
      }
      case 'land':
        if (!synth.allow(`land${e.kid}`, 0.16)) return;
        synth.noise({ gain: 0.13, attack: 0.005, decay: 0.12, cutoff: 1100, cutoffTo: 350, pan: place(e.x), priority: 0 });
        synth.tone({ freq: (e.kid === 0 ? 225 : 190) * wobble(40), glideTo: 125, glideTime: 0.08, gain: 0.13, decay: 0.13, pan: place(e.x), priority: 0 });
        return;
      case 'balloon': { // fffwip: rubber filling up
        if (!synth.allow(`balloon${e.kid}`, 0.5)) return;
        const f = (e.kid === 0 ? 300 : 235) * wobble(50);
        synth.noise({ gain: 0.06, attack: 0.12, decay: 0.2, filter: 'bandpass', cutoff: 900, cutoffTo: 2400, q: 1.4, pan: side(e.kid), priority: 0 });
        synth.tone({ freq: f, glideTo: f * 1.8, glideTime: 0.35, gain: 0.1, attack: 0.05, hold: 0.1, decay: 0.25, vibrato: { rate: 11, depth: 40 }, pan: side(e.kid) });
        return;
      }
      case 'splash': if (synth.allow(`splash${e.kid}`, 0.3)) splash(0.34, place(e.x)); return;
      case 'reveal': // the lamp finds a glint
        if (!synth.allow('reveal', 0.12)) return;
        [9, 11, 12].forEach((i, k) => synth.tone({ delay: k * 0.07, freq: midiHz(scale(i)), partials: CRYSTAL, gain: 0.065, decay: 0.6, pan: place(e.x), send: 0.6 }));
        return;
      case 'vein': // it cracks open, one gem for each
        synth.duck(4, 0.7);
        if (synth.allow('mineral', 0.09)) mineral(e.gem, place(e.x)); // a blast frees several at once
        for (const kid of [0, 1] as const) kidNote(kid, scale(5 + GEM_UP[e.gem] + kid * 2), 0.15, { delay: 0.05 + kid * 0.1, pan: side(kid), decay: 0.9 });
        return;
      case 'pickup': return kidFind(e.kid, 0.23, place(e.x));
      case 'bank': { // clink, into the cart
        if (!synth.allow(`bank${e.kid}`, 0.05)) return;
        const pan = place(e.x);
        synth.tone({ freq: midiHz(scale(8 + GEM_UP[e.gem])) * 2 * wobble(15), partials: IRON, gain: 0.045, attack: 0.001, decay: 0.16, pan, send: 0.2 });
        return kidFind(e.kid, 0.17, pan);
      }
      case 'wake':
        synth.duck(8, 1.9);
        [0, 2, 4, 5].forEach((u, i) => kidNote(e.kid, scale(KID_BASE[e.kid] + u), 0.16, { delay: i * 0.08, pan: side(e.kid), send: 0.4 }));
        return call(e.animal, e.kid, 0.36, 0.2);
      case 'bone': {
        const whole = e.count >= PIECES;
        synth.duck(whole ? 9 : 5, whole ? 2.6 : 0.8);
        const bone = (i: number, delay: number, gain = 0.2): void =>
          synth.tone({ delay, freq: midiHz(scale(i)), partials: BONE, gain, attack: 0.001, decay: 0.3, pan: i % 2 ? 0.25 : -0.25, send: 0.25, priority: 3 });
        if (!whole) { // a word in its own voice, one note longer with every piece
          const from = BONE_UP[e.bone] ?? 3;
          [0, 1, 2, 3].slice(0, clamp(e.count, 1, PIECES - 1) + 1).forEach((i) => bone(from + i * 2, i * 0.1));
          if (e.bone === 'foot') for (const d of [0, 0.24]) thump(0.14, d); // stomp, stomp
          if (e.bone === 'egg') for (const d of [0.42, 0.56]) synth.tone({ delay: d, freq: 1250, glideTo: 1750, glideTime: 0.05, type: 'triangle', gain: 0.1, attack: 0.008, decay: 0.07, priority: 2 }); // peep
          if (e.bone === 'wing') for (const d of [0.05, 0.2]) synth.noise({ delay: d, gain: 0.09, attack: 0.04, decay: 0.1, filter: 'bandpass', cutoff: 600, cutoffTo: 1300, q: 1 });
          return;
        }
        for (let i = 0; i < 12; i++) bone(1 + i, i * 0.055, 0.17); // every bone finds its place
        [8, 6, 8, 10].forEach((i, k) => bone(i, 0.85 + [0, 0.17, 0.26, 0.43][k], 0.22)); // and it dances
        horns([root(), root() + 7, root() + 12], 0.07, 0.6, 1.28);
        return sparkle(0.17, { delay: 1.28, priority: 3 });
      }
      case 'fuse': return fuse(e.seconds, e.chain, place(e.x));
      case 'boom': return boom(e.chain, place(e.x));
      case 'tumble': { // wheee-oh, and a cough of soot
        if (!synth.allow(`tumble${e.seat}`, 0.4)) return;
        const f = [250, 470, 360][e.seat] ?? 360, pan = place(e.x);
        synth.tone({ delay: 0.14, freq: f, glideTo: f * 1.8, glideTime: 0.3, type: 'triangle', gain: 0.13, attack: 0.03, hold: 0.12, decay: 0.3, vibrato: { rate: 9, depth: 90 }, pan, send: 0.2, priority: 2 });
        for (const d of [0.95, 1.1]) synth.noise({ delay: d, gain: 0.1, attack: 0.008, decay: 0.07, filter: 'bandpass', cutoff: f * 2.4, q: 1.5, pan, priority: 1 });
        return;
      }
      case 'cave': return cave(e.kind);
      case 'rail': {
        if (!synth.allow('rail', 0.09)) return;
        const pan = place(e.c + 0.5);
        synth.tone({ freq: 520 * wobble(40), partials: IRON, gain: e.perfect ? 0.075 : 0.11, attack: 0.001, decay: 0.14, pan });
        synth.tone({ freq: 170 * wobble(40), glideTo: 110, glideTime: 0.05, type: 'triangle', gain: 0.14, decay: 0.1, pan });
        if (!e.perfect) return;
        const n = Math.max(1, Math.floor(finite(e.combo, 1))) - 1; // up the scale, then around the top
        const m = scale(3 + (n < 9 ? n : 7 + ((n - 9) % 3)));
        synth.tone({ freq: midiHz(m), partials: CRYSTAL, gain: 0.12, attack: 0.002, decay: 0.5, pan, send: 0.25, priority: 2 });
        return;
      }
      case 'bell':
        if (!synth.allow('bell', 0.18)) return;
        for (const d of [0, 0.11]) synth.tone({ delay: d, freq: midiHz(scale(9)) * wobble(8), partials: IRON, gain: 0.085, attack: 0.001, decay: 0.7, send: 0.3, priority: 2 });
        return;
      case 'cartBump':
        if (!synth.allow('cartBump', 0.25)) return;
        synth.tone({ freq: 240 * wobble(60), glideTo: 150, glideTime: 0.06, partials: WOOD, gain: 0.2, decay: 0.2 });
        synth.tone({ delay: 0.02, freq: 610 * wobble(60), partials: IRON, gain: 0.045, decay: 0.2 });
        return;
      case 'mole': // pop, and a cheerful squeak or two
        synth.sample('crumble', { gain: 0.26, pan: place(e.x), priority: 2 });
        [[0.12, 620, 880], [0.28, 700, 1040], [0.4, 880, 660]].forEach(([d, a, b]) =>
          synth.tone({ delay: d, freq: a, glideTo: b, glideTime: 0.08, type: 'triangle', gain: 0.15, attack: 0.01, decay: 0.12, pan: place(e.x), send: 0.15, priority: 3 }));
        return;
      case 'lamp': { // one step of a scale that gets home with the last lamp
        const n = clamp(Math.floor(e.count), 1, LAMPS);
        const m = root() + 12 + LAMP_STEPS[Math.min(LAMP_STEPS.length - 1, n - 1)];
        synth.duck(3, 0.5);
        synth.tone({ delay: 0.08, freq: midiHz(m), partials: CRYSTAL, gain: 0.17, decay: 1.1, send: 0.4, priority: 3 });
        synth.tone({ delay: 0.08, freq: midiHz(m - 12), type: 'triangle', gain: 0.12, attack: 0.02, hold: 0.1, decay: 0.5, send: 0.3, priority: 3 });
        return;
      }
      case 'gate': { // stone rolls aside, light comes up
        synth.duck(10, 2.4);
        synth.noise({ color: 'brown', gain: 0.32, attack: 0.15, hold: 0.7, decay: 0.7, cutoff: 260, cutoffTo: 520, priority: 3 });
        const r = root();
        [0, 7, 12, 16].forEach((u, i) => horns([r + u], 0.07, 1.1 - i * 0.12, i * 0.12));
        shower(4, 10, 0.075, 0.11, 0.5);
        return;
      }
      case 'phase': return phase(e.phase, e.depth);
      case 'reach': { // a small grab at the air
        if (!synth.allow(`reach${e.kid}`, 0.16)) return;
        const f = (e.kid === 0 ? 480 : 370) * wobble(90);
        synth.noise({ gain: 0.11, attack: 0.03, decay: 0.1, filter: 'bandpass', cutoff: 1200, cutoffTo: 2600, q: 1, pan: side(e.kid), priority: 0 });
        synth.tone({ freq: f, glideTo: f * 1.3, glideTime: 0.07, gain: 0.15, attack: 0.008, decay: 0.12, pan: side(e.kid), priority: 0 });
        return;
      }
      case 'grab':
        sparkle(0.07, { pan: side(e.kid), priority: 0 });
        return kidFind(e.kid, 0.25, side(e.kid));
      case 'net': // caught just the same: fwip, then their note
        synth.noise({ gain: 0.07, attack: 0.03, decay: 0.1, filter: 'bandpass', cutoff: 2200, cutoffTo: 900, q: 1, pan: side(e.kid), priority: 0 });
        kidNote(e.kid, scale(KID_BASE[e.kid] - 1 + GEM_UP[e.gem]), 0.17, { delay: 0.05, pan: side(e.kid), decay: 0.4 });
        return;
      case 'star':
        [8, 10, 12, 14].forEach((i, k) => synth.tone({ delay: k * 0.05, freq: midiHz(scale(i)), partials: CRYSTAL, gain: 0.1, decay: 0.45, pan: finite(e.x) * 0.4, send: 0.35, priority: 2 }));
        return;
      case 'bumper': if (synth.allow('bumper', 0.2)) boing(190 * wobble(80), 0.24, finite(e.x) * 0.4); return;
      case 'fork': // that way!
        synth.duck(4, 0.8);
        [4, 6, 8].forEach((i, k) => synth.tone({
          delay: k * 0.09, freq: midiHz(scale(i)), partials: e.zone === 'burrow' ? WOOD : e.zone === 'mushrooms' || e.zone === 'lake' ? GLASS : CRYSTAL,
          gain: 0.18, decay: 0.7, pan: (e.side < 0 ? -1 : 1) * 0.3 * k, send: 0.35, priority: 3,
        }));
        synth.noise({ gain: 0.09, attack: 0.15, decay: 0.35, filter: 'bandpass', cutoff: 700, cutoffTo: 2600, q: 1, pan: e.side < 0 ? -0.6 : 0.6 });
        return;
      case 'crest': // wheee, both of them
        if (!synth.allow('crest', 0.8)) return;
        for (const [kid, f] of [[0, 440], [1, 330]] as const) {
          synth.tone({ freq: f, glideTo: f * 2.4, glideTime: 0.45, type: 'triangle', gain: 0.1, attack: 0.03, hold: 0.25, decay: 0.45, vibrato: { rate: 8, depth: 45 }, pan: side(kid), send: 0.3, priority: 2 });
        }
        return;
      case 'place': { // up the scale as the crown grows, landing with a click of gold
        if (!synth.allow(`place${e.seat}`, 0.07)) return;
        const up = Math.floor((finite(e.index) % 36) / 4) + (e.index % 4 === 3 ? 1 : 0);
        const pan = (e.seat === 0 ? 0 : e.seat === 1 ? -1 : 1) * 0.35;
        synth.tone({ delay: 0.05, freq: 1250 * wobble(60) * (1 + 0.08 * GEM_UP[e.block]), partials: IRON, gain: 0.035, attack: 0.001, decay: 0.09, pan, priority: 0 });
        if (e.seat === 0) synth.tone({ freq: midiHz(scale(Math.min(9, up + 1))), partials: BONE, gain: 0.27, decay: 0.4, pan, send: 0.2, priority: 2 });
        else kidNote((e.seat - 1) as KidIndex, scale(up + (e.seat === 1 ? 5 : 3)), 0.18, { pan, decay: 0.45 });
        return;
      }
      case 'crown': { // the longest note of the game
        synth.duck(14, 3.6);
        thump(0.26);
        horns([55, 62], 0.075, 0.15);
        horns([60, 64], 0.075, 0.15, 0.25);
        horns([55, 62, 67, 71, 79], 0.06, 1.8, 0.55);
        shower(3, 12, 0.07, 0.11, 0.6);
        sparkle(0.2, { delay: 0.6, priority: 3 });
        sparkle(0.16, { delay: 1.5, rate: 1.25, priority: 3 });
        return;
      }
      case 'pop': { // confetti
        if (!synth.allow(`pop${e.seat}`, 0.1)) return;
        const pan = (e.seat === 0 ? 0 : e.seat === 1 ? -1 : 1) * 0.35;
        synth.tone({ freq: 300 * wobble(120), glideTo: 900, glideTime: 0.045, gain: 0.14, attack: 0.003, decay: 0.07, pan });
        synth.noise({ delay: 0.03, gain: 0.06, attack: 0.004, decay: 0.16, filter: 'highpass', cutoff: 3500, pan, priority: 0 });
        const i = Math.floor(random() * 5);
        if (e.seat === 0) synth.tone({ delay: 0.03, freq: midiHz(scale(2 + i)), partials: BONE, gain: 0.2, decay: 0.3, pan, send: 0.2 });
        else kidNote((e.seat - 1) as KidIndex, scale(KID_BASE[e.seat - 1] + i), 0.13, { delay: 0.03, pan, decay: 0.4 });
        return;
      }
    }
  }

  /** Sound must never stop the game, and one bad event must not silence the others. */
  function safely(f: () => void): void {
    try { f(); } catch (err) {
      if (!complained) console.warn('audio:', err);
      complained = true;
    }
  }

  return {
    unlock: () => synth.unlock(),
    setMuted: (on) => synth.setMuted(on),
    join(seat: Seat) {
      if (seat === 0) { horns([55, 62], 0.1, 0.1); return horns([59, 67], 0.1, 0.25, 0.16); }
      const kid = (seat - 1) as KidIndex;
      [0, 2, 3].forEach((up, i) => kidNote(kid, scale(KID_BASE[kid] + up), 0.2, { delay: i * 0.1, pan: side(kid) }));
    },
    update(state, events, nowPaused) {
      if (nowPaused !== paused) {
        paused = nowPaused;
        synth.setLevel('music', MUSIC_LEVEL * (paused ? 0.35 : 1), 0.15);
      }
      safely(() => {
        music.mood = moodOf(state);
        if (state?.phase === 'ride') music.zone = zoneAt(state);
        if (state?.phase === 'room') music.build = crownPart(state);
      });
      safely(() => rolling.update(state, paused));
      for (const e of events) safely(() => play(e));
      safely(() => synth.tick());
    },
  };
}

function bakeSounds(synth: Synth): void {
  /** Many short noisy grains: earth. */
  const grains = (d: Float32Array, rate: number, seed: number, count: number, ms: readonly [number, number], soft: number, spread: number, falling: boolean): void => {
    const r = createRng(seed);
    for (let k = 0; k < count; k++) {
      const where = r() ** spread;
      const at = Math.floor(where * d.length * 0.85);
      const n = Math.min(d.length - at, Math.floor(((ms[0] + r() * ms[1]) / 1000) * rate));
      const g = (0.2 + r() * 0.8) * (falling ? 1 - where : 1);
      let y = 0;
      for (let i = 0; i < n; i++) { y += (r() * 2 - 1 - y) * soft; d[at + i] += g * y * Math.sin((Math.PI * i) / n); }
    }
  };
  /** Small bodies struck at scattered times. */
  const rings = (d: Float32Array, rate: number, seed: number, count: number, hz: readonly [number, number], tau: readonly [number, number], spread: number): void => {
    const r = createRng(seed);
    for (let k = 0; k < count; k++) {
      const where = r() ** spread;
      addRing(d, Math.floor(where * d.length * 0.7), (2 * Math.PI * (hz[0] + r() * hz[1])) / rate, (tau[0] + r() * tau[1]) * rate, (0.3 + r() * 0.7) * (1 - 0.8 * where));
    }
    const fade = Math.floor(d.length * 0.2);
    for (let i = 0; i < fade; i++) d[d.length - 1 - i] *= i / fade;
  };
  synth.bake('crumble', 0.3, (d, rate) => grains(d, rate, 4, 60, [4, 14], 0.22, 1.8, true));
  synth.bake('pebbles', 0.36, (d, rate) => rings(d, rate, 5, 16, [700, 1500], [0.004, 0.009], 1.5));
  synth.bake('sparkle', 1, (d, rate) => rings(d, rate, 6, 30, [2300, 3600], [0.03, 0.09], 1.3));
  // Iron rolling on iron: a dense run of tiny soft contacts.
  synth.bake('wheels', 1.9, (d, rate) => grains(d, rate, 8, 900, [2, 7], 0.4, 1, false), true);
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

/** As much of a GameState as the sound reads. */
export function audioState(phase: Phase, look = 0): GameState {
  return {
    phase, depth: phase === 'descend' ? look * 2 + 1 : look * 2, cart: { x: COLS / 2, speed: 0, wheel: 0 },
    ride: { s: 0, speed: 0, x: 0, tilt: 0, hop: 0, segments: [] }, room: { cells: [[], [], []] },
  } as unknown as GameState;
}

export function audioCues(): AudioCue[] {
  const cues: AudioCue[] = [];
  /** Effects alone: music would hide them, so the tool mutes it for this group. */
  const fx = (name: string, seconds: number, at: Record<number, GameEvent[]>, s: GameState = audioState('dig')): void => {
    const todo = Object.entries(at).map(([t, events]) => ({ frame: Math.round(Number(t) * 60), events }));
    cues.push({ name, group: 'fx', seconds, drive: (a, _t, f) => a.update(s, todo.filter((x) => x.frame === f).flatMap((x) => x.events), false) });
  };
  const every = (to: number, gap: number, e: (i: number) => GameEvent[]): Record<number, GameEvent[]> =>
    Object.fromEntries(Array.from({ length: Math.round(to / gap) }, (_, i) => [i * gap, e(i)]));
  const c = 8, r = 0, x = 9, y = 0, s = 0;
  const gems = ['gold', 'ruby', 'emerald', 'diamond'] as const;
  const [ride, room, party] = [audioState('ride'), audioState('room'), audioState('party')];

  cues.push({ name: 'join-grownup', group: 'fx', seconds: 1.5, drive: (a, _t, f) => { if (f === 0) a.join(0); } });
  for (const kid of [0, 1] as const) {
    const who = (kid + 1) as Seat, name = ['blue', 'orange'][kid];
    cues.push({ name: `join-${name}`, group: 'fx', seconds: 1.5, drive: (a, _t, f) => { if (f === 0) a.join(who); } });
    fx(`dig-dirt-${name}`, 4, every(3.6, 0.2, (i) => [{ type: i % 2 ? 'dig' : 'hit', who, c, r, cell: 1 }]));
    fx(`dig-stone-${name}`, 4, every(3.6, 0.2, (i) => [{ type: i % 3 === 2 ? 'dig' : 'hit', who, c, r, cell: 2 }]));
    fx(`clonk-${name}`, 0.7, { 0: [{ type: 'clonk', kid, c, r }] });
    fx(`whack-${name}`, 0.8, { 0: [{ type: 'whack', kid, x, y }] });
    fx(`jump-${name}`, 0.6, { 0: [{ type: 'jump', kid }] });
    fx(`land-${name}`, 0.6, { 0: [{ type: 'land', kid, x, y }] });
    fx(`balloon-${name}`, 0.8, { 0: [{ type: 'balloon', kid }] });
    fx(`splash-${name}`, 1, { 0: [{ type: 'splash', kid, x, y }] });
    fx(`pickup-${name}`, 5, every(4, 0.4, () => [{ type: 'pickup', kid, x, y }]));
    fx(`bank-${name}`, 2, every(1, 0.12, (i) => [{ type: 'bank', kid, gem: gems[i % 4], x, y }]));
    fx(`reach-${name}`, 0.5, { 0: [{ type: 'reach', kid }] }, ride);
    fx(`grab-${name}`, 4, every(3, 0.6, (i) => [{ type: 'grab', kid, gem: gems[i % 4], s }]), ride);
    fx(`net-${name}`, 3, every(2, 0.5, (i) => [{ type: 'net', kid, gem: gems[i % 4], s }]), ride);
    fx(`place-${name}`, 6, every(35 * 0.15, 0.15, (index) => [{ type: 'place', seat: who, index, block: gems[index % 4] }]), room);
    fx(`pop-${name}`, 2, every(1.5, 0.15, () => [{ type: 'pop', seat: who }]), party);
    for (const [d, animal] of (['chicken', 'sheep', 'wolf'] as const).entries()) fx(`wake-${animal}-${name}`, 2.6, { 0: [{ type: 'wake', kid, animal, x, y }] }, audioState('dig', d));
  }
  fx('dig-drill', 2.5, every(2, 0.25, (i) => [{ type: i % 3 === 2 ? 'dig' : 'hit', who: 0, c, r, cell: (1 + (i % 2)) as 1 | 2 }]));
  fx('dig-mole', 2.5, every(2, 0.25, (i) => [{ type: i % 2 ? 'dig' : 'hit', who: 'mole', c, r, cell: 1 }]));
  fx('place-grownup', 3, every(2.4, 0.2, (index) => [{ type: 'place', seat: 0, index, block: 'gold' }]), room);
  fx('pop-grownup', 1, { 0: [{ type: 'pop', seat: 0 }] }, party);
  fx('reveal', 1.2, { 0: [{ type: 'reveal', id: 0, x, y }] });
  for (const gem of MINERALS) fx(`mineral-${gem}`, 2.2, { 0: [{ type: 'vein', gem, x, y }] });
  const found = (depth: number, piece: number, count: number): GameEvent => ({ type: 'bone', depth, piece, bone: FOSSILS[depth].pieces[piece], count, x, y });
  FOSSILS.forEach((f, d) => fx(`bones-${f.creature}`, 4, { 0: [found(d, 0, 1)], 1: [found(d, 1, 2)], 2.2: [found(d, 2, 3)] }));
  fx('bone-egg', 1.5, { 0: [found(4, 3, 1)] });
  fx('fossil-whole', 3, { 0: [found(0, 0, PIECES)] });
  fx('fuse', 2, { 0: [{ type: 'fuse', id: 0, by: 1, x, y, seconds: 1.7, chain: 0 }] });
  fx('boom', 2.5, { 0: [{ type: 'boom', id: 0, by: 1, x, y, chain: 0, broken: 9 }] });
  for (const seat of [0, 1, 2] as const) fx(`tumble-${['grownup', 'blue', 'orange'][seat]}`, 1.8, { 0: [{ type: 'tumble', seat, x, y }] });
  /** Everything a chain of four does at once, as the sim sends it. */
  const chain = (from: number): Record<number, GameEvent[]> => Object.fromEntries([0, 1, 2, 3].flatMap((i): [number, GameEvent[]][] => {
    const at = from + 1.7 + i * 0.34, cx = 3 + i * 2;
    return [
      [at - (i ? 0.34 : 1.7), [{ type: 'fuse', id: i, by: 1, x: cx, y, seconds: i ? 0.34 : 1.7, chain: i }]],
      [at + 0.02, [{ type: 'boom', id: i, by: 1, x: cx, y, chain: i, broken: 9 }, ...Array.from({ length: Math.ceil(BLAST.radius) * 4 }, (_, n): GameEvent => ({ type: 'dig', who: 'blast', c: cx + (n % 3) - 1, r, cell: 2 })),
        { type: 'vein', gem: MINERALS[i * 2], x: cx, y }, { type: 'vein', gem: MINERALS[i * 2 + 1], x: cx, y }, { type: 'tumble', seat: (i % 3) as Seat, x: cx, y }]],
    ];
  }));
  fx('boom-chain', 5.5, chain(0));
  for (const [kind, d] of [['burrow', 0], ['mushrooms', 1], ['lake', 1], ['crystals', 2], ['kingdom', 2]] as const) {
    fx(`cave-${kind}`, 3, { 0: [{ type: 'cave', kind, x, y }] }, audioState('dig', d));
  }
  fx('rail-plain', 2, every(1.5, 0.3, () => [{ type: 'rail', c, r, perfect: false, combo: 0 }]));
  fx('rail-perfect', 6, every(5, 0.35, (i) => [{ type: 'rail', c, r, perfect: true, combo: i + 1 }]));
  fx('bell', 1.2, { 0: [{ type: 'bell' }] });
  fx('cart-bump', 0.6, { 0: [{ type: 'cartBump' }] });
  fx('mole', 1, { 0: [{ type: 'mole', x, y }] });
  for (const d of [0, 1, 2]) fx(`lamps-${d}`, 5.5, every(LAMPS * 0.55, 0.55, (i) => [{ type: 'lamp', count: i + 1 }]), audioState('dig', d));
  fx('gate', 3.5, { 0: [{ type: 'gate' }] });
  fx('star', 1, { 0: [{ type: 'star', s, x: 0 }] }, ride);
  fx('bumper', 1, { 0: [{ type: 'bumper', s, x: 0 }] }, ride);
  fx('fork', 3, { 0: [{ type: 'fork', side: -1, zone: 'burrow' }], 1.4: [{ type: 'fork', side: 1, zone: 'crystals' }] }, ride);
  fx('crest', 1.5, { 0: [{ type: 'crest' }] }, ride);
  fx('crown', 4.5, { 0: [{ type: 'crown' }] }, room);
  for (const p of ['dig', 'descend', 'ride', 'room', 'party'] as const) fx(`phase-${p}`, 2.8, { 0: [{ type: 'phase', phase: p, depth: 0 }] }, audioState(p));

  cues.push({
    name: 'wheels-dig', group: 'fx', seconds: 6, // from standing to full speed
    drive: (a, t) => { const g = audioState('dig'); g.cart.speed = Math.min(4.4, t); g.cart.wheel = t * t * 0.5; a.update(g, [], false); },
  });
  cues.push({
    name: 'wheels-ride', group: 'fx', seconds: 10, // speeds up, leans over, jumps
    drive: (a, t) => {
      const g = audioState('ride');
      Object.assign(g.ride, { speed: Math.min(12, 3 + t * 2.5), s: t * 9, tilt: t > 5 ? Math.sin((t - 5) * 2) : 0, hop: t > 8.5 && t < 9.2 ? 1 : 0 });
      a.update(g, [], false);
    },
  });
  cues.push({ name: 'water', group: 'fx', seconds: 5, drive: (a) => a.update({ ...audioState('dig', 1), depth: 3 }, [], false) }); // the lake is on the fourth floor

  const tune = (name: Mood, g: GameState | null): void => {
    cues.push({ name: `music-${name}`, group: 'music', seconds: tuneSeconds(name) + 6, seams: [0.05 + tuneSeconds(name)], drive: (a) => a.update(g, [], false) });
  };
  tune('join', null);
  for (const d of [0, 1, 2] as const) tune(`depth${d}`, audioState('dig', d));
  cues.push({ name: 'music-lift', group: 'music', seconds: 4, drive: (a) => a.update(audioState('descend'), [], false) });
  tune('party', party);
  const zones = ['burrow', 'mushrooms', 'crystals', 'sky'] as const;
  cues.push({ // every tunnel for a quarter of the way
    name: 'music-ride', group: 'music', seconds: 56,
    drive: (a, t) => {
      const g = audioState('ride');
      g.ride.segments = [{ s: 0, length: 9, zone: zones[Math.min(3, Math.floor(t / 14))], curve: 0, slope: 0 }];
      a.update(g, [], false);
    },
  });
  cues.push({ // the crown filling up
    name: 'music-room', group: 'music', seconds: 34,
    drive: (a, t) => {
      const g = audioState('room');
      g.room.cells[0] = Array.from({ length: 40 }, (_, i) => ({ col: 0, row: 0, block: 'gold', at: i < t * 1.25 ? 0 : -1 }));
      a.update(g, [], false);
    },
  });

  // Ordinary play in each depth: two children digging, the cart rolling, now and then a find.
  for (const d of [0, 1, 2]) cues.push({
    name: `mix-dig-${d}`, group: 'mix', seconds: 18,
    drive: (a, t, f) => {
      const g = audioState('dig', d);
      g.cart.speed = 3; g.cart.wheel = t * 3;
      const e: GameEvent[] = [];
      if (f > 60) {
        for (const kid of [0, 1] as const) if (f % (14 + kid * 2) === 0) {
          e.push({ type: f % (28 + kid * 4) ? 'hit' : 'dig', who: (kid + 1) as Seat, c: 4 + kid * 9, r, cell: d === 2 ? 2 : 1 });
        }
        if (f % 24 === 0) e.push({ type: 'rail', c, r, perfect: true, combo: f / 24 });
        if (f % 260 === 0) e.push({ type: 'vein', gem: 'ruby', x, y }, { type: 'lamp', count: f / 260 });
        if (f % 260 === 40) e.push({ type: 'pickup', kid: 0, x, y }, { type: 'pickup', kid: 1, x, y });
        if (f === 600) e.push({ type: 'wake', kid: 0, animal: (['chicken', 'sheep', 'wolf'] as const)[d], x, y });
      }
      a.update(g, e, false);
    },
  });
  cues.push({
    name: 'mix-ride', group: 'mix', seconds: 18,
    drive: (a, t, f) => {
      const g = audioState('ride');
      Object.assign(g.ride, { speed: 12, s: t * 12, tilt: Math.sin(t) * 0.6 });
      const e: GameEvent[] = [];
      if (f % 45 === 44) e.push({ type: 'grab', kid: 0, gem: 'ruby', s }, { type: 'grab', kid: 1, gem: 'ruby', s });
      if (f % 9 === 0) e.push({ type: 'reach', kid: ((f / 9) % 2) as KidIndex });
      if (f % 100 === 99) e.push({ type: 'star', s, x: 0 });
      if (f % 300 === 299) e.push({ type: 'crest' }, { type: 'bumper', s, x: 0 });
      a.update(g, e, false);
    },
  });
  cues.push({ // everybody mashing, and every big moment at once
    name: 'mix-busy', group: 'mix', seconds: 14,
    drive: (a, t, f) => {
      const g = audioState('party');
      const e: GameEvent[] = [];
      if (f % 7 === 0) for (const seat of [0, 1, 2] as const) e.push({ type: 'pop', seat }, { type: 'place', seat, index: Math.floor(t * 2), block: 'gold' });
      if (f % 300 === 120) e.push({ type: 'crown' }, { type: 'gate' }, { type: 'bone', depth: 0, piece: 0, bone: 'shell', count: PIECES, x, y }, { type: 'wake', kid: 1, animal: 'sheep', x, y });
      a.update(g, e, false);
    },
  });
  const quake = Object.entries(chain(2)).map(([t, events]) => ({ frame: Math.round(Number(t) * 60), events }));
  cues.push({ // a chain of four over the music
    name: 'mix-chain', group: 'mix', seconds: 9,
    drive: (a, _t, f) => a.update(audioState('dig', 1), quake.filter((q) => q.frame === f).flatMap((q) => q.events), false),
  });
  return cues;
}
