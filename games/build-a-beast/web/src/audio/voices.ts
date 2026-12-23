/**
 * The twelve silly voices, computed sample by sample: a buzzing (or whistling) source with a
 * pitch curve, shaped by a few moving formants like a mouth opening and closing.
 * Every voice has a long form (the figure wakes up) and a short one (its trick).
 * They are rendered when a figure first appears, so unlocking the sound stays instant.
 */
import { createRng } from '@shared/rng.ts';
import type { Synth } from '@shared/audio/synth.ts';
import type { ModelId } from '../contract.ts';

/** Points (position 0..1, value), in order. */
type Curve = readonly (readonly [number, number])[];
interface Sound {
  at: number;                  // seconds
  len: number;                 // seconds
  f: Curve;                    // Hz
  amp: Curve;                  // 0..1
  wave: 'saw' | 'pulse' | 'sine' | 'none';
  body?: number;               // the plain source, unfiltered
  breath?: number;             // noise mixed into the source
  mouth?: readonly (readonly [hz: Curve, q: number, gain: number])[];
  vibrato?: readonly [hz: number, cents: number];
  rough?: readonly [hz: number, depth: number]; // a flutter in loudness: purrs, growls, engines
}

const flat = (hz: number): Curve => [[0, hz]];
const PUFF: Curve = [[0, 0], [0.12, 1], [0.6, 0.8], [1, 0]];
const BLIP: Curve = [[0, 0], [0.06, 1], [0.7, 0.7], [1, 0]];

const quack = (at: number, len: number, hz: number): Sound => ({
  at, len, wave: 'saw', body: 0.05, amp: BLIP, f: [[0, hz * 1.12], [0.25, hz * 1.2], [1, hz * 0.8]],
  mouth: [[[[0, 700], [0.3, 1250], [1, 800]], 5, 1], [flat(2300), 7, 0.4]],
});
const honk = (at: number, len: number, hz: number): Sound[] => [hz, hz * 1.26].map((f) => ({
  at, len, wave: 'pulse', body: 0.12, amp: BLIP, f: flat(f), mouth: [[flat(900), 1.5, 0.8]],
}));
const bubble = (at: number, hz: number, amp: number): Sound => ({
  at, len: 0.11, wave: 'sine', body: 1, amp: [[0, 0], [0.1, amp], [1, 0]], f: [[0, hz], [1, hz * 1.9]],
});
const beep = (at: number, len: number, hz: number): Sound => ({
  at, len, wave: 'sine', body: 0.5, amp: BLIP, f: flat(hz),
});
const hum = (at: number, len: number, from: number, to: number): Sound => ({
  at, len, wave: 'saw', body: 0.08, amp: PUFF, f: [[0, from * 0.94], [0.2, from], [0.7, from], [1, to]],
  vibrato: [5.5, 25], mouth: [[flat(420), 3, 1], [[[0, 900], [0.6, 1300], [1, 1000]], 6, 0.5]],
});

