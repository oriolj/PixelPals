/** What tools/render-audio.mjs renders and measures. The game never calls this. */
import {
  DECO_KINDS, FIGURES, MODEL_IDS, PARADE_BPM, WAKE,
  type GameAudio, type GameEvent, type GameState, type KidIndex, type ModelId, type Seat, type TrickKind,
} from '../contract.ts';
import { TUNES } from './music.ts';

export interface AudioCue {
  name: string;
  group: 'fx' | 'music' | 'mix'; // fx is rendered without the music
  seconds: number;
  /** Called about 60 times per second of audio, first at t = 0. */
  drive: (audio: GameAudio, t: number, frame: number) => void;
  /** Where a loop starts over, to inspect the joint. */
  seams?: number[];
}
export const TRICKS: readonly TrickKind[] = ['confetti', 'fire', 'water', 'bubbles', 'stars', 'snow', 'mud', 'hearts'];

/** A state good enough for the sound: figure `index` is `filled` 0..1 and is a `model`. */
export function soundState(over: Partial<GameState> = {}, filled = 0, model: ModelId = 'cat'): GameState {
  const index = over.index ?? 0;
  const kid = { present: true, x: 0, z: 0, vx: 0, vz: 0, facing: 0, hop: 0, carrying: -1, target: -1, cheer: 0, left: 0 };
  const cursor = { x: 0, y: 0, voxel: -1, nx: 0, ny: 0, nz: 1, next: 'hat' as const };
  return {
    seed: 1, time: 0, phase: 'build', phaseTime: 0, index,
    figures: Array.from({ length: index + 1 }, () => ({ model, cells: Array.from({ length: 100 }, (_, i) => (i < filled * 100 ? 2 : 0) as 0 | 2), colors: [], decos: [] })),
    turn: 0, spin: 0, cubes: [], flights: [], grownup: true, kids: [{ ...kid }, { ...kid }],
    crane: { part: -1, phase: 'idle', time: 0, yaw: 0, sway: 0, lift: 0, fit: 0, tries: 0 },
    cursors: [{ ...cursor }, { ...cursor }],
    ride: { s: 0, speed: 0, length: 400, x: 0, vx: 0, h: 0, vh: 0, wobble: 0, aim: [0, 0], trick: [0, 0, 0], things: [] },
    stars: 0, done: false, ...over,
  };
}

