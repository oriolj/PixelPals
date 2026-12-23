/**
 * All the sound of Build a Beast, on top of shared/web/audio/synth.ts.
 *   audio/music.ts   the tunes, all in F major
 *   audio/voices.ts  the twelve voices of the figures
 *   audio/cues.ts    what `make audio` renders and measures
 *
 * The children's notes climb F G A C D, bent by at most a semitone to suit the chord that is
 * sounding, so any mashing is a tune. Blue is glass, orange is wood: same loudness, different material.
 *
 * Levels: music and loops at the bottom, mashing just above, clicks on top; big moments duck the music.
 */
import { createRng } from '@shared/rng.ts';
import { addRing, midiHz, Synth, type Loop, type Partial_, type ToneOpts, type VoiceOpts } from '@shared/audio/synth.ts';
import {
  FLOOR, ROAD_HALF, WAKE,
  type CreateAudio, type DecoKind, type Figure, type GameAudio, type GameEvent, type GameState, type KidIndex, type ModelId, type Phase, type Seat, type TrickKind,
} from './contract.ts';
import { buildLayers, MARIMBA, Music, type Chord } from './audio/music.ts';
import { Voices } from './audio/voices.ts';

export { audioCues, type AudioCue } from './audio/cues.ts';

export const createAudio: CreateAudio = () => createAudioOn(new Synth(undefined, { musicLevel: MUSIC_LEVEL }));

export const MUSIC_LEVEL = 0.7;

const GLASS: readonly Partial_[] = [
  { ratio: 1, gain: 1 }, { ratio: 3, gain: 0.2, decay: 0.4 }, { ratio: 6.3, gain: 0.07, decay: 0.12 },
];
const WOOD: readonly Partial_[] = [
  { ratio: 1, gain: 1, type: 'triangle' }, { ratio: 2, gain: 0.3, decay: 0.5 }, { ratio: 5.4, gain: 0.16, decay: 0.1 },
];
/** Two oscillators only: many of these wait in line at once. */
const SHIMMER: readonly Partial_[] = [{ ratio: 1, gain: 1 }, { ratio: 3, gain: 0.15, decay: 0.4 }];
/** Makes the two children equally loud (measured with make audio). */
const KID_LEVEL = [0.9, 1.1] as const;
/** Where each child's climb starts: blue on C5, orange on G4. */
const KID_BASE = [3, 1] as const;
const TOP = 11; // steps up before a climb plays around the top

/** Step `i` of the scale from F4, bent to the chord. It always rises with i, whatever the chord does. */
function scaleNote(i: number, chord: Chord): number {
  const step = Math.max(0, Math.floor(i) || 0);
  const degree = [chord.e ? 64 : 65, 67, chord.bFlat ? 70 : 69, 72, 74][step % 5];
  return degree + 12 * Math.floor(step / 5);
}
/** The pitch (MIDI) of a child's note `n`, rising from 0. */
export function clickNote(kid: KidIndex, n: number, chord: Chord): number {
  const up = Math.max(0, Math.floor(n) || 0);
  return scaleNote(KID_BASE[kid] + (up <= TOP ? up : TOP - 2 + (up % 3)), chord);
}

/** How a figure sounds on the road. */
const STRIDE: Record<ModelId, { kind: 'steps' | 'flap' | 'engine' | 'glide'; size: number }> = {
  cat: { kind: 'steps', size: 0 }, snail: { kind: 'glide', size: 0 }, duck: { kind: 'steps', size: 0 }, penguin: { kind: 'steps', size: 0 },
  whale: { kind: 'glide', size: 1 }, rocket: { kind: 'engine', size: 0.3 }, digger: { kind: 'engine', size: 1 }, elephant: { kind: 'steps', size: 1.4 },
  dragon: { kind: 'flap', size: 1 }, dinosaur: { kind: 'steps', size: 1.6 }, octopus: { kind: 'glide', size: 0.6 }, giraffe: { kind: 'steps', size: 1 },
};