const VOICES: Record<ModelId, readonly Sound[]> = {
  cat: [{ // mi-AAA-ow
    at: 0, len: 0.85, wave: 'saw', body: 0.06, breath: 0.05, vibrato: [6, 18],
    f: [[0, 430], [0.3, 690], [0.6, 640], [1, 380]], amp: [[0, 0], [0.12, 0.6], [0.35, 1], [0.7, 0.7], [1, 0]],
    mouth: [[[[0, 420], [0.35, 1150], [0.65, 950], [1, 420]], 4, 1], [[[0, 2500], [0.4, 1900], [1, 1000]], 6, 0.5]],
  }],
  snail: [ // a slippery bloo-oo-OOP
    { at: 0, len: 0.55, wave: 'sine', body: 0.9, vibrato: [7, 90], f: [[0, 420], [0.5, 270], [1, 330]], amp: PUFF },
    { at: 0.5, len: 0.35, wave: 'sine', body: 1, f: [[0, 290], [0.5, 420], [1, 1000]], amp: PUFF },
    { at: 0, len: 0.8, wave: 'none', breath: 0.5, f: flat(1), amp: PUFF, mouth: [[[[0, 700], [0.6, 400], [1, 1500]], 6, 0.8]] },
  ],
  duck: [quack(0, 0.16, 330), quack(0.2, 0.16, 345), quack(0.42, 0.36, 370)],
  penguin: [0, 0.2, 0.4].map((at, i): Sound => ({ // a squeaky toy trumpet, going up
    at, len: i === 2 ? 0.36 : 0.16, wave: 'pulse', body: 0.12, rough: [31, 0.45], amp: BLIP,
    f: [[0, [440, 494, 587][i]], [0.4, [523, 587, 784][i]], [1, [494, 554, 698][i]]],
    mouth: [[flat(1400), 3, 0.9], [flat(2900), 6, 0.25]],
  })),
  whale: [ // a long, lazy song
    { at: 0, len: 1.7, wave: 'sine', body: 0.8, vibrato: [4.5, 22], f: [[0, 220], [0.3, 440], [0.5, 349], [0.75, 523], [1, 262]], amp: [[0, 0], [0.12, 0.8], [0.45, 0.6], [0.7, 1], [1, 0]] },
    { at: 0, len: 1.7, wave: 'saw', vibrato: [4.5, 22], f: [[0, 220], [0.3, 440], [0.5, 349], [0.75, 523], [1, 262]], amp: PUFF, mouth: [[[[0, 400], [0.7, 900], [1, 400]], 3, 0.35]] },
  ],
  rocket: [ // whoosh, then beep-beep-BEEP
    { at: 0, len: 0.9, wave: 'none', breath: 1, f: flat(1), amp: [[0, 0], [0.55, 1], [1, 0]], mouth: [[[[0, 250], [0.7, 2400], [1, 1200]], 1.6, 1]] },
    { at: 0, len: 0.8, wave: 'sine', body: 0.5, f: [[0, 175], [1, 880]], amp: [[0, 0], [0.7, 1], [1, 0]] },
    beep(0.85, 0.1, 1047), beep(1, 0.1, 1047), beep(1.15, 0.3, 1397),
  ],
  digger: [ // chugga-chugga, honk HONK
    { at: 0, len: 1.1, wave: 'saw', body: 0.1, breath: 0.2, rough: [13, 0.8], f: [[0, 70], [0.5, 105], [1, 92]], amp: [[0, 0], [0.1, 0.8], [0.8, 0.8], [1, 0]], mouth: [[flat(320), 1.5, 1.1]] },
    ...honk(0.4, 0.16, 349), ...honk(0.64, 0.42, 349),
  ],
  elephant: [{ // pa-ROOOO
    at: 0, len: 1.15, wave: 'saw', body: 0.1, breath: 0.08, rough: [27, 0.35], vibrato: [6, 30],
    f: [[0, 330], [0.12, 440], [0.2, 430], [0.4, 784], [0.75, 740], [1, 494]], amp: [[0, 0], [0.08, 0.7], [0.18, 0.45], [0.35, 1], [0.8, 0.8], [1, 0]],
    mouth: [[[[0, 700], [0.4, 1300], [1, 900]], 2.5, 0.9], [flat(2400), 5, 0.3]],
  }],
  dragon: [ // a big yawn of a roar that ends in a hiccup
    { at: 0, len: 1.15, wave: 'saw', body: 0.12, breath: 0.35, rough: [22, 0.5], f: [[0, 120], [0.35, 220], [0.7, 185], [1, 125]], amp: [[0, 0], [0.3, 1], [0.7, 0.8], [1, 0]], mouth: [[[[0, 350], [0.4, 850], [1, 400]], 2.5, 1], [[[0, 1100], [0.4, 1700], [1, 1100]], 4, 0.45]] },
    { at: 1.25, len: 0.16, wave: 'sine', body: 0.7, f: [[0, 440], [1, 1050]], amp: PUFF },
  ],
  dinosaur: [ // rrrr-AAWK
    { at: 0, len: 0.4, wave: 'saw', body: 0.1, rough: [19, 0.8], f: [[0, 130], [1, 175]], amp: [[0, 0], [0.3, 0.6], [1, 0.3]], mouth: [[flat(520), 2.5, 1]] },
    { at: 0.38, len: 0.65, wave: 'saw', body: 0.08, breath: 0.1, vibrato: [8, 45], f: [[0, 190], [0.25, 440], [0.6, 392], [1, 210]], amp: [[0, 0], [0.15, 1], [0.6, 0.8], [1, 0]], mouth: [[[[0, 500], [0.3, 1300], [1, 600]], 3, 1], [flat(2200), 5, 0.35]] },
  ],
  octopus: [ // eight bubbles and a bloop
    ...[330, 392, 294, 440, 523, 392, 587, 698].map((hz, i) => bubble(i * 0.1, hz, 0.6 + 0.05 * i)),
    { at: 0.86, len: 0.4, wave: 'sine', body: 1, vibrato: [9, 60], f: [[0, 523], [0.4, 262], [1, 440]], amp: PUFF },
  ],
  giraffe: [hum(0, 0.3, 175, 175), hum(0.34, 0.3, 220, 220), hum(0.68, 0.7, 262, 392)], // hm, hm, hmmm?
};

