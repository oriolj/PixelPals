/**
 * A small synthesizer on WebAudio, shared by every web game. No samples: each
 * sound is oscillators, noise, or a buffer the game computes (`bake`).
 *
 *   voices -> bus `sfx` ----------------------> mix -> limiter -> soft clip -> mute -> out
 *   voices -> bus `music` (level, duck) ------/
 *        \-> each bus's send -> reverb -------/
 *
 * Live: `new Synth()`, then `unlock()` from a button press. The AudioContext is
 * created there, so constructing a Synth is always safe.
 * Offline (measuring, tests): `new Synth(offlineContext)`, and call `tick()` as time passes.
 *
 * Without an audio device, or before unlock(), every method is a silent no-op.
 */
import { createRng } from '../rng.ts';

export type Bus = 'sfx' | 'music';
export type NoiseColor = 'white' | 'brown';

export interface VoiceOpts {
  at?: number;        // absolute context time; default now
  delay?: number;     // seconds after `at`
  gain?: number;      // peak, linear
  attack?: number;    // seconds
  hold?: number;      // seconds at the peak
  decay?: number;     // seconds from the peak to -60 dB
  pan?: number;       // -1..1
  send?: number;      // 0..1 into the reverb
  bus?: Bus;
  priority?: number;  // when voices run out, lower ones are stolen first (default 1)
  filter?: BiquadFilterType;
  cutoff?: number;    // Hz; set it to insert the filter
  cutoffTo?: number;  // glides there over the voice's length
  q?: number;
}
/** One oscillator of a tone. `decay` (0..1) scales the tone's own decay. */
export interface Partial_ { ratio: number; gain: number; decay?: number; type?: OscillatorType }
export interface ToneOpts extends VoiceOpts {
  freq: number;
  type?: OscillatorType;
  partials?: readonly Partial_[];
  glideTo?: number;   // Hz
  glideTime?: number; // seconds; default the whole voice
  vibrato?: { rate: number; depth: number }; // depth in cents
}
export interface NoiseOpts extends VoiceOpts { color?: NoiseColor }
export interface SampleOpts extends VoiceOpts { rate?: number }
export interface LoopOpts {
  source: NoiseColor | { baked: string };
  filter?: BiquadFilterType;
  cutoff?: number;
  q?: number;
  send?: number;
  bus?: Bus;
}
export interface LoopParams { gain?: number; cutoff?: number; q?: number; rate?: number; pan?: number }
/** A looped voice. It starts silent; move it with set(). */
export interface Loop { set(p: LoopParams, smooth?: number): void; stop(fade?: number): void }

export interface SynthOpts {
  maxSources?: number;    // oscillators + buffers sounding at once
  musicLevel?: number;
  limiter?: boolean;      // false only to measure the mix before the limiter
}

export const midiHz = (m: number): number => 440 * 2 ** ((m - 69) / 12);
export const dbGain = (db: number): number => 10 ** (db / 20);

/** Adds g * sin(w * n) * exp(-n / tau) from `at` on, as a two-term recurrence: no sin or exp per sample. */
export function addRing(d: Float32Array, at: number, w: number, tau: number, g: number): void {
  const q = Math.exp(-1 / tau), c = 2 * q * Math.cos(w), q2 = q * q;
  let before = 0, y = g * q * Math.sin(w);
  for (let i = at + 1; i < d.length; i++) {
    d[i] += y;
    const next = c * y - q2 * before;
    before = y;
    y = next;
  }
}
/** Folds the tail over the head so the buffer loops without a click. */
export function seamless(raw: Float32Array, length: number): Float32Array {
  const fade = raw.length - length;
  const out = raw.slice(0, length);
  for (let i = 0; i < fade; i++) {
    const k = (i / fade) * (Math.PI / 2);
    out[i] = raw[i] * Math.sin(k) + raw[length + i] * Math.cos(k);
  }
  return out;
}
/** Noise that loops cleanly, peak 1. */
export function loopNoise(color: NoiseColor, length: number, random: () => number): Float32Array {
  const raw = new Float32Array(length + Math.floor(length / 8));
  let low = 0;
  for (let i = 0; i < raw.length; i++) {
    const w = random() * 2 - 1;
    low = low * 0.985 + w * 0.12;
    raw[i] = color === 'white' ? w : low;
  }
  return normalize(seamless(raw, length));
}
export function normalize(d: Float32Array, peak = 1): Float32Array {
  let max = 0;
  for (const v of d) max = Math.max(max, Math.abs(v));
  if (max > 0) for (let i = 0; i < d.length; i++) d[i] *= peak / max;
  return d;
}