const finite = (v: number, or = 0): number => (Number.isFinite(v) ? v : or);
/** Position in the workshop or on the road to stereo; never fully to one side. */
const place = (x: number, half: number = FLOOR.maxX): number => Math.max(-0.6, Math.min(0.6, (finite(x) / half) * 0.6));
const onRoad = (x: number): number => place(x, ROAD_HALF);
const fill = (f: Figure | undefined): number => (f?.cells.length ? f.cells.reduce((n: number, c) => n + (c === 2 ? 1 : 0), 0) / f.cells.length : 0);

/** Everything that sounds for as long as it lasts, quietly: turntable, crane motor, the beast on the road. */
class Machines {
  private ratchet: Loop | null = null;
  private motor: Loop | null = null;
  private engine: Loop | null = null;
  private air: Loop | null = null;
  private foot = 0;
  constructor(private readonly synth: Synth) {
    synth.whenReady(() => {
      this.ratchet = synth.loop({ source: { baked: 'ratchet' }, filter: 'bandpass', cutoff: 1700, q: 0.5 });
      this.motor = synth.loop({ source: { baked: 'motor' }, cutoff: 1100 });
      this.engine = synth.loop({ source: { baked: 'motor' }, cutoff: 500 });
      this.air = synth.loop({ source: 'white', filter: 'bandpass', cutoff: 600, q: 0.7 });
    });
  }
  update(s: GameState | null, paused: boolean): void {
    const at = paused ? null : s;
    const working = at && (at.phase === 'build' || at.phase === 'decorate') ? at : null;
    const spin = Math.abs(finite(working?.spin ?? 0));
    this.ratchet?.set({ gain: spin > 0.03 ? 0.16 * Math.min(1, 0.3 + spin) : 0, rate: Math.max(0.35, Math.min(2, 0.3 + spin * 0.8)) }, 0.04);

    const crane = working?.crane.phase;
    const moving = crane === 'bring' || crane === 'bounce';
    this.motor?.set({ gain: moving ? 0.11 : 0, rate: crane === 'bounce' ? 1.5 : 1.15, pan: -0.25 }, 0.12);

    const ride = at?.phase === 'ride' ? at.ride : null;
    const how = ride && at ? STRIDE[at.figures[at.index]?.model] : undefined;
    let engine = 0, air = 0;
    if (ride && how) {
      const speed = Math.max(0, Math.min(1.4, finite(ride.speed) / 12));
      const flying = finite(ride.h) > 0.2;
      const pan = onRoad(ride.x) * 0.5;
      const beat = Math.sin(finite(ride.s) * 0.9);
      if (how.kind === 'engine') engine = 0.1 * speed;
      if (how.kind === 'flap') air = 0.3 * speed * Math.max(0, beat) ** 2;
      if (how.kind === 'glide') air = 0.11 * speed * (0.6 + 0.4 * beat);
      if (how.kind === 'steps') this.step(ride.s, flying, how.size, pan);
      this.engine?.set({ rate: (1.25 - 0.45 * how.size) * (0.7 + 0.4 * speed) * (flying ? 1.25 : 1), pan }, 0.1);
      this.air?.set({ cutoff: how.kind === 'flap' ? 380 + 250 * Math.max(0, beat) : 850 - 250 * how.size, pan });
    }
    this.engine?.set({ gain: engine }, 0.1);
    this.air?.set({ gain: air }, 0.04);
  }
  private step(s: number, flying: boolean, size: number, pan: number): void {
    const n = Math.floor(finite(s) / (2.2 + size * 1.6));
    if (n === this.foot) return;
    this.foot = n;
    if (flying || !this.synth.allow('foot', 0.12)) return;
    const f = (260 - 90 * size) * (n % 2 ? 1.12 : 1);
    this.synth.tone({ freq: f, glideTo: f * 0.55, glideTime: 0.07, type: 'triangle', gain: 0.07 + 0.03 * size, attack: 0.004, decay: 0.13 + 0.05 * size, pan, priority: 0 });
    this.synth.noise({ gain: 0.03, attack: 0.003, decay: 0.05, cutoff: 1500, pan, priority: 0 });
  }
}

