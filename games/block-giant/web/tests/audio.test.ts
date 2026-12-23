import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Synth } from '@shared/audio/synth.ts';
import { audioCues, createAudio, createAudioOn, songSeconds } from '../src/audio.ts';
import { DANCE_SECONDS, type GameEvent, type KidIndex } from '../src/contract.ts';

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

describe('block giant', () => {
  it('plays every cue without a bad number, and every effect makes a sound', () => {
    for (const cue of audioCues()) {
      const { fake, synth } = make();
      const audio = createAudioOn(synth);
      const loops = fake.started;
      let most = 0;
      for (let f = 0; f < Math.min(cue.seconds, 12) * 60; f++) {
        fake.currentTime = f / 60;
        cue.drive(audio, f / 60, f);
        most = Math.max(most, synth.activeSources);
      }
      expect(most, cue.name).toBeLessThanOrEqual(72);
      expect(fake.started, cue.name).toBeGreaterThan(loops);
    }
    expect(warn).not.toHaveBeenCalled();
  });

  it('answers every event, and has a cue for each', () => {
    // A Record, so a new event in the contract does not compile until it is here.
    const all: Record<GameEvent['type'], GameEvent> = {
      phase: { type: 'phase', phase: 'walk', leg: 0 }, toss: { type: 'toss', kid: 0, slot: 0, style: 'ice' },
      extra: { type: 'extra', kid: 1, style: 'gold' }, halfDone: { type: 'halfDone', kid: 0 }, fit: { type: 'fit', piece: 'heart' },
      miss: { type: 'miss' }, lift: { type: 'lift', kid: 0 }, tap: { type: 'tap', kid: 1 },
      stomp: { type: 'stomp', kid: 0, stride: 'long', x: 0, s: 0 }, jump: { type: 'jump' }, jumpLand: { type: 'jumpLand', x: 0, s: 0 },
      sit: { type: 'sit', x: 0, s: 0 }, getUp: { type: 'getUp' }, bloom: { type: 'bloom', kid: 0, x: 0, s: 0 },
      lamp: { type: 'lamp', x: 0, y: 9, s: 0, missed: false }, splash: { type: 'splash', kid: 1, x: 0, s: 0 },
      count: { type: 'count', kid: 0, n: 1, of: 4 }, hand: { type: 'hand', kind: 'catch', task: 'catch', index: 0 },
      throw: { type: 'throw' }, caught: { type: 'caught' }, bonk: { type: 'bonk' }, kick: { type: 'kick', kid: 0 },
      step: { type: 'step', task: 'sun', step: 0 }, taskDone: { type: 'taskDone', task: 'volcano' },
      star: { type: 'star', kid: 0, n: 1 }, hum: { type: 'hum' },
    };
    for (const e of Object.values(all)) {
      const { fake, synth } = make();
      const audio = createAudioOn(synth);
      audio.update(null, [], false); // the music of this instant is scheduled here
      const before = fake.started;
      audio.update(null, [e], false);
      expect(fake.started, e.type).toBeGreaterThan(before);
    }
    expect(warn).not.toHaveBeenCalled();
  });

  it('limits mashing', () => {
    const mashes: ((kid: KidIndex) => GameEvent)[] = [
      (kid) => ({ type: 'tap', kid }), (kid) => ({ type: 'lift', kid }), (kid) => ({ type: 'extra', kid, style: 'ice' }),
      (kid) => ({ type: 'star', kid, n: 3 }), (kid) => ({ type: 'splash', kid, x: 0, s: 0 }), () => ({ type: 'miss' }), () => ({ type: 'hum' }),
    ];
    for (const mash of mashes) {
      const { fake, synth } = make();
      const audio = createAudioOn(synth);
      let sounds = 0;
      for (let f = 0; f < 60; f++) {
        fake.currentTime = f / 60;
        audio.update(null, [], false);
        const before = fake.started;
        audio.update(null, [mash(0)], false);
        if (fake.started > before) sounds++;
      }
      expect(sounds, mash(0).type).toBeGreaterThan(0);
      expect(sounds, mash(0).type).toBeLessThanOrEqual(10);
    }
  });

  it('survives broken state with one warning', () => {
    const { synth } = make();
    const audio = createAudioOn(synth);
    const bad = [{ type: 'stomp', kid: 9, stride: 'long', x: NaN, s: 0 }] as unknown as GameEvent[];
    for (let i = 0; i < 3; i++) {
      expect(() => audio.update(null, bad, false)).not.toThrow();
      expect(() => audio.update({ phase: 'task' } as never, [], false)).not.toThrow();
    }
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('has tunes long enough not to nag', () => {
    expect(songSeconds('walk')).toBeGreaterThan(30);
    expect(songSeconds('dance')).toBeGreaterThan(DANCE_SECONDS);
    expect(songSeconds('build')).toBeGreaterThan(30);
  });
});
