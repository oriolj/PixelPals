import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Synth } from '@shared/audio/synth.ts';
import { audioCues, clickNote, createAudio, createAudioOn } from '../src/audio.ts';
import { soundState, TRICKS } from '../src/audio/cues.ts';
import { buildLayers, TUNES } from '../src/audio/music.ts';
import { MODEL_IDS, PARADE_BPM, type GameEvent, type GameState } from '../src/contract.ts';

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
const make = (opts = {}, rate = 8000) => {
  const fake = new FakeContext();
  fake.sampleRate = rate;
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

describe('build a beast', () => {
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

  /** Sources started by each of `events`, one every `gap` frames; the music's own are left out. */
  const heard = (events: GameEvent[], gap: number): number[] => {
    const { fake, synth } = make({}, 48000); // at a low rate the high partials are left out
    const audio = createAudioOn(synth);
    return events.map((e, i) => {
      for (let f = i * gap; f < (i + 1) * gap; f++) {
        fake.currentTime = f / 60;
        audio.update(null, [], false);
      }
      const before = fake.started;
      audio.update(null, [e], false);
      return fake.started - before;
    });
  };

  it('answers every mashed press, but with less when they come fast', () => {
    for (const kid of [0, 1] as const) for (const type of ['hop', 'call', 'grab'] as const) {
      const e = { type, kid, id: 1 } as GameEvent;
      expect(Math.min(...heard(Array<GameEvent>(20).fill(e), 6)), type).toBeGreaterThan(0);
    }
    for (const seat of [0, 1, 2] as const) for (const kind of TRICKS) {
      const e: GameEvent = { type: 'trick', seat, figure: 0, kind, model: 'duck' };
      const fast = heard(Array<GameEvent>(24).fill(e), 5);
      expect(Math.min(...fast), kind).toBeGreaterThan(0);
      expect(fast.reduce((a, b) => a + b), kind).toBeLessThan(24 * fast[0]);
    }
  });

  it('gives both children the same number of sounds for the same thing', () => {
    const at = { x: 0, y: 1, z: 0 };
    const things = (kid: 0 | 1): GameEvent[] => [
      { type: 'click', kid, note: 3, last: true, ...at, block: 0 as never, finish: 'repaint' },
      { type: 'target', kid, s: 0, x: 0, h: 0, look: 1 },
      { type: 'burst', kid, ...at, block: 0 as never, count: 5, front: true, own: true, bonus: false },
    ];
    expect(heard(things(0), 30)).toEqual(heard(things(1), 30));
  });

  it('climbs on every click, in key, whatever the chord does meanwhile', () => {
    const chords = [...new Set(Object.values(TUNES).flatMap((t) => t.chords.flat()))];
    const key = [5, 7, 9, 10, 0, 2, 4];
    for (const kid of [0, 1] as const) for (const from of chords) for (const to of chords) {
      for (let n = 0; n < 11; n++) {
        expect(clickNote(kid, n + 1, to)).toBeGreaterThan(clickNote(kid, n, from));
        expect(key).toContain(clickNote(kid, n, from) % 12);
      }
    }
    expect(Number.isFinite(clickNote(0, NaN, chords[0]))).toBe(true);
  });

  it('has tunes in F major that agree with their chords on the first beat', () => {
    for (const [mood, { tune, chords }] of Object.entries(TUNES)) {
      expect(chords.length, mood).toBe(tune.length);
      tune.forEach((bar, i) => {
        for (const [, m] of bar) expect([1, 3, 6, 8, 11], `${mood} bar ${i + 1}`).not.toContain(m % 12);
        if (bar.length) expect(chords[i][0].tones.map((m) => m % 12), `${mood} bar ${i + 1}`).toContain(bar[0][1] % 12);
      });
    }
    expect(TUNES.parade.bpm).toBe(PARADE_BPM);
  });

  it('adds layers as the figure fills up and with each figure', () => {
    expect([0, 0.3, 0.6, 1].map((f) => buildLayers(0, f))).toEqual([0, 1, 2, 3]);
    expect([0, 1, 2].map((i) => buildLayers(i, 1))).toEqual([3, 4, 5]);
    expect(buildLayers(0, NaN)).toBe(0);
  });

  it('survives broken state with one warning, and still plays the good events', () => {
    const { fake, synth } = make();
    const audio = createAudioOn(synth);
    const bad = [
      { type: 'click', kid: 9, note: NaN, x: NaN }, { type: 'trick', seat: 7, model: 'nobody', kind: 'none' },
      { type: 'alive', model: 'nobody' }, { type: 'unknown' }, null,
    ] as unknown as GameEvent[];
    const broken = { ...soundState(), index: NaN, spin: NaN, figures: [{ model: 'nobody', cells: [] }] } as unknown as GameState;
    const riding = soundState({ phase: 'ride' });
    Object.assign(riding.ride, { s: NaN, speed: NaN, x: NaN, h: NaN });
    for (let i = 0; i < 3; i++) for (const s of [broken, riding, { phase: 'ride' } as GameState]) {
      expect(() => audio.update(s, bad, false)).not.toThrow();
    }
    const before = fake.started;
    audio.update(null, [...bad, { type: 'horn' }], false);
    expect(fake.started).toBeGreaterThan(before);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('has a voice for every figure, long and short', () => {
    for (const model of MODEL_IDS) {
      expect(heard([{ type: 'alive', model }], 1)[0], model).toBe(1);
      expect(heard([{ type: 'trick', seat: 1, figure: 0, kind: 'fire', model }], 1)[0], model).toBeGreaterThan(1);
    }
  });
});