export function createAudioOn(synth: Synth): GameAudio {
  const random = createRng(7);
  /** Pitch factor of up to +-`cents`. */
  const wobble = (cents: number): number => 2 ** (((random() * 2 - 1) * cents) / 1200);

  bakeSounds(synth);
  const music = new Music(synth);
  const machines = new Machines(synth);
  const voices = new Voices(synth);
  /** A little tune per child that keeps climbing while things keep coming. */
  const climbs = new Map<string, { n: number; at: number }>();
  const presses = new Map<string, number>();
  const decos = [0, 0, 0];
  let paused = false;
  let complained = false;

  /** A note in a child's own material. */
  function kidNote(kid: KidIndex, midi: number, gain: number, o: Partial<ToneOpts> = {}): void {
    synth.tone({
      freq: midiHz(midi) * wobble(5), partials: kid === 0 ? GLASS : WOOD, gain: gain * KID_LEVEL[kid],
      attack: 0.002, decay: 0.5, send: 0.2, priority: 2, ...o,
    });
  }
  function climb(key: string): number {
    const c = climbs.get(key) ?? { n: 0, at: -99 };
    c.n = synth.now - c.at > 2.5 ? 0 : c.n + 1;
    c.at = synth.now;
    climbs.set(key, c);
    return c.n;
  }
  /** Loudness of a press: 1 after a rest, down to 0.4 when mashed. Every press is heard, none hurts. */
  function press(key: string): number {
    const since = synth.now - (presses.get(key) ?? -9);
    presses.set(key, synth.now);
    return Math.max(0.4, Math.min(1, since / 0.5));
  }
  const side = (kid: KidIndex): number => (kid === 0 ? -0.25 : 0.25);

  /** A run up the scale, alternating both materials. */
  function shower(from: number, count: number, gap: number, gain: number, delay = 0): void {
    for (let i = 0; i < count; i++) {
      kidNote((i % 2) as KidIndex, scaleNote(from + i, music.chord), gain, { delay: delay + i * gap, pan: i % 2 ? 0.4 : -0.4, send: 0.4, decay: 0.6 });
    }
  }
  /** A warm brass-like chord. */
  function horns(notes: readonly number[], gain: number, hold: number, delay = 0): void {
    for (const m of notes) {
      synth.tone({ delay, freq: midiHz(m), type: 'sawtooth', gain, attack: 0.025, hold, decay: 0.35, cutoff: 1500, cutoffTo: 600, send: 0.3, priority: 3 });
    }
  }
  function thump(gain: number, pan = 0, priority = 2): void {
    synth.tone({ freq: 210, glideTo: 85, glideTime: 0.1, type: 'triangle', gain, decay: 0.28, pan, priority });
    synth.noise({ gain: gain * 0.6, attack: 0.003, decay: 0.12, cutoff: 1400, cutoffTo: 300, pan, priority });
  }
  function pop(gain: number, pan: number, delay = 0): void {
    synth.tone({ delay, freq: 320 * wobble(70), glideTo: 980, glideTime: 0.045, gain, attack: 0.003, decay: 0.07, pan, priority: 2 });
  }
  function sparkle(count: number, gain: number, v: VoiceOpts = {}): void {
    for (let i = 0; i < count; i++) {
      synth.tone({ send: 0.45, decay: 0.3, priority: 0, ...v, delay: (v.delay ?? 0) + i * 0.055, freq: midiHz(scaleNote(12 + Math.floor(random() * 5), music.chord)), gain });
    }
  }
  function splash(gain: number, v: VoiceOpts = {}): void {
    synth.noise({ attack: 0.01, decay: 0.2, filter: 'bandpass', cutoff: 1300, cutoffTo: 2800, q: 0.8, priority: 0, ...v, gain });
    for (const d of [0.03, 0.09]) {
      const f = 650 * wobble(300);
      synth.tone({ decay: 0.08, priority: 0, ...v, delay: (v.delay ?? 0) + d, freq: f, glideTo: f * 1.8, gain: gain * 0.6 });
    }
  }

  function click(e: Extract<GameEvent, { type: 'click' }>): void {
    const pan = place(e.x) * 0.7;
    const tiny = e.finish === 'sparkle' ? 0.6 : 1;
    const m = clickNote(e.kid, e.note, music.chord);
    synth.noise({ gain: 0.12 * tiny, attack: 0.001, decay: 0.03, filter: 'bandpass', cutoff: e.kid === 0 ? 2600 : 1700, q: 2.2, pan, priority: 1 });
    kidNote(e.kid, m, 0.19 * tiny, { pan, decay: 0.38 });
    if (e.finish === 'sparkle') sparkle(2, 0.022, { pan, delay: 0.04 });
    else if (e.finish !== 'match') splash(0.055, { pan, delay: 0.03 });
    if (e.last) {
      [2, 4].forEach((up, i) => kidNote(e.kid, clickNote(e.kid, Math.min(TOP - 4, finite(e.note)) + up, music.chord), 0.14, { pan, delay: 0.09 * (i + 1), decay: 0.6, send: 0.35 }));
    }
  }

  function trick(seat: Seat, kind: TrickKind, model: ModelId): void {
    const pan = [0, -0.3, 0.3][seat];
    const loud = press(`trick${seat}`);
    // The figure's own voice, a different size for each rider; a quick press gets a cheep instead.
    if (synth.allow(`voice${seat}`, 0.4)) voices.say(model, { short: true, rate: [0.8, 1.19, 1][seat], gain: 0.6 * Math.max(0.6, loud), pan });
    else synth.tone({ freq: [330, 660, 495][seat], glideTo: [440, 880, 660][seat], glideTime: 0.06, type: 'triangle', gain: 0.15 * loud, decay: 0.12, pan, priority: 2 });
    if (synth.allow(`kind${seat}`, 0.18)) trickSound(kind, 0.07 * loud, { pan, delay: 0.04 });
  }
  function trickSound(kind: TrickKind, gain: number, v: VoiceOpts): void {
    const w = wobble(80);
    const base = { ...v, priority: 1 };
    switch (kind) {
      case 'confetti': pop(gain * 1.6, v.pan ?? 0, v.delay); synth.noise({ ...base, gain, attack: 0.02, decay: 0.3, filter: 'highpass', cutoff: 3800 }); break;
      case 'fire': synth.noise({ ...base, gain: gain * 2.2, attack: 0.06, decay: 0.4, filter: 'bandpass', cutoff: 380 * w, cutoffTo: 1300, q: 0.8 }); break;
      case 'water': splash(gain * 1.5, base); break;
      case 'bubbles': for (let i = 0; i < 4; i++) { const f = (420 + 130 * i) * wobble(150); synth.tone({ ...base, delay: (v.delay ?? 0) + i * 0.06, freq: f, glideTo: f * 1.8, gain: gain * 1.4, decay: 0.09 }); } break;
      case 'stars': sparkle(5, gain * 0.7, base); break;
      case 'snow': synth.noise({ ...base, gain: gain * 1.8, attack: 0.03, decay: 0.22, cutoff: 1500, cutoffTo: 500 }); sparkle(2, gain * 0.4, base); break;
      case 'mud': synth.tone({ ...base, freq: 330 * w, glideTo: 120, glideTime: 0.12, type: 'triangle', gain: gain * 2.2, decay: 0.2 }); synth.noise({ ...base, gain: gain * 1.8, attack: 0.004, decay: 0.12, cutoff: 900, cutoffTo: 300 }); break;
      case 'hearts': [6, 8].forEach((i, k) => synth.tone({ ...base, delay: (v.delay ?? 0) + k * 0.12, freq: midiHz(scaleNote(i, music.chord)), partials: MARIMBA, gain: gain * 1.8, decay: 0.4, send: 0.3 })); break;
    }
  }

  /** What the ornament itself says, quietly behind the note. */
  function decoSound(kind: DecoKind, v: VoiceOpts): void {
    const w = wobble(60);
    const base = { ...v, priority: 0 };
    switch (kind) {
      case 'hat': synth.tone({ ...base, freq: 240 * w, glideTo: 170, type: 'triangle', gain: 0.09, decay: 0.12 }); break;
      case 'eyes': for (const d of [0, 0.09]) synth.tone({ ...base, delay: (v.delay ?? 0) + d, freq: 700 * w, glideTo: 1200 * w, gain: 0.05, decay: 0.07 }); break;
      case 'bow': synth.noise({ ...base, gain: 0.06, attack: 0.04, decay: 0.12, filter: 'bandpass', cutoff: 1500, cutoffTo: 3000 }); break;
      case 'flower': synth.tone({ ...base, freq: 600 * w, glideTo: 1100 * w, gain: 0.05, attack: 0.03, decay: 0.2 }); break;
      case 'paint': splash(0.08, v); break;
      case 'star': case 'crown': sparkle(3, 0.03, base); break;
      case 'heart': trickSound('hearts', 0.03, base); break;
      case 'glasses': synth.tone({ ...base, freq: 2600 * w, gain: 0.03, decay: 0.3 }); break;
      case 'banana': synth.tone({ ...base, freq: 900 * w, glideTo: 340 * w, gain: 0.05, decay: 0.28 }); break;
    }
  }

  function phase(p: Phase): void {
    switch (p) {
      case 'build': [65, 69, 72].forEach((m, i) => synth.tone({ freq: midiHz(m), partials: MARIMBA, gain: 0.22, delay: i * 0.12, decay: 0.5, send: 0.2, priority: 2 })); return;
      case 'decorate': shower(4, 7, 0.08, 0.1, 0.1); return;
      case 'wake': { // a shimmer that climbs until the figure is alive
        const n = 12;
        for (let i = 0; i < n; i++) {
          const k = i / n;
          kidNote((i % 2) as KidIndex, scaleNote(i, music.chord), 0.045 + 0.07 * k, { partials: SHIMMER, delay: WAKE.aliveAt * k ** 0.8, decay: 0.45, send: 0.45, pan: i % 2 ? 0.4 : -0.4, priority: 1 });
        }
        synth.noise({ gain: 0.09, attack: WAKE.aliveAt - 0.1, decay: 0.25, filter: 'bandpass', cutoff: 400, cutoffTo: 4200, q: 1.3, send: 0.2 });
        return;
      }
      case 'ride': [[65, 69], [65, 69], [69, 72], [72, 77]].forEach((c, i) => horns(c, 0.075, i === 3 ? 0.35 : 0.04, [0, 0.11, 0.22, 0.45][i])); return;
      case 'parade':
        synth.duck(4, 1.2);
        horns([65, 72], 0.07, 0.1);
        horns([69, 74], 0.07, 0.1, 0.2);
        horns([69, 72, 77], 0.075, 0.6, 0.4);
        return;
    }
  }

  function play(e: GameEvent): void {
    switch (e.type) {
      case 'phase': return phase(e.phase);
      case 'cubeLand':
        if (synth.allow(`cube${e.kid}`, 0.07)) thump(0.2, place(e.x), 1);
        return;
      case 'grab': {
        const f = (e.kid === 0 ? 349 : 262) * wobble(40);
        synth.tone({ freq: f, glideTo: f * 2, glideTime: 0.1, type: 'triangle', gain: 0.2 * press(`grab${e.kid}`), attack: 0.006, decay: 0.16, pan: side(e.kid), priority: 2 });
        return;
      }
      case 'call': { // yoo-hoo!
        const g = press(`call${e.kid}`);
        const f = (e.kid === 0 ? 880 : 659) * wobble(20);
        const v = { partials: e.kid === 0 ? undefined : WOOD, attack: 0.012, pan: side(e.kid), send: 0.2, priority: 2 };
        synth.tone({ ...v, freq: f, glideTo: f * 1.19, glideTime: 0.07, gain: 0.13 * g, decay: 0.12 });
        synth.tone({ ...v, delay: 0.11, freq: f * 0.8, gain: 0.13 * g, decay: 0.2 });
        return;
      }
      case 'hop': {
        const f = (e.kid === 0 ? 392 : 294) * wobble(60);
        synth.tone({ freq: f, glideTo: f * 1.8, glideTime: 0.12, type: 'triangle', gain: 0.14 * press(`hop${e.kid}`), attack: 0.008, decay: 0.18, pan: side(e.kid), priority: 1 });
        return;
      }
      case 'burst': {
        const own = e.own ? 1 : 0.6;
        const pan = place(e.x) * 0.7;
        pop(0.2 * own, pan);
        synth.noise({ gain: 0.1 * own, attack: 0.02, decay: 0.3, filter: 'bandpass', cutoff: 900, cutoffTo: 3400, q: 1, pan, send: 0.15, priority: 1 });
        if (e.front && e.own) { // well placed: a bright chord
          [5, 7, 10].forEach((i) => kidNote(e.kid, scaleNote(i, music.chord), 0.07, { pan, delay: 0.05, decay: 0.7, send: 0.35 }));
        }
        return;
      }
      case 'click': return click(e);
      case 'craneBring': // two friendly toots: something big is coming
        horns([65, 69], 0.055, 0.05);
        horns([65, 69], 0.055, 0.12, 0.18);
        return;
      case 'craneDrop':
        synth.tone({ freq: 1500, glideTo: 480, glideTime: 0.5, gain: 0.1, attack: 0.02, hold: 0.25, decay: 0.25, vibrato: { rate: 7, depth: 25 }, send: 0.2, priority: 3 });
        return;
      case 'craneBounce': // boi-oi-oing
        synth.tone({ freq: 175, glideTo: 370, glideTime: 0.5, type: 'triangle', vibrato: { rate: 14, depth: 280 }, gain: 0.26, attack: 0.004, hold: 0.1, decay: 0.6, send: 0.15, priority: 3 });
        return;
      case 'craneLand': {
        synth.duck(e.perfect ? 7 : 4, e.perfect ? 1.4 : 0.8);
        thump(e.perfect ? 0.34 : 0.3, 0, 3);
        synth.tone({ freq: 620, partials: WOOD, gain: 0.14, attack: 0.001, decay: 0.1, priority: 3 }); // clunk
        horns(music.chord.tones, e.perfect ? 0.08 : 0.05, e.perfect ? 0.5 : 0.2, 0.05);
        if (e.perfect) { shower(5, 9, 0.045, 0.11, 0.08); sparkle(8, 0.03, { delay: 0.4 }); }
        return;
      }
      case 'horn': { // toot-toot, a toy lorry
        const g = press('horn');
        for (const m of [65, 69]) synth.tone({ freq: midiHz(m), type: 'square', gain: 0.075 * g, attack: 0.01, hold: 0.12, decay: 0.12, cutoff: 1500, pan: -0.25, send: 0.15, priority: 2 });
        return;
      }
      case 'complete':
        synth.duck(8, 1.6);
        horns([65, 69, 72], 0.06, 0.07);
        horns([65, 69, 72], 0.06, 0.07, 0.16);
        horns([65, 69, 72], 0.06, 0.07, 0.32);
        horns([65, 72, 77, 81], 0.07, 0.6, 0.48);
        shower(5, 5, 0.08, 0.1, 0.5);
        return;
      case 'deco': {
        const pan = place(e.x);
        pop(0.15, pan);
        const n = [0, 2, 1, 3, 2, 4, 3, 5][decos[e.seat]++ % 8];
        if (e.seat === 0) synth.tone({ freq: midiHz(scaleNote(n, music.chord)), partials: MARIMBA, gain: 0.17, delay: 0.05, decay: 0.55, send: 0.2, pan, priority: 2 });
        else kidNote((e.seat - 1) as KidIndex, clickNote((e.seat - 1) as KidIndex, n, music.chord), 0.18, { delay: 0.05, pan });
        return decoSound(e.kind, { delay: 0.1, pan });
      }
      case 'alive':
        synth.duck(10, 2.4);
        return voices.say(e.model);
      case 'cheer': { // yay!
        const g = press(`cheer${e.seat}`);
        const f = [262, 523, 392][e.seat] * wobble(50);
        synth.tone({ freq: f, glideTo: f * 1.5, glideTime: 0.14, type: 'sawtooth', gain: 0.28 * g, attack: 0.02, hold: 0.08, decay: 0.22, filter: 'bandpass', cutoff: 900, cutoffTo: 1700, q: 1.4, vibrato: { rate: 8, depth: 30 }, pan: [0, -0.3, 0.3][e.seat], send: 0.2, priority: 2 });
        return;
      }
      case 'trick': return trick(e.seat, e.kind, e.model);
      case 'duet':
        if (!synth.allow('duet', 0.8)) return;
        synth.duck(7, 1.5);
        thump(0.28, 0, 3);
        horns([...music.chord.tones, music.chord.tones[0] + 12], 0.065, 0.55);
        shower(4, 11, 0.05, 0.1, 0.05);
        return;
      case 'target': {
        const pan = onRoad(e.x);
        const m = clickNote(e.kid, 2 + climb(`target${e.kid}`), music.chord);
        pop(0.14, pan);
        kidNote(e.kid, m, 0.22, { pan });
        kidNote(e.kid, m + 12, 0.06, { pan, delay: 0.06, decay: 0.4 });
        return;
      }
      case 'star': {
        const m = scaleNote(8 + Math.min(7, climb('star')), music.chord);
        const v = { partials: MARIMBA, pan: onRoad(e.x), send: 0.35, priority: 2 };
        synth.tone({ ...v, freq: midiHz(m), gain: 0.15, decay: 0.35 });
        synth.tone({ ...v, freq: midiHz(m + 12), gain: 0.07, delay: 0.06, decay: 0.5 });
        return;
      }
      case 'puddle':
        if (synth.allow('puddle', 0.2)) splash(0.32, { pan: onRoad(e.x), priority: 2 });
        return;
      case 'jump':
        synth.tone({ freq: 220 * wobble(30), glideTo: 620, glideTime: 0.25, type: 'triangle', gain: 0.17 * press('jump'), attack: 0.01, hold: 0.05, decay: 0.28, send: 0.15, priority: 2 });
        return;
      case 'land':
        if (synth.allow('land', 0.15)) thump(0.2);
        return;
    }
  }

  function complain(err: unknown): void {
    if (!complained) console.warn('audio:', err);
    complained = true;
  }
  /** Sound must never stop the game, and one bad event must not silence the others. */
  function safely(f: () => void): void {
    try { f(); } catch (err) { complain(err); }
  }

  return {
    unlock: () => synth.unlock(),
    setMuted: (on) => synth.setMuted(on),
    join(seat: Seat) {
      safely(() => {
        if (seat === 0) { horns([53, 60], 0.1, 0.12); horns([57, 65], 0.1, 0.25, 0.16); return; }
        const kid = (seat - 1) as KidIndex;
        [2, 4, 5].forEach((n, i) => kidNote(kid, clickNote(kid, n, music.chord), 0.2, { delay: i * 0.1, pan: side(kid) }));
      });
    },
    update(state, events, nowPaused) {
      safely(() => {
        if (nowPaused !== paused) {
          paused = nowPaused;
          synth.setLevel('music', MUSIC_LEVEL * (paused ? 0.35 : 1), 0.15);
        }
        const index = finite(state?.index ?? 0);
        music.set(state?.phase ?? 'join', index, buildLayers(index, fill(state?.figures[index])));
        for (const f of state?.figures ?? []) voices.prepare(f.model);
        machines.update(state, paused);
      });
      for (const e of events) safely(() => play(e));
      safely(() => synth.tick());
    },
  };
}

