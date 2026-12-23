/**
 * All the sound of Block Giant, on top of shared/web/audio/synth.ts.
 *
 * The giant is the band. Every stomp is a soft drum plus a note of the chord the music
 * is playing at that moment, so two alternating legs stroll through a bass line by
 * themselves. Blue is a low marimba, orange a rubbery bass: same notes, same loudness.
 *
 * Tunes are written in F major (or its D minor side) and moved to another key for each
 * stretch of road (KEYS). Everything pitched goes through `music.key`, so it always fits.
 */
import { createRng } from '@shared/rng.ts';
import { midiHz, Synth, type Loop, type Partial_, type ToneOpts, type VoiceOpts } from '@shared/audio/synth.ts';
import {
  DANCE_BPM, FLIGHT, HAND, JOBS, SLOTS, STYLES, TASKS, WALK_BPM,
  type CreateAudio, type GameAudio, type GameEvent, type GameState, type KidIndex, type Phase, type Piece,
  type Seat, type Style, type Task,
} from './contract.ts';

export const createAudio: CreateAudio = () => createAudioOn(new Synth(undefined, { musicLevel: MUSIC_LEVEL }));

export const MUSIC_LEVEL = 0.9;

// ---- timbres ---------------------------------------------------------------

const MARIMBA: readonly Partial_[] = [
  { ratio: 1, gain: 1 }, { ratio: 3.93, gain: 0.26, decay: 0.3 }, { ratio: 9.2, gain: 0.07, decay: 0.08 },
];
const RUBBER: readonly Partial_[] = [
  { ratio: 1, gain: 1, type: 'triangle' }, { ratio: 2, gain: 0.35, decay: 0.6 }, { ratio: 3, gain: 0.16, decay: 0.35 },
];
const VOICE = [MARIMBA, RUBBER] as const;
/** Makes the two kids equally loud (measured with render-audio). */
const KID_LEVEL = [0.94, 1.07] as const;
const STOMP_LEVEL = [0.93, 1.09] as const;
const MUSIC_BOX: readonly Partial_[] = [
  { ratio: 1, gain: 1 }, { ratio: 2, gain: 0.12, decay: 0.6 }, { ratio: 4.1, gain: 0.13, decay: 0.2 },
];
const KALIMBA: readonly Partial_[] = [
  { ratio: 1, gain: 1, type: 'triangle' }, { ratio: 2, gain: 0.25, decay: 0.5 }, { ratio: 5.4, gain: 0.13, decay: 0.1 },
];
const METAL: readonly Partial_[] = [
  { ratio: 1, gain: 1 }, { ratio: 2.76, gain: 0.45, decay: 0.6 }, { ratio: 5.4, gain: 0.2, decay: 0.3 },
];

/** F pentatonic, one note per chunk of a half giant. */
const PENTATONIC = [65, 67, 69, 72, 74, 77, 79, 81, 84, 86, 89, 91, 93] as const;
const scale = (i: number): number => PENTATONIC[Math.max(0, Math.min(PENTATONIC.length - 1, i))];

// ---- the tunes -------------------------------------------------------------

type Chord = readonly [bass: number, tones: readonly [number, number, number]];
const CHORD = {
  F: [41, [65, 69, 72]], Bb: [46, [65, 70, 74]], C: [48, [64, 67, 72]],
  Dm: [38, [65, 69, 74]], Gm: [43, [67, 70, 74]], Am: [45, [64, 69, 72]],
} as const satisfies Record<string, Chord>;
interface Bar { chords: readonly [Chord, Chord]; notes: ReadonlyMap<number, number> }
/** 'Gm C' = two half bars; '0:77 4:81' = step:midi, in sixteenths. */
function bar(chords: string, notes: string): Bar {
  const [a, b = a] = chords.split(' ').map((c) => CHORD[c as keyof typeof CHORD]);
  return { chords: [a, b], notes: new Map(notes.split(' ').map((n) => n.split(':').map(Number) as [number, number])) };
}
interface Song { bpm: number; swing: number; steps: 12 | 16; bars: readonly Bar[] }

const STROLL: readonly Bar[] = [
  bar('F', '0:77 4:81 6:79 8:77 12:72'), bar('F', '0:74 4:77 8:72'),
  bar('Bb', '0:74 4:77 6:79 8:82 12:77'), bar('C', '0:79 6:76 8:72'),
  bar('F', '0:77 4:81 6:79 8:77 12:72'), bar('Dm', '0:74 4:77 8:81'),
  bar('Gm C', '0:82 3:81 6:79 8:76 12:79'), bar('F', '0:77 8:72 12:77'),
  bar('Bb', '0:82 4:86 8:82 12:77'), bar('F', '0:81 4:84 8:81'),
  bar('Gm', '0:79 4:82 6:81 8:79 12:74'), bar('Am Dm', '0:76 4:72 8:77 12:81'),
  bar('Bb', '0:82 3:81 6:79 8:77 12:74'), bar('F Dm', '0:72 4:77 8:81'),
  bar('Gm C', '0:79 3:81 6:82 8:84 12:79'), bar('F', '0:77 4:72 8:77'),
];
const SONGS = {
  join: { bpm: 84, swing: 0, steps: 16, bars: [
    bar('F', '0:69 8:72'), bar('Dm', '0:74 8:69'), bar('Bb', '0:77 4:74 8:70'), bar('C', '0:72'),
    bar('F', '0:69 4:72 8:77'), bar('Dm', '0:81 8:77'), bar('Gm', '0:79 4:77 8:74'), bar('C', '0:76 8:72'),
  ] },
  build: { bpm: 104, swing: 0.15, steps: 16, bars: [
    bar('F', '0:65 2:69 4:72 8:69 10:72 12:77'), bar('Bb', '0:74 4:70 8:74'),
    bar('F', '0:72 2:69 4:65 8:69 12:72'), bar('C', '0:67 4:72 8:76'),
    bar('Dm', '0:77 2:76 4:74 8:69 12:74'), bar('Bb', '0:70 4:74 8:77 12:74'),
    bar('C', '0:76 2:74 4:72 8:70 12:67'), bar('F', '0:69 4:72 8:65'),
    bar('Gm', '0:74 8:79'), bar('C', '0:76 6:74 8:72'), bar('Am', '0:72 8:76'), bar('Dm', '0:74 6:77 8:81'),
    bar('Bb', '0:82 4:81 8:77'), bar('F', '0:81 4:77 8:72'), bar('Gm C', '0:74 4:70 8:67 12:72'), bar('F C', '0:69 4:65 8:67'),
  ] },
  stand: { bpm: 80, swing: 0, steps: 16, bars: [
    bar('Bb C', '0:70 4:74 8:76 12:79'), bar('F', '0:81 8:84'), bar('Bb C', '0:82 4:81 8:79 12:76'), bar('F', '0:77'),
  ] },
  walk: { bpm: WALK_BPM, swing: 0.15, steps: 16, bars: STROLL },
  bridge: { bpm: 96, swing: 0, steps: 16, bars: [
    bar('F', '0:84 6:81 8:77'), bar('C', '0:79 8:76 12:72'), bar('Dm', '0:77 6:74 8:81'), bar('Bb', '0:82 8:77'),
    bar('F', '0:84 6:86 8:81'), bar('C', '0:79 4:76 8:79'), bar('Bb', '0:77 4:74 8:70 12:74'), bar('F', '0:72 8:77'),
  ] },
  dark: { bpm: 80, swing: 0, steps: 16, bars: [
    bar('Dm', '0:69 6:74'), bar('Dm', '8:77'), bar('Gm', '0:79 6:77 8:74'), bar('Am', '0:76'),
    bar('Dm', '0:69 6:74 12:77'), bar('Bb', '0:74 8:70'), bar('Gm', '0:79 8:82'), bar('Am', '0:81'),
  ] },
  shine: { bpm: 112, swing: 0, steps: 16, bars: [
    bar('F', '0:72 2:77 4:81 8:84'), bar('Bb', '0:86 4:82 8:77 12:82'), bar('C', '0:84 4:79 8:76 12:79'), bar('F', '0:81 4:77 8:84'),
  ] },
  whale: { bpm: 88, swing: 0, steps: 12, bars: [
    bar('Dm', '0:74 4:77 8:81'), bar('Bb', '0:82 8:77'), bar('F', '0:81 4:77 8:72'), bar('C', '0:76 8:79'),
    bar('Gm', '0:82 4:79 8:74'), bar('Bb', '0:77 8:82'), bar('C', '0:84 4:79 8:76'), bar('F', '0:77'),
  ] },
  volcano: { bpm: 84, swing: 0, steps: 12, bars: [
    bar('F', '0:81 8:79'), bar('Bb', '0:77 8:74'), bar('F', '0:72 4:77 8:81'), bar('C', '0:79'),
    bar('Dm', '0:81 8:77'), bar('Bb', '0:82 4:81 8:77'), bar('C', '0:79 4:76 8:72'), bar('F', '0:77'),
  ] },
  forest: { bpm: 100, swing: 0.1, steps: 16, bars: [
    bar('Gm', '0:74 3:79 6:82 12:79'), bar('C', '0:76 3:79 6:84'), bar('F', '0:81 3:77 6:72 12:77'), bar('Dm', '0:74 8:69'),
    bar('Gm', '0:74 3:79 6:82 12:86'), bar('C', '0:84 6:79 8:76'), bar('Bb', '0:77 3:82 6:86 12:82'), bar('F', '0:81 8:77'),
  ] },
  catch: { bpm: 126, swing: 0.2, steps: 16, bars: [
    bar('F', '0:72 2:74 4:77 8:81 12:77'), bar('F', '0:72 2:74 4:77 8:72'),
    bar('C', '0:70 2:72 4:76 8:79 12:76'), bar('C', '0:72 4:76 8:67'),
    bar('Bb', '0:74 2:77 4:82 8:77 12:74'), bar('F', '0:72 2:77 4:81 8:77'),
    bar('C', '0:79 2:81 4:79 8:76 12:72'), bar('F', '0:77 4:72 8:77'),
  ] },
  dance: { bpm: DANCE_BPM, swing: 0.1, steps: 16, bars: STROLL }, // their own walk, as a party
  sleep: { bpm: 60, swing: 0, steps: 12, bars: [
    bar('F', '0:77 8:81'), bar('Dm', '0:74 8:77'), bar('Bb', '0:74 4:77 8:82'), bar('C', '0:79'),
    bar('F', '0:77 8:81'), bar('Am', '0:76 8:72'), bar('C', '0:79 4:76 8:72'), bar('F', '0:77'),
  ] },
} as const satisfies Record<string, Song>;
export type Mood = keyof typeof SONGS;
export const songSeconds = (m: Mood): number => (SONGS[m].bars.length * SONGS[m].steps * 15) / SONGS[m].bpm;
/** Semitones, by stretch of road: every stretch and its job feel like a new place. */
const KEYS = [0, 2, -2, 1, 3] as const;

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