const THRESHOLD = -9;
const RATIO = 12;
/** Browsers add this make-up gain to a DynamicsCompressor on their own; we undo it. */
const MAKEUP_UNDO = dbGain(THRESHOLD * (1 - 1 / RATIO) * 0.6);
const KNEE = 0.6;
/** Straight up to KNEE, then bends; the output can never pass ~0.845 (-1.46 dBFS). */
export function clipCurve(points = 4097): Float32Array<ArrayBuffer> {
  const c = new Float32Array(points);
  for (let i = 0; i < points; i++) {
    const x = (i / (points - 1)) * 2 - 1;
    const a = Math.abs(x);
    c[i] = Math.sign(x) * (a <= KNEE ? a : KNEE + 0.27 * Math.tanh((a - KNEE) / 0.27));
  }
  return c;
}

const PRIME_MS = 400;
const TICK_MS = 25;
const REVERB_SECONDS = 1.6;
const REVERB_LEVEL = 0.5;
const STEPS_PER_BEAT = 4;
const LOOK_AHEAD = 0.2; // seconds of music scheduled in advance
const TAIL = 0.02;

interface Voice { out: GainNode; sources: AudioScheduledSourceNode[]; start: number; end: number; priority: number }
interface BusNodes { input: GainNode; send: GainNode; level: GainNode; duck: GainNode; sendLevel: GainNode; sendDuck: GainNode }
interface Graph {
  ctx: BaseAudioContext;
  buses: Record<Bus, BusNodes>;
  mute: GainNode;
  noise: Record<NoiseColor, AudioBuffer>;
  baked: Map<string, AudioBuffer>;
}

export class Synth {
  private graph: Graph | null = null;
  private readonly live: boolean;
  private failed = false;
  private muted = false;
  private voices: Voice[] = [];
  private readonly gates = new Map<string, number>();
  private readonly recipes = new Map<string, { seconds: number; loop: boolean; make: (d: Float32Array, rate: number) => void }>();
  private readonly sequencers = new Set<Sequencer>();
  private readonly wake: (() => void)[] = [];
  private readonly random = createRng(1);
  private primedUntil = 0;
  private timer: ReturnType<typeof setInterval> | undefined;
  private duckUntil = 0;
  private duckDb = 0;
  private readonly opts: Required<SynthOpts>;
  private readonly onVisibility = (): void => this.followPage();

  constructor(ctx?: BaseAudioContext, opts: SynthOpts = {}) {
    this.opts = { maxSources: 72, musicLevel: 1, limiter: true, ...opts };
    this.live = !ctx;
    if (ctx) this.graph = this.build(ctx);
  }

  /** Call from a button press; harmless to call again (it retries a blocked start). */
  unlock(): void {
    if (!this.live || this.failed) return;
    if (!this.graph) {
      try {
        this.graph = this.build(new AudioContext({ latencyHint: 'interactive' }));
      } catch {
        this.failed = true; // no WebAudio or no device: the game goes on without sound
        return;
      }
      // Sounds asked for by this same press are queued until the context starts.
      this.primedUntil = performance.now() + PRIME_MS;
      this.timer = setInterval(() => this.tick(), TICK_MS);
      if (typeof document !== 'undefined') document.addEventListener('visibilitychange', this.onVisibility);
      this.wake.splice(0).forEach((f) => f());
    }
    this.followPage();
  }

