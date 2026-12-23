/**
 * All the sound of Mecha Rex, on top of shared/web/audio/synth.ts.
 *
 * A toy robot dinosaur in a toy block city: things go BONK, clatter and tinkle,
 * never roar or scream. Low ends are short thumps that glide down, each smash
 * gets bright wooden blocks on top, and every kind of destruction is rate
 * limited so a whole street coming down stays a sound and not a wall of mush.
 */
import { createRng } from '@shared/rng.ts';
import { addRing, midiHz, Synth, type Loop, type ToneOpts } from '@shared/audio/synth.ts';
import type { GameAudio, GameEvent, GameState, Seat, Setting } from './contract.ts';

export const MUSIC_LEVEL = 0.55;

export const createAudio = (): GameAudio => createAudioOn(new Synth(undefined, { musicLevel: MUSIC_LEVEL }));

const num = (v: number, fallback = 0): number => (Number.isFinite(v) ? v : fallback);
/** 0..1 from an event's size, whether it counts voxels or a radius. */
const bigness = (size: number): number => Math.max(0, Math.min(1, Math.log2(1 + Math.max(0, num(size, 4))) / 6));

// ---- music -----------------------------------------------------------------

type Mood = 'join' | 'play' | 'party';

interface Flavour {
  root: number; bpm: number; swing: number;
  lead: OscillatorType; bass: OscillatorType; cutoff: number; arp: boolean;
  /** Semitones above the root and whether the chord is minor, one per bar. */
  chords: readonly (readonly [number, boolean])[];
}
const POP = [[0, false], [7, false], [9, true], [5, false]] as const;
const FLAVOURS: Record<Setting, Flavour> = {
  sunset: { root: 53, bpm: 112, swing: 0.16, lead: 'triangle', bass: 'triangle', cutoff: 2400, arp: false, chords: [[0, false], [9, true], [5, false], [7, false]] },
  midnight: { root: 57, bpm: 116, swing: 0, lead: 'sawtooth', bass: 'sawtooth', cutoff: 1800, arp: true, chords: [[0, true], [8, false], [3, false], [10, false]] },
  morning: { root: 55, bpm: 108, swing: 0.08, lead: 'sine', bass: 'triangle', cutoff: 3600, arp: true, chords: POP },
  day: { root: 48, bpm: 124, swing: 0.18, lead: 'square', bass: 'triangle', cutoff: 2000, arp: false, chords: POP },
};
/** The hook, two bars of eighth notes: chord degree (0 root, 1 third, 2 fifth, 3 octave), -1 rest. */
const HOOK = [0, -1, 2, 2, 3, -1, 2, 1, 0, 1, 2, -1, 3, 3, 2, -1];
const PARTY_BPM = 132;
const JOIN_BPM = 92;

class Music {
  private wanted: Mood = 'join';
  private mood: Mood = 'join';
  private setting: Setting = 'day';
  private readonly seq;
  constructor(private readonly synth: Synth) {
    this.seq = synth.sequencer({ bpm: JOIN_BPM, onStep: (n, t, d) => this.step(n, t, d) });
    synth.whenReady(() => this.seq.start());
  }
  set(mood: Mood, setting: Setting): void {
    this.wanted = mood;
    this.setting = FLAVOURS[setting] ? setting : 'day';
  }