function bakeSounds(synth: Synth): void {
  // The turntable: a wooden pawl over teeth, eight of them, no two quite alike.
  synth.bake('ratchet', 0.8, (d, rate) => {
    for (let k = 0; k * 0.1 * rate < d.length; k++) {
      const at = Math.floor(k * 0.1 * rate);
      const tooth = [1, 0.8, 0.92, 0.75, 1, 0.85, 0.95, 0.7][k % 8];
      addRing(d, at, (2 * Math.PI * 1500 * (0.94 + 0.12 * tooth)) / rate, 0.003 * rate, tooth);
      addRing(d, at, (2 * Math.PI * 640) / rate, 0.006 * rate, 0.6 * tooth);
    }
  }, true);
  // A small electric motor: harmonics of 90 Hz that purr. Whole cycles in one second, so it loops.
  synth.bake('motor', 1, (d, rate) => {
    for (let h = 1; h <= 9; h++) {
      const w = (2 * Math.PI * 90 * h) / rate;
      const g = (h % 2 ? 1 : 0.6) / h ** 0.8;
      for (let i = 0; i < d.length; i++) d[i] += g * Math.sin(w * i + h * h) * (0.75 + 0.25 * Math.sin((2 * Math.PI * 12 * i) / rate));
    }
  }, true);
}