function moodOf(s: GameState | null): Mood {
  if (!s) return 'join';
  if (s.phase !== 'task') return s.phase;
  const task = s.tasks[s.leg] ?? 'bridge';
  return task === 'sun' ? (s.job.step >= 2 ? 'shine' : 'dark') : task;
}
/** 0..1: how many layers the tune has now. */
function fullness(s: GameState, mood: Mood): number {
  const { job, giant } = s;
  switch (mood) {
    case 'build': return clamp01((s.builders[0].placed.length + s.builders[1].placed.length) / (2 * SLOTS.length));
    case 'dark': return job.step === 0 ? 0 : clamp01(0.3 + (job.legs[0] + job.legs[1]) / 17);
    case 'forest': return clamp01(job.step * 0.3 + (job.legs[0] + job.legs[1]) / 35);
    case 'dance': return clamp01(0.35 + s.phaseTime / 14);
    default: return clamp01(giant.groove);
  }
}

class Music {
  private mood: Mood = 'join';
  private wanted: Mood = 'join';
  private leg = 0;
  private full = 0;         // what the game says now
  private level = 0;        // what the tune uses: changes on half bars only
  private patter = false;
  private keyNow = 0;
  private playing: { at: number; chord: Chord; key: number }[] = []; // scheduled ahead of time
  private readonly seq;
  constructor(private readonly synth: Synth) {
    const { bpm, swing } = SONGS.join;
    this.seq = synth.sequencer({ bpm, swing, onStep: (n, t, d) => this.step(n, t, d) });
    synth.whenReady(() => this.seq.start());
  }
  update(s: GameState | null): void {
    this.wanted = moodOf(s);
    this.leg = s?.leg ?? 0;
    this.full = s ? fullness(s, this.wanted) : 0;
    this.patter = !!s && this.wanted === 'bridge' && JOBS.bridge[s.job.step]?.id === 'cross';
  }
  /** What sounds right now (the scheduler is a little ahead of the ears). */
  private get heard(): { chord: Chord; key: number } {
    const now = this.synth.now + 0.03;
    while (this.playing.length > 1 && this.playing[1].at <= now) this.playing.shift();
    return this.playing[0] ?? { chord: CHORD.F, key: 0 };
  }
  get key(): number { return this.heard.key; }
  get chord(): Chord { return this.heard.chord; }
  /** The chord's root, fifth, octave, third: a strolling bass, between C3 and B4. */
  stroll(n: number): number {
    const { chord: [bass, tones], key } = this.heard;
    const third = tones.map((m) => (m - bass + 120) % 12).find((i) => i === 3 || i === 4) ?? 4;
    return 48 + ((bass + key + 120) % 12) + [0, 7, 12, third][n % 4];
  }

  private step(n: number, t: number, d: number): void {
    if (this.wanted !== this.mood && n % 4 === 0) { // the new mood comes in on the next beat, from its top
      this.mood = this.wanted;
      this.keyNow = this.mood === 'join' || this.mood === 'build' ? 0 : KEYS[this.leg] ?? 0;
      this.seq.bpm = SONGS[this.mood].bpm;
      this.seq.swing = SONGS[this.mood].swing;
      this.seq.rewind();
      n = 0;
      d = 60 / this.seq.bpm / 4;
    }
    const song: Song = SONGS[this.mood];
    const at = Math.floor(n / song.steps);
    const b = at % song.bars.length;
    const s = n % song.steps;
    const half = song.steps / 2;
    const chord = song.bars[b].chords[s < half ? 0 : 1];
    if (s % half === 0) {
      this.level = this.full;
      this.playing.push({ at: t, chord, key: this.keyNow });
      if (this.playing.length > 8) this.playing.shift();
    }
    const vary = 0.9 + 0.1 * Math.cos(n * 2.4); // a hand, not a machine
    this.arrange(this.mood, { s, b, t, d, chord, vary, note: song.bars[b].notes.get(s), pass: Math.floor(at / song.bars.length), l: this.level });
  }

