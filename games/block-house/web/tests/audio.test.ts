import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Synth } from '@shared/audio/synth.ts';
import { audioCues, beatDelay, BPM, createAudio, createAudioOn, TUNE_BARS } from '../src/audio.ts';
import { PARTY_BPM, type Block, type GameEvent, type GameState, type Phase } from '../src/contract.ts';

/** Enough of WebAudio to run the real code: it counts sources and throws on bad numbers, as browsers do. */
class FakeContext {
  currentTime = 0;
  sampleRate = 8000;
  destination = this.node();
  started = 0;
  startTimes: number[] = [];
  private ok(...n: number[]): void { for (const v of n) if (!Number.isFinite(v)) throw new TypeError(`not finite: ${v}`); }
  private param(): AudioParam {
    const time = (v: number, t: number): void => { this.ok(v, t); if (t < 0) throw new RangeError('time'); };
    const check = (v: number): void => this.ok(v);
    let value = 0;
    return {
      get value() { return value; },
      set value(v: number) { check(v); value = v; },
      setValueAtTime: time, linearRampToValueAtTime: time,
      exponentialRampToValueAtTime: (v: number, t: number) => { time(v, t); if (v <= 0) throw new RangeError('exponential to 0'); },
      setTargetAtTime: (v: number, t: number, k: number) => { time(v, t); this.ok(k); },
      cancelScheduledValues: (t: number) => this.ok(t),
    } as unknown as AudioParam;
  }
  private node(extra: object = {}): never {
    return { connect: (n: unknown) => n, disconnect() {}, ...extra } as never;
  }
  private source(extra: object): never {
    return this.node({ start: (t = 0) => { this.ok(t); this.started++; this.startTimes.push(t); }, stop: (t = 0) => this.ok(t), ...extra });
  }
  createGain() { return this.node({ gain: this.param() }); }
  createStereoPanner() { return this.node({ pan: this.param() }); }
  createBiquadFilter() { return this.node({ frequency: this.param(), Q: this.param() }); }
  createOscillator() { return this.source({ frequency: this.param(), detune: this.param() }); }
  createBufferSource() { return this.source({ playbackRate: this.param() }); }
  createConvolver() { return this.node(); }
  createWaveShaper() { return this.node(); }
  createDynamicsCompressor() {
    return this.node({ threshold: this.param(), knee: this.param(), ratio: this.param(), attack: this.param(), release: this.param() });
  }
  createBuffer(channels: number, length: number, rate: number) {
    const data = Array.from({ length: channels }, () => new Float32Array(length));
    return { duration: length / rate, getChannelData: (c: number) => data[c] };
  }
}
const make = () => {
  const fake = new FakeContext();
  const synth = new Synth(fake as unknown as BaseAudioContext);
  return { fake, synth, audio: createAudioOn(synth) };
};
const block: Block = 'wood';
const at = { x: 1, z: 4 };
/** One of each; the type makes the compiler complain when the contract gets a new event. */
const EVENTS: { [T in GameEvent['type']]: Extract<GameEvent, { type: T }> } = {
  phase: { type: 'phase', phase: 'day', round: 1 },
  hit: { type: 'hit', who: 0, node: 3, kind: 'tree', block, together: false, ...at },
  burst: { type: 'burst', kind: 'rock', block, ...at },
  pickup: { type: 'pickup', kid: 1, block, y: 0, count: 2, ...at },
  place: { type: 'place', by: 'rush', creature: false, cells: [1], y: 0, ...at },
  hop: { type: 'hop', kid: 0 },
  honk: { type: 'honk', seat: 2 },
  pieceReady: { type: 'pieceReady', piece: 0 },
  hook: { type: 'hook' },
  dock: { type: 'dock' },
  dropMiss: { type: 'dropMiss', sway: -0.5 },
  dropFit: { type: 'dropFit', piece: 2 },
  complete: { type: 'complete', round: 0, creature: false },
  wolfFetch: { type: 'wolfFetch', ...at },
  baa: { type: 'baa', ...at },
  visitor: { type: 'visitor', ...at },
  bounce: { type: 'bounce', kid: -1, cushion: true, ...at },
  cushion: { type: 'cushion', kid: 1, ...at },
  tickle: { type: 'tickle', seat: 0, ...at },
  enter: { type: 'enter', guests: 1 },
  home: { type: 'home', ...at },
  light: { type: 'light', lantern: 0 },
  flash: { type: 'flash', ...at },
  flick: { type: 'flick', seat: 1 },
  lock: { type: 'lock', seat: 0 },
  smash: { type: 'smash', by: 1, cells: [1, 2], falls: [3], y: 2, dx: 1, dz: 0, power: 0.7, big: true, ...at },
  dash: { type: 'dash', seat: 2, move: true },
  land: { type: 'land', ...at },
  climb: { type: 'climb', rider: 2 },
  tumble: { type: 'tumble', rider: 2 },
  star: { type: 'star', n: 3 },
  alive: { type: 'alive' },
};

let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => { warn = vi.spyOn(console, 'warn').mockImplementation(() => {}); });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('without sound', () => {
  const everything = (): void => {
    const audio = createAudio();
    audio.setMuted(true);
    audio.unlock();
    audio.unlock();
    for (const cue of audioCues()) for (let f = 0; f < 30; f++) cue.drive(audio, f / 60, f);
    audio.setMuted(false);
  };
  it('is silent and safe where WebAudio does not exist', () => { everything(); expect(warn).not.toHaveBeenCalled(); });
  it('is silent and safe when the device refuses', () => {
    vi.stubGlobal('AudioContext', class { constructor() { throw new Error('no device'); } });
    everything();
    expect(warn).not.toHaveBeenCalled();
  });
});

