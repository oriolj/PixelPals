import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clipCurve, loopNoise, Sequencer, Synth } from '@shared/audio/synth.ts';
import { createRng } from '@shared/rng.ts';
import { audioCues, BPM, createAudio, createAudioOn, TUNE_BARS } from '../src/audio.ts';
import type { GameEvent } from '../src/contract.ts';

/** Enough of WebAudio to run the real code: it counts sources and throws on bad numbers, as browsers do. */
class FakeContext {
  currentTime = 0;
  sampleRate = 8000;
  destination = this.node();
  started = 0;
  gains: number[] = [];
  private ok(...n: number[]): void { for (const v of n) if (!Number.isFinite(v)) throw new TypeError(`not finite: ${v}`); }
  private param(): AudioParam {
    const time = (_v: number, t: number): void => { this.ok(_v, t); if (t < 0) throw new RangeError('time'); };
    return {
      value: 0, setValueAtTime: time, linearRampToValueAtTime: time,
      exponentialRampToValueAtTime: (v: number, t: number) => { time(v, t); if (v <= 0) throw new RangeError('exponential to 0'); },
      setTargetAtTime: (v: number, t: number, k: number) => { time(v, t); this.ok(k); this.gains.push(v); },
      cancelScheduledValues: (t: number) => this.ok(t),
    } as unknown as AudioParam;
  }
  private node(extra: object = {}): never {
    return { connect: (n: unknown) => n, disconnect() {}, ...extra } as never;
  }
  private source(extra: object): never {
    return this.node({ start: (t = 0) => { this.ok(t); this.started++; }, stop: (t = 0) => this.ok(t), ...extra });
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
const make = (opts = {}) => {
  const fake = new FakeContext();
  return { fake, synth: new Synth(fake as unknown as BaseAudioContext, opts) };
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

describe('giant snowball', () => {
  it('plays every cue without a bad number, and every effect makes a sound', () => {
    for (const cue of audioCues()) {
      const { fake, synth } = make();
      const audio = createAudioOn(synth);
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

  it('limits mashing', () => {
    const { fake, synth } = make();
    const audio = createAudioOn(synth);
    const mash: GameEvent[] = [{ type: 'emptyBag', kid: 0 }];
    let sounds = 0;
    for (let f = 0; f < 60; f++) {
      fake.currentTime = f / 60;
      audio.update(null, [], false);
      const before = fake.started;
      audio.update(null, mash, false);
      if (fake.started > before) sounds++;
    }
    expect(sounds).toBeLessThanOrEqual(4);
  });

  it('survives broken state with one warning', () => {
    const { synth } = make();
    const audio = createAudioOn(synth);
    const bad = [{ type: 'item', kid: 9, kind: 'duck', s: 0, x: 0, h: 0 }] as unknown as GameEvent[];
    for (let i = 0; i < 3; i++) expect(() => audio.update(null, bad, false)).not.toThrow();
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('has a sixteen-bar tune and a tempo per mood', () => {
    expect(TUNE_BARS).toBe(16);
    expect(BPM.party).toBeGreaterThan(BPM.roll);
  });
});

describe('synth', () => {
  it('keeps the beat through slow frames and skips a long stall', () => {
    const { fake, synth } = make();
    const times: number[] = [];
    const seq = new Sequencer(synth, { bpm: 120, onStep: (_n, t) => times.push(t) });
    seq.start(0);
    for (const t of [0, 0.05, 0.21, 0.22, 0.38, 0.5]) { fake.currentTime = t; seq.tick(); }
    times.forEach((t, i) => expect(t).toBeCloseTo(i * 0.125));
    const before = times.length;
    fake.currentTime = 10;
    seq.tick();
    expect(times.length - before).toBeLessThanOrEqual(3);
    expect(times.at(-1)).toBeGreaterThan(9.9);
  });

  it('drops or steals by priority when full', () => {
    const { fake, synth } = make({ maxSources: 4 });
    const at = fake.started;
    for (let i = 0; i < 4; i++) synth.tone({ freq: 440, priority: 2 });
    synth.tone({ freq: 440, priority: 1 });
    expect(fake.started - at).toBe(4);
    synth.tone({ freq: 440, priority: 3 });
    expect(fake.started - at).toBe(5);
    expect(synth.activeSources).toBe(4);
  });

  it('never exceeds the ceiling and stays straight at normal levels', () => {
    const c = clipCurve();
    expect(Math.max(...c)).toBeLessThan(0.86);
    expect(c[2048 + 1024]).toBeCloseTo(0.5, 5);
  });

  it('makes noise that loops without a step', () => {
    for (const color of ['white', 'brown'] as const) {
      const d = loopNoise(color, 16000, createRng(5));
      let step = 0;
      for (let i = 1; i < d.length; i++) step = Math.max(step, Math.abs(d[i] - d[i - 1]));
      expect(Math.abs(d[0] - d[d.length - 1])).toBeLessThanOrEqual(step);
    }
  });
});