  private step(n: number, t: number, d: number): void {
    // A new mood comes in on the next beat, from the top.
    if (this.wanted !== this.mood && n % 4 === 0) {
      this.mood = this.wanted;
      this.seq.rewind();
      n = 0;
    }
    const f = FLAVOURS[this.setting];
    this.seq.bpm = this.mood === 'play' ? f.bpm : this.mood === 'party' ? PARTY_BPM : JOIN_BPM;
    this.seq.swing = this.mood === 'play' ? f.swing : 0.1;
    const s = n % 16;
    const bar = Math.floor(n / 16);
    const [up, minor] = (this.mood === 'play' ? f.chords : POP)[bar % 4];
    const root = f.root + up;
    const degree = (i: number): number => root + [0, minor ? 3 : 4, 7, 12][i];
    const note = (midi: number, gain: number, o: Partial<ToneOpts> = {}): void =>
      this.synth.tone({ at: t, freq: midiHz(midi), gain, decay: d * 2, bus: 'music', priority: 0, ...o });
    const hook = s % 2 === 0 ? HOOK[(bar % 2) * 8 + s / 2] : -1;

    if (this.mood === 'join') {
      if (s % 8 === 0) note(root - 12, 0.09, { type: 'triangle', decay: d * 7 });
      if (s % 4 === 0) note(degree([0, 1, 2, 1][s / 4]) + 12, 0.06, { decay: d * 5, send: 0.3 });
      return;
    }
    const party = this.mood === 'party';
    if (s % (party ? 4 : 8) === 0) this.synth.tone({ at: t, freq: 140, glideTo: 55, glideTime: 0.1, gain: 0.22, decay: 0.2, bus: 'music' });
    if (s % 8 === 4) this.synth.noise({ at: t, gain: 0.09, decay: 0.12, filter: 'bandpass', cutoff: 1700, q: 0.9, send: 0.15, bus: 'music', priority: 0 });
    if (s % 2 === 0) this.synth.noise({ at: t, gain: s % 4 ? 0.035 : 0.018, decay: 0.04, filter: 'highpass', cutoff: 7000, pan: 0.25, bus: 'music', priority: 0 });
    if (s % 2 === 0) note(root - 12 + (s % 4 ? 12 : 0), 0.11, { type: f.bass, cutoff: 700, decay: d * 1.7 });
    if (hook >= 0) note(degree(hook) + 12, f.lead === 'sine' ? 0.1 : 0.06, { type: party ? 'square' : f.lead, cutoff: f.cutoff, decay: d * 2.4, send: 0.2 });
    if ((f.arp || party) && s % 2 === 1) note(degree((s >> 1) % 4) + 24, 0.022, { pan: -0.3, send: 0.3 });
  }
}

// ---- effects ---------------------------------------------------------------