  /** Runs f as soon as there is a context: now, or inside the first unlock(). */
  whenReady(f: () => void): void {
    if (this.graph) f(); else this.wake.push(f);
  }

  /** True when a sound asked for now would be heard on time. */
  get running(): boolean {
    const ctx = this.graph?.ctx;
    if (!ctx) return false;
    return !this.live || ctx.state === 'running' || performance.now() < this.primedUntil;
  }
  get now(): number { return this.graph?.ctx.currentTime ?? 0; }

  setMuted(on: boolean): void {
    this.muted = on;
    if (this.graph) this.graph.mute.gain.setTargetAtTime(on ? 0 : 1, this.now, 0.02);
  }

  setLevel(bus: Bus, level: number, smooth = 0.1): void {
    const b = this.graph?.buses[bus];
    if (!b) return;
    b.level.gain.setTargetAtTime(level, this.now, smooth);
    b.sendLevel.gain.setTargetAtTime(level, this.now, smooth);
  }

  /** Lowers the music by `db` for `seconds`, so a big moment stands out. */
  duck(db: number, seconds: number): void {
    const music = this.graph?.buses.music;
    if (!music || !this.running) return;
    const now = this.now;
    const active = now < this.duckUntil;
    this.duckDb = active ? Math.max(this.duckDb, Math.abs(db)) : Math.abs(db);
    this.duckUntil = Math.max(this.duckUntil, now + seconds);
    for (const g of [music.duck.gain, music.sendDuck.gain]) {
      g.cancelScheduledValues(now);
      g.setTargetAtTime(dbGain(-this.duckDb), now, 0.04);
      g.setTargetAtTime(1, this.duckUntil, 0.35);
    }
  }

  /** Rate limiter: true at most once per `gap` seconds for each key. */
  allow(key: string, gap: number): boolean {
    const now = this.now;
    const last = this.gates.get(key);
    if (last !== undefined && now - last < gap) return false;
    this.gates.set(key, now);
    return true;
  }

  /** Defines a computed sound. `loop` makes it seamless for loop(). It is rendered once, at unlock. */
  bake(key: string, seconds: number, make: (data: Float32Array, rate: number) => void, loop = false): void {
    this.recipes.set(key, { seconds, loop, make });
    this.whenReady(() => { this.baked(key); });
  }

  tone(o: ToneOpts): void {
    const partials = o.partials ?? [{ ratio: 1, gain: 1 }];
    this.voice(o, partials.length, (ctx, dest, t, length, env) => {
      const nyquist = ctx.sampleRate / 2;
      return partials.filter((p) => o.freq * p.ratio < nyquist).map((p) => {
        const osc = ctx.createOscillator();
        osc.type = p.type ?? o.type ?? 'sine';
        osc.frequency.setValueAtTime(o.freq * p.ratio, t);
        if (o.glideTo) osc.frequency.exponentialRampToValueAtTime(Math.min(nyquist, o.glideTo * p.ratio), t + (o.glideTime ?? length));
        if (o.vibrato) {
          const lfo = ctx.createOscillator();
          const depth = ctx.createGain();
          lfo.frequency.value = o.vibrato.rate;
          depth.gain.value = o.vibrato.depth;
          lfo.connect(depth).connect(osc.detune);
          lfo.start(t);
          lfo.stop(t + length + TAIL);
        }
        osc.connect(env(p.gain, p.decay ?? 1)).connect(dest);
        return osc;
      });
    });
  }

  noise(o: NoiseOpts): void {
    this.voice(o, 1, (ctx, dest, _t, _l, env) => {
      const src = ctx.createBufferSource();
      src.buffer = this.graph!.noise[o.color ?? 'white'];
      src.loop = true;
      src.connect(env(1, 1)).connect(dest);
      return [src];
    });
  }