/** Peak level per voice, set so that all twelve measure about the same loudness (make audio). */
const LEVEL: Record<ModelId, number> = {
  cat: 0.33, snail: 0.29, duck: 0.46, penguin: 0.44, whale: 0.235, rocket: 0.42,
  digger: 0.54, elephant: 0.35, dragon: 0.69, dinosaur: 0.44, octopus: 0.28, giraffe: 0.42,
};
const SHORT = 0.42; // how much faster the short form is spoken

function read(c: Curve, u: number, log: boolean): number {
  let i = 0;
  while (i < c.length - 1 && c[i + 1][0] <= u) i++;
  const a = c[i], b = c[Math.min(i + 1, c.length - 1)];
  if (b[0] <= a[0]) return a[1];
  const k = Math.max(0, Math.min(1, (u - a[0]) / (b[0] - a[0])));
  return log ? a[1] * (b[1] / a[1]) ** k : a[1] + (b[1] - a[1]) * k * k * (3 - 2 * k);
}
/** Rounds off the corner of a saw's jump, which would otherwise alias into a rasp. */
function corner(phase: number, dt: number): number {
  if (phase < dt) { const x = phase / dt; return x + x - x * x - 1; }
  if (phase > 1 - dt) { const x = (phase - 1) / dt; return x * x + x + x + 1; }
  return 0;
}
const CONTROL = 32; // samples between looks at the curves

function render(d: Float32Array, rate: number, s: Sound, stretch: number, random: () => number): void {
  const from = Math.floor(s.at * stretch * rate);
  const n = Math.min(d.length - from, Math.floor(s.len * stretch * rate));
  const mouth = (s.mouth ?? []).map(([hz, q, gain]) => ({ hz, k: 1 / q, gain: gain / q, a1: 0, a2: 0, a3: 0, x: 0, y: 0 }));
  let phase = 0, dt = 0, amp = 0, step = 0;
  for (let i = 0; i < n; i++) {
    if (i % CONTROL === 0) {
      const u = i / n, sec = i / rate;
      let hz = read(s.f, u, true);
      if (s.vibrato) hz *= 2 ** ((s.vibrato[1] / 1200) * Math.sin(2 * Math.PI * s.vibrato[0] * sec));
      dt = Math.min(0.45, hz / rate);
      let next = read(s.amp, Math.min(1, (i + CONTROL) / n), false);
      if (s.rough) next *= 1 - s.rough[1] * (0.5 + 0.5 * Math.cos(2 * Math.PI * s.rough[0] * sec));
      step = (next - amp) / CONTROL;
      for (const m of mouth) {
        const g = Math.tan(Math.PI * Math.min(0.45, read(m.hz, u, true) / rate));
        m.a1 = 1 / (1 + g * (g + m.k));
        m.a2 = g * m.a1;
        m.a3 = g * m.a2;
      }
    }
    phase += dt;
    if (phase >= 1) phase -= 1;
    let src = 0;
    if (s.wave === 'sine') src = Math.sin(2 * Math.PI * phase);
    else if (s.wave !== 'none') {
      src = 2 * phase - 1 - corner(phase, dt);
      if (s.wave === 'pulse') { const half = (phase + 0.36) % 1; src -= 2 * half - 1 - corner(half, dt); }
    }
    if (s.breath) src += s.breath * (random() * 2 - 1);
    let y = (s.body ?? 0) * src;
    for (const m of mouth) { // band-pass, stable while it moves
      const v3 = src - m.y;
      const v1 = m.a1 * m.x + m.a2 * v3;
      const v2 = m.y + m.a2 * m.x + m.a3 * v3;
      m.x = 2 * v1 - m.x;
      m.y = 2 * v2 - m.y;
      y += v1 * m.gain * 2;
    }
    amp += step;
    d[from + i] += y * amp;
  }
}

export class Voices {
  private readonly known = new Set<string>();
  constructor(private readonly synth: Synth) {}

  /** Makes this figure's voice ready, so that it can speak without a hitch. */
  prepare(id: ModelId): void {
    const sounds = VOICES[id];
    if (!sounds || this.known.has(id)) return;
    this.known.add(id);
    const seconds = Math.max(...sounds.map((s) => s.at + s.len));
    for (const [key, stretch] of [[id, 1], [`${id}!`, SHORT]] as const) {
      this.synth.bake(`voice ${key}`, seconds * stretch + 0.02, (d, rate) => {
        const random = createRng(31);
        for (const s of sounds) render(d, rate, s, stretch, random);
      });
    }
  }
  say(id: ModelId, o: { short?: boolean; rate?: number; gain?: number; pan?: number; delay?: number } = {}): void {
    this.prepare(id);
    this.synth.sample(`voice ${id}${o.short ? '!' : ''}`, {
      rate: o.rate ?? 1, gain: LEVEL[id] * (o.gain ?? 1), pan: o.pan ?? 0, delay: o.delay ?? 0, send: 0.2, priority: 3,
    });
  }
}