export function createAudioOn(synth: Synth): GameAudio {
  const random = createRng(9);
  const vary = (k = 0.12): number => 1 + (random() * 2 - 1) * k;

  bake(synth);
  const music = new Music(synth);
  let laser: Loop | null = null;
  synth.whenReady(() => { laser = synth.loop({ source: { baked: 'laser' }, filter: 'lowpass', cutoff: 3000, q: 2, send: 0.15 }); });
  let laserOn = false;
  let firing = false;
  let listener = 64;
  let paused = false;
  let complained = false;

  const panOf = (x: number): number => Math.max(-0.6, Math.min(0.6, num((x - listener) / 60)));
  /** A short sweep, the robot's voice. */
  const chirp = (freq: number, glideTo: number, o: Partial<ToneOpts> = {}): void =>
    synth.tone({ type: 'square', freq, glideTo, gain: 0.07, decay: 0.14, filter: 'lowpass', cutoff: 3200, send: 0.1, priority: 2, ...o });
  const thump = (freq: number, gain: number, decay: number, pan = 0, delay = 0): void =>
    synth.tone({ freq, glideTo: freq * 0.35, gain, decay, pan, delay, priority: 2 });
  const whoosh = (from: number, to: number, seconds: number, gain: number, delay = 0): void =>
    synth.noise({ gain, delay, attack: seconds * 0.35, decay: seconds * 0.65, filter: 'bandpass', cutoff: from, cutoffTo: to, q: 1.2, send: 0.15 });
  const bells = (midis: readonly number[], gap: number, gain: number, delay = 0): void =>
    midis.forEach((m, i) => synth.tone({
      freq: midiHz(m), partials: [{ ratio: 1, gain: 1 }, { ratio: 3, gain: 0.18, decay: 0.3 }],
      gain, delay: delay + i * gap, decay: 0.5, send: 0.3, priority: 3,
    }));
  const brass = (midi: number, delay: number, decay: number, gain = 0.09): void => {
    for (const k of [1, 1.006]) synth.tone({ freq: midiHz(midi) * k, type: 'sawtooth', gain, delay, attack: 0.02, hold: decay * 0.4, decay, filter: 'lowpass', cutoff: 2200, send: 0.25, priority: 3 });
  };

  function play(e: GameEvent): void {
    switch (e.type) {
      case 'ready':
        bells(e.owner ? [79, 83, 86, 91] : [72, 76, 79, 84], 0.07, 0.09);
        return;
      case 'super':
        synth.duck(8, 2.2);
        whoosh(200, 3600, 0.9, 0.2);
        chirp(110, 880, { type: 'sawtooth', gain: 0.11, attack: 0.1, decay: 1.2, vibrato: { rate: 20, depth: 80 } });
        (e.owner ? [64, 68, 71, 76] : [60, 64, 67, 72]).forEach((m, i) => brass(m, i * 0.09, 0.8, 0.06));
        thump(130, 0.3, 0.7, 0, 0.7);
        return;
      case 'special': {
        synth.duck(6, 1.8);
        const pan = panOf(e.x);
        bells([84, 79, 88], 0.08, 0.08);
        if (e.kind === 'dam' || e.kind === 'water') synth.noise({ color: 'brown', gain: 0.3, attack: 0.3, hold: 2, decay: 2, cutoff: 1400, cutoffTo: 500, pan, send: 0.25, priority: 3 });
        else if (e.kind === 'rocket') { whoosh(120, 2600, 3.5, 0.24); chirp(90, 700, { type: 'sawtooth', gain: 0.08, attack: 0.4, decay: 3 }); }
        else if (e.kind === 'power') chirp(1600, 60, { type: 'sawtooth', gain: 0.14, decay: 1.4 });
        else if (e.kind === 'gas') chirp(200, 1200, { type: 'triangle', gain: 0.13, attack: 1, decay: 0.3, vibrato: { rate: 14, depth: 120 } });
        else if (e.kind === 'wheel') [0, 0.3, 0.6, 0.9].forEach((d) => thump(140, 0.24, 0.25, pan, d));
        else synth.sample('crackle', { gain: 0.2, rate: 0.9, pan, send: 0.3 });
        return;
      }
      case 'boom': {
        const b = bigness(e.size), pan = panOf(e.x);
        const big = b > 0.55;
        if (!synth.allow(big ? 'bigboom' : 'boom', big ? 0.16 : 0.09)) return;
        thump(190 - 90 * b, 0.2 + 0.16 * b, 0.2 + 0.4 * b, pan);
        synth.noise({ color: 'brown', gain: 0.18 + 0.2 * b, decay: 0.25 + 0.45 * b, cutoff: 1800, cutoffTo: 200, pan, send: 0.2, priority: 2 });
        synth.sample('blocks', { gain: 0.12 + 0.1 * b, rate: (1.35 - 0.5 * b) * vary(), pan, send: 0.15 });
        if (big) synth.duck(5, 0.6);
        return;
      }
      case 'crumble': {
        if (!synth.allow('crumble', 0.07)) return;
        const b = bigness(e.size), pan = panOf(e.x);
        // Neon and windows tinkle; everything else knocks like a toy block.
        const glass = e.mat >= 14 && e.mat <= 17;
        synth.tone({ freq: (glass ? 2300 : 420 - 160 * b) * vary(0.3), type: glass ? 'sine' : 'triangle', gain: glass ? 0.035 : 0.07 + 0.05 * b, decay: glass ? 0.18 : 0.08, pan, priority: 0 });
        synth.noise({ gain: 0.04 + 0.04 * b, decay: 0.07, filter: 'bandpass', cutoff: 2400 * vary(0.4), q: 1.5, pan, priority: 0 });
        return;
      }
      case 'collapse': {
        if (!synth.allow('collapse', 0.5)) return;
        const b = bigness(e.size), pan = panOf(e.x);
        synth.duck(6, 1.2 + b);
        synth.noise({ color: 'brown', gain: 0.22 + 0.14 * b, attack: 0.08, hold: 0.3 * b, decay: 1 + 0.8 * b, cutoff: 600, cutoffTo: 150, pan, send: 0.2, priority: 2 });
        for (const [i, delay] of [0.1, 0.42, 0.8].entries()) synth.sample('blocks', { delay, gain: 0.2 - i * 0.045, rate: (1 - 0.15 * i) * vary(), pan, send: 0.25 });
        thump(120, 0.22, 0.45, pan, 0.35);
        return;
      }
      case 'splash': {
        if (!synth.allow('splash', 0.14)) return;
        const b = bigness(e.size), pan = panOf(e.x);
        synth.noise({ gain: 0.1 + 0.14 * b, attack: 0.015, decay: 0.3 + 0.4 * b, filter: 'bandpass', cutoff: 3000, cutoffTo: 600, q: 0.7, pan, send: 0.3 });
        for (let i = 0; i < 3; i++) synth.tone({ freq: 350 * vary(0.3), glideTo: 900, gain: 0.05, delay: 0.1 + i * 0.07, decay: 0.09, pan });
        return;
      }
      case 'missile':
        if (!synth.allow(`missile${e.owner}`, 0.12)) return;
        whoosh(500, 3200, 0.5, 0.13);
        chirp(330 * vary(0.06), 1320, { type: 'triangle', gain: 0.11, decay: 0.32, vibrato: { rate: 18, depth: 60 } });
        return;
      case 'laser':
        laserOn = e.on;
        if (synth.allow(e.on ? 'zap' : 'unzap', 0.15)) chirp(e.on ? 400 : 1400, e.on ? 1900 : 300, { gain: e.on ? 0.08 : 0.04 });
        return;
      case 'stomp':
        if (!synth.allow('stomp', 0.2)) return;
        synth.duck(5, 0.6);
        thump(150, 0.4, 0.55, panOf(e.x));
        chirp(160, 80, { gain: 0.09, decay: 0.25 }); // boing of the toy leg
        synth.sample('blocks', { delay: 0.08, gain: 0.14, rate: 0.8, send: 0.2 });
        return;
      case 'swipe':
        if (!synth.allow('swipe', 0.2)) return;
        whoosh(300, 2200, 0.3, 0.18);
        chirp(500, 250, { type: 'triangle', delay: 0.05 });
        return;
      case 'charge':
        if (!synth.allow('charge', 0.4)) return;
        chirp(110, 660, { type: 'sawtooth', gain: 0.1, attack: 0.05, decay: 0.7, vibrato: { rate: 24, depth: 90 } });
        whoosh(200, 1800, 0.7, 0.1);
        bells([72, 79], 0.09, 0.05, 0.45);
        return;
      case 'step':
        if (!synth.allow('step', 0.18)) return;
        thump(105 * vary(), 0.2, 0.16);
        synth.tone({ freq: 620 * vary(0.08), glideTo: 880, type: 'sawtooth', gain: 0.022, attack: 0.02, decay: 0.12, filter: 'bandpass', cutoff: 1500, q: 2, priority: 0 });
        synth.noise({ gain: 0.03, delay: 0.02, decay: 0.04, filter: 'highpass', cutoff: 3500, priority: 0 });
        return;
      case 'star': {
        const up = Math.max(0, Math.min(2, num(e.n - 1))) * 2;
        synth.duck(6, 1.1);
        bells([72, 76, 79, 84, 88].map((m) => m + up), 0.08, 0.11);
        return;
      }
      case 'slow':
        if (!synth.allow('slow', 0.5)) return;
        synth.duck(7, 1.2);
        whoosh(3500, 180, 1.1, 0.2);
        chirp(880, 110, { type: 'triangle', gain: 0.1, decay: 1 });
        return;
      case 'party':
        synth.duck(9, 2.4);
        [67, 67, 67, 72].forEach((m, i) => brass(m, i * 0.16, i === 3 ? 0.9 : 0.13));
        for (const m of [64, 67, 72, 76]) brass(m, 0.9, 1.2, 0.05);
        bells([84, 88, 91, 96], 0.09, 0.07, 1);
        return;
      case 'firework': {
        if (!synth.allow('firework', 0.18)) return;
        const pan = panOf(e.x);
        thump(220 * vary(0.2), 0.17, 0.25, pan);
        synth.noise({ gain: 0.09, decay: 0.2, filter: 'lowpass', cutoff: 3000, cutoffTo: 500, pan, send: 0.3 });
        synth.sample('crackle', { delay: 0.12, gain: 0.13, rate: vary(0.2), pan, send: 0.3 });
        synth.tone({ freq: midiHz([84, 86, 88, 91, 93][Math.floor(random() * 5)]), gain: 0.04, decay: 0.7, pan, send: 0.4 });
        return;
      }
    }
  }

  return {
    unlock: () => synth.unlock(),
    setMuted: (on) => synth.setMuted(on),
    join(seat: Seat) {
      if (seat === 0) { brass(55, 0, 0.14); brass(62, 0.14, 0.4); thump(120, 0.24, 0.3); return; }
      if (seat === 1) {
        whoosh(400, 2800, 0.45, 0.12);
        [72, 76, 79].forEach((m, i) => chirp(midiHz(m), midiHz(m), { delay: i * 0.1, pan: -0.3 }));
        return;
      }
      [0, 0.14].forEach((delay) => chirp(600, 1800, { delay, pan: 0.3 }));
      bells([84, 91], 0.1, 0.07, 0.3);
    },
    update(state, events, quiet) {
      try {
        if (quiet !== paused) {
          paused = quiet;
          synth.setLevel('music', MUSIC_LEVEL * (quiet ? 0.35 : 1), 0.15);
        }
        music.set(!state ? 'join' : state.phase === 'party' ? 'party' : 'play', state?.setting ?? 'day');
        if (state) listener = num(state.mecha?.x, 64);
        else laserOn = false;
        for (const e of events) play(e);
        const beam = (state?.weapons?.[1]?.beam ?? 0) > 0 || (state?.weapons?.[1]?.mega ?? 0) > 0;
        const on = !!state && !quiet && state.phase === 'play' && (laserOn || beam);
        if (on !== firing) {
          firing = on;
          laser?.set({ gain: on ? 0.09 : 0 }, on ? 0.03 : 0.06);
        }
        if (on) laser?.set({ pan: panOf(state.weapons?.[1]?.tx ?? listener), rate: 1 + 0.08 * Math.sin(synth.now * 9) });
        synth.tick();
      } catch (err) { // sound must never stop the game
        if (!complained) console.warn('audio:', err);
        complained = true;
      }
    },
  };
}