  /** Plays a baked sound. Its own shape is the envelope unless you pass `decay`. */
  sample(key: string, o: SampleOpts = {}): void {
    const buffer = this.baked(key);
    if (!buffer) return;
    const rate = o.rate ?? 1;
    const shaped = o.decay === undefined ? { attack: 0.0005, hold: buffer.duration / rate, decay: 0.01, ...o } : o;
    this.voice(shaped, 1, (ctx, dest, _t, _l, env) => {
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.playbackRate.value = rate;
      src.connect(env(1, 1)).connect(dest);
      return [src];
    });
  }

  loop(o: LoopOpts): Loop {
    const g = this.graph;
    if (!g) return { set() {}, stop() {} };
    const { ctx } = g;
    const src = ctx.createBufferSource();
    src.buffer = typeof o.source === 'object' ? this.baked(o.source.baked) : g.noise[o.source];
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = o.filter ?? 'lowpass';
    filter.frequency.value = o.cutoff ?? ctx.sampleRate / 2;
    filter.Q.value = o.q ?? 0.7;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const pan = ctx.createStereoPanner();
    src.connect(filter).connect(gain).connect(pan);
    this.route(pan, o.bus ?? 'sfx', o.send ?? 0);
    src.start();
    return {
      set: (p, smooth = 0.05) => {
        const move = (param: AudioParam, v: number | undefined): void => {
          if (v !== undefined && Number.isFinite(v)) param.setTargetAtTime(v, ctx.currentTime, smooth);
        };
        move(gain.gain, p.gain);
        move(filter.frequency, p.cutoff);
        move(filter.Q, p.q);
        move(pan.pan, p.pan);
        move(src.playbackRate, p.rate);
      },
      stop: (fade = 0.1) => {
        gain.gain.setTargetAtTime(0, ctx.currentTime, fade / 4);
        src.stop(ctx.currentTime + fade * 2);
        src.onended = () => pan.disconnect();
      },
    };
  }

  sequencer(o: SequencerOpts): Sequencer {
    const s = new Sequencer(this, o);
    this.sequencers.add(s);
    return s;
  }

  /** Schedules the music that is due. Runs by itself when live; extra calls are free. */
  tick(): void {
    if (this.running) for (const s of this.sequencers) s.tick();
  }

  get activeSources(): number {
    const now = this.now;
    return this.voices.reduce((n, v) => n + (v.end > now ? v.sources.length : 0), 0);
  }

  dispose(): void {
    clearInterval(this.timer);
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', this.onVisibility);
    const ctx = this.graph?.ctx;
    this.graph = null;
    this.failed = true;
    this.sequencers.clear();
    if (this.live && ctx) void (ctx as AudioContext).close().catch(() => {});
  }

  // ---- inside --------------------------------------------------------------

  /** A hidden page stops the clock, so music resumes exactly where it was. */
  private followPage(): void {
    const ctx = this.graph?.ctx as AudioContext | undefined;
    if (!ctx || !this.live || ctx.state === 'closed') return;
    const hidden = typeof document !== 'undefined' && document.hidden;
    if (hidden) void ctx.suspend().catch(() => {});
    else if (ctx.state !== 'running') void ctx.resume().catch(() => {});
  }

  private baked(key: string): AudioBuffer | null {
    const g = this.graph;
    const recipe = this.recipes.get(key);
    if (!g || !recipe) return null;
    let buffer = g.baked.get(key);
    if (!buffer) {
      const rate = g.ctx.sampleRate;
      const length = Math.floor(recipe.seconds * rate);
      const raw = new Float32Array(recipe.loop ? Math.floor(length * 1.125) : length);
      recipe.make(raw, rate);
      buffer = toBuffer(g.ctx, [normalize(recipe.loop ? seamless(raw, length) : raw)]);
      g.baked.set(key, buffer);
    }
    return buffer;
  }

  private route(node: AudioNode, bus: Bus, send: number): void {
    const { ctx, buses } = this.graph!;
    node.connect(buses[bus].input);
    if (send > 0) {
      const s = ctx.createGain();
      s.gain.value = send;
      node.connect(s).connect(buses[bus].send);
    }
  }