  private arrange(mood: Mood, now: Now): void {
    const { s, b, t, d, chord, note, vary, pass, l } = now;
    const tones = chord[1];
    const arp = (i: number): number => tones[i % 3] + 12 * (Math.floor(i / 3) % 2);
    switch (mood) {
      case 'join':
        if (s === 0) this.pad(t, d * 16, chord, 0.018);
        if (s % 4 === 0) this.mallet(t, arp(s / 4) - 12, 0.045);
        if (note) this.box(t, note, 0.06);
        return;

      case 'build': // a workshop: hammers answer each other, more hands as the giant grows
        if (s === 4 || s === 12) this.clink(t, s === 4 ? 0 : 5, 0.035);
        if (s === 14 && b % 2) this.clink(t, 7, 0.022);
        if (s % 8 === 0) this.bass(t, chord[0] + (s ? 7 : 0), d * 3, 0.085);
        if (note) { this.mallet(t, note, 0.1 * vary); if (l > 0.65) this.box(t, note + 12, 0.025); }
        if (l > 0.25 && s % 4 === 2) this.harp(t, arp((s - 2) / 4), 0.03 * vary);
        if (l > 0.45 && s % 2 === 0) this.shaker(t, (s % 4 ? 0.014 : 0.024) * vary);
        if (l > 0.8 && s === 0) this.pad(t, d * 16, chord, 0.012);
        return;

      case 'stand': // big, slow and soft
        if (s === 0 || s === 8) { this.pad(t, d * 8, chord, 0.03); this.bass(t, chord[0], d * 6, 0.12); this.drum(t, 0.12); }
        if (s === 6 || s === 14) this.drum(t, 0.06);
        if (s % 2 === 0) this.harp(t, arp(s / 2), 0.04);
        if (note) { this.horn(t, note - 12, d * 4, 0.05); this.box(t, note, 0.05); }
        return;

      case 'walk': { // the legs are the bass and the drum; the rest joins in with the groove
        const lead = (this.leg + pass) % 3;
        if (note) {
          if (lead === 0) this.mallet(t, note, 0.095 * vary);
          else if (lead === 1) this.box(t, note, 0.085 * vary);
          else this.flute(t, note, d * 3, 0.05);
        }
        if (s % 4 === 0) this.shaker(t, (s % 8 ? 0.032 : 0.02) * vary);
        if (s === 0) this.bass(t, chord[0], d * 5, 0.05);
        if (l > 0.25 && s % 8 === 4) for (const m of tones) this.harp(t, m, 0.022);
        if (l > 0.45) {
          if (s % 4 === 2) this.shaker(t, 0.018 * vary);
          if (s % 4 === 2) this.harp(t, arp((s - 2) / 4 + b), 0.026 * vary);
        }
        if (l > 0.6 && s % 8 === 4) this.brush(t, 0.045);
        if (l > 0.75) {
          if (s === 0 || s === 8) this.pad(t, d * 8, chord, 0.014);
          if (note && s % 4 === 0) this.box(t, note + 12, 0.024);
        }
        if (l > 0.88 && s % 8 === 6) this.horn(t, tones[(b + 1) % 3], d, 0.028);
        return;
      }

      case 'bridge': // a slow river
        if (s % 2 === 0) this.harp(t, arp([0, 1, 2, 3, 4, 3, 2, 1][s / 2]), 0.032 * vary);
        if (s === 0) { this.pad(t, d * 16, chord, 0.013); this.bass(t, chord[0], d * 10, 0.08); }
        if (note) this.flute(t, note, d * 4, 0.05);
        // The block people crossing: tiny feet, never quite in step.
        if (this.patter && s % 4 !== 3) this.foot(t + d * 0.3 * Math.abs(Math.sin(b * 16 + s)), s + b, 0.05);
        return;

      case 'whale': // rocking on deep water
        if (s % 2 === 0) this.harp(t, arp([0, 2, 3, 4, 3, 2][s / 2]) - 12, 0.036 * vary);
        if (s === 0) { this.pad(t, d * 12, chord, 0.016); this.bass(t, chord[0], d * 8, 0.09); }
        if (note) this.flute(t, note - 12, d * 4.5, 0.06);
        if (note && b % 4 === 3) this.box(t, note + 12, 0.03);
        return;

      case 'dark': // hush... and layer by layer it opens up
        if (s === 0) { this.pad(t, d * 16, chord, 0.016 + 0.012 * l); this.bass(t, chord[0] + 12, d * 10, 0.05); }
        if (note) this.box(t, note, 0.06 * vary);
        if (note && l > 0.4) this.flute(t, note - 12, d * 4, 0.04);
        if (s % 4 === 2) this.mallet(t, arp(s >> 2) - 12, 0.022 + 0.03 * l);
        if (l > 0.6 && s % 2 === 0) this.harp(t, arp(s / 2), 0.03);
        if (l > 0.85 && s % 4 === 0) this.shaker(t, 0.025);
        return;

      case 'shine':
        if (s % 2 === 0) this.harp(t, arp(s / 2), 0.045);
        if (s === 0 || s === 8) { this.pad(t, d * 8, chord, 0.022); this.bass(t, chord[0], d * 6, 0.1); }
        if (note) { this.box(t, note, 0.085); this.horn(t, note - 12, d * 3, 0.03); }
        if (s % 4 === 0) this.shaker(t, 0.03);
        return;

      case 'volcano': // a cradle
        if (s === 0) { this.bass(t, chord[0], d * 5, 0.07); this.pad(t, d * 12, chord, 0.01); }
        if (s === 4 || s === 8) for (const m of [tones[0], tones[2]]) this.harp(t, m, 0.024);
        if (note) this.box(t, note, 0.075 * vary);
        return;

      case 'forest': { // drops off the leaves, more and more
        const drip = Math.abs(Math.sin((b * 16 + s) * 12.9898)) % 1;
        if (s % 2 && drip < 0.25 + 0.4 * l) this.drip(t, arp(s + b) + 12, 0.03 + 0.02 * drip);
        if (s === 0 || s === 6 || s === 12) this.harp(t, chord[0] + 12 + (s === 6 ? 7 : 0), 0.06);
        if (note) { this.mallet(t, note, 0.085 * vary); if (l > 0.5) this.flute(t, note - 12, d * 2.5, 0.032); }
        if (l > 0.3 && s % 4 === 2) this.harp(t, arp(s >> 2), 0.03);
        if (l > 0.5 && s === 0) this.pad(t, d * 16, chord, 0.014);
        if (l > 0.7 && s % 4 === 0) this.shaker(t, 0.025);
        return;
      }

      case 'catch': // oom-pah, hop
        if (s % 8 === 0) this.bass(t, chord[0] + (s ? 7 : 0), d * 2, 0.1);
        if (s % 8 === 4) for (const m of tones) this.mallet(t, m, 0.025);
        if (s % 4 === 0) this.shaker(t, (s % 8 ? 0.035 : 0.018) * vary);
        if (note) { if (b % 4 < 2) this.mallet(t, note, 0.09 * vary); else this.box(t, note, 0.08 * vary); }
        return;

      case 'dance':
        if (s % 4 === 0) this.drum(t, s % 8 ? 0.1 : 0.15);
        if (s % 8 === 4) { this.clap(t); this.brush(t, 0.05); }
        if (s % 2 === 0) this.shaker(t, (s % 4 ? 0.035 : 0.02) * vary);
        if (s % 4 === 0) this.bass(t, chord[0] + (s % 8 ? 12 : 0), d * 2.5, 0.1);
        if (s % 4 === 2) for (const m of tones) this.harp(t, m, 0.028);
        if (note) {
          this.mallet(t, note, 0.085 * vary);
          if (l > 0.6) this.box(t, note + 12, 0.035);
          if (l > 0.8) this.horn(t, note - 12, d * 2.5, 0.032);
        }
        if (l > 0.6 && (s === 0 || s === 8)) this.pad(t, d * 8, chord, 0.016);
        return;

      case 'sleep':
        if (s === 0) this.pad(t, d * 12, chord, 0.009);
        if (s % 4 === 0) this.harp(t, arp(s / 4) - 12, 0.022);
        if (note) this.box(t, note, 0.042 * vary);
        return;
    }
  }