function bake(synth: Synth): void {
  // A toppling pile of toy blocks: wooden knocks, thinning out.
  synth.bake('blocks', 0.7, (d, rate) => {
    const r = createRng(3);
    for (let k = 0; k < 30; k++) {
      const at = Math.floor(r() ** 1.8 * 0.5 * rate);
      const w = (2 * Math.PI * (260 + r() * 1400)) / rate;
      const tau = (0.008 + r() * 0.025) * rate;
      addRing(d, at, w, tau, (0.3 + r() * 0.7) * (1 - at / d.length));
    }
  });
  synth.bake('crackle', 0.9, (d, rate) => {
    const r = createRng(4);
    for (let k = 0; k < 70; k++) {
      const at = Math.floor(r() * 0.8 * rate);
      const g = r() * (1 - at / d.length);
      for (let i = 0; i < 0.004 * rate && at + i < d.length; i++) d[at + i] += (r() * 2 - 1) * g * Math.exp(-i / (0.001 * rate));
    }
  });
  // The laser hum: whole cycles in half a second, so it loops cleanly.
  synth.bake('laser', 0.5, (d, rate) => {
    for (let i = 0; i < d.length; i++) {
      const t = i / rate;
      const wob = 0.6 + 0.4 * Math.sin(2 * Math.PI * 16 * t);
      d[i] = wob * (Math.sin(2 * Math.PI * 220 * t + 2.5 * Math.sin(2 * Math.PI * 110 * t)) + 0.4 * Math.sin(2 * Math.PI * 882 * t));
    }
  });
}