describe('block house', () => {
  it('plays every cue without a bad number', () => {
    for (const cue of audioCues()) {
      const { fake, synth, audio } = make();
      const loops = fake.started;
      for (let f = 0; f < Math.min(cue.seconds, 12) * 60; f++) {
        fake.currentTime = f / 60;
        cue.drive(audio, f / 60, f);
        expect(synth.activeSources, cue.name).toBeLessThanOrEqual(72);
      }
      expect(fake.started, cue.name).toBeGreaterThan(loops);
    }
    expect(warn).not.toHaveBeenCalled();
  });

  it('answers every event at once', () => {
    for (const e of Object.values(EVENTS)) {
      const { fake, audio } = make();
      audio.update(null, [], false);
      const before = fake.started;
      audio.update(null, [e], false);
      expect(fake.started, e.type).toBeGreaterThan(before);
    }
    expect(warn).not.toHaveBeenCalled();
  });

  it('limits what children can mash and what a rush brings', () => {
    const most: [GameEvent, number][] = [
      [EVENTS.hit, 10], [EVENTS.hop, 7], [EVENTS.honk, 5], [EVENTS.place, 12], [EVENTS.tickle, 2], [EVENTS.cushion, 9], [EVENTS.flick, 13], [EVENTS.smash, 12], [EVENTS.dash, 10], [EVENTS.tumble, 3],
    ];
    for (const [e, limit] of most) {
      const { fake, audio } = make();
      let sounds = 0;
      for (let f = 0; f < 60; f++) {
        fake.currentTime = f / 60;
        audio.update(null, [], false);
        const before = fake.started;
        audio.update(null, [e], false);
        if (fake.started > before) sounds++;
      }
      expect(sounds, e.type).toBeGreaterThan(0);
      expect(sounds, e.type).toBeLessThanOrEqual(limit);
    }
  });

  it('survives broken state with one warning at most, and still plays the good events', () => {
    const { fake, audio } = make();
    const odd = [
      { phase: 'nap', round: NaN, guests: NaN },
      { phase: 'party', phaseTime: NaN, round: 9 },
      { phase: 'day', round: -1, grownup: { mode: 'cart', x: NaN, vx: NaN, vz: Infinity } },
    ] as unknown as GameState[];
    const bad = [
      { type: 'pickup', kid: 9, count: NaN, x: NaN }, { type: 'place', by: 0, x: NaN }, { type: 'dropFit', piece: NaN },
      { type: 'dropMiss', sway: NaN }, { type: 'hit', who: 0, kind: 'tree', x: NaN }, { type: 'what' },
    ] as unknown as GameEvent[];
    for (let i = 0; i < 30; i++) {
      fake.currentTime = i / 10;
      expect(() => audio.update(odd[i % 3], bad, false)).not.toThrow();
    }
    const before = fake.started;
    audio.update(null, [...bad, EVENTS.alive], false);
    expect(fake.started - before).toBeGreaterThan(10);
    expect(warn.mock.calls.length).toBeLessThanOrEqual(1);
  });

  it('has music for every phase, richer every day', () => {
    const notes = (phase: Phase, round = 0): number => {
      const { fake, audio } = make();
      const before = fake.started;
      for (let f = 0; f < 600; f++) {
        fake.currentTime = f / 60;
        audio.update({ phase, round, phaseTime: f / 60 } as GameState, [], false);
      }
      return fake.started - before;
    };
    for (const p of ['day', 'night', 'morning', 'choose', 'build', 'smash', 'party'] as const) expect(notes(p), p).toBeGreaterThan(30);
    expect(notes('day', 1)).toBeGreaterThan(notes('day', 0));
    expect(notes('day', 2)).toBeGreaterThan(notes('day', 1));
    expect(TUNE_BARS).toBe(16);
  });

  it('marches on the beat the dancers count', () => {
    expect(BPM.party).toBe(PARTY_BPM);
    const beat = 60 / PARTY_BPM;
    for (const t of [0, 0.017, 0.31, 0.5, 7.77]) {
      const d = beatDelay(t, 0.22);
      expect(d).toBeGreaterThanOrEqual(0.22 - 1e-6);
      expect(d).toBeLessThan(0.22 + beat);
      expect(((t + d) / beat) % 1).toBeCloseTo(Math.round(((t + d) / beat) % 1), 5);
    }
    // The dancers skip 0.2 s (a slow computer): the music finds them again.
    const { fake, audio } = make();
    let phaseTime = 0;
    for (let f = 0; f < 60 * 20; f++) {
      fake.currentTime = 3 + f / 60;
      phaseTime = f / 60 + (f > 300 ? 0.2 : 0);
      audio.update({ phase: 'party', phaseTime, round: 2 } as GameState, [], false);
    }
    const shift = phaseTime - fake.currentTime;
    const onBeat = (from: number, to: number, s: number): number => {
      const late = fake.startTimes.filter((t) => t > from && t < to).map((t) => Math.abs((t + s) / beat - Math.round((t + s) / beat)) * beat);
      return late.filter((x) => x < 0.03).length / late.length;
    };
    expect(onBeat(3.3, 8, -3)).toBeGreaterThan(0.45);
    expect(onBeat(17, 23, shift)).toBeGreaterThan(0.45);
  });
});