  // Instruments. Low priority: effects may steal them, never the other way round.
  private hz(m: number): number { return midiHz(m + this.keyNow); }
  private box(at: number, m: number, gain: number): void {
    this.synth.tone({ at, freq: this.hz(m), partials: MUSIC_BOX, gain, attack: 0.002, decay: 1.1, send: 0.3, bus: 'music', pan: 0.15 });
  }
  private mallet(at: number, m: number, gain: number): void {
    this.synth.tone({ at, freq: this.hz(m), partials: KALIMBA, gain, decay: 0.45, send: 0.2, bus: 'music', pan: -0.15 });
  }
  private harp(at: number, m: number, gain: number): void {
    this.synth.tone({ at, freq: this.hz(m), type: 'triangle', gain, attack: 0.004, decay: 0.6, cutoff: 2600, send: 0.3, bus: 'music', pan: (m - 70) / 40, priority: 0 });
  }
  private flute(at: number, m: number, length: number, gain: number): void {
    this.synth.tone({
      at, freq: this.hz(m), type: 'triangle', gain, attack: 0.05, hold: length * 0.5, decay: length,
      cutoff: 1800, vibrato: { rate: 5, depth: 9 }, send: 0.35, bus: 'music', pan: 0.2,
    });
  }
  private horn(at: number, m: number, length: number, gain: number): void {
    this.synth.tone({ at, freq: this.hz(m), type: 'sawtooth', gain, attack: 0.04, hold: length * 0.5, decay: length, cutoff: 1000, cutoffTo: 500, send: 0.3, bus: 'music', pan: -0.2 });
  }
  /** A triangle: its third harmonic is what small TV speakers can play. */
  private bass(at: number, m: number, length: number, gain: number): void {
    this.synth.tone({ at, freq: this.hz(m), type: 'triangle', gain, attack: 0.012, hold: length * 0.3, decay: length, cutoff: 700, bus: 'music' });
  }
  private pad(at: number, length: number, chord: Chord, gain: number): void {
    for (const m of chord[1]) {
      this.synth.tone({ at, freq: this.hz(m), type: 'sawtooth', gain, attack: length * 0.3, hold: length * 0.45, decay: length * 0.6, cutoff: 750, send: 0.4, bus: 'music', priority: 0 });
    }
  }
  private drum(at: number, gain: number): void {
    this.synth.tone({ at, freq: 150, glideTo: 62, glideTime: 0.09, gain, decay: 0.25, bus: 'music' });
  }
  private shaker(at: number, gain: number): void {
    this.synth.noise({ at, gain, attack: 0.012, decay: 0.07, filter: 'bandpass', cutoff: 5200, q: 0.8, pan: 0.3, bus: 'music', priority: 0 });
  }
  private brush(at: number, gain: number): void {
    this.synth.noise({ at, gain, attack: 0.02, decay: 0.16, filter: 'bandpass', cutoff: 2600, q: 0.6, pan: -0.2, bus: 'music', priority: 0 });
  }
  private clap(at: number): void {
    for (const delay of [0, 0.011, 0.024]) {
      this.synth.noise({ at, delay, gain: 0.05, attack: 0.001, decay: 0.09, filter: 'bandpass', cutoff: 1500, q: 1.1, send: 0.2, bus: 'music', priority: 0 });
    }
  }
  /** A small hammer on something iron, in tune. */
  private clink(at: number, up: number, gain: number): void {
    this.synth.tone({ at, freq: this.hz(84 + up), partials: METAL, gain, attack: 0.001, decay: 0.28, send: 0.2, bus: 'music', pan: up ? 0.4 : -0.4, priority: 0 });
  }
  private drip(at: number, m: number, gain: number): void {
    this.synth.tone({ at, freq: this.hz(m) * 0.7, glideTo: this.hz(m), glideTime: 0.04, gain, attack: 0.003, decay: 0.16, send: 0.45, bus: 'music', pan: ((m * 7) % 13) / 10 - 0.6, priority: 0 });
  }
  private foot(at: number, i: number, gain: number): void {
    this.synth.tone({ at, freq: 620 + ((i * 5) % 7) * 70, glideTo: 420, glideTime: 0.03, type: 'triangle', gain, attack: 0.002, decay: 0.05, bus: 'music', pan: ((i * 3) % 9) / 9 - 0.45, priority: 0 });
  }
}
interface Now { s: number; b: number; t: number; d: number; chord: Chord; note: number | undefined; vary: number; pass: number; l: number }

// ---- continuous sounds -----------------------------------------------------

const LOOPS = ['motor', 'creak', 'rain', 'water'] as const;
type LoopName = (typeof LOOPS)[number];

/** The crane's motor, the giant's creaking when it leans, rain on the forest, water. */
class Ambience {
  private loops: Record<LoopName, Loop> | null = null;
  private hook: { x: number; y: number } | null = null;
  private turning = 0;
  constructor(synth: Synth) {
    synth.whenReady(() => {
      this.loops = {
        motor: synth.loop({ source: { baked: 'motor' }, cutoff: 900 }),
        creak: synth.loop({ source: { baked: 'creak' }, cutoff: 1800 }),
        rain: synth.loop({ source: 'white', filter: 'bandpass', cutoff: 2400, q: 0.4 }),
        water: synth.loop({ source: 'brown', filter: 'bandpass', cutoff: 420, q: 0.6 }),
      };
    });
  }
  update(s: GameState | null, paused: boolean): void {
    const gain: Record<LoopName, number> = { motor: 0, creak: 0, rain: 0, water: 0 };
    let lean = 0;
    if (s && !paused) {
      if (s.phase === 'build') {
        const { x, y } = s.crane;
        const moved = this.hook ? Math.hypot(x - this.hook.x, y - this.hook.y) * 60 : 0;
        this.hook = { x, y };
        this.turning += (Math.min(1, moved / 7) - this.turning) * 0.15;
        gain.motor = 0.055 * this.turning;
      }
      const g = s.giant;
      if ((s.phase === 'walk' || s.phase === 'task') && g.sit <= 0) {
        lean = Math.max(-1, Math.min(1, g.lean));
        gain.creak = 0.16 * clamp01((Math.abs(lean) - 0.45) / 0.5);
      }
      if (s.phase === 'task') {
        const task = s.tasks[s.leg];
        const step = JOBS[task]?.[s.job.step]?.id;
        if (step === 'rain') gain.rain = 0.03;
        if (task === 'bridge') gain.water = 0.06 + 0.025 * Math.sin(s.time * 0.9);
        if (task === 'whale' && step !== 'carry') gain.water = 0.05 + 0.03 * Math.sin(s.time * 0.8);
      }
    }
    const l = this.loops;
    if (!l) return;
    l.motor.set({ gain: gain.motor, rate: 0.8 + 0.45 * this.turning }, 0.06);
    l.creak.set({ gain: gain.creak, rate: 0.75 + 0.5 * Math.abs(lean), pan: lean * 0.4 }, 0.08);
    l.rain.set({ gain: gain.rain }, 0.4);
    l.water.set({ gain: gain.water, cutoff: 420 + gain.water * 1500 }, 0.3);
  }
}

// ---- effects ---------------------------------------------------------------

const kidPan = (kid: KidIndex): number => (kid === 0 ? -0.3 : 0.3);