// ---- what the render tool renders (never imported by the game) -------------

export interface AudioCue {
  name: string;
  group: 'fx' | 'music' | 'mix';
  seconds: number;
  /** Called about 60 times per second of audio, first at t = 0. */
  drive: (audio: GameAudio, t: number, frame: number) => void;
  /** Where a loop starts over, to inspect the joint. */
  seams?: number[];
}

export function audioCues(): AudioCue[] {
  const state = (over: Partial<GameState> = {}): GameState => ({
    phase: 'play', setting: 'day', mecha: { x: 64 }, weapons: [{ beam: 0, tx: 64 }, { beam: 0, tx: 64 }], ...over,
  } as unknown as GameState);
  const cues: AudioCue[] = [];
  /** `gap` > 0 repeats the events every so many frames. */
  const fx = (name: string, seconds: number, events: GameEvent[], gap = 0, group: AudioCue['group'] = 'fx'): void => {
    cues.push({ name, group, seconds, drive: (a, _t, f) => a.update(state(), f === 0 || (gap > 0 && f % gap === 0) ? events : [], false) });
  };
  const at = { x: 64, y: 4, z: 64 };
  for (const seat of [0, 1, 2] as const) {
    cues.push({ name: `join-${seat}`, group: 'fx', seconds: 1.5, drive: (a, _t, f) => { if (f === 0) a.join(seat); } });
  }
  fx('boom-small', 1, [{ type: 'boom', ...at, size: 2 }]);
  fx('boom-big', 1.6, [{ type: 'boom', ...at, size: 60 }]);
  fx('crumble', 2, [{ type: 'crumble', ...at, size: 4, mat: 6 }, { type: 'crumble', ...at, size: 2, mat: 14 }], 2);
  fx('collapse', 3, [{ type: 'collapse', ...at, size: 40 }]);
  fx('splash', 1.2, [{ type: 'splash', x: 64, z: 74, size: 10 }]);
  fx('missile', 1, [{ type: 'missile', owner: 0 }]);
  cues.push({
    name: 'laser', group: 'fx', seconds: 2,
    drive: (a, _t, f) => a.update(state(), f === 0 ? [{ type: 'laser', on: true }] : f === 80 ? [{ type: 'laser', on: false }] : [], false),
  });
  fx('stomp', 1.2, [{ type: 'stomp', x: 64, z: 64 }]);
  fx('swipe', 0.8, [{ type: 'swipe' }]);
  fx('charge', 1.3, [{ type: 'charge' }]);
  fx('step', 2, [{ type: 'step' }], 24);
  fx('star', 1.6, [{ type: 'star', n: 2 }]);
  fx('slow', 1.6, [{ type: 'slow' }]);
  fx('party', 3, [{ type: 'party' }]);
  fx('ready', 1.2, [{ type: 'ready', owner: 0 }]);
  fx('super', 2.5, [{ type: 'super', owner: 1, ...at }]);
  fx('dam', 4.5, [{ type: 'special', kind: 'dam', ...at }]);
  fx('rocket', 4.5, [{ type: 'special', kind: 'rocket', ...at }]);
  fx('firework', 3, [{ type: 'firework', ...at, color: 0 }], 30);
  const music = (name: string, s: GameState | null): void => {
    cues.push({ name: `music-${name}`, group: 'music', seconds: 12, drive: (a) => a.update(s, [], false) });
  };
  music('join', null);
  for (const setting of ['sunset', 'midnight', 'morning', 'day'] as const) music(setting, state({ setting }));
  music('party', state({ phase: 'party' }));
  fx('rampage', 6, [
    { type: 'boom', ...at, size: 30 }, { type: 'boom', ...at, size: 4 }, { type: 'crumble', ...at, size: 8, mat: 3 },
    { type: 'collapse', ...at, size: 30 }, { type: 'missile', owner: 1 }, { type: 'step' },
  ], 6, 'mix');
  return cues;
}