  private voice(
    o: VoiceOpts, cost: number,
    make: (ctx: BaseAudioContext, dest: AudioNode, t: number, length: number,
      env: (gain: number, decay: number) => GainNode) => AudioScheduledSourceNode[],
  ): void {
    if (!this.graph || !this.running) return;
    const { ctx } = this.graph;
    const priority = o.priority ?? 1;
    if (!this.makeRoom(cost, priority)) return;
    const t = Math.max(ctx.currentTime, o.at ?? 0) + (o.delay ?? 0);
    const attack = Math.max(0.001, o.attack ?? 0.003);
    const hold = o.hold ?? 0;
    const decay = Math.max(0.005, o.decay ?? 0.3);
    const length = attack + hold + decay;
    const peak = Math.max(1e-5, o.gain ?? 0.2);

    const out = ctx.createGain();
    let head: AudioNode = out;
    if (o.cutoff !== undefined) {
      const f = ctx.createBiquadFilter();
      f.type = o.filter ?? 'lowpass';
      f.Q.value = o.q ?? 0.7;
      f.frequency.setValueAtTime(o.cutoff, t);
      if (o.cutoffTo) f.frequency.exponentialRampToValueAtTime(o.cutoffTo, t + length);
      f.connect(out);
      head = f;
    }
    const pan = ctx.createStereoPanner();
    pan.pan.value = Math.max(-1, Math.min(1, o.pan ?? 0));
    out.connect(pan);
    this.route(pan, o.bus ?? 'sfx', o.send ?? 0);

    const sources = make(ctx, head, t, length, (gain, k) => {
      const g = ctx.createGain();
      const top = Math.max(1e-6, peak * gain);
      const end = t + attack + hold + decay * k;
      g.gain.value = 0; // not the default 1: a source can start a fraction of a sample before `t`, a loud click
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(top, t + attack);
      if (hold > 0) g.gain.setValueAtTime(top, t + attack + hold);
      g.gain.exponentialRampToValueAtTime(top * 0.001, end);
      g.gain.linearRampToValueAtTime(0, end + TAIL / 2);
      return g;
    });
    const end = t + length + TAIL;
    if (!sources.length) { pan.disconnect(); return; }
    let left = sources.length;
    for (const s of sources) {
      // Noise starts at a random spot so repeats differ; oscillators take no offset.
      if ('playbackRate' in s && (s as AudioBufferSourceNode).loop) (s as AudioBufferSourceNode).start(t, this.random());
      else s.start(t);
      s.stop(end);
      s.onended = () => { if (--left === 0) pan.disconnect(); };
    }
    this.voices.push({ out, sources, start: t, end, priority });
  }

  /** Frees sources by fading the least important, oldest voice. False = drop the new one. */
  private makeRoom(cost: number, priority: number): boolean {
    const now = this.now;
    this.voices = this.voices.filter((v) => v.end > now);
    let used = this.activeSources;
    while (used + cost > this.opts.maxSources) {
      let victim: Voice | null = null;
      for (const v of this.voices) {
        if (v.priority > priority) continue;
        if (!victim || v.priority < victim.priority || (v.priority === victim.priority && v.start < victim.start)) victim = v;
      }
      if (!victim) return false;
      victim.out.gain.setTargetAtTime(0, now, 0.008);
      for (const s of victim.sources) s.stop(now + 0.05);
      this.voices.splice(this.voices.indexOf(victim), 1);
      used -= victim.sources.length;
    }
    return true;
  }

