/** Everything Three.js: poses the giant from the state, draws the world around it and moves the camera. */
import * as THREE from 'three';
import { kit, SEAT_COLORS, type Actor, type Crumbs, type Pose as ActorPose } from '@shared/blocks/index.ts';
import {
  DANCE_BPM, FLIGHT, JOBS, KIDS, PIECES, ROAD_END, SIT_SECONDS, SLOTS, STAND_SECONDS, TASK_COUNT, handPoint, roadX, stationS,
  type CreateView, type GameEvent, type GameState, type KidIndex, type Piece, type Style,
} from '../contract.ts';
import { Boxes, clamp01, damp, folk, hash, mix, smooth } from './boxes.ts';
import { drawJob, holding, type Scene } from './jobs.ts';
import { createLand, type Land } from './land.ts';
import { Rig, type Pose } from './rig.ts';
import { BUILDER_Y, BUILDER_Z, HANG_Z, crateX, drawWorkshop, hanging, trolleyY } from './workshop.ts';

const LONG_AGO = 99;
const BIG = 2.1;                       // the kit's crumbs are made for people, not for giants
const RIDER = 1.75;
const FRIEND: readonly Style[] = SLOTS.map((_, i) => (i % 3 === 0 ? 'ice' : 'stone'));
const vec = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