export function createAudioOn(synth: Synth): GameAudio {
  const random = createRng(7);
  /** Pitch factor of up to +-`cents`. */
  const wobble = (cents: number): number => 2 ** (((random() * 2 - 1) * cents) / 1200);

  bakeSounds(synth);
  const music = new Music(synth);
  const ambience = new Ambience(synth);
  const blooms = [0, 0];
  let strolled = 0;
  let strollChord: Chord | null = null;
  let paused = false;
  let complained = false;

  /** A note in a kid's own voice, written in F and moved to the music's key. */
  function kidNote(kid: KidIndex, midi: number, gain: number, o: Partial<ToneOpts> = {}): void {
    synth.tone({
      freq: midiHz(midi + music.key) * wobble(5), partials: VOICE[kid], gain: gain * KID_LEVEL[kid],
      attack: 0.002, decay: 0.55, send: 0.22, pan: kidPan(kid), priority: 2, ...o,
    });
  }
  /** A bell-like note that belongs to nobody. */
  function bell(midi: number, gain: number, o: Partial<ToneOpts> = {}): void {
    synth.tone({ freq: midiHz(midi + music.key), partials: MUSIC_BOX, gain, attack: 0.002, decay: 0.9, send: 0.4, priority: 2, ...o });
  }
  /** Pentatonic notes going up (or down, count < 0), both kids in turns. */
  function shower(from: number, count: number, gap: number, gain: number, delay = 0): void {
    for (let i = 0; i < Math.abs(count); i++) {
      kidNote((i % 2) as KidIndex, scale(from + i * Math.sign(count)), gain, { delay: delay + i * gap, send: 0.45, decay: 0.7 });
    }
  }
  function horns(notes: readonly number[], gain: number, hold: number, delay = 0): void {
    for (const m of notes) {
      synth.tone({ delay, freq: midiHz(m + music.key), type: 'sawtooth', gain, attack: 0.03, hold, decay: 0.35, cutoff: 900, cutoffTo: 500, send: 0.3, priority: 3 });
    }
  }
  /** The big soft drum. `weight` 0..1. */
  function thump(gain: number, weight: number, v: VoiceOpts = {}): void {
    synth.tone({ freq: 200 - 40 * weight, glideTo: 82 - 22 * weight, glideTime: 0.09, type: 'triangle', gain, attack: 0.003, decay: 0.2 + 0.2 * weight, priority: 2, ...v });
    synth.noise({ gain: gain * 0.6, attack: 0.004, decay: 0.12 + 0.12 * weight, cutoff: 1000, cutoffTo: 220, priority: 1, ...v });
  }
  /** A motor that turns quickly from one pitch to another. */
  function servo(from: number, to: number, seconds: number, gain: number, v: VoiceOpts = {}): void {
    synth.tone({
      freq: from, glideTo: to, glideTime: seconds, partials: [{ ratio: 1, gain: 1, type: 'triangle' }, { ratio: 2.01, gain: 0.3, type: 'triangle' }],
      gain, attack: 0.008, hold: seconds * 0.5, decay: seconds * 0.6 + 0.03, cutoff: 2200, ...v,
    });
  }
  function boing(freq: number, gain: number, v: VoiceOpts = {}): void {
    synth.tone({ freq, glideTo: freq * 1.6, glideTime: 0.25, type: 'triangle', vibrato: { rate: 14, depth: 240 }, gain, attack: 0.004, decay: 0.5, priority: 2, ...v });
  }
  function giggle(freq: number, gain: number, delay = 0): void {
    [0, 0.13, 0.26, 0.42].forEach((at, i) => {
      const f = freq * [1, 1.12, 1, 1.26][i];
      synth.tone({ delay: delay + at, freq: f * 1.2, glideTo: f, glideTime: 0.09, type: 'sawtooth', gain, attack: 0.015, decay: i === 3 ? 0.26 : 0.12, filter: 'bandpass', cutoff: 950, q: 1.3, send: 0.2, priority: 2 });
    });
  }
  function water(gain: number, v: VoiceOpts = {}): void {
    synth.noise({ gain, attack: 0.01, decay: 0.34, filter: 'bandpass', cutoff: 1500, cutoffTo: 500, q: 0.7, send: 0.2, ...v });
    for (let i = 0; i < 3; i++) {
      const f = 420 + random() * 380;
      synth.tone({ ...v, delay: (v.delay ?? 0) + 0.05 + i * 0.07, freq: f, glideTo: f * 1.7, glideTime: 0.05, gain: gain * 0.45, decay: 0.08, send: 0.25, priority: 0 });
    }
  }
  /** Oooo-uuuh: long, round and friendly. */
  function whaleCall(gain: number, delay: number, happy: boolean): void {
    const f = midiHz(57 + music.key);
    const v = { type: 'triangle' as const, gain, attack: 0.15, cutoff: 1100, vibrato: { rate: 4.5, depth: 25 }, send: 0.7, priority: 3 };
    synth.tone({ ...v, delay, freq: f, glideTo: f * 1.5, glideTime: 0.6, hold: 0.4, decay: 0.7 });
    synth.tone({ ...v, delay: delay + 0.85, freq: f * (happy ? 1.5 : 1.33), glideTo: f * (happy ? 2 : 1), glideTime: 0.6, hold: 0.4, decay: 0.9 });
  }
  /** In... and out, with a small whistle at the end. */
  function snore(gain: number, delay: number): void {
    synth.noise({ color: 'brown', delay, gain, attack: 0.55, decay: 0.35, filter: 'bandpass', cutoff: 260, cutoffTo: 480, q: 1.5, priority: 2 });
    synth.tone({ delay, freq: 74, glideTo: 92, type: 'sawtooth', vibrato: { rate: 23, depth: 160 }, gain: gain * 0.5, attack: 0.5, decay: 0.35, cutoff: 420, priority: 2 });
    synth.tone({ delay: delay + 1.05, freq: 780, glideTo: 520, gain: gain * 0.16, attack: 0.15, decay: 0.7, send: 0.3, priority: 1 });
  }

  /** What a chunk of the giant is made of. */
  function material(style: Style, gain: number, v: VoiceOpts): void {
    const o = { ...v, gain, priority: 1 };
    const w = wobble(50);
    switch (style) {
      case 'wood':
        synth.tone({ ...o, freq: 430 * w, partials: KALIMBA, glideTo: 360 * w, glideTime: 0.03, attack: 0.001, decay: 0.12, gain: gain * 1.2 });
        break;
      case 'stone':
        synth.tone({ ...o, freq: 250 * w, glideTo: 150 * w, glideTime: 0.04, type: 'triangle', attack: 0.001, decay: 0.14, gain: gain * 1.5 });
        synth.noise({ ...o, attack: 0.001, decay: 0.07, cutoff: 1400, gain: gain * 0.9 });
        break;
      case 'gold': synth.tone({ ...o, freq: 1180 * w, partials: METAL, attack: 0.001, decay: 0.7, gain: gain * 0.5, send: 0.35 }); break;
      case 'ice':
        [0, 0.045, 0.08].forEach((d, i) => synth.tone({ ...o, delay: (v.delay ?? 0) + d, freq: [1900, 2500, 2200][i] * w, attack: 0.001, decay: 0.14, gain: gain * [0.6, 0.35, 0.25][i], send: 0.4 }));
        break;
      case 'candy': synth.tone({ ...o, freq: 330 * w, glideTo: 980 * w, glideTime: 0.06, attack: 0.003, decay: 0.11, gain: gain * 1.1 }); break;
    }
  }

  function stomp(kid: KidIndex, stride: 'long' | 'short', dancing: boolean): void {
    if (!synth.allow(`stomp${kid}`, 0.12)) return;
    if (music.chord !== strollChord) { strollChord = music.chord; strolled = 0; } // a new chord starts from its root
    const midi = music.stroll(strolled++);
    const long = stride === 'long';
    const f = midiHz(midi);
    const v = { pan: kidPan(kid), priority: 2, send: 0.12, partials: VOICE[kid] };
    if (long) thump(0.24, 1, { pan: kidPan(kid) * 0.5 });
    else { // tap-dance: a wooden click and only a little drum
      thump(0.11, 0, { pan: kidPan(kid) * 0.5 });
      synth.tone({ freq: (kid ? 880 : 1050) * wobble(60), partials: KALIMBA, gain: 0.1, attack: 0.001, decay: 0.06, pan: kidPan(kid) });
    }
    const gain = (long ? 0.3 : 0.2) * STOMP_LEVEL[kid];
    if (kid === 0) synth.tone({ ...v, freq: f, gain, attack: 0.002, decay: long ? 0.6 : 0.3 });
    else synth.tone({ ...v, freq: f * 0.88, glideTo: f, glideTime: 0.045, gain, attack: 0.006, decay: long ? 0.5 : 0.25, cutoff: 1500, cutoffTo: 400 });
    if (dancing) synth.tone({ freq: f * 4, partials: VOICE[kid], gain: 0.07, decay: 0.35, send: 0.4, pan: kidPan(kid), delay: 0.03 });
  }

  function fit(piece: Piece): void {
    synth.duck(5, 0.9);
    thump(0.3, 1);
    synth.tone({ freq: 620, partials: METAL, gain: 0.09, attack: 0.001, decay: 0.35, send: 0.3, priority: 2 });
    switch (piece) {
      case 'head': return [72, 77, 81].forEach((m, i) => bell(m, 0.14, { delay: 0.12 + i * 0.09 }));
      case 'heart': // lub-dub, lub-dub, and it glows
        for (const d of [0.25, 0.42, 0.95, 1.12]) synth.tone({ delay: d, freq: 130, glideTo: 75, glideTime: 0.08, type: 'triangle', gain: 0.26, decay: 0.2, priority: 3 });
        return [69, 72, 77].forEach((m) => bell(m, 0.08, { delay: 0.3, attack: 0.1, decay: 1.4 }));
      case 'armL': case 'armR': {
        const pan = piece === 'armL' ? -0.4 : 0.4;
        servo(190, 330, 0.22, 0.08, { delay: 0.15, pan });
        servo(330, 240, 0.18, 0.07, { delay: 0.45, pan });
        return bell(piece === 'armL' ? 77 : 81, 0.13, { delay: 0.7 });
      }
    }
  }

  function phase(p: Phase): void {
    switch (p) {
      case 'build': return [0, 0.16, 0.32].forEach((delay, i) => bell([72, 72, 77][i], 0.13, { delay, partials: METAL, decay: 0.4 }));
      case 'stand': // the lamp behind the eyes: blink, blink, and the motors wake
        synth.duck(4, 1);
        for (const [i, delay] of [0, 0.35].entries()) bell(84 + i * 5, 0.11, { delay });
        return servo(80, 190, 1.5, 0.13, { delay: 0.6, cutoff: 700, priority: 3 });
      case 'walk': // off we go
        horns([65, 69], 0.08, 0.06);
        return horns([69, 72, 77], 0.08, 0.35, 0.18);
      case 'task': // oh?
        bell(72, 0.12);
        return bell(79, 0.13, { delay: 0.16 });
      case 'dance':
        synth.duck(4, 1.2);
        horns([65, 72], 0.07, 0.1);
        horns([67, 74], 0.07, 0.1, 0.2);
        horns([69, 72, 77], 0.07, 0.6, 0.4);
        return shower(4, 9, 0.06, 0.09, 0.45);
      case 'sleep':
        thump(0.16, 1, { delay: 0.2 });
        return shower(10, -9, 0.13, 0.06);
    }
  }

  function taskStep(task: Task, step: number): void {
    const id = JOBS[task][step]?.id;
    switch (id) {
      case 'kneel': return servo(260, 120, 0.7, 0.09);
      case 'rise': return servo(120, 260, 0.7, 0.09);
      case 'wade': return water(0.12);
      case 'cross': return [72, 74, 77].forEach((m, i) => bell(m + 12, 0.07, { delay: i * 0.1 }));
      case 'find': return [81, 77, 74].forEach((m, i) => bell(m, 0.07, { delay: i * 0.22, send: 0.7 }));
      case 'lift': return shower(3, 5, 0.12, 0.08);
      case 'shine': // morning
        synth.duck(5, 1);
        horns([65, 69, 72], 0.07, 0.9);
        return shower(3, 10, 0.07, 0.11);
      case 'hug': return whaleCall(0.13, 0.2, false);
      case 'carry': return giggle(440, 0.06);
      case 'splash': return water(0.1);
      case 'leap': // free! up, and down with a splash
        whaleCall(0.17, 0.1, true);
        thump(0.16, 1, { delay: 1.5 });
        water(0.2, { delay: 1.5 });
        return whaleCall(0.1, 2.6, true);
      case 'rock': return snore(0.13, 0.1);
      case 'tuck': // a yawn
        return synth.tone({ freq: 300, glideTo: 170, glideTime: 0.9, type: 'sawtooth', gain: 0.12, attack: 0.25, hold: 0.2, decay: 0.6, filter: 'bandpass', cutoff: 700, cutoffTo: 380, q: 1.2, send: 0.2, priority: 2 });
      case 'snooze': for (const d of [0.2, 2.2]) snore(0.15, d); return;
      case 'cloud': return synth.noise({ gain: 0.12, attack: 0.3, decay: 0.5, cutoff: 900, cutoffTo: 400, send: 0.2 });
      case 'rain': return [84, 81, 86, 79].forEach((m, i) => bell(m, 0.05, { delay: i * 0.09, decay: 0.25 }));
      case 'bloom': return shower(2, 9, 0.09, 0.1);
      case 'throw': return bell(77, 0.06, { decay: 0.3 });
      case 'kick': { // your turn: a call in that kid's voice
        const kid: KidIndex = JOBS[task][step].legs?.[0] ? 0 : 1;
        kidNote(kid, 72, 0.12);
        return kidNote(kid, 77, 0.14, { delay: 0.12 });
      }
      case 'wave': giggle(300, 0.09); return giggle(230, 0.09, 0.6);
    }
  }

  function taskDone(task: Task): void {
    if (task === 'volcano') { // shhh
      shower(7, -6, 0.16, 0.07);
      return snore(0.08, 1);
    }
    synth.duck(6, 1.3);
    horns([65, 69, 72], 0.07, 0.12);
    horns([67, 72, 76], 0.07, 0.12, 0.2);
    horns([69, 72, 77], 0.07, 0.55, 0.4);
    shower(5, 7, 0.06, 0.1, 0.45);
  }

  function play(e: GameEvent, state: GameState | null): void {
    switch (e.type) {
      case 'phase': return phase(e.phase);

      case 'toss': {
        if (!synth.allow(`toss${e.kid}`, 0.09)) return;
        const pan = kidPan(e.kid);
        synth.noise({ gain: 0.06, attack: 0.03, decay: 0.14, filter: 'bandpass', cutoff: 700, cutoffTo: 1700, q: 1, pan, priority: 0 });
        kidNote(e.kid, scale(e.slot), 0.17);
        material(e.style, 0.05, { pan });
        material(e.style, 0.17, { pan: pan * 0.5, delay: 0.42 }); // it finds its place
        return;
      }
      case 'extra':
        if (!synth.allow(`extra${e.kid}`, 0.18)) return;
        synth.noise({ gain: 0.08, attack: 0.01, decay: 0.15, cutoff: 1500, cutoffTo: 500, pan: kidPan(e.kid), priority: 0 });
        kidNote(e.kid, scale(5 + Math.floor(random() * 5)), 0.12, { decay: 0.3 });
        return material(e.style, 0.06, { pan: kidPan(e.kid), delay: 0.05 });
      case 'halfDone':
        synth.duck(3, 0.8);
        return [5, 7, 8, 10].forEach((n, i) => kidNote(e.kid, scale(n), 0.18, { delay: 0.45 + i * 0.09, decay: i === 3 ? 1 : 0.5 }));
      case 'fit': return fit(e.piece);
      case 'miss':
        if (!synth.allow('miss', 0.3)) return;
        if (state?.phase === 'build') return boing(170 * wobble(80), 0.17);
        synth.noise({ gain: 0.1, attack: 0.03, decay: 0.12, filter: 'bandpass', cutoff: 900, cutoffTo: 1800, q: 1 });
        return synth.tone({ delay: 0.08, freq: 520 * wobble(80), glideTo: 390, glideTime: 0.05, partials: KALIMBA, gain: 0.09, decay: 0.09 });

      case 'lift':
        if (!synth.allow(`lift${e.kid}`, 0.1)) return;
        return servo((e.kid ? 235 : 290) * wobble(40), e.kid ? 400 : 490, 0.08, 0.06, { pan: kidPan(e.kid), priority: 0 });
      case 'tap':
        if (!synth.allow(`tap${e.kid}`, 0.12)) return;
        return synth.tone({ freq: (e.kid ? 640 : 780) * wobble(90), partials: KALIMBA, gain: 0.15, attack: 0.001, decay: 0.07, pan: kidPan(e.kid), priority: 0 });
      case 'stomp': return stomp(e.kid, e.stride, state?.phase === 'dance');
      case 'jump':
        if (!synth.allow('jump', 0.2)) return;
        return synth.tone({ freq: 220, glideTo: 620, glideTime: 0.28, type: 'triangle', gain: 0.15, attack: 0.01, hold: 0.08, decay: 0.3, vibrato: { rate: 11, depth: 50 }, send: 0.2, priority: 2 });
      case 'jumpLand':
        if (!synth.allow('jumpLand', 0.2)) return;
        synth.duck(4, 0.4);
        thump(0.36, 1);
        for (const kid of [0, 1] as const) synth.tone({ freq: midiHz(music.stroll(kid)), partials: VOICE[kid], gain: 0.2, decay: 0.7, pan: kidPan(kid), send: 0.2, priority: 2 });
        return;
      case 'sit': // a cushion, not a crash
        synth.duck(6, 1.4);
        thump(0.34, 1);
        synth.noise({ delay: 0.04, gain: 0.14, attack: 0.04, decay: 0.3, cutoff: 700, cutoffTo: 250 });
        boing(120, 0.12, { delay: 0.1 });
        return giggle(290, 0.14, 0.6);
      case 'getUp':
        servo(130, 300, 0.45, 0.1);
        return bell(77, 0.1, { delay: 0.5 });

      case 'bloom': { // three petals, each flower a step higher than the last
        const n = blooms[e.kid]++ % 5;
        for (const i of [0, 1, 2]) kidNote(e.kid, scale(4 + n + i * 2), 0.11 - i * 0.02, { delay: 0.05 + i * 0.055, decay: 0.7, send: 0.45 });
        return;
      }
      case 'lamp': {
        const pan = Math.max(-0.6, Math.min(0.6, (e.x / HAND.x) * 0.6));
        const gain = e.missed ? 0.05 : 0.14;
        bell(81, gain, { pan, decay: 1.4 });
        bell(88, gain * 0.5, { pan, delay: 0.07, decay: 1.2 });
        return;
      }
      case 'splash':
        if (!synth.allow(`splash${e.kid}`, 0.15)) return;
        return water(0.26, { pan: kidPan(e.kid) });

      case 'count': { // the same climb for both, one note per stomp, home on the last one
        const last = e.n >= e.of;
        kidNote(e.kid, scale(last ? 10 : 3 + ((e.n - 1) % 7)), last ? 0.13 : 0.09, { delay: 0.05, decay: last ? 0.9 : 0.4 });
        return;
      }
      case 'hand':
        switch (e.kind) {
          case 'grab':
            servo(330, 210, 0.1, 0.07);
            synth.tone({ delay: 0.08, freq: 260, glideTo: 170, glideTime: 0.05, type: 'triangle', gain: 0.18, decay: 0.12, priority: 2 });
            return bell(74, 0.12, { delay: 0.12 });
          case 'put':
            thump(0.16, 0.4);
            bell(72, 0.11, { delay: 0.05 });
            return bell(77, 0.13, { delay: 0.16 });
          case 'pat': // there, there
            for (const d of [0, 0.2]) synth.tone({ delay: d, freq: 210, glideTo: 130, glideTime: 0.06, type: 'triangle', gain: 0.2, attack: 0.006, decay: 0.16, priority: 2 });
            return bell(scale(5 + e.index), 0.1, { delay: 0.2 });
          case 'catch': return bell(84, 0.06, { delay: 0.15 }); // 'caught' or 'bonk' says the rest
        }
        return;
      case 'throw': // a slide whistle, up and over
        synth.tone({ freq: 392, glideTo: 880, glideTime: FLIGHT * 0.45, gain: 0.05, attack: 0.1, hold: FLIGHT * 0.3, decay: FLIGHT * 0.35, vibrato: { rate: 6, depth: 25 }, send: 0.3, pan: 0.3 });
        synth.tone({ delay: FLIGHT * 0.48, freq: 880, glideTo: 440, glideTime: FLIGHT * 0.45, gain: 0.05, attack: 0.15, hold: FLIGHT * 0.2, decay: FLIGHT * 0.25, vibrato: { rate: 6, depth: 25 }, send: 0.3 });
        return thump(0.12, 0, { pan: 0.4 });
      case 'caught':
        synth.noise({ gain: 0.2, attack: 0.003, decay: 0.1, cutoff: 1600, cutoffTo: 500, priority: 2 });
        thump(0.2, 0.3);
        return [77, 81, 84].forEach((m, i) => bell(m, 0.12, { delay: 0.06 + i * 0.07 }));
      case 'bonk': // a coconut and a spring
        synth.tone({ freq: 560, glideTo: 350, glideTime: 0.05, partials: KALIMBA, gain: 0.26, attack: 0.001, decay: 0.2, send: 0.15, priority: 3 });
        boing(260, 0.15, { delay: 0.08 });
        return giggle(330, 0.09, 0.55);
      case 'kick': {
        const f = (e.kid ? 200 : 240) * wobble(30);
        thump(0.2, 0.3, { pan: kidPan(e.kid) });
        synth.tone({ freq: f, glideTo: f * 2.6, glideTime: 0.3, type: 'triangle', gain: 0.17, attack: 0.004, decay: 0.4, pan: kidPan(e.kid), send: 0.2, priority: 2 });
        return kidNote(e.kid, 77, 0.12, { delay: 0.1 });
      }
      case 'step': return taskStep(e.task, e.step);
      case 'taskDone': return taskDone(e.task);

      case 'star': {
        if (!synth.allow(`star${e.kid}`, 0.12)) return;
        const m = scale(3 + (Math.max(0, e.n - 1) % 8));
        kidNote(e.kid, m, 0.11, { decay: 1, send: 0.6 });
        return bell(m + 12, 0.04, { delay: 0.08, pan: kidPan(e.kid), send: 0.7 });
      }
      case 'hum': { // mmm-hmm, deep in its chest
        if (!synth.allow('hum', 0.5)) return;
        const v = { type: 'sawtooth' as const, gain: 0.14, attack: 0.08, cutoff: 480, vibrato: { rate: 4, depth: 14 }, send: 0.3, priority: 2 };
        synth.tone({ ...v, freq: midiHz(music.stroll(0)), hold: 0.12, decay: 0.3 });
        synth.tone({ ...v, delay: 0.36, freq: midiHz(music.stroll(1)), hold: 0.25, decay: 0.6 });
        return;
      }
    }
  }

  return {
    unlock: () => synth.unlock(),
    setMuted: (on) => synth.setMuted(on),
    join(seat: Seat) {
      if (seat === 0) { // the crane says hello
        horns([53, 60], 0.09, 0.12);
        return horns([57, 65], 0.09, 0.25, 0.16);
      }
      const kid = (seat - 1) as KidIndex;
      [3, 5, 7].forEach((n, i) => kidNote(kid, scale(n), 0.2, { delay: i * 0.1 }));
    },
    update(state, events, nowPaused) {
      try {
        if (nowPaused !== paused) {
          paused = nowPaused;
          synth.setLevel('music', MUSIC_LEVEL * (paused ? 0.35 : 1), 0.15);
        }
        music.update(state);
        synth.tick();
        ambience.update(state, paused);
        for (const e of events) play(e, state);
      } catch (err) { // sound must never stop the game
        if (!complained) console.warn('audio:', err);
        complained = true;
      }
    },
  };
}

