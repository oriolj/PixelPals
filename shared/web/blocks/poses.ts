/** Poses: from (pose, time, speed, beat) to a turn, shift and scale per bone. No Three.js, no state. */
import type { Pose } from './contract.ts';
import type { Bone, Model } from './models.ts';

export interface Joint { rx: number; ry: number; rz: number; x: number; y: number; z: number; s: number; sy: number }
export type Joints = Record<Bone, Joint>;
export interface Moment { pose: Pose; t: number; stride: number; speed: number; beat: number; seed: number }

const { sin, cos, abs, PI, max, min } = Math;
type Eyes = 'eyes' | 'happy' | 'closed';
type Mouth = 'smile' | 'open' | 'oh';

export function rest(j: Joints): void {
  for (const b in j) { const o = j[b as Bone]; o.rx = o.ry = o.rz = o.x = o.y = o.z = 0; o.s = o.sy = 1; }
}

export function strike(j: Joints, m: Model, now: Moment): void {
  rest(j);
  const { t, stride, speed, seed } = now, beast = m.kind === 'beast';
  const { root, torso, head, armL, armR, legL, legR, tail, earL, earR, jet } = j;
  let eyes: Eyes = 'eyes', mouth: Mouth = 'smile';
  const gait = min(1, speed / 1.2);
  jet.s = 0.001;

  const breathe = () => { torso.sy = 1 + 0.018 * sin(t * 2.4 + seed); head.y = 0.012 * sin(t * 2.4 + seed); };
  const legs = (k: number) => {
    const a = sin(stride) * k;
    legL.rx = a; legR.rx = -a;
    if (beast) { armL.rx = -a; armR.rx = a; }
    root.y += abs(cos(stride)) * 0.06 * k;
  };
  const arms = (rx: number, rz = 0.1) => { if (!beast) { armL.rx = armR.rx = rx; armL.rz = rz; armR.rz = -rz; } };
  const wag = (rate: number, size: number) => { tail.ry = sin(t * rate) * size; };
  const seated = () => {
    if (beast) { torso.rx = -0.5; torso.y = -0.03; head.rx = 0.45; legL.rx = legR.rx = -1.1; root.y = -0.02; torso.z = 0.02; armL.rx = armR.rx = 0.12; return; }
    root.y = -m.leg * 0.72; legL.rx = legR.rx = -1.45; legL.ry = 0.2; legR.ry = -0.2;
  };
  wag(3, 0.2);

  switch (now.pose) {
    case 'idle': {
      breathe();
      arms(0.05 * sin(t * 1.7), 0.14 + 0.03 * sin(t * 2.4));
      const look = sin(t * 0.7 + seed); // looks about now and then
      head.ry = 0.35 * max(0, abs(look) - 0.6) / 0.4 * (look > 0 ? 1 : -1);
      head.rz = 0.04 * sin(t * 1.1 + seed);
      earL.rz = max(0, sin(t * 1.3 + seed) - 0.93) * 4;
      break;
    }
    case 'walk': case 'run': {
      const fast = now.pose === 'run';
      legs((fast ? 1 : 0.7) * gait);
      if (!beast) { const a = sin(stride) * (fast ? 1.15 : 0.65) * gait; armL.rx = -a; armR.rx = a; armL.rz = fast ? 0.35 : 0.14; armR.rz = -armL.rz; }
      torso.rx = fast ? 0.2 * gait : 0.05; torso.ry = sin(stride) * 0.1 * gait;
      head.rx = -torso.rx * 0.8; head.rz = sin(stride) * 0.05;
      earL.rx = earR.rx = -0.25 * gait * abs(sin(stride)); tail.rx = sin(stride * 2) * 0.15;
      if (fast) { mouth = 'open'; if (gait > 0.5) jet.s = 0.8 + 0.3 * sin(t * 47); }
      break;
    }
    case 'mine': {
      const c = (t * 2.6) % 1, hit = c < 0.55 ? c / 0.55 : 1 - (c - 0.55) / 0.45; // wind up, then strike
      const up = c < 0.55 ? hit * hit * (3 - 2 * hit) : hit * hit;
      if (beast) { const d = sin(t * 17); armL.rx = -0.7 + d * 0.6; armR.rx = -0.7 - d * 0.6; torso.rx = 0.16; head.rx = 0.25 + d * 0.05; tail.rx = 0.3; wag(14, 0.5); } else {
        armR.rx = -0.75 - up * 1.75; armR.rz = -0.12; armL.rx = -0.7 - up * 0.35; armL.rz = 0.2;
        torso.ry = -0.3 + up * 0.5; torso.rx = 0.2 - up * 0.25; head.rx = 0.12 - up * 0.2; head.ry = -torso.ry * 0.7;
        legL.rx = -0.25; legR.rx = 0.25;
      }
      break;
    }
    case 'carry': legs(0.65 * gait); arms(-1.32, -0.12); torso.rx = -0.1; head.rx = -0.05; breathe(); if (beast) head.rx = -0.3; break;
    case 'place': {
      const c = min(1, (t % 0.7) / 0.28), k = sin(c * PI * 0.5);
      arms(-2 + k * 1.05, 0.05); torso.rx = 0.05 + k * 0.3; head.rx = k * 0.1; legR.rx = 0.35 * k; legL.rx = -0.3 * k;
      if (beast) { torso.rx = 0.1 * k; head.rx = k * 0.6; }
      break;
    }
    case 'push': legs(0.75 * max(gait, 0.25)); arms(-1.5, 0.04); torso.rx = 0.38; head.rx = -0.2; if (beast) { torso.rx = 0.12; head.rx = 0.2; } eyes = 'closed'; root.x = sin(t * 23) * 0.008; break;
    case 'cheer': {
      const h = abs(sin(t * 6.5));
      root.y = h * 0.28; root.sy = 0.94 + h * 0.1; arms(0, 2.55 + 0.35 * sin(t * 13));
      legL.rz = h * 0.3; legR.rz = -h * 0.3; head.rx = -0.18; tail.rx = 0.3; wag(18, 0.6);
      if (beast) { armL.rx = armR.rx = -0.7 * h; legL.rx = legR.rx = 0.5 * h; }
      earL.rz = h * 0.35; earR.rz = -h * 0.35; jet.s = h * 1.1 + 0.001;
      eyes = 'happy'; mouth = 'open';
      break;
    }
    case 'dance': {
      const b = now.beat * PI, side = sin(b), down = abs(cos(b)); // one sway in two beats, a bounce on each
      root.sy = 1 - 0.09 * down; root.x = side * 0.13; root.rz = -side * 0.07; root.ry = 0.35 * sin(b * 0.5);
      torso.rz = side * 0.14; head.rz = -side * 0.2;
      armL.rz = 1.5 + side * 1.1; armR.rz = -1.5 + side * 1.1; armL.rx = armR.rx = -0.3;
      legL.rz = max(0, side) * 0.55; legR.rz = min(0, side) * 0.55;
      if (beast) { armL.rz = max(0, side) * 0.5; armR.rz = min(0, side) * 0.5; armL.rx = -max(0, side) * 0.7; armR.rx = min(0, side) * 0.7; }
      tail.ry = side * 0.8; earL.rz = side * 0.2; earR.rz = side * 0.2;
      eyes = 'happy'; mouth = 'open';
      break;
    }
    case 'sit': seated(); breathe(); arms(-0.35, 0.18); head.rz = 0.05 * sin(t); break;
    case 'ride': {
      const b = sin(t * 11);
      seated(); root.y += 0.025 * b; arms(-1.15 + 0.06 * b, -0.02); torso.rx = beast ? torso.rx : -0.08; head.rz = 0.06 * sin(t * 3.1);
      mouth = 'open';
      break;
    }
    case 'fall': {
      const f = sin(t * 15);
      arms(-0.3 + 0.4 * f, 2.2 + 0.45 * sin(t * 19)); legL.rx = -0.5 + f * 0.6; legR.rx = -0.5 - f * 0.6; torso.rx = -0.2; head.rx = 0.1; root.rz = 0.1 * sin(t * 5);
      if (beast) { armL.rx = -0.8 + f * 0.6; armR.rx = -0.8 - f * 0.6; }
      j.eyes.s = 1.2; mouth = 'oh'; jet.s = 0.5 + 0.4 * f;
      break;
    }
    case 'sleep': {
      const b = sin(t * 1.6 + seed);
      if (beast) { root.y = -m.leg * 0.8; legL.rx = legR.rx = 1.4; armL.rx = armR.rx = -1.4; head.rx = 0.35; head.y = -0.1; head.rz = 0.18; tail.ry = 1; } else if (m.kind === 'bird') { root.y = -m.leg * 0.8; legL.rx = legR.rx = -1.4; head.y = -0.1; head.rx = 0.3; } else { root.rx = -PI / 2; root.y = m.depth * 0.95; root.z = m.height * 0.45; arms(-0.25, 0.25); armL.rx = -0.9; armL.rz = -0.35; }
      torso.sy = 1 + 0.03 * b; torso.s = 1 + 0.02 * b;
      eyes = 'closed'; mouth = b > 0 ? 'oh' : 'smile';
      break;
    }
    case 'wave': {
      breathe();
      armL.rz = 0.16; armR.rz = -2.5 + 0.42 * sin(t * 10); head.rz = -0.12; torso.rz = -0.05;
      if (beast) { armL.rz = armR.rz = 0; armR.rx = -1.2 + 0.4 * sin(t * 10); torso.rx = -0.1; wag(12, 0.6); }
      mouth = 'open';
      break;
    }
    case 'laugh': {
      const h = abs(sin(t * 13));
      root.y = h * 0.035; torso.rx = -0.16 + 0.06 * h; head.rx = -0.28 + 0.1 * h; arms(-0.95, -0.45); wag(13, 0.5);
      torso.sy = 1 - 0.04 * h; eyes = 'happy'; mouth = 'open';
      break;
    }
  }
  if (m.kind === 'bird') { // wings lift sideways, they do not swing like arms
    armL.rz = max(armL.rz, min(1.6, abs(armL.rx) * 0.7) * (0.75 + 0.25 * sin(t * 20))); armR.rz = -armL.rz; armL.rx = armR.rx = 0;
    if (now.pose === 'walk' || now.pose === 'run') { head.z = 0.05 * sin(stride * 2); armL.rz *= 0.6; armR.rz *= 0.6; }
  }
  if (eyes === 'eyes' && (t + seed * 1.7) % 3.3 < 0.12) j.eyes.sy = 0.12; // blink
  for (const e of ['eyes', 'happy', 'closed'] as const) if (e !== eyes) j[e].s = 0.001;
  for (const k of ['smile', 'open', 'oh'] as const) if (k !== mouth) j[k].s = 0.001;
}
