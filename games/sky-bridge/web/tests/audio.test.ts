import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Synth } from '@shared/audio/synth.ts';
import { asOrange, audioCues, BPM, createAudio, createAudioOn, EXAMPLES, soundState, TUNE_BARS } from '../src/audio.ts';
import { PARTY_BPM, type GameEvent, type GameState } from '../src/contract.ts';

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

describe('sky bridge', () => {
  it('plays every cue without a bad number or too many voices', () => {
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

  /** Sounds started by these events alone, on top of whatever the music does. */
  const started = (events: GameEvent[]): number => {
    const count = (list: GameEvent[]): number => {
      const { fake, synth } = make();
      const audio = createAudioOn(synth);
      fake.currentTime = 1;
      audio.update(soundState(), list, false);
      return fake.started;
    };
    return count(events) - count([]);
  };
  it('answers every event at once, for either child', () => {
    for (const e of Object.values(EXAMPLES)) {
      expect(started([e]), e.type).toBeGreaterThan(0);
      const other = asOrange(e);
      if (other) expect(started([other]), `${e.type} orange`).toBeGreaterThan(0);
    }
    expect(warn).not.toHaveBeenCalled();
  });

  it('limits mashing', () => {
    for (const [type, most] of [['mine', 14], ['throw', 11], ['snap', 20], ['hop', 7], ['full', 4]] as const) {
      const { fake, synth } = make();
      const audio = createAudioOn(synth);
      let sounds = 0;
      for (let f = 0; f < 60; f++) {
        fake.currentTime = f / 60;
        audio.update(null, [], false);
        const before = fake.started;
        audio.update(null, [EXAMPLES[type]], false);
        if (fake.started > before) sounds++;
      }
      expect(sounds, type).toBeGreaterThan(1);
      expect(sounds, type).toBeLessThanOrEqual(most);
    }
  });

  it('survives broken state with one warning, and still plays the rest', () => {
    const { fake, synth } = make();
    const audio = createAudioOn(synth);
    const bad = [null, { type: 'mine', kid: 9 }, { type: 'snap', by: 7, progress: NaN, x: NaN }, { type: 'nothing' }] as unknown as GameEvent[];
    const states = [{}, soundState({}, { x: NaN, vx: NaN }), soundState({ leg: 4, time: NaN }), soundState({ phase: 'slide', slide: undefined })] as unknown as GameState[];
    for (const s of states) for (let i = 0; i < 3; i++) expect(() => audio.update(s, bad, false)).not.toThrow();
    expect(() => audio.join(9 as never)).not.toThrow();
    expect(() => audio.update(null, null as never, false)).not.toThrow();
    expect(warn).toHaveBeenCalledTimes(1);
    const before = fake.started;
    audio.update({} as GameState, [...bad, EXAMPLES.combo], false);
    expect(fake.started).toBeGreaterThan(before);
  });

  it('snores only while the dragon sleeps under the cart, once per breath', () => {
    const snores = (over: Partial<GameState>, seconds = 20): number => {
      const { fake, synth } = make();
      const audio = createAudioOn(synth);
      const allow = vi.spyOn(synth, 'allow');
      for (let f = 0; f < seconds * 60; f++) {
        fake.currentTime = f / 60;
        audio.update(soundState({ time: f / 60, ...over }), [], false);
      }
      return allow.mock.calls.filter(([key]) => key === 'snore').length;
    };
    expect(snores({ leg: 4 })).toBeGreaterThanOrEqual(4);
    expect(snores({ leg: 4 })).toBeLessThanOrEqual(6);
    expect(snores({ leg: 3 })).toBe(0);
    expect(snores({ leg: 4, dragon: { mode: 'flying', modeTime: 0, tickle: 0 } })).toBe(0);
  });

  it('has a sixteen-bar tune and a tempo per mood', () => {
    expect(TUNE_BARS).toBe(16);
    expect(BPM.party).toBe(PARTY_BPM);
    expect(BPM.dragon).toBeLessThan(BPM.travel);
    expect(BPM.spring).toBeGreaterThan(BPM.travel);
  });
});