export const createView: CreateView = (canvas) => {
  const stage = kit.createStage(canvas);
  const cast = kit.castFromUrl();
  const join = kit.createJoinScene(stage, cast);
  const world = kit.createWorld(), swarm = kit.createSwarm(3200), small = kit.createCrumbs(900);
  const solid = new Boxes(1500, false), glow = new Boxes(500, true);
  const game = new THREE.Group();
  small.object.scale.setScalar(BIG);
  swarm.object.renderOrder = 0;        // the giant counts as hiding: riders show through it
  const riders: Actor[] = (['grownup', 'heroA', 'heroB'] as const).map((id, seat) => {
    const a = kit.createActor(id, cast);
    a.setSeatColor(SEAT_COLORS[seat]);
    a.object.scale.setScalar(RIDER);
    return a;
  });
  game.add(world.object, swarm.object, small.object, solid.mesh, glow.mesh, ...riders.map((r) => r.object));
  const xray = kit.createXRay(stage); // a head turned the wrong way must not hide a child
  riders.forEach((r, seat) => xray.add(r, SEAT_COLORS[seat]));
  stage.scene.add(join.object, game);
  const crumbs: Crumbs = {
    object: small.object, update: (dt) => small.update(dt), dispose: () => small.dispose(),
    burst: (b) => small.burst({ ...b, x: b.x / BIG, y: b.y / BIG, z: b.z / BIG, speed: (b.speed ?? 5) / 1.5 }),
    confetti: (x, y, z, n) => small.confetti(x / BIG, y / BIG, z / BIG, n),
  };

  // ---- what the view remembers -------------------------------------------
  let shown: GameState | null = null, land: Land | null = null, snap = true;
  let time = 0, daylight = 0.4, dip = 0, shake = 0, blink = 2, lastPhase = '';
  let born: [number[], number[]] = [[], []];
  let cheers = [0, 0, 0], laugh = 0, wow = 0;
  const values = new Map<string, number>();
  const feet = [0, 1].map((k) => ({ at: vec(k ? 2 : -2), from: vec(), to: vec(), up: false }));
  const pose: Pose = {
    x: 0, y: 0, z: 0, yaw: 0, lean: 0, drop: 0, push: 0, pitch: 0, roll: 0, twist: 0, feet: [vec(), vec()], toe: [0, 0],
    hands: [null, null], headYaw: 0, headPitch: 0, eyes: 1, mouth: 0, look: { x: 0, y: 0 },
  };
  const hands = [vec(), vec()], middle = vec(), tmp = vec();
  let dtNow = 0;

  const rig = new Rig({
    get styles() { return [shown!.builders[0].placed, shown!.builders[1].placed] as [Style[], Style[]]; },
    age: (kid, slot) => time - (born[kid][slot] ?? -LONG_AGO),
    from: (kid, out) => out.set(crateX(kid, shown!.builders[kid].x), 3.5, BUILDER_Z + 1),
    piece: (p) => {
      const c = shown!.crane, i = PIECES.indexOf(p);
      return i >= c.piece ? 0 : i === c.piece - 1 && shown!.phase === 'build' ? clamp01(c.fitted / 0.4) : 1;
    },
    at: (p: Piece, out) => {
      const c = shown!.crane, i = PIECES.indexOf(p);
      if (i > c.piece) return null;
      if (i < c.piece) return out.copy(fitFrom);
      const h = hanging(shown!);
      fitFrom.set(h.x, h.y, h.z);
      return out.copy(fitFrom);
    },
  });
  const fitFrom = vec(0, 14, HANG_Z);
  const friend = new Rig({
    styles: [FRIEND, FRIEND], age: () => LONG_AGO, from: (_k, out) => out, piece: () => 1, at: () => null,
  }, '#7be07b', false);
  const friendPose: Pose = { ...pose, feet: [vec(), vec()], look: { x: 0, y: 0 }, hands: [null, null], toe: [0, 0] };

  const scene: Scene = {
    state: null as unknown as GameState, time: 0, dt: 0, swarm, solid, glow, crumbs, rig, aim: { x: 0, y: 0.2 },
    hand: (k) => rig.point(`hand${k}`, 0, 0, 0, hands[k]),
    between: () => { scene.hand(0); scene.hand(1); return middle.addVectors(hands[0], hands[1]).multiplyScalar(0.5); },
    ease(name, to, rate) {
      const now = values.get(name);
      const next = now === undefined || snap ? to : damp(now, to, rate, dtNow);
      values.set(name, next);
      return next;
    },
  };

  function fresh(state: GameState): void {
    shown = state;
    world.clear();
    land = createLand(world, state.seed, state.tasks);
    values.clear();
    time = 0; born = [[], []]; cheers = [0, 0, 0]; lastPhase = ''; daylight = skyTime(state);
    const g = state.giant;
    feet.forEach((f, k) => { f.at.set(g.x + (k ? 2 : -2), 0, g.s); f.up = false; });
    rig.cut(); friend.cut();
    snap = true;
  }

  // ---- events --------------------------------------------------------------
  function react(e: GameEvent, s: GameState): void {
    switch (e.type) {
      case 'toss': born[e.kid][e.slot] = time; cheers[e.kid + 1] = 0.35; break;
      case 'extra': crumbs.confetti(crateX(e.kid, s.builders[e.kid].x), 5, BUILDER_Z + 1, 8); cheers[e.kid + 1] = 0.5; break;
      case 'halfDone': crumbs.confetti(e.kid ? 5 : -5, 12, 5, 40); cheers[e.kid + 1] = 2; break;
      case 'fit': { cheers[0] = 1; crumbs.burst({ x: fitFrom.x, y: fitFrom.y, z: 3, color: SEAT_COLORS[0], count: 26, speed: 10 }); break; }
      case 'lift': cheers[e.kid + 1] = 0.4; break;
      case 'tap': cheers[e.kid + 1] = 0.3; break;
      case 'stomp': {
        const f = feet[e.kid].to, big = e.stride === 'long';
        dip = Math.max(dip, big ? 0.55 : 0.25); shake = Math.max(shake, big ? 0.12 : 0.05);
        crumbs.burst({ x: f.x, y: 0.5, z: f.z + 1, color: SEAT_COLORS[e.kid + 1], count: big ? 12 : 5, speed: 6 });
        crumbs.burst({ x: f.x, y: 0.5, z: f.z + 1, block: 'sand', count: big ? 10 : 4, speed: 7 });
        if (s.phase === 'dance') {
          const n = s.giant.legs[e.kid].stomps, x = (e.kid ? 1 : -1) * (7 + hash(n, 1) * 8), y = 15 + hash(n, 2) * 7;
          crumbs.burst({ x: s.giant.x + x, y, z: s.giant.s - 6, color: SEAT_COLORS[e.kid + 1], count: 34, speed: 13 });
          crumbs.confetti(s.giant.x + x * 0.7, 12, s.giant.s + 3, 8);
        }
        break;
      }
      case 'jump': wow = 0.8; break;
      case 'jumpLand': dip = 1.4; shake = 0.35; for (const k of [-1, 1]) crumbs.burst({ x: e.x + k * 3, y: 0.5, z: e.s, color: '#ffffff', count: 26, speed: 13 }); crumbs.confetti(e.x, 13, e.s + 3, 24); break;
      case 'sit': shake = 0.4; wow = 0.7; laugh = 2.6; crumbs.burst({ x: e.x, y: 0.6, z: e.s, block: 'grass', count: 40, speed: 14 }); break;
      case 'getUp': laugh = 0; crumbs.confetti(s.giant.x, 14, s.giant.s + 2, 16); break;
      case 'bloom': crumbs.burst({ x: e.x, y: 1, z: e.s, color: SEAT_COLORS[e.kid + 1], count: 18, speed: 8 }); break;
      case 'lamp': if (!e.missed) { cheers[0] = 0.8; crumbs.burst({ x: e.x, y: e.y, z: e.s, color: '#ffe27a', count: 24, speed: 9 }); } break;
      case 'splash': crumbs.burst({ x: e.x, y: 0.5, z: e.s, color: '#9adcff', count: 34, speed: 12 }); break;
      case 'hand': case 'caught': { cheers[0] = 0.8; const c = scene.between(); crumbs.burst({ x: c.x, y: c.y, z: c.z, color: SEAT_COLORS[0], count: 20, speed: 9 }); break; }
      case 'bonk': wow = 0.6; laugh = 1.6; { const h = rig.point('head', 0, 5, 0); crumbs.burst({ x: h.x, y: h.y, z: h.z, color: '#ffffff', count: 20, speed: 9 }); } break;
      case 'kick': cheers[e.kid + 1] = 1; break;
      case 'taskDone': cheers = [1.6, 1.6, 1.6]; crumbs.confetti(s.giant.x, 16, s.giant.s + 4, 70); break;
      case 'star': cheers[e.kid + 1] = 0.5; break;
      case 'miss': case 'throw': case 'hum': case 'count': case 'step': case 'phase': break;
    }
  }

  // ---- the giant -----------------------------------------------------------
  function stepId(s: GameState): string {
    return s.phase === 'task' ? JOBS[s.tasks[s.leg]][s.job.step]?.id ?? '' : '';
  }
  function poseGiant(s: GameState, dt: number): void {
    const g = s.giant, id = stepId(s), task = s.phase === 'task' ? s.tasks[s.leg] : null, hold = holding(s);
    const ease = scene.ease;
    const sit = g.sit > 0 ? Math.min(1, (SIT_SECONDS - g.sit) / 0.22, g.sit / 0.55) : 0;
    const down = s.phase === 'sleep' ? smooth(s.phaseTime / 2.4) : smooth(sit);
    const need = task ? JOBS[task][s.job.step]?.legs : undefined;
    const done = need ? (s.job.legs[0] + s.job.legs[1]) / Math.max(1, need[0] + need[1]) : 0;
    const kneel = ease('kneel', id === 'kneel' ? done : id === 'cross' ? 1 : id === 'rise' ? 1 - done : 0, 6);
    const tiptoe = ease('tiptoe', id === 'lift' ? done : id === 'shine' ? 1 - smooth(s.job.t / 2) : 0, 6);
    const bow = ease('bow', task === 'volcano' ? 0.32 : (task === 'sun' && id === 'find') || (task === 'whale' && (id === 'hug' || id === 'splash')) ? 0.42 : 0, 4);
    const ground = land!.ground(g.x, g.s);
    dip = damp(dip, 0, 9, dt);

    pose.x = g.x; pose.z = g.s; pose.yaw = g.yaw;
    pose.y = ease('ground', Math.min(0, ground), 8) + g.hop + tiptoe * 1.1;
    pose.lean = g.lean * (1 - down);
    const forward = tmp.set(Math.sin(g.yaw), 0, Math.cos(g.yaw)).clone(), side = vec(Math.cos(g.yaw), 0, -Math.sin(g.yaw));
    const lead = clamp01(g.speed / 2.5) * 1.15;
    const beat = s.phaseTime * (DANCE_BPM / 60), dance = s.phase === 'dance' ? 1 : 0;

    for (const k of KIDS) {
      const leg = g.legs[k], f = feet[k], x = (k ? 1 : -1) * mix(2.1, 2.7, Math.max(kneel, down));
      const home = vec(g.x, 0, g.s).addScaledVector(side, x);
      if (leg.swing > 0) {
        if (!f.up) { f.up = true; f.from.copy(f.at); }
        f.to.copy(home).addScaledVector(forward, lead).addScaledVector(side, leg.nx * 0.8).addScaledVector(forward, leg.ny * 0.8);
        f.at.lerpVectors(f.from, f.to, smooth(leg.swing));
        f.at.y = Math.sin(leg.swing * Math.PI) * (dance ? 3 : 2.3);
      } else {
        if (f.up) { f.up = false; f.at.copy(f.to); }
        f.at.y = 0;
        // Planted; but never left behind, and back home when nobody walks.
        const gone = tmp.copy(f.at).sub(home); gone.y = 0;
        const far = gone.length();
        if (far > 2.6) f.at.addScaledVector(gone, -(far - 2.6) / far);
        else if (g.speed < 0.3) f.at.addScaledVector(gone, -(1 - Math.exp(-4 * dt)));
      }
      const out = pose.feet[k].copy(f.at);
      out.y += (f.up ? 0 : land!.ground(f.at.x, f.at.z) < 0 ? -0.9 : 0) + g.hop;
      pose.toe[k] = f.up ? -Math.sin(leg.swing * Math.PI * 2) * 0.35 : tiptoe * 0.35;
      if (down > 0) {
        const wiggle = leg.swing > 0 ? Math.sin(leg.swing * Math.PI) * 1.2 : 0;
        out.lerp(home.addScaledVector(forward, 4.6).setY(1.1 + wiggle), down);
        pose.toe[k] = mix(pose.toe[k], -1.0, down);
      }
    }

    const breathe = Math.sin(time * 2) * 0.06;
    pose.drop = 0.35 + dip + breathe + kneel * 3.7 + bow * 3.2 + down * 5.6 + dance * (0.35 + 0.35 * Math.abs(Math.sin(beat * Math.PI / 2)));
    pose.push = -bow * 2.4 - down * 1.2 - kneel * 0.5;
    pose.pitch = kneel * 1.32 + bow + down * -0.12 + clamp01(g.speed / 4) * 0.07;
    const step = Math.sin(g.legs[0].swing * Math.PI) - Math.sin(g.legs[1].swing * Math.PI);
    pose.roll = step * 0.07 + dance * Math.sin(beat * Math.PI) * 0.1;
    pose.twist = damp(pose.twist, step * -0.22 + dance * Math.sin(beat * Math.PI / 2) * 0.22, 12, dt);

    // Hands: what they hold, where the grown-up points, or a swing.
    let left: THREE.Vector3 | null = null, right: THREE.Vector3 | null = null;
    const reach = (ax: number, ay: number, dx = 0) => {
      const p = handPoint(ax, ay);
      return vec(g.x, pose.y, g.s).addScaledVector(side, p.x + dx).addScaledVector(forward, p.z).add(vec(0, p.y, 0));
    };
    const active = s.phase === 'walk' || s.phase === 'task';
    const wide = { sun: 2.6, whale: 3.1, cloud: 3.4, ball: 1.6 };
    if (hold) {
      const w = wide[hold];
      const h = id === 'carry' ? reach(g.aim.x * 0.25, -0.18 + g.aim.y * 0.15) : reach(g.aim.x, g.aim.y);
      left = h.clone().addScaledVector(side, -w); right = h.clone().addScaledVector(side, w);
    } else if (kneel > 0.15 || (id === 'kneel' && s.job.hand > 0)) {
      left = reach(-0.6, -1.1).addScaledVector(forward, 9); right = reach(0.6, -1.1).addScaledVector(forward, 9);
      if (id === 'kneel' && s.job.hand < 2) { const h = reach(g.aim.x, g.aim.y).addScaledVector(forward, 3); if (s.job.hand < 1) { left = h; right = null; } else right = h; }
    } else if (s.phase === 'stand') {
      const t = s.phaseTime, up = smooth((t - 2.4) / 0.8) * (1 - smooth((t - 4.4) / 0.8));
      if (up > 0) { left = reach(-1, mix(-0.5, 1, up)); right = reach(1, mix(-0.5, 1, up)); }
    } else if (dance) {
      const a = Math.sin(beat * Math.PI), quiet = Math.abs(g.aim.x) + Math.abs(g.aim.y) < 0.15;
      left = quiet ? reach(-1, a * 0.7) : reach(-0.85 + g.aim.x * 0.4, g.aim.y * 0.7 + a * 0.3);
      right = quiet ? reach(1, -a * 0.7) : reach(0.85 + g.aim.x * 0.4, g.aim.y * 0.7 - a * 0.3);
    } else if (down > 0.3) {
      left = reach(-0.72, -0.85).addScaledVector(forward, -1.5); right = reach(0.72, -0.85).addScaledVector(forward, -1.5);
    } else if (task === 'catch' && id === 'wave') {
      right = reach(0.9, 0.75 + Math.sin(time * 9) * 0.18);
    } else if (id === 'shine' || id === 'leap' || id === 'bloom') {
      left = reach(-0.95, 0.55 + Math.sin(time * 8) * 0.2); right = reach(0.95, 0.55 - Math.sin(time * 8) * 0.2);
    } else if (active && (s.job.target || Math.abs(g.aim.x) + Math.abs(g.aim.y) > 0.12 || g.grip > 0)) {
      const h = reach(g.aim.x, g.aim.y).addScaledVector(forward, g.grip * 0.9);
      if (ease('side', g.aim.x < 0 ? 0 : 1, 30) < 0.5) left = h; else right = h;
      // The other arm balances.
      if (s.phase === 'walk') { if (left) right = reach(0.9, -0.1 + g.lean * 0.5); else left = reach(-0.9, -0.1 - g.lean * 0.5); }
    }
    if (!hold && Math.abs(g.lean) > 0.35 && s.phase === 'walk' && !g.sit) { // windmill!
      left ??= reach(-1, Math.sin(time * 13) * 0.4); right ??= reach(1, Math.cos(time * 13) * 0.4);
    }
    pose.hands[0] = left; pose.hands[1] = right;

    // The face.
    blink -= dt;
    if (blink < -0.12) blink = 1.5 + hash(time) * 3;
    const closed = s.phase === 'build' ? 1 : s.phase === 'stand' ? 1 - smooth((s.phaseTime - 0.9) / 0.5) : s.phase === 'sleep' ? smooth((s.phaseTime - 3) / 2) : 0;
    wow = Math.max(0, wow - dt); laugh = Math.max(0, laugh - dt);
    pose.eyes = Math.min(1 - closed, blink < 0 ? 0 : 1, laugh > 0 && wow <= 0 ? 0.35 : 1);
    pose.mouth = damp(pose.mouth, wow > 0 ? 1 : laugh > 0 ? 0.5 + 0.4 * Math.sin(time * 18) : dance ? 0.45 : s.phase === 'stand' && s.phaseTime > 2.3 && s.phaseTime < 4.6 ? 0.9 : 0.05, 16, dt);
    const target = s.job.target && task ? s.job.target : null;
    pose.headYaw = damp(pose.headYaw, down > 0.5 && s.phase === 'sleep' ? 0.25 : (target ? target.x : g.aim.x * +active) * 0.4, 5, dt);
    pose.headPitch = damp(pose.headPitch, kneel * -0.95 + (down && s.phase === 'sleep' ? 0.22 * down + Math.sin(time * 1.4) * 0.03 : target ? -target.y * 0.32 - bow * 0.3 : 0), 5, dt);
    pose.look.x = damp(pose.look.x, target ? target.x : g.aim.x * +active, 9, dt);
    pose.look.y = damp(pose.look.y, target ? target.y : g.aim.y * +active, 9, dt);
    if (snap) rig.cut();
    rig.pose(pose, dt);
  }

  // ---- everything on it and under it --------------------------------------
  /** What comes next into `glow` stands at this spot and faces the camera. */
  function facing(x: number, y: number, z: number): void {
    const c = stage.camera.position;
    glow.base = new THREE.Matrix4().makeRotationY(Math.atan2(c.x - x, c.z - z)).setPosition(x, y, z);
  }
  function drawCues(s: GameState): void {
    const g = s.giant, need = s.phase === 'task' ? JOBS[s.tasks[s.leg]][s.job.step]?.legs : undefined;
    const working = s.phase === 'walk' || s.phase === 'task' || s.phase === 'dance';
    if (s.phase !== 'build' && s.phase !== 'sleep') for (const k of KIDS) {
      const f = feet[k].at, color = SEAT_COLORS[k + 1], leg = g.legs[k], pulse = Math.max(0, 0.5 - leg.since) * 1.4;
      const y = land!.ground(f.x, f.z) < 0 ? -0.6 : 0.08;
      glow.ring(color, f.x + Math.sin(g.yaw) * 0.5, y, f.z + Math.cos(g.yaw) * 0.5, 1.95 + pulse, 0.32, false, -g.yaw);
      if (!working || g.sit > 0) continue;
      const wants = need ? s.job.legs[k] < need[k] : s.phase === 'walk';
      const fx = Math.sin(g.yaw), fz = Math.cos(g.yaw);
      const rider = riders[k + 1].object.position;
      if (need?.[k]) { // stomps still wanted: empty squares beside their own character, filled one by one
        facing(rider.x, rider.y, rider.z);
        const rows = Math.min(4, need[k]), out = k ? 1 : -1;
        for (let i = 0; i < need[k]; i++) {
          const on = i < s.job.legs[k], x = out * (2.5 + Math.floor(i / rows) * 1.15), y1 = 0.3 + (i % rows) * 1.15;
          glow.add('#ffffff', x, y1, 0, 0.98, 0.98, 0.2);
          glow.add(on ? color : '#4a5068', x, y1, 0.14, on ? 0.8 : 0.74, on ? 0.8 : 0.74, 0.2);
        }
        glow.base = null;
      }
      // "Your turn": an arrow that jumps on the boot of a child who is waiting.
      if (wants && leg.since > 1.8 && g.sit <= 0) {
        const up = Math.abs(Math.sin(time * 5)) * 1.4;
        // The boot may be behind the job (the volcano): then it points at their character.
        if (s.phase === 'task' && s.tasks[s.leg] === 'volcano') facing(rider.x, rider.y + 4.2 + up, rider.z); else facing(f.x + fx * 3.6, 4.6 + up, f.z + fz * 3.6);
        for (const [w, h, dy] of [[0.9, 1.3, 1.5], [2.1, 0.55, 0.65], [1.3, 0.55, 0.15], [0.5, 0.5, -0.35]]) {
          glow.add('#ffffff', 0, dy, -0.2, w + 0.35, h + 0.3, 0.3);
          glow.add(color, 0, dy, 0, w, h, 0.45);
        }
        glow.base = null;
      }
    }
    const t = s.job.target;
    if (s.phase === 'task' && t) {
      const p = handPoint(t.x, t.y);
      const kneeling = stepId(s) === 'kneel' ? 3 : 0;
      const near = Math.hypot(g.aim.x - t.x, g.aim.y - t.y) < 0.35;
      const late = t.kind === 'catch' ? clamp01(1 - s.job.t / FLIGHT) * 3 : 0;
      const at = around(s, [[p.x, Math.max(1.4, p.y), p.z + kneeling]])[0];
      facing(at.x, at.y, at.z);
      glow.ring(near ? '#ffffff' : SEAT_COLORS[0], 0, 0, 1.6, 1.75 + Math.sin(time * 7) * 0.15, near ? 0.36 : 0.26, true);
      if (t.kind === 'catch') glow.ring(SEAT_COLORS[0], 0, 0, 1.6, 1.9 + late, 0.2, true);
      for (let i = 0; i < 4; i++) { // four little arrows pointing in
        const a = time * 1.2 + (i * Math.PI) / 2, r = 2.9 + Math.sin(time * 7) * 0.3;
        glow.add(SEAT_COLORS[0], Math.cos(a) * r, Math.sin(a) * r, 1.6, 0.6, 0.6, 0.3, 0, 0, a + Math.PI / 4);
      }
      glow.base = null;
    }
  }

  function drawRoad(s: GameState): void {
    const g = s.giant;
    const seen = (z: number) => z > g.s - 34 && z < g.s + 30;
    for (const p of s.pads) {
      if (!seen(p.s)) continue;
      const color = SEAT_COLORS[p.kid + 1], open = p.open >= 0 ? smooth((s.time - p.open) / 0.35) : 0;
      const pop = open + Math.sin(open * Math.PI) * 0.5;
      solid.add('#3f9d4a', p.x, 0.35 + open * 0.5, p.s, 0.3, 0.7 + open, 0.3);
      if (open <= 0) { glow.ring(color, p.x, 0.07, p.s, 0.95 + Math.sin(time * 4 + p.id) * 0.12, 0.2); solid.add(color, p.x, 0.95, p.s, 0.7, 0.8, 0.7, 0, 0.5, 0); continue; }
      const y = 1.7;
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2 + 0.4;
        solid.add(color, p.x + Math.cos(a) * 0.85 * pop, y, p.s + Math.sin(a) * 0.85 * pop, 1.05 * pop, 0.32, 1.05 * pop, 0, -a, 0.3);
      }
      solid.add('#ffe27a', p.x, y + 0.2, p.s, 0.7, 0.5, 0.7, 0, 0.4, 0);
    }
    for (const l of s.lamps) {
      const grow = smooth((g.s + 13 - l.s) / 4); // not between the camera and the giant
      if (s.phase === 'stand' || !seen(l.s) || grow <= 0) continue;
      const p = handPoint(l.ax, l.ay), x = roadX(l.s) + p.x, z = l.s + p.z, lit = l.lit >= 0;
      const y = p.y + Math.sin(time * 2 + l.id) * 0.25 + (lit ? Math.min(14, (s.time - l.lit) * 3) : 0);
      swarm.add(lit ? 'lamp' : 'glass', x, y, z, 1.3 * grow, 0, time * 0.7 + l.id, 0, lit ? 1 : 0.1);
      solid.add('#5a6072', x, y + 0.85 * grow, z, 1.5 * grow, 0.3 * grow, 1.5 * grow, 0, time * 0.7 + l.id, 0);
      solid.add('#5a6072', x, y - 0.85 * grow, z, 1.5 * grow, 0.3 * grow, 1.5 * grow, 0, time * 0.7 + l.id, 0);
      if (!lit) glow.ring(SEAT_COLORS[0], x, y, z + 0.9, (1.7 + Math.sin(time * 6) * 0.12) * grow, 0.2 * grow, true);
    }
    for (const p of s.puddles) {
      if (!seen(p.s)) continue;
      solid.add('#59b4f0', p.x, 0.03, p.s, p.r * 2, 0.08, p.r * 1.3); solid.add('#59b4f0', p.x, 0.035, p.s, p.r * 1.3, 0.09, p.r * 2);
      solid.add('#bfe9ff', p.x - p.r * 0.35, 0.09, p.s - p.r * 0.3, p.r * 0.5, 0.04, p.r * 0.25);
    }
    const party = s.phase === 'dance' ? 1 : 0;
    for (const f of land!.folk) {
      if (!seen(f.z)) continue;
      if (s.phase === 'sleep' && f.z > ROAD_END - 16) continue;
      const near = Math.abs(f.z - g.s) < 12;
      if (f.z > ROAD_END - 14 && f.z > g.s + 5 && s.leg >= TASK_COUNT && Math.abs(f.x) < 5) continue; // not in front of the feet
      folk(solid, f.id, f.x, land!.ground(f.x, f.z), f.z, Math.atan2(g.x - f.x, g.s - f.z), time, party || near ? 1 : 0, 0, 1.25);
    }
  }

  function drawNight(s: GameState): void {
    if (s.phase !== 'sleep') return;
    for (const k of KIDS) for (let i = 0; i < s.stars[k]; i++) {
      const key = `star${k}-${i}`, grow = scene.ease(key, values.has(key) ? 1 : 0, 5);
      // Three columns a side: further out they would sit on the moon's face.
      const x = (k ? 1 : -1) * (3.6 + (i % 3) * 2.7 + hash(i, k) * 0.7), y = 17.3 + Math.floor(i / 3) * 2.4 + hash(i, 5) * 0.5 - (i % 3) * 0.5;
      const r = (0.95 + 0.12 * Math.sin(time * 3 + i * 2)) * grow, z = ROAD_END - 7;
      for (const a of [0, Math.PI / 4]) glow.add(SEAT_COLORS[k + 1], x, y, z, r * 1.35, r * 1.35, 0.3, 0, 0, a + Math.sin(time + i) * 0.15);
      glow.add('#ffffff', x, y, z + 0.2, r * 0.7, r * 0.7, 0.3, 0, 0, Math.PI / 4);
    }
    // A patchwork blanket, pulled up over the legs.
    const up = smooth((s.phaseTime - 2.4) / 1.6);
    if (up > 0) {
      solid.base = new THREE.Matrix4().makeTranslation(s.giant.x, 0, s.giant.s);
      const colors = ['#8f7bea', '#ff9fb2', '#6fc3e8', '#ffd98a'];
      for (let i = 0; i < 7; i++) for (let j = 0; j < 4; j++) {
        if (j > up * 4) continue;
        const z = 4.4 - j * 1.6, edge = i === 0 || i === 6;
        solid.add(colors[(i + j * 3) % 4], (i - 3) * 1.55, (edge ? 2.4 : 4.7) + Math.sin(i * 1.3 + j) * 0.12 + j * 0.12, z, 1.62, edge ? 4.4 : 0.5, 1.66, 0, 0, edge ? (i ? -0.25 : 0.25) : 0);
      }
      solid.base = null;
    }
    for (let i = 0; i < 3; i++) { // breath, rising
      const f = (time * 0.3 + i / 3) % 1, h = rig.point('head', 3.5, 4, 1, tmp), r = 1.1 * (1 - f) * up;
      glow.add('#dfe9ff', h.x + f * 4 + Math.sin(f * 7) * 0.6, h.y + f * 6, h.z, r, r, r, f, f * 2, 0);
    }
    for (let i = 0; i < 8; i++) folk(solid, i, (i < 4 ? -1 : 1) * (8.2 + (i % 4) * 1.6), 0, ROAD_END + 4 - (i % 4) * 1.1, i < 4 ? 0.8 : -0.8, time * 0.2, 0, 0, 1.25);
  }

  function placeRiders(s: GameState, dt: number): void {
    const building = s.phase === 'build', leave = s.phase === 'stand' ? smooth(s.phaseTime / 1.3) : building ? 0 : 1;
    riders.forEach((a, seat) => {
      cheers[seat] = Math.max(0, cheers[seat] - dt);
      const kid = (seat - 1) as KidIndex;
      const ground = seat ? vec(crateX(kid, s.builders[kid].x), BUILDER_Y, BUILDER_Z) : vec(s.crane.x, trolleyY, HANG_Z);
      const ride = seat ? rig.point('torso', kid ? 5.1 : -5.1, 5.25, 1.1) : rig.point('head', 0, 5, 0.6);
      a.object.position.lerpVectors(ground, ride, leave);
      a.object.position.y += Math.sin(leave * Math.PI) * 7;
      a.object.rotation.set(0, s.giant.yaw * leave, -pose.lean * 0.3 * leave);
      const speed = building && seat ? Math.abs(scene.ease(`run${seat}`, s.builders[kid].x, 14) - s.builders[kid].x) * 40 : 0;
      a.speed = speed;
      let p: ActorPose = building ? (seat && speed > 0.5 ? 'run' : 'idle') : 'ride';
      if (cheers[seat] > 0) p = 'cheer';
      if (building && seat && s.builders[kid].toss > 0) p = 'place';
      if (!building && s.giant.sit > 0) p = 'laugh';
      if (s.phase === 'dance') p = cheers[seat] > 0 ? 'cheer' : 'dance';
      if (s.phase === 'sleep') p = cheers[seat] > 0 ? 'wave' : s.phaseTime > 14 ? 'sleep' : 'sit';
      a.pose = p;
      a.beat = s.phaseTime * (DANCE_BPM / 60);
      a.update(dt);
    });
  }

  function drawFriend(s: GameState, i: number, dt: number): void {
    const f = friendPose, now = s.phase === 'task' && s.leg === i, id = stepId(s), t = s.job.t;
    const z = stationS(i);
    Object.assign(f, { x: 24, y: 0, z, yaw: -Math.PI / 2 + 0.6, drop: 0.5 + Math.sin(time * 2.4) * 0.15, eyes: time % 3.7 < 0.13 ? 0 : 1, mouth: 0.3 });
    f.feet[0].set(24, 0, z - 2); f.feet[1].set(24, 0, z + 2);
    const at = (y: number, zz: number, fwd = 5) => vec(24 - fwd, y, z + zz);
    const wave = Math.sin(time * 8) * 1.4;
    if (now && id === 'throw' && t < 0.5) { f.hands[0] = at(11, -1.5, 5 + t * 6); f.hands[1] = at(11, 1.5, 5 + t * 6); }
    else if (now && (id === 'throw' || id === 'kick')) { f.hands[0] = at(9, -1.8); f.hands[1] = at(9, 1.8); }
    else { f.hands[0] = null; f.hands[1] = at(16 + wave, 6 + wave * 0.5, 1); }
    if (snap) friend.cut();
    friend.pose(f, dt);
    friend.draw(swarm, solid, glow, f, time);
  }

  // ---- light and camera ----------------------------------------------------
  function skyTime(s: GameState): number {
    if (s.phase === 'sleep') return mix(0.775, 0.93, smooth(s.phaseTime / 5));
    if (s.phase === 'dance') return 0.735;
    if (s.phase === 'build' || s.phase === 'stand') return 0.4;
    const dark = s.tasks[s.leg] === 'sun' && (s.phase === 'walk' ? s.giant.s > stationS(s.leg) - 34 : s.job.step < 2 || s.job.t < 1.6);
    return dark ? 0.205 : 0.42 + s.leg * 0.055;
  }
  const around = (s: GameState, list: readonly (readonly [number, number, number])[]) => {
    const g = s.giant, c = Math.cos(g.yaw), n = Math.sin(g.yaw);
    return list.map(([x, y, z]) => ({ x: g.x + x * c + z * n, y, z: g.s - x * n + z * c }));
  };
  function aimCamera(s: GameState, dt: number): void {
    const g = s.giant, id = stepId(s), task = s.phase === 'task' ? s.tasks[s.leg] : null;
    // Every stretch from the other side, so neither child is always the one behind the head.
    const side = s.leg % 2 ? 0.34 : -0.34;
    let yaw = side, pitch = 0.2, margin = 1;
    let points = around(s, [[-8, 0, -2], [8, 0, -2], [0, 18.5, 0], [-6, 0, 9], [6, 0, 9]]);
    if (s.phase === 'build') { yaw = 0; pitch = 0.12; points = [{ x: -13.6, y: 0, z: 9.5 }, { x: 13.6, y: 0, z: 9.5 }, { x: 0, y: 28.8, z: 4 }]; margin = 0.3; }
    else if (s.phase === 'stand') { yaw = Math.sin(clamp01(s.phaseTime / STAND_SECONDS) * Math.PI) * -0.35; pitch = 0.04; points = around(s, [[-8, 0, 0], [8, 0, 0], [0, 21, 0]]); }
    else if (s.phase === 'dance') { yaw = Math.sin(s.phaseTime * 0.25) * 0.4; pitch = 0.17; points = around(s, [[-12, 0, 2], [12, 0, 2], [0, 21, 0], [0, 0, 8]]); }
    else if (s.phase === 'sleep') { yaw = 0.12; pitch = 0.07; points = around(s, [[-15, 0, 2], [15, 0, 2], [0, 25, -4], [0, 0, 7]]); }
    else if (task === 'bridge') { yaw = side; pitch = id === 'wade' ? 0.2 : 0.36; if (id !== 'wade') points = around(s, [[-9, 0, -6], [9, 0, -6], [0, id === 'cross' ? 11 : 17, 0], [-6, 0, 16], [6, 0, 16]]); }
    else if (task === 'catch') { yaw = g.yaw - 1.3; pitch = 0.16; points = around(s, [[-6, 0, -3], [6, 0, 3], [0, 20, 0], [0, 18, 24], [0, 0, 27]]); }
    else if (task === 'volcano') { yaw = g.yaw - 0.25; pitch = 0.2; points = around(s, [[-9, 0, 4], [9, 0, 4], [0, 19, 0], [0, 0, 14]]); }
    else if (task === 'whale' && id !== 'carry') { yaw = g.yaw - 0.42; pitch = 0.24; points = around(s, id === 'leap' ? [[-9, 0, 0], [9, 0, 0], [0, 18, 0], [0, 0, 19]] : [[-9, 0, 0], [9, 0, 0], [0, 18, 0], [0, 0, 11]]); }
    else if (task === 'forest') { yaw = -0.15; pitch = 0.2; points = around(s, [[-13, 0, 4], [13, 0, 4], [0, 20, 0], [0, 0, 12]]); }
    else if (task === 'sun') { yaw = -0.2; pitch = 0.17; points = around(s, [[-9, 0, 3], [9, 0, 3], [0, id === 'find' ? 18 : 26, 0], [0, 0, 11]]); }
    stage.frame(points, { yaw, pitch, minDistance: 20, maxDistance: 90, margin, snap }, dt);
    shake = damp(shake, 0, 7, dt);
    stage.camera.position.y += Math.sin(time * 60) * shake;
    stage.sky.focus(g.x + Math.sin(g.yaw) * 4, 6, g.s + 3, task === 'catch' ? 30 : 22);
  }

  // ---- the frame -----------------------------------------------------------
  function renderGame(s: GameState, events: GameEvent[], dt: number, paused: boolean): void {
    join.object.visible = false; game.visible = true;
    if (s !== shown) fresh(s);
    dtNow = paused ? 0 : dt;
    dt = dtNow;
    time += dt;
    if (s.phase !== lastPhase) { if (s.phase === 'dance') crumbs.confetti(s.giant.x, 16, s.giant.s + 4, 80); lastPhase = s.phase; }
    scene.state = s; scene.time = time; scene.dt = dt;
    for (const e of events) react(e, s);

    swarm.begin(); solid.begin(); glow.begin();
    poseGiant(s, dt);
    rig.draw(swarm, solid, glow, pose, time);
    if (s.giant.s < 30) drawWorkshop(s, swarm, solid, glow, time, s.phase === 'build');
    for (const i of [s.leg - 1, s.leg]) if (i >= 0 && i < TASK_COUNT && s.phase !== 'build') {
      const when = i < s.leg ? 'after' : s.phase === 'task' ? 'now' : 'before';
      const far = Math.abs(stationS(i) - s.giant.s) > (when === 'after' ? 44 : 34);
      if (far) continue;
      drawJob(scene, s.tasks[i], stationS(i), when);
      if (s.tasks[i] === 'catch') drawFriend(s, i, dt);
    }
    placeRiders(s, dt);
    if (s.phase !== 'build') { drawRoad(s); drawCues(s); }
    drawNight(s);
    swarm.end(); solid.end(); glow.end();
    crumbs.update(dt);
    world.update(dt);

    const to = skyTime(s);
    daylight = snap ? to : damp(daylight, to, 1.3, dt);
    stage.sky.setTime(daylight);
    aimCamera(s, dt);
    stage.sky.update(dt);
    snap = false;
    canvas.style.filter = paused ? 'brightness(.55) saturate(.6)' : '';
    stage.render();
  }

  return {
    renderJoin(seats, go, dt) {
      join.object.visible = true; game.visible = false;
      canvas.style.filter = '';
      shown = null;
      join.show(seats, go, dt);
      stage.render();
    },
    renderGame,
    resize: (w, h) => stage.resize(w, h),
    setQuality: (r, shadows) => stage.setQuality(r, shadows),
    stats: () => ({ ...stage.stats(), blocks: (swarm.object as THREE.InstancedMesh).count, boxes: solid.mesh.count, glow: glow.mesh.count }),
  };
};
