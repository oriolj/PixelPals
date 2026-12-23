import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Synth } from '@shared/audio/synth.ts';
import { audioCues, audioState, BPM, createAudio, createAudioOn, SONGS, tuneSeconds } from '../src/audio.ts';
import { FOSSILS, LAMPS, MINERALS, type BoneKind, type GameEvent, type GameState, type Phase } from '../src/contract.ts';

/** Enough of WebAudio to run the real code: it counts sources and throws on bad numbers, as browsers do. */
class FakeContext {
  currentTime = 0;
  sampleRate = 8000;
  destination = this.node();
  started = 0;
  /** Frequencies set on oscillators, in order. */
  pitches: number[] = [];
  private ok(...n: number[]): void { for (const v of n) if (!Number.isFinite(v)) throw new TypeError(`not finite: ${v}`); }
  private param(seen?: (v: number) => void): AudioParam {
    const time = (v: number, t: number): void => { this.ok(v, t); if (t < 0) throw new RangeError('time'); };
    let value = 0;
    const ok = (v: number): void => this.ok(v);
    return {
      get value() { return value; }, set value(v: number) { ok(v); value = v; },
      setValueAtTime: (v: number, t: number) => { time(v, t); seen?.(v); }, linearRampToValueAtTime: time,
      exponentialRampToValueAtTime: (v: number, t: number) => { time(v, t); if (v <= 0) throw new RangeError('exponential to 0'); },
      setTargetAtTime: (v: number, t: number, k: number) => { time(v, t); this.ok(k); },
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
  createOscillator() { return this.source({ frequency: this.param((v) => this.pitches.push(v)), detune: this.param() }); }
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

const at = { c: 3, r: 2, x: 3, y: 2 };
/** One of every event; a missing type does not compile. */
const EVENTS: { [K in GameEvent['type']]: Extract<GameEvent, { type: K }> } = {
  hit: { type: 'hit', who: 1, cell: 1, ...at }, dig: { type: 'dig', who: 2, cell: 2, ...at },
  clonk: { type: 'clonk', kid: 0, ...at }, whack: { type: 'whack', kid: 1, ...at }, jump: { type: 'jump', kid: 0 },
  land: { type: 'land', kid: 0, ...at }, balloon: { type: 'balloon', kid: 0 }, splash: { type: 'splash', kid: 0, ...at },
  reveal: { type: 'reveal', id: 0, ...at }, vein: { type: 'vein', gem: 'ruby', ...at }, pickup: { type: 'pickup', kid: 0, ...at },
  bank: { type: 'bank', kid: 0, gem: 'gold', ...at }, wake: { type: 'wake', kid: 0, animal: 'wolf', ...at },
  bone: { type: 'bone', depth: 0, piece: 0, bone: 'shell', count: 1, ...at },
  fuse: { type: 'fuse', id: 0, by: 1, seconds: 1.7, chain: 0, ...at }, boom: { type: 'boom', id: 0, by: 1, chain: 0, broken: 9, ...at }, tumble: { type: 'tumble', seat: 1, ...at },
  cave: { type: 'cave', kind: 'lake', ...at },
  rail: { type: 'rail', perfect: false, combo: 0, ...at }, bell: { type: 'bell' }, cartBump: { type: 'cartBump' },
  mole: { type: 'mole', ...at }, lamp: { type: 'lamp', count: 1 }, gate: { type: 'gate' }, phase: { type: 'phase', phase: 'dig', depth: 0 },
  reach: { type: 'reach', kid: 0 }, grab: { type: 'grab', kid: 0, gem: 'gold', s: 0 }, net: { type: 'net', kid: 0, gem: 'gold', s: 0 },
  star: { type: 'star', s: 0, x: 0 }, bumper: { type: 'bumper', s: 0, x: 0 }, fork: { type: 'fork', side: 1, zone: 'lake' },
  crest: { type: 'crest' }, place: { type: 'place', seat: 0, index: 0, block: 'gold' }, crown: { type: 'crown' }, pop: { type: 'pop', seat: 0 },
};

let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => { warn = vi.spyOn(console, 'warn').mockImplementation(() => {}); });
afterEach(() => { vi.restoreAllMocks(); });

/** Plays `e(frame)` in a silent moment of each frame; returns how many frames made a sound. */
function count(frames: number, e: (f: number) => GameEvent[], state = audioState('dig')): number {
  const { fake, audio } = make();
  let sounds = 0;
  for (let f = 0; f < frames; f++) {
    fake.currentTime = f / 60;
    audio.update(state, [], false);
    const before = fake.started;
    audio.update(state, e(f), false);
    if (fake.started > before) sounds++;
  }
  return sounds;
}
/** The highest pitch an event asks for first. */
function pitches(events: GameEvent[]): number[] {
  const { fake, audio } = make();
  return events.map((e, i) => {
    fake.currentTime = i;
    audio.update(audioState('dig'), [], false);
    const from = fake.pitches.length;
    audio.update(audioState('dig'), [e], false);
    return fake.pitches[from + (e.type === 'rail' ? 4 : 0)];
  });
}

describe('treasure mine audio', () => {
  it('is silent and safe where WebAudio does not exist', () => {
    const audio = createAudio();
    audio.unlock();
    audio.setMuted(true);
    for (const cue of audioCues()) for (let f = 0; f < 10; f++) cue.drive(audio, f / 60, f);
    expect(warn).not.toHaveBeenCalled();
  });

  it('plays every cue without a bad number or too many voices', () => {
    for (const cue of audioCues()) {
      const { fake, synth, audio } = make();
      for (let f = 0; f < Math.min(cue.seconds, 12) * 60; f++) {
        fake.currentTime = f / 60;
        cue.drive(audio, f / 60, f);
        expect(synth.activeSources, cue.name).toBeLessThanOrEqual(72);
      }
    }
    expect(warn).not.toHaveBeenCalled();
  });

  it('answers every event, in every phase', () => {
    for (const phase of ['dig', 'descend', 'ride', 'room', 'party'] as Phase[]) {
      for (const e of Object.values(EVENTS)) expect(count(1, () => [e], audioState(phase)), `${e.type} in ${phase}`).toBe(1);
    }
    expect(warn).not.toHaveBeenCalled();
  });

  it('has music in every phase and depth, each its own', () => {
    const heard = new Set<string>();
    const states = [null, ...[0, 1, 2].map((d) => audioState('dig', d)), ...(['descend', 'ride', 'room', 'party'] as const).map((p) => audioState(p))];
    for (const s of states) {
      const { fake, audio } = make();
      for (let f = 0; f < 240; f++) { fake.currentTime = f / 60; audio.update(s, [], false); }
      expect(fake.pitches.length).toBeGreaterThan(10);
      heard.add(fake.pitches.map(Math.round).join());
    }
    expect(heard.size).toBe(states.length);
  });

  it('keeps the long tunes long, and in the key the children play in', () => {
    for (const d of ['depth0', 'depth1', 'depth2'] as const) expect(tuneSeconds(d)).toBeGreaterThan(50);
    expect(tuneSeconds('ride')).toBeGreaterThan(35);
    expect(BPM.ride).toBeGreaterThan(BPM.party);
    // A's tune borrows the G of its flat seventh chord.
    const scales = { G: [7, 9, 11, 0, 2, 4, 6], D: [2, 4, 6, 7, 9, 11, 1], A: [9, 11, 1, 2, 4, 6, 8, 7] };
    for (const [name, s] of Object.entries(SONGS)) {
      for (const b of s.bars) for (const n of b.notes) if (n !== null) expect(scales[s.key], name).toContain(n % 12);
    }
  });

  it('limits mashing, per child', () => {
    for (const [e, most] of [
      [EVENTS.hit, 10], [EVENTS.dig, 11], [EVENTS.clonk, 5], [EVENTS.rail, 11], [EVENTS.place, 14], [EVENTS.pop, 10], [EVENTS.reach, 7],
      [EVENTS.jump, 7], [EVENTS.whack, 6], [EVENTS.bell, 6], [EVENTS.balloon, 3], [EVENTS.splash, 4],
    ] as const) expect(count(60, () => [e]), e.type).toBeLessThanOrEqual(most);
    const { fake, audio } = make(); // one child never uses up the other's turn
    audio.update(audioState('ride'), [{ type: 'reach', kid: 0 }], false);
    const before = fake.started;
    audio.update(audioState('ride'), [{ type: 'reach', kid: 1 }], false);
    expect(fake.started).toBeGreaterThan(before);
  });

  it('gives every mineral and every bone its own sound', () => {
    const heard = (e: GameEvent): string => {
      const { fake, audio } = make();
      audio.update(audioState('dig'), [], false);
      const from = fake.pitches.length;
      audio.update(audioState('dig'), [e], false);
      return `${fake.started}:${fake.pitches.slice(from).map(Math.round).join()}`;
    };
    expect(new Set(MINERALS.map((gem) => heard({ ...EVENTS.vein, gem }))).size).toBe(MINERALS.length);
    const bones = new Set<BoneKind>(FOSSILS.flatMap((f) => [...f.pieces]));
    expect(new Set([...bones].map((bone) => heard({ ...EVENTS.bone, bone }))).size).toBe(bones.size);
  });

  it('climbs with the lamps and with the combo', () => {
    const rising = (p: number[]): void => p.forEach((v, i) => { if (i) expect(v).toBeGreaterThan(p[i - 1]); });
    const lamps = pitches(Array.from({ length: LAMPS }, (_, i) => ({ type: 'lamp', count: i + 1 })));
    rising(lamps);
    expect(lamps.length).toBe(12);
    expect(lamps[LAMPS - 1] / lamps[5]).toBeCloseTo(2); // home, an octave over the root
    rising(pitches(Array.from({ length: 9 }, (_, i) => ({ type: 'rail', c: 3, r: 2, perfect: true, combo: i + 1 }))));
  });

  it('survives a broken state and broken events, and still plays the good ones', () => {
    const { fake, audio } = make();
    const bad = audioState('ride', NaN);
    Object.assign(bad.ride, { s: NaN, speed: NaN, tilt: NaN, x: NaN, hop: NaN });
    Object.assign(bad.cart, { x: NaN, speed: NaN, wheel: NaN });
    const junk = [
      { type: 'pickup', kid: 9, x: NaN }, { type: 'dig', who: 1, cell: 1, c: NaN }, { type: 'lamp', count: NaN },
      { type: 'rail', c: 1, perfect: true, combo: NaN }, { type: 'nonsense' },
    ] as unknown as GameEvent[];
    for (const s of [bad, { ...bad, phase: 'dig' }, { phase: 'room' }, { phase: 'nonsense' }] as GameState[]) {
      expect(() => audio.update(s, junk, false)).not.toThrow();
    }
    expect(warn.mock.calls.length).toBeLessThanOrEqual(1);
    fake.currentTime = 1;
    const before = fake.started;
    audio.update(audioState('dig'), [...junk, { type: 'gate' }], false);
    expect(fake.started).toBeGreaterThan(before + 10);
  });
});