function bakeSounds(synth: Synth): void {
  // The crane's motor: a round buzz with a slow turn in it. Whole cycles in 1 s, so it loops.
  synth.bake('motor', 1, (d, rate) => {
    for (let i = 0; i < d.length; i++) {
      const p = (2 * Math.PI * i) / rate;
      const turn = 1 + 0.35 * Math.sin(p * 13);
      d[i] = turn * (Math.sin(p * 98) + 0.6 * Math.sin(p * 196) + 0.4 * Math.sin(p * 294) + 0.25 * Math.sin(p * 490));
    }
  }, true);
  // A big wooden joint that sticks and slips: soft knocks, now faster, now slower.
  synth.bake('creak', 1.6, (d, rate) => {
    const r = createRng(9);
    for (let at = 0; at < d.length;) {
      const k = 0.5 + 0.5 * Math.sin((2 * Math.PI * at) / (0.8 * rate));
      const g = (0.25 + 0.75 * k) * (0.7 + 0.3 * r());
      const f = 330 + 170 * k;
      const n = Math.min(d.length - at, Math.floor(0.03 * rate));
      for (let i = 0; i < n; i++) {
        const t = i / rate;
        d[at + i] += g * Math.exp(-t / 0.006) * (Math.sin(2 * Math.PI * f * t) + 0.5 * Math.sin(2 * Math.PI * f * 2.3 * t));
      }
      at += Math.floor(rate / (26 + 34 * k + 6 * r()));
    }
  }, true);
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

type Over = Partial<Omit<GameState, 'giant' | 'job' | 'crane'>>
  & { giant?: Partial<GameState['giant']>; job?: Partial<GameState['job']>; crane?: Partial<GameState['crane']> };

export function audioCues(): AudioCue[] {
  const state = ({ giant, job, crane, ...over }: Over = {}): GameState => {
    const leg = { swing: 0, nx: 0, ny: 0, stomps: 0, since: 9, auto: false };
    const builder = { x: 0, crate: 0, placed: [], toss: 0 };
    return {
      seed: 1, time: 0, phase: 'walk', phaseTime: 0, present: [true, true, true], tasks: [...TASKS], leg: 0,
      builders: [builder, builder], crane: { x: 0, y: 21, swing: 0, piece: 0, fitted: 9, bounce: -1, ...crane },
      giant: {
        s: 0, x: 0, yaw: 0, speed: 0, lean: 0, hop: 0, sit: 0, legs: [leg, leg], aim: { x: 0, y: 0 }, grip: 0, groove: 0, ...giant,
      },
      pads: [], lamps: [], puddles: [],
      job: { step: 0, t: 0, legs: [0, 0], hand: 0, target: null, handAt: 9, startS: 0, caught: false, ...job },
      stars: [0, 0], done: false, ...over,
    };
  };
  const cues: AudioCue[] = [];
  /** Effects alone: music would hide them, so these cues mute it (see the tool). */
  const fx = (name: string, seconds: number, at: Record<number, GameEvent[]>, s = state()): void => {
    const todo = Object.entries(at).map(([t, events]) => ({ frame: Math.round(Number(t) * 60), events }));
    cues.push({
      name, group: 'fx', seconds,
      drive: (a, _t, frame) => a.update(s, todo.filter((x) => x.frame === frame).flatMap((x) => x.events), false),
    });
  };
  const every = (to: number, gap: number, e: (i: number) => GameEvent[]): Record<number, GameEvent[]> =>
    Object.fromEntries(Array.from({ length: Math.round(to / gap) }, (_, i) => [i * gap, e(i)]));
  const spot = { x: 0, s: 0 };
  const building = state({ phase: 'build' });

  for (const kid of [0, 1] as const) {
    const who = ['blue', 'orange'][kid];
    const stomp = (stride: 'long' | 'short'): GameEvent => ({ type: 'stomp', kid, stride, ...spot });
    cues.push({ name: `join-${who}`, group: 'fx', seconds: 1.5, drive: (a, _t, f) => { if (f === 0) a.join((kid + 1) as Seat); } });
    fx(`stomp-long-${who}`, 4, every(3.6, 0.6, () => [stomp('long')]));
    fx(`stomp-short-${who}`, 3, every(2.8, 0.36, () => [stomp('short')]));
    fx(`toss-${who}`, 7, every(6.5, 0.5, (slot) => [{ type: 'toss', kid, slot, style: STYLES[slot % 5] }]), building);
    fx(`extra-${who}`, 1.5, every(1, 0.25, (i) => [{ type: 'extra', kid, style: STYLES[i] }]), building);
    fx(`half-done-${who}`, 2.2, { 0: [{ type: 'halfDone', kid }] }, building);
    fx(`lift-${who}`, 0.5, { 0: [{ type: 'lift', kid }] });
    fx(`tap-${who}`, 0.5, { 0: [{ type: 'tap', kid }] });
    fx(`bloom-${who}`, 5.5, every(5, 1, () => [{ type: 'bloom', kid, ...spot }]));
    fx(`splash-${who}`, 1, { 0: [{ type: 'splash', kid, ...spot }] });
    fx(`count-${who}`, 4, every(3.5, 0.5, (i) => [{ type: 'count', kid, n: i + 1, of: 7 }]));
    fx(`kick-${who}`, 1.2, { 0: [{ type: 'kick', kid }] });
    fx(`star-${who}`, 7, every(6, 0.5, (i) => [{ type: 'star', kid, n: i + 1 }]));
    fx(`mash-${who}`, 4, every(3.6, 0.12, (i) => [i % 3 ? { type: 'tap', kid } : { type: 'lift', kid }, ...(i % 3 === 2 ? [stomp('short')] : [])]));
  }
  cues.push({ name: 'join-grownup', group: 'fx', seconds: 1.5, drive: (a, _t, f) => { if (f === 0) a.join(0); } });
  for (const piece of ['head', 'heart', 'armL', 'armR'] as const) fx(`fit-${piece}`, 2.5, { 0: [{ type: 'fit', piece }] }, building);
  fx('miss-crane', 1, { 0: [{ type: 'miss' }] }, building);
  fx('miss-hand', 0.6, { 0: [{ type: 'miss' }] });
  fx('jump', 2, { 0: [{ type: 'jump' }], 0.6: [{ type: 'jumpLand', ...spot }] });
  fx('sit', 4, { 0: [{ type: 'sit', ...spot }], 2.8: [{ type: 'getUp' }] });
  fx('lamp', 3.5, { 0: [{ type: 'lamp', y: 9, ...spot, missed: false }], 1.7: [{ type: 'lamp', y: 9, ...spot, missed: true }] });
  for (const kind of ['grab', 'put', 'pat', 'catch'] as const) fx(`hand-${kind}`, 1.2, { 0: [{ type: 'hand', kind, task: 'volcano', index: 0 }] });
  fx('throw-caught', 4, { 0: [{ type: 'throw' }], [FLIGHT]: [{ type: 'caught' }] });
  fx('bonk', 2, { 0: [{ type: 'bonk' }] });
  fx('hum', 1.8, { 0: [{ type: 'hum' }] });
  (['build', 'stand', 'walk', 'task', 'dance', 'sleep'] as const).forEach((p) => fx(`phase-${p}`, 3, { 0: [{ type: 'phase', phase: p, leg: 0 }] }));
  for (const task of TASKS) {
    fx(`steps-${task}`, JOBS[task].length * 4.5, every(JOBS[task].length * 4.5, 4.5, (step) => [{ type: 'step', task, step }]));
    fx(`done-${task}`, 3, { 0: [{ type: 'taskDone', task }] });
  }
  cues.push({ // back and forth, faster and faster
    name: 'crane-motor', group: 'fx', seconds: 5,
    drive: (a, t) => a.update(state({ phase: 'build', crane: { x: Math.sin(t * t * 0.4) * 6 } }), [], false),
  });
  cues.push({
    name: 'creak', group: 'fx', seconds: 5,
    drive: (a, t) => a.update(state({ giant: { lean: Math.sin(t * 1.3) } }), [], false),
  });

  const song = (name: string, mood: Mood, s: GameState | null, seconds = songSeconds(mood) + 4): void => {
    cues.push({ name: `music-${name}`, group: 'music', seconds, seams: [0.05 + songSeconds(mood)], drive: (a) => a.update(s, [], false) });
  };
  const half = STYLES.concat(STYLES, STYLES).slice(0, SLOTS.length);
  const built = { x: 0, crate: 0, placed: half, toss: 0 };
  song('join', 'join', null);
  song('build-start', 'build', building, 12);
  song('build-full', 'build', state({ phase: 'build', builders: [built, built] }));
  song('stand', 'stand', state({ phase: 'stand' }), 7);
  song('walk-idle', 'walk', state(), 14);
  song('walk-full', 'walk', state({ giant: { groove: 1 } }));
  [1, 2, 3, 4].forEach((leg) => song(`walk-stretch-${leg + 1}`, 'walk', state({ leg, giant: { groove: 0.7 } }), 10));
  for (const task of ['bridge', 'whale', 'volcano', 'forest', 'catch'] as const) {
    song(task, task, state({ phase: 'task', tasks: [task], job: { step: 1, legs: [5, 5] } }));
  }
  song('sun-dark', 'dark', state({ phase: 'task', tasks: ['sun'] }), 14);
  song('sun-opens', 'dark', state({ phase: 'task', tasks: ['sun'], job: { step: 1, legs: [6, 6] } }));
  song('sun-shines', 'shine', state({ phase: 'task', tasks: ['sun'], job: { step: 2 } }));
  song('dance', 'dance', state({ phase: 'dance', phaseTime: 20 }));
  song('sleep', 'sleep', state({ phase: 'sleep' }));

  // Strolling along nicely: one step per beat, a flower now and then, a lamp, a puddle.
  cues.push({
    name: 'mix-stroll', group: 'mix', seconds: 24,
    drive: (a, t, f) => {
      const e: GameEvent[] = [];
      const kid = (Math.floor(f / 32) % 2) as KidIndex;
      if (f % 32 === 0) e.push({ type: 'lift', kid });
      if (f % 32 === 21) e.push({ type: 'stomp', kid, stride: 'long', ...spot });
      if (f % 192 === 21) e.push({ type: 'bloom', kid, ...spot });
      if (f % 400 === 399) e.push({ type: 'lamp', x: 4, y: 9, s: 0, missed: false });
      if (f % 500 === 499) e.push({ type: 'splash', kid, ...spot });
      a.update(state({ time: t, giant: { groove: Math.min(1, t / 12), lean: Math.sin(t * 3.7) * 0.4 } }), e, false);
    },
  });
  // Everything at once, on the square and in the loudest job moments.
  cues.push({
    name: 'mix-busy', group: 'mix', seconds: 16,
    drive: (a, t, f) => {
      const e: GameEvent[] = [];
      for (const kid of [0, 1] as const) {
        const at = f + kid * 9;
        if (at % 22 === 0) e.push({ type: 'lift', kid }, { type: 'count', kid, n: 1 + ((at / 22) % 7), of: 7 });
        if (at % 22 === 21) e.push({ type: 'stomp', kid, stride: at % 44 === 21 ? 'long' : 'short', ...spot });
        if (at % 7 === 0) e.push({ type: 'tap', kid });
        if (at % 70 === 0) e.push({ type: 'bloom', kid, ...spot }, { type: 'splash', kid, ...spot });
      }
      if (f % 240 === 120) e.push({ type: 'jumpLand', ...spot }, { type: 'hand', kind: 'put', task: 'sun', index: 0 }, { type: 'taskDone', task: 'sun' });
      if (f % 300 === 299) e.push({ type: 'sit', ...spot }, { type: 'bonk' });
      a.update(state({ phase: 'dance', phaseTime: 20, time: t, giant: { groove: 1, lean: 0.9 } }), e, false);
    },
  });
  // Both kids throwing blocks as fast as they can.
  cues.push({
    name: 'mix-build', group: 'mix', seconds: 12,
    drive: (a, t, f) => {
      const e: GameEvent[] = [];
      const i = Math.floor(f / 26);
      if (f % 26 === 0) e.push({ type: 'toss', kid: 0, slot: i % 13, style: STYLES[i % 5] });
      if (f % 26 === 13) e.push({ type: 'toss', kid: 1, slot: i % 13, style: STYLES[(i + 2) % 5] });
      if (f === 300) e.push({ type: 'fit', piece: 'heart' });
      a.update(state({ phase: 'build', builders: [built, built], crane: { x: Math.sin(t * 1.5) * 6 } }), e, false);
    },
  });
  return cues;
}