  private build(ctx: BaseAudioContext): Graph {
    const gain = (v: number): GainNode => { const g = ctx.createGain(); g.gain.value = v; return g; };
    const mix = gain(1);
    const mute = gain(this.muted ? 0 : 1);
    if (this.opts.limiter) {
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = THRESHOLD;
      comp.knee.value = 0;
      comp.ratio.value = RATIO;
      comp.attack.value = 0.002;
      comp.release.value = 0.15;
      const clip = ctx.createWaveShaper(); // catches what gets past the compressor's attack
      clip.curve = clipCurve();
      const wet = gain(0);
      mix.connect(comp).connect(gain(MAKEUP_UNDO)).connect(wet).connect(clip).connect(mute);
      // Chromium's compressor starts shut and takes a moment to open, which would swallow
      // the very first sound. Go around it until then.
      const dry = gain(1);
      mix.connect(dry).connect(clip);
      const from = ctx.currentTime + 0.8;
      for (const [node, to] of [[dry, 0], [wet, 1]] as const) {
        node.gain.setValueAtTime(1 - to, from);
        node.gain.linearRampToValueAtTime(to, from + 0.02);
      }
    } else mix.connect(mute);
    mute.connect(ctx.destination);

    const reverb = ctx.createConvolver();
    reverb.buffer = this.impulse(ctx);
    reverb.connect(gain(REVERB_LEVEL)).connect(mix);

    const bus = (level: number): BusNodes => {
      const b = { input: gain(1), send: gain(1), level: gain(level), duck: gain(1), sendLevel: gain(level), sendDuck: gain(1) };
      b.input.connect(b.level).connect(b.duck).connect(mix);
      b.send.connect(b.sendLevel).connect(b.sendDuck).connect(reverb);
      return b;
    };
    const n = Math.floor(ctx.sampleRate * 2);
    return {
      ctx, mute, baked: new Map(),
      buses: { sfx: bus(1), music: bus(this.opts.musicLevel) },
      noise: {
        white: toBuffer(ctx, [loopNoise('white', n, createRng(11))]),
        brown: toBuffer(ctx, [loopNoise('brown', n, createRng(12))]),
      },
    };
  }

  /** A soft room: decaying noise, a different one per ear, darker as it fades. */
  private impulse(ctx: BaseAudioContext): AudioBuffer {
    const n = Math.floor(ctx.sampleRate * REVERB_SECONDS);
    const channel = (seed: number): Float32Array => {
      const r = createRng(seed);
      const d = new Float32Array(n);
      let y = 0;
      for (let i = 0; i < n; i++) {
        const k = i / n;
        y += (r() * 2 - 1 - y) * (0.65 - 0.5 * k);
        d[i] = y * Math.min(1, i / (0.004 * ctx.sampleRate)) * Math.exp(-6.2 * k) * (1 - k);
      }
      return d;
    };
    return toBuffer(ctx, [channel(21), channel(22)]);
  }
}

function toBuffer(ctx: BaseAudioContext, channels: Float32Array[]): AudioBuffer {
  const b = ctx.createBuffer(channels.length, channels[0].length, ctx.sampleRate);
  channels.forEach((c, i) => b.getChannelData(i).set(c));
  return b;
}

export interface SequencerOpts {
  bpm: number;
  swing?: number;        // 0..0.5, how late every second step is
  /** Schedule this step's notes at `time`. `step` counts up from 0 since start(). */
  onStep: (step: number, time: number, stepSeconds: number) => void;
}

/** Plays steps on the audio clock, not on frames, so slow frames never bend the beat. */
export class Sequencer {
  bpm: number;
  swing: number;
  private step = 0;
  private next = -1; // time of the next step; -1 = stopped
  constructor(private readonly synth: Synth, private readonly o: SequencerOpts) {
    this.bpm = o.bpm;
    this.swing = o.swing ?? 0;
  }
  get playing(): boolean { return this.next >= 0; }
  start(delay = 0.05): void { this.step = 0; this.next = this.synth.now + delay; }
  stop(): void { this.next = -1; }
  /** From inside onStep: the current step becomes step 0 of something new. */
  rewind(): void { this.step = 0; }
  tick(): void {
    if (!this.playing) return;
    const now = this.synth.now;
    while (this.playing && this.next < now + LOOK_AHEAD) {
      const seconds = 60 / this.bpm / STEPS_PER_BEAT;
      // After a long stall the missed steps are skipped, never played in a burst.
      if (this.next >= now - 0.01) this.o.onStep(this.step, this.next + (this.step % 2 ? this.swing * seconds : 0), seconds);
      this.next += seconds;
      this.step++;
    }
  }
}
