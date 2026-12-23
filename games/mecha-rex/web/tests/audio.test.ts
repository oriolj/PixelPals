import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Synth } from '@shared/audio/synth.ts';
import { audioCues, createAudio, createAudioOn, MUSIC_LEVEL } from '../src/audio.ts';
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

describe('mecha rex audio', () => {
  it('is silent and safe without WebAudio', () => {
    const audio = createAudio();
    audio.unlock();
    for (const cue of audioCues()) for (let f = 0; f < 10; f++) cue.drive(audio, f / 60, f);
    audio.join(1);
    expect(warn).not.toHaveBeenCalled();
    expect(MUSIC_LEVEL).toBeGreaterThan(0);
  });

  it('drives every cue, and every cue makes a sound', () => {
    for (const cue of audioCues()) {
      const { fake, synth } = make();
      const audio = createAudioOn(synth);
      const loops = fake.started;
      for (let f = 0; f < cue.seconds * 60; f++) {
        fake.currentTime = f / 60;
        cue.drive(audio, f / 60, f);
        expect(synth.activeSources, cue.name).toBeLessThanOrEqual(72);
      }
      expect(fake.started, cue.name).toBeGreaterThan(loops);
    }
    expect(warn).not.toHaveBeenCalled();
  });

  it('survives NaN positions and sizes', () => {
    const { synth } = make();
    const audio = createAudioOn(synth);
    const bad = { x: NaN, y: NaN, z: NaN, size: NaN };
    const events: GameEvent[] = [
      { type: 'boom', ...bad }, { type: 'crumble', ...bad, mat: NaN }, { type: 'collapse', ...bad },
      { type: 'splash', ...bad }, { type: 'stomp', x: NaN, z: NaN }, { type: 'firework', ...bad, color: NaN },
      { type: 'star', n: NaN },
    ];
    const state = { phase: 'play', setting: 'midnight', mecha: { x: NaN }, weapons: [{}, { beam: 1, tx: NaN }] };
    expect(() => audio.update(state as never, events, false)).not.toThrow();
    expect(warn).not.toHaveBeenCalled();
  });

  it('limits a flood of crumbling', () => {
    const { fake, synth } = make();
    const audio = createAudioOn(synth);
    const flood: GameEvent[] = Array.from({ length: 200 }, () => ({ type: 'boom', x: 1, y: 1, z: 1, size: 5 }));
    const before = fake.started;
    audio.update(null, flood, false);
    expect(fake.started - before).toBeLessThan(20);
  });

  it('turns the laser loop up with the beam and down when quiet', () => {
    const { fake, synth } = make();
    const audio = createAudioOn(synth);
    const state = { phase: 'play', setting: 'day', mecha: { x: 0 }, weapons: [{}, { beam: 1, tx: 0 }] };
    audio.update(state as never, [], false);
    expect(fake.gains).toContain(0.09);
    fake.gains.length = 0;
    audio.update(state as never, [], true);
    expect(fake.gains).toContain(0);
  });
});