export function audioCues(): AudioCue[] {
  const cues: AudioCue[] = [];
  const fx = (name: string, seconds: number, at: Record<number, GameEvent[]>): void => {
    const todo = Object.entries(at).map(([t, events]) => ({ frame: Math.round(Number(t) * 60), events }));
    const s = soundState();
    cues.push({ name, group: 'fx', seconds, drive: (a, _t, frame) => a.update(s, todo.filter((x) => x.frame === frame).flatMap((x) => x.events), false) });
  };
  const every = (to: number, gap: number, e: (i: number) => GameEvent[]): Record<number, GameEvent[]> =>
    Object.fromEntries(Array.from({ length: Math.round(to / gap) }, (_, i) => [i * gap, e(i)]));
  const at = { x: 0, y: 3, z: 0 };
  const road = { s: 0, x: 0, h: 1 };
  const block = 'red' as unknown as Extract<GameEvent, { type: 'click' }>['block'];
  const click = (kid: KidIndex, note: number, last = false, finish: Extract<GameEvent, { type: 'click' }>['finish'] = 'match'): GameEvent =>
    ({ type: 'click', kid, note, last, ...at, block, finish });
  const burst = (kid: KidIndex, front: boolean, own: boolean): GameEvent => ({ type: 'burst', kid, ...at, block, count: 8, front, own, bonus: false });

  for (const seat of [0, 1, 2] as const) {
    const who = ['grownup', 'blue', 'orange'][seat];
    cues.push({ name: `join-${who}`, group: 'fx', seconds: 1.5, drive: (a, _t, f) => { if (f === 0) a.join(seat); } });
    fx(`cheer-${who}`, 1, { 0: [{ type: 'cheer', seat }] });
    fx(`deco-${who}`, 1.2, { 0: [{ type: 'deco', seat, kind: 'hat', ...at, block }] });
    fx(`trick-mash-${who}`, 4, every(3.5, 1 / 7, () => [{ type: 'trick', seat, figure: 0, kind: 'confetti', model: 'cat' }]));
  }
  for (const kid of [0, 1] as const) {
    const who = ['blue', 'orange'][kid];
    fx(`click-${who}`, 1, { 0: [click(kid, 4)] });
    fx(`click-climb-${who}`, 3, every(1.32, 0.12, (i) => [click(kid, i, i === 10)]));
    fx(`click-splash-${who}`, 2, { 0: [click(kid, 2, false, 'stripe')], 0.5: [click(kid, 3, false, 'repaint')], 1: [click(kid, 4, false, 'sparkle')] });
    fx(`grab-${who}`, 0.6, { 0: [{ type: 'grab', kid }] });
    fx(`call-${who}`, 0.8, { 0: [{ type: 'call', kid, id: 1 }] });
    fx(`hop-${who}`, 0.6, { 0: [{ type: 'hop', kid }] });
    fx(`cube-land-${who}`, 0.7, { 0: [{ type: 'cubeLand', kid, x: 0, z: 4, block }] });
    fx(`burst-${who}`, 3, { 0: [burst(kid, true, true)], 1: [burst(kid, false, true)], 2: [burst(kid, false, false)] });
    fx(`target-${who}`, 1.2, { 0: [{ type: 'target', kid, ...road, look: 0 }] });
    fx(`target-climb-${who}`, 5, every(4, 0.4, () => [{ type: 'target', kid, ...road, look: 0 }]));
    fx(`mash-${who}`, 4, every(3.5, 1 / 7, () => [{ type: 'hop', kid }, { type: 'call', kid, id: 1 }]));
  }
  for (const model of MODEL_IDS) {
    fx(`voice-${model}`, 2.4, { 0: [{ type: 'alive', model }] });
    fx(`voice-${model}-tricks`, 3.6, Object.fromEntries([0, 1, 2].map((seat) => [seat * 1.2, [{ type: 'trick', seat: seat as Seat, figure: 0, kind: 'stars', model }]])));
  }
  fx('trick-kinds', 9.6, every(9.6, 1.2, (i) => [{ type: 'trick', seat: 1, figure: 0, kind: TRICKS[i], model: 'octopus' }]));
  fx('deco-kinds', 8, every(8, 0.8, (i) => [{ type: 'deco', seat: ((i % 2) + 1) as Seat, kind: DECO_KINDS[i], ...at, block }]));
  fx('crane-bring', 1, { 0: [{ type: 'craneBring', part: 1 }] });
  fx('crane-drop', 1, { 0: [{ type: 'craneDrop' }] });
  fx('crane-bounce', 1.2, { 0: [{ type: 'craneBounce' }] });
  fx('crane-perfect', 2.5, { 0: [{ type: 'craneLand', perfect: true, own: true, ...at }] });
  fx('crane-good', 1.5, { 0: [{ type: 'craneLand', perfect: false, own: true, ...at }] });
  fx('horn', 2, { 0: [{ type: 'horn' }], 1: [{ type: 'horn' }], 1.15: [{ type: 'horn' }], 1.3: [{ type: 'horn' }] });
  fx('complete', 2.5, { 0: [{ type: 'complete', index: 0 }] });
  fx('duet', 2.5, { 0: [{ type: 'duet', figure: 0 }] });
  fx('stars', 3, every(2.4, 0.3, () => [{ type: 'star', ...road }]));
  fx('puddle', 0.8, { 0: [{ type: 'puddle', s: 0, x: 0 }] });
  fx('jump-land', 1.5, { 0: [{ type: 'jump' }], 0.8: [{ type: 'land' }] });
  for (const phase of ['build', 'decorate', 'wake', 'ride', 'parade'] as const) fx(`phase-${phase}`, 2.5, { 0: [{ type: 'phase', phase, index: 0 }] });

  cues.push({ // the turntable speeds up
    name: 'loop-ratchet', group: 'fx', seconds: 5, drive: (a, t) => a.update(soundState({ spin: t * 0.4 }), [], false),
  });
  cues.push({
    name: 'loop-crane', group: 'fx', seconds: 3,
    drive: (a) => { const s = soundState(); s.crane.phase = 'bring'; a.update(s, [], false); },
  });
  const riding = (model: ModelId, t: number, index = 0): GameState => {
    const s = soundState({ phase: 'ride', index }, 1, model);
    s.ride.speed = Math.min(12, t * 6);
    s.ride.s = t < 2 ? 3 * t * t : 12 * t - 12;
    return s;
  };
  for (const model of ['cat', 'snail', 'rocket', 'digger', 'dragon', 'dinosaur'] as const) {
    cues.push({ name: `loop-ride-${model}`, group: 'fx', seconds: 5, drive: (a, t) => a.update(riding(model, t), [], false) });
  }

  const song = (name: string, s: GameState | null, seconds?: number): void => {
    const { tune, bpm } = TUNES[s?.phase ?? 'join'];
    const loop = (tune.length * 16 * 15) / bpm;
    cues.push({ name: `music-${name}`, group: 'music', seconds: seconds ?? loop + 6, seams: seconds ? [] : [0.05 + loop], drive: (a) => a.update(s, [], false) });
  };
  song('join', null);
  for (let index = 0; index < FIGURES; index++) for (const [name, filled] of [['empty', 0], ['full', 1]] as const) {
    if (index !== 1 || filled) song(`build-${index + 1}-${name}`, soundState({ index }, filled));
  }
  song('decorate', soundState({ phase: 'decorate' }));
  song('wake', soundState({ phase: 'wake' }), 8);
  song('ride-1', soundState({ phase: 'ride' }));
  song('ride-3', soundState({ phase: 'ride', index: 2 }));
  song('parade', soundState({ phase: 'parade', index: 2 }));

  // Both children pouring blocks while the crane works, last figure nearly full.
  cues.push({
    name: 'mix-build-busy', group: 'mix', seconds: 16,
    drive: (a, _t, f) => {
      const s = soundState({ index: 2, spin: 0.8 }, 0.9);
      if (f % 480 < 120) s.crane.phase = 'bring';
      const e: GameEvent[] = [];
      if (f > 60) {
        if (f % 7 === 0) e.push(click(0, (f / 7) % 11, (f / 7) % 11 === 10));
        if (f % 8 === 0) e.push(click(1, (f / 8) % 11, (f / 8) % 11 === 10, f % 3 ? 'repaint' : 'match'));
        if (f % 77 === 0) e.push(burst(0, true, true), { type: 'cubeLand', kid: 1, x: 6, z: 5, block });
        if (f % 9 === 0) e.push({ type: 'call', kid: 1, id: 2 }, { type: 'hop', kid: 0 });
        if (f % 300 === 0) e.push({ type: 'craneLand', perfect: true, own: true, ...at });
        if (f % 240 === 0) e.push({ type: 'horn' }, { type: 'craneDrop' });
      }
      a.update(s, e, false);
    },
  });
  // A calm stretch of building, the way most of it goes.
  cues.push({
    name: 'mix-build-typical', group: 'mix', seconds: 20,
    drive: (a, _t, f) => {
      const e: GameEvent[] = [];
      const n = f % 360;
      if (n === 60) e.push({ type: 'grab', kid: 0 });
      if (n === 150) e.push(burst(0, true, true));
      if (n >= 170 && n < 250 && n % 10 === 0) e.push(click(0, (n - 170) / 10, n === 240));
      a.update(soundState({ index: 1, spin: n < 60 ? 0.6 : 0 }, 0.4), e, false);
    },
  });
  // The figure is finished, wakes up, speaks, and the ride begins.
  cues.push({
    name: 'mix-wake', group: 'mix', seconds: 12,
    drive: (a, t, f) => {
      const wake = 1.5, ride = wake + WAKE.end;
      const e: GameEvent[] = [];
      if (f === 90) e.push({ type: 'complete', index: 0 }, { type: 'phase', phase: 'wake', index: 0 });
      if (f === 90 + WAKE.aliveAt * 60) e.push({ type: 'alive', model: 'elephant' });
      if (f === ride * 60) e.push({ type: 'phase', phase: 'ride', index: 0 });
      const s = t >= ride ? riding('elephant', t - ride) : soundState({ phase: t < wake ? 'build' : 'wake' }, 1, 'elephant');
      a.update(s, e, false);
    },
  });
  // Everybody mashing the trick button.
  for (const phase of ['ride', 'parade'] as const) {
    cues.push({
      name: `mix-${phase}-busy`, group: 'mix', seconds: 14,
      drive: (a, t, f) => {
        const s = riding('dragon', t, 2);
        s.phase = phase;
        const e: GameEvent[] = [];
        const beat = Math.round((60 / PARADE_BPM) * 60);
        if (f > 60) {
          for (const seat of [0, 1, 2] as const) {
            if ((phase === 'parade' || seat > 0) && f % (8 + seat) === 0) e.push({ type: 'trick', seat, figure: phase === 'parade' ? seat : 2, kind: TRICKS[seat], model: (['dragon', 'cat', 'whale'] as const)[phase === 'parade' ? seat : 0] });
          }
          if (phase === 'ride' && f % 40 === 0) e.push({ type: 'target', kid: ((f / 40) % 2) as KidIndex, ...road, look: 0 }, { type: 'star', ...road });
          if (phase === 'ride' && f % 150 === 0) e.push({ type: 'jump' }, { type: 'puddle', s: 0, x: 0 });
          if (f % (beat * 8) === 0) e.push({ type: 'duet', figure: 2 });
        }
        a.update(s, e, false);
      },
    });
  }
  return cues;
}
