/** Building, decorating and waking up: the courtyard with the turntable and the crane. */
import * as THREE from 'three';
import { CRANE_AT, FLOOR, KIDS, TABLE_H, TABLE_R, WAKE, type GameEvent, type GameState, type Seat } from '../contract.ts';
import { col, facing, SEAT, type Context } from './context.ts';
import type { Beast } from './beast.ts';
import { PARTY } from './particles.ts';
import { createCourtyard } from './scenery.ts';
import { BLOCK_COLOR, clamp, ease, mix, PI, place, smooth, wrap } from './util.ts';

export const KID_SIZE = 1.75;
const GROWNUP_SIZE = 1.75;
export const RIDER_SIZE = 1.3;
/** The riding pose sits a little below its feet. */
export const SIT = 0.4;
const CUBE = 1.3;
const JUMP_TO = 14;        // where the finished beast lands, in front of the turntable
const COLD = col('#ff8a3c'), WARM = col('#4dff7a'), WHITE = col('#ffffff'), STEEL = col('#4a5064');
const eye = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), q = new THREE.Quaternion(), dir = new THREE.Vector3();

interface Pop { voxel: number; t: number }
interface Dust { x: number; z: number; t: number; color: THREE.Color }

export class Workshop {
  private pops: Pop[] = [];
  private rings: Dust[] = [];
  private flash = 0;                                 // the figure lights up
  private hook = new THREE.Vector3(0, 12, 0);
  private lean = 0;
  private boomY = 20;
  private cabY = 6;
  private kidAt = KIDS.map(() => new THREE.Vector3());
  private hopFrom = [0, 1, 2].map(() => new THREE.Vector3());
  private horn = 0;
  private cheer = 0;                                 // the grown-up throws the arms up
  private nextConfetti = 0;

  constructor(private c: Context) { createCourtyard(c.workshop); }

  reset(): void { this.pops.length = this.rings.length = 0; this.flash = 0; this.cheer = 0; this.nextConfetti = 0; }

  events(state: GameState, events: readonly GameEvent[]): void {
    const { parts, overlay } = this.c, beast = this.c.beasts[state.index];
    for (const e of events) {
      switch (e.type) {
        case 'cubeLand':
          this.rings.push({ x: e.x, z: e.z, t: 0, color: SEAT[e.kid + 1] });
          parts.shoot({ x: e.x, y: 0.2, z: e.z, count: 5, spread: 4, vy: 2, size: 0.2, life: 0.5, colors: [BLOCK_COLOR[e.block], WHITE] });
          break;
        case 'grab': { const k = state.kids[e.kid]; this.rings.push({ x: k.x, z: k.z, t: 0, color: SEAT[e.kid + 1] }); break; }
        case 'call': { const k = state.kids[e.kid]; this.rings.push({ x: k.x, z: k.z, t: 0, color: SEAT[e.kid + 1] }, { x: k.x, z: k.z, t: -0.12, color: SEAT[e.kid + 1] }); break; }
        case 'burst':
          parts.shoot({ x: e.x, y: e.y + 0.6, z: e.z, count: 14, spread: 7, vy: 3, size: 0.26, colors: [BLOCK_COLOR[e.block], SEAT[e.kid + 1]] });
          if (e.front) parts.shoot({ x: e.x, y: e.y + 1, z: e.z, count: 5, spread: 5, vy: 4, kind: 'stars', colors: [SEAT[e.kid + 1], WHITE], size: 0.8, gravity: 4 });
          break;
        case 'click': {
          const color = BLOCK_COLOR[e.block];
          parts.shoot({ x: e.x, y: e.y, z: e.z, count: e.last ? 9 : 4, spread: 5, size: 0.2, life: 0.5, colors: [color, WHITE] });
          if (e.finish === 'repaint') parts.shoot({ x: e.x, y: e.y, z: e.z, count: 9, spread: 5, size: 0.17, kind: 'ball', colors: [color], life: 0.6 });
          if (e.finish === 'sparkle' || e.last) parts.shoot({ x: e.x, y: e.y, z: e.z, count: 6, spread: 5, size: 0.6, kind: 'stars', colors: [col('#ffd23f'), SEAT[e.kid + 1]], gravity: 1 });
          break;
        }
        case 'craneBounce': parts.shoot({ x: 0, y: beast.top + 2, z: 2, count: 8, spread: 6, kind: 'stars', colors: [WHITE, COLD], size: 0.7, gravity: 6 }); break;
        case 'craneLand':
          this.flash = 0.8; this.cheer = 1.4;
          parts.shoot({ x: e.x, y: e.y, z: e.z, count: e.perfect ? 44 : 22, spread: 11, vy: 2, size: 0.3, colors: PARTY });
          if (e.perfect) parts.shoot({ x: e.x, y: e.y, z: e.z, count: 16, spread: 10, vy: 3, kind: 'stars', size: 1, colors: [col('#ffd23f'), WHITE], gravity: 5 });
          break;
        case 'horn': this.horn = 1; break;
        case 'complete':
          this.flash = 1; this.cheer = 2; overlay.flash();
          parts.shoot({ x: 0, y: beast.top * 0.6 + 1, z: 0, count: 90, spread: 15, vy: 7, kind: 'confetti', colors: PARTY, size: 0.7, life: 2.2, gravity: 6, drag: 1 });
          break;
        case 'deco':
          parts.shoot({ x: e.x, y: e.y, z: e.z + 0.8, count: 8, spread: 5, size: e.kind === 'paint' ? 0.22 : 0.5, kind: e.kind === 'paint' ? 'ball' : 'stars', colors: e.kind === 'paint' ? [BLOCK_COLOR[e.block]] : [SEAT[e.seat], WHITE], gravity: 5, life: 0.7 });
          break;
        case 'alive':
          overlay.flash(); this.flash = 1;
          parts.shoot({ x: 0, y: beast.top * 0.5 + 1, z: 1, count: 60, spread: 14, vy: 5, size: 0.4, colors: beast.figure.colors.slice(0, 40).map((k) => BLOCK_COLOR[k]), life: 1.2 });
          break;
        case 'cheer': case 'hop': {
          const seat: Seat = e.type === 'hop' ? ((e.kid + 1) as Seat) : e.seat, o = this.c.actors[seat].object.position;
          if (seat === 0) this.cheer = 0.8;
          parts.shoot({ x: o.x, y: o.y + 3, z: o.z, count: 4, spread: 4, vy: 3, kind: 'stars', size: 0.6, colors: [SEAT[seat]], gravity: 5, life: 0.7 });
          break;
        }
        default:
      }
    }
  }

  draw(state: GameState, dt: number, snap: boolean): void {
    const { c } = this, beast = c.beasts[state.index], { phase } = state, wake = phase === 'wake', t = state.phaseTime;
    c.beasts.forEach((x, i) => { x.root.visible = i === state.index; if (i !== state.index) x.hang(-1); });
    const alive = wake && t >= WAKE.aliveAt;
    beast.setAlive(alive);
    beast.sync();
    for (const voxel of beast.fresh) this.pops.push({ voxel, t: 0 });
    beast.fresh.length = 0;
    this.flash = Math.max(0, this.flash - dt * 1.6);
    this.horn = Math.max(0, this.horn - dt * 2.5);
    this.cheer = Math.max(0, this.cheer - dt);

    if (alive) this.wakeUp(beast, state, dt);
    else {
      beast.rest();
      beast.root.position.set(0, TABLE_H, 0);
      beast.root.rotation.set(0, state.turn, 0);
      if (wake) { // it shudders more and more
        const k = smooth(t / WAKE.aliveAt);
        beast.body.rotation.z = Math.sin(t * 47) * 0.035 * k; beast.body.position.x = Math.sin(t * 61) * 0.1 * k;
        beast.body.scale.set(1 + k * 0.05, 1 - k * 0.08 + Math.sin(t * 38) * 0.02 * k, 1 + k * 0.05);
      }
    }
    beast.root.updateMatrixWorld(true);
    this.table(state);
    this.crane(state, beast, dt, snap);
    this.blocks(state, beast, dt);
    this.cubes(state);
    this.kids(state, beast, dt, snap);
    this.grownup(state, beast, dt);
    if (phase === 'decorate') this.cursors(state, beast);
    c.drawDecos(beast, state.time);
    beast.update(dt);
    for (const r of this.rings) {
      r.t += dt;
      if (r.t > 0) c.glow.add('ring', place(c.m, r.x, 0.1, r.z, 1 + r.t * 5), r.color, clamp(1 - r.t / 0.5));
    }
    this.rings = this.rings.filter((r) => r.t < 0.5);
    this.camera(state, beast, dt, snap);
  }

  // ---- the figure -------------------------------------------------------------------------------------------
  private blocks(state: GameState, beast: Beast, dt: number): void {
    const { c } = this, { voxels } = beast.model, { cells } = beast.figure, { crane, turn } = state;
    const cos = Math.cos(turn), sin = Math.sin(turn), socket = crane.part >= 0 && (crane.phase === 'hang' || crane.phase === 'drop' || crane.phase === 'bounce') ? crane.part : -1;
    const at = (i: number, out: THREE.Vector3) => { const v = voxels[i]; return out.set(v.x * cos + v.z * sin, TABLE_H + v.y + 0.5, -v.x * sin + v.z * cos); };

    c.ghosts.begin(dt);
    if (state.phase === 'build') {
      const beat = 0.5 + 0.5 * Math.sin(c.t * (4 + crane.fit * 9)), hot = new THREE.Color().lerpColors(COLD, WARM, smooth(crane.fit * 1.05));
      voxels.forEach((v, i) => {
        if (cells[i] === 2) return;
        const lit = v.part === socket;
        c.ghosts.add(v.x, v.y + 0.5, v.z, lit ? hot : BLOCK_COLOR[beast.figure.colors[i]], lit ? 1.25 + beat * 0.5 : 1, lit ? 0.98 + beat * 0.04 * crane.fit : 0.96);
      });
    }
    c.ghosts.end();
    c.ghosts.object.position.copy(beast.root.position);
    c.ghosts.object.rotation.y = turn;

    for (const p of this.pops) {
      p.t += dt;
      const k = p.t / 0.28;
      if (k >= 1 || state.phase !== 'build') continue;
      at(p.voxel, a);
      c.swarm.add(beast.figure.colors[p.voxel], a.x, a.y, a.z, 1.01 + 0.42 * Math.sin(PI * Math.min(1, k * 1.05)) * (1 - k), 0, turn, 0, 0.9 * (1 - k));
    }
    this.pops = this.pops.filter((p) => p.t < 0.28);
    if (this.flash > 0) { // rings of light run up the figure
      const y = TABLE_H + (1 - this.flash) * (beast.top + 2);
      for (const d of [0, 1.4]) c.glow.add('ring', place(c.m, beast.root.position.x, Math.max(0.2, y - d), beast.root.position.z, beast.wide + 2.2), col('#fff3a8'), this.flash * 0.9);
    }
    for (const f of state.flights) {
      const from = b.set(f.fromX, f.fromY, f.fromZ);
      if (f.delay > 0) { // still waiting in the opened cube
        const n = f.note;
        c.swarm.add(f.block, from.x + ((n & 1) - 0.5) * 0.62, from.y + 0.35 + ((n >> 1) % 3) * 0.55, from.z + (((n >> 3) & 1) - 0.5) * 0.62, 0.5, 0, 0, 0, 0.2);
        continue;
      }
      const u = clamp(f.progress), e = u * (2 - u) * 0.35 + u * 0.65;
      if (f.voxel >= 0) at(f.voxel, a); else a.set(0, TABLE_H + beast.top * 0.6, 0);
      const y = mix(from.y + 0.5, a.y, e) + f.arc * 4 * e * (1 - e), spin = (1 - u) * 7;
      if (f.voxel < 0) c.solid.add('bigStar', place(c.m, mix(from.x, a.x, e), y, mix(from.z, a.z, e), 0.55, 0, spin, spin));
      else c.swarm.add(f.block, mix(from.x, a.x, e), y, mix(from.z, a.z, e), mix(0.5, 1, smooth(u * 1.6)), spin, turn + spin, 0, 0.15);
    }
  }

  // ---- things of the yard -------------------------------------------------------------------------------------
  private table(state: GameState): void {
    const { solid, m } = this.c;
    solid.add('table', place(m, 0, 0, 0, TABLE_R, 0, state.turn, 0, TABLE_H, TABLE_R));
  }

  private crane(state: GameState, beast: Beast, dt: number, snap: boolean): void {
    const { c } = this, { solid, m } = c, { crane } = state, k = snap ? 1 : ease(2, dt);
    this.boomY += (beast.top + 11 - this.boomY) * k;
    this.cabY += (3.2 + beast.top * 0.42 - this.cabY) * k;
    const { x: tx, z: tz } = CRANE_AT, segs = Math.ceil((this.boomY + 1.2) / 3), h = (this.boomY + 1.2) / segs;
    for (let i = 0; i < segs; i++) solid.add('lattice', place(m, tx, i * h, tz, 1, 0, 0, 0, h / 3));
    solid.add('cube', place(m, tx, 0.3, tz, 3.4, 0, 0, 0, 0.6), STEEL);
    const yaw = Math.atan2(-(0 - tz), 0 - tx), reach = Math.hypot(tx, tz) + 3;
    for (let d = -4.5; d < reach; d += 3) solid.add('boom', place(m, tx + Math.cos(yaw) * d, this.boomY, tz - Math.sin(yaw) * d, 1, 0, yaw));
    solid.add('cube', place(m, tx - Math.cos(yaw) * 4, this.boomY - 0.4, tz + Math.sin(yaw) * 4, 1.8, 0, yaw), STEEL);
    solid.add('trolley', place(m, 0, this.boomY - 0.3, 0, 1, 0, yaw));
    solid.add('cabin', place(m, tx, this.cabY, tz + 2.6));

    // the piece hangs in the figure's own place for turn = yaw, swung aside and lifted
    const holding = crane.part >= 0;
    beast.hang(crane.part);
    if (holding) {
      const [gx, gy, gz] = beast.grip(crane.part), cos = Math.cos(crane.yaw), sin = Math.sin(crane.yaw);
      const tilt = (snap ? 0 : clamp(crane.sway * 0.045, -0.2, 0.2)) + (crane.phase === 'bounce' ? Math.sin(c.t * 24) * 0.08 : 0);
      this.lean = tilt;
      beast.hook.rotation.set(0, crane.yaw, 0);
      beast.hook.position.set(crane.sway, TABLE_H + crane.lift, 0);
      this.hook.set(crane.sway + gx * cos + gz * sin, TABLE_H + crane.lift + gy + 0.75, -gx * sin + gz * cos);
      // a soft shaft of light shows where it would land
      if (crane.phase !== 'bring') {
        const color = new THREE.Color().lerpColors(COLD, WARM, smooth(crane.fit * 1.05));
        c.glow.add('disc', place(m, crane.sway, TABLE_H + 0.06, 0, 1.6 + 0.2 * Math.sin(c.t * 6), 0, 0, 0, 1), color, 0.5);
      }
    } else this.hook.lerp(a.set(0, TABLE_H + beast.top + 5, 0), snap ? 1 : ease(3, dt));
    // two cables from the trolley to the hook
    for (const s of [-0.3, 0.3]) this.rod(a.set(s, this.boomY - 0.4, 0), b.copy(this.hook).add(eye.set(s * 0.6, 0.8, 0)), 0.07, STEEL);
    solid.add('hook', place(m, this.hook.x, this.hook.y - 0.35, this.hook.z, 1.25, 0, 0, this.lean));
  }
  private rod(from: THREE.Vector3, to: THREE.Vector3, r: number, color: THREE.Color): void {
    const { c } = this, len = dir.copy(to).sub(from).length();
    if (len < 0.01) return;
    q.setFromUnitVectors(eye.set(0, 1, 0), dir.divideScalar(len));
    c.solid.add('rod', c.m.compose(from, q, eye.set(r, len, r)), color);
  }

  private cubes(state: GameState): void {
    const { c } = this, { m, solid, glow, swarm } = c;
    for (const cube of state.cubes) {
      const seat = SEAT[cube.kid + 1], held = cube.state === 'held', wanted = state.kids[cube.kid].target === cube.id && !held;
      const w = cube.wiggle, shake = Math.sin(c.t * 26 + cube.id) * 0.16 * w, jump = Math.abs(Math.sin(c.t * 9 + cube.id)) * 0.35 * w;
      let { x, y, z } = cube, yaw = cube.id * 1.3;
      if (held) { const k = state.kids[cube.kid]; x = k.x; z = k.z; y = c.actors[cube.kid + 1].height * KID_SIZE + k.hop + 0.05; yaw = k.facing; }
      const size = CUBE * (wanted ? 1.08 + Math.sin(c.t * 7) * 0.05 : 1), lift = y + jump + (wanted ? 0.12 : 0);
      swarm.add(cube.block, x, lift + size / 2, z, size, 0, yaw, shake, wanted ? 0.3 : w * 0.4);
      solid.add('ribbon', place(m, x, lift, z, size, 0, yaw, 0), seat);
      if (!held) {
        solid.add('ring', place(m, x, 0.08, z, 1.35 + (wanted ? 0.12 * Math.sin(c.t * 7) : 0), 0, 0, 0, 1.3), seat);
        glow.add('disc', place(m, x, 0.05, z, 1.35, 0, 0, 0, 1), seat, wanted ? 0.6 : 0.28);
      }
      if (wanted) glow.add('arrow', place(m, x, lift + size + 1.35 + Math.sin(c.t * 7) * 0.22, z, 0.95, 0, c.t * 3), seat, 1);
      if (cube.bonus) for (let i = 0; i < 4; i++) {
        const u = c.t * 2.2 + i * PI / 2 + cube.id;
        glow.add('stars', place(m, x + Math.cos(u) * 1.25, lift + 0.8 + Math.sin(u * 1.7) * 0.6, z + Math.sin(u) * 1.25, 0.62, 0, 0, u), i & 1 ? WHITE : col('#ffd23f'), 1);
      }
    }
  }

  // ---- the people -----------------------------------------------------------------------------------------------
  private kids(state: GameState, beast: Beast, dt: number, snap: boolean): void {
    const { c } = this, t = state.phaseTime;
    for (const k of KIDS) {
      const kid = state.kids[k], actor = c.actors[k + 1], o = actor.object, p = this.kidAt[k], side = k ? 1 : -1;
      o.visible = kid.present;
      if (!kid.present) continue;
      if (state.phase === 'decorate') { // on a little cloud beside the figure, near what they point at
        const cur = state.cursors[k];
        beast.voxelMatrix(cur.voxel, c.m2); a.setFromMatrixPosition(c.m2);
        const goal = b.set(side * (beast.wide + 3.1), clamp(a.y - 1.6, 1, 4), 4.2);
        if (snap) p.copy(goal); else p.lerp(goal, ease(5, dt));
        const bob = Math.sin(c.t * 2 + k * 2) * 0.15;
        o.position.set(p.x, p.y + bob, p.z); o.rotation.set(0, -side * 0.75, 0); o.scale.setScalar(KID_SIZE);
        for (const [x, z, s] of [[0, 0, 1.3], [-0.95, 0.1, 0.9], [0.95, -0.1, 0.95], [0.2, 0.75, 0.85]]) c.swarm.add('cloud', p.x + x, p.y + bob - s / 2 - 0.02, p.z + z, s, 0, 0, 0, 0.15);
        actor.pose = kid.cheer > 0.3 ? 'cheer' : 'wave'; actor.speed = 0;
        actor.update(dt);
        continue;
      }
      const speed = Math.hypot(kid.vx, kid.vz);
      p.set(kid.x, kid.hop, kid.z);
      o.scale.setScalar(KID_SIZE); o.rotation.set(0, kid.facing, 0);
      actor.speed = speed / KID_SIZE;
      actor.pose = kid.carrying >= 0 ? 'carry' : kid.cheer > 0.35 ? 'cheer' : speed > 5 ? 'run' : speed > 0.4 ? 'walk' : 'idle';
      if (state.phase === 'wake') {
        const away = smooth((t - 0.6) / 1), clear = beast.wide + 3;
        p.x = mix(p.x, side * Math.max(Math.abs(p.x), clear), away); p.z = mix(p.z, Math.max(p.z, 8), away);
        if (speed < 0.4) { o.rotation.y = kid.facing + wrap(Math.atan2(-p.x, JUMP_TO - 2 - p.z) - kid.facing) * away; actor.pose = t > WAKE.aliveAt - 0.6 ? 'cheer' : 'idle'; }
        if (this.mount(state, beast, (k + 1) as Seat, p)) { actor.update(dt); continue; }
      }
      o.position.copy(p);
      actor.update(dt);
    }
  }
  /** The hop onto the beast's back. True while it owns the actor. */
  private mount(state: GameState, beast: Beast, seat: Seat, from: THREE.Vector3): boolean {
    const u = (state.phaseTime - WAKE.mountAt - seat * 0.18) / 0.75, actor = this.c.actors[seat], start = this.hopFrom[seat];
    if (u <= 0) { start.copy(from); return false; }
    beast.riderMatrix(seat, this.c.m2);
    if (u >= 1) { this.c.seatActor(seat, this.c.m2, RIDER_SIZE); actor.object.position.y += u < 2 ? 0 : SIT; actor.pose = u < 2 ? 'cheer' : 'ride'; actor.speed = 0; return true; }
    a.setFromMatrixPosition(this.c.m2);
    const o = actor.object;
    o.position.lerpVectors(start, a, u); o.position.y += Math.sin(PI * u) * 5;
    o.rotation.set(0, mix(Math.atan2(a.x - start.x, a.z - start.z), 0, u) + u * PI * 2, 0);
    o.scale.setScalar(mix(KID_SIZE, RIDER_SIZE, u));
    actor.pose = 'fall';
    return true;
  }
  private grownup(state: GameState, beast: Beast, dt: number): void {
    const actor = this.c.actors[0], o = actor.object, busy = state.crane.part >= 0;
    o.visible = state.grownup;
    if (!state.grownup) return;
    actor.speed = 0;
    a.set(CRANE_AT.x, this.cabY, CRANE_AT.z + 2.7);
    if (!(state.phase === 'wake' && this.mount(state, beast, 0, dir.copy(a)))) {
      o.visible = true;
      o.position.set(CRANE_AT.x, this.cabY + this.horn * 0.4 * Math.abs(Math.sin(this.horn * 12)), CRANE_AT.z + 2.7); o.scale.setScalar(GROWNUP_SIZE);
      o.rotation.set(0, 0.55 - clamp(state.spin, -1, 1) * 0.35, clamp(state.spin, -1, 1) * -0.08);
      actor.pose = this.cheer > 0 || state.phase === 'wake' ? 'cheer' : this.horn > 0 ? 'wave' : busy ? 'push' : 'idle';
    }
    actor.update(dt);
  }

  private cursors(state: GameState, beast: Beast): void {
    const { c } = this;
    for (const k of KIDS) {
      if (!state.kids[k].present) continue;
      const cur = state.cursors[k], seat = SEAT[k + 1], pulse = 1 + Math.sin(c.t * 6 + k) * 0.05;
      beast.voxelMatrix(cur.voxel, c.m2, cur.nx * 0.62, cur.ny * 0.62, cur.nz * 0.62);
      const face = facing('frame', cur.nx, cur.ny, cur.nz, pulse);
      c.glow.add('frame', c.m.multiplyMatrices(c.m2, face), WHITE, 1);
      c.solid.add('frame', c.m.multiplyMatrices(c.m2, facing('frame', cur.nx, cur.ny, cur.nz, pulse * 1.16)), seat);
      // the thing in the hand: bobs in front of its place, and waits big over the child's head
      const kind = cur.next, bob = 0.35 + Math.sin(c.t * 5) * 0.12, p = this.kidAt[k];
      const y = p.y + c.actors[k + 1].height * KID_SIZE + 1.1;
      if (kind === 'paint') {
        const color = PARTY[Math.floor(c.t * 3) % PARTY.length];
        beast.voxelMatrix(cur.voxel, c.m2, cur.nx * (0.9 + bob), cur.ny * (0.9 + bob), cur.nz * (0.9 + bob));
        a.setFromMatrixPosition(c.m2);
        c.solid.add('ball', place(c.m, a.x, a.y, a.z, 0.42), color);
        c.solid.add('ball', place(c.m, p.x, y + 0.2, p.z, 0.6), color);
        continue;
      }
      beast.voxelMatrix(cur.voxel, c.m2, cur.nx * (0.5 + bob), cur.ny * (0.5 + bob), cur.nz * (0.5 + bob));
      c.glow.add(kind, c.m.multiplyMatrices(c.m2, facing(kind, cur.nx, cur.ny, cur.nz, 1.1)), WHITE, 0.72);
      c.solid.add(kind, place(c.m, p.x, y, p.z, 1.25, 0, Math.sin(c.t * 2) * 0.4));
    }
  }

  // ---- waking up -------------------------------------------------------------------------------------------------
  private wakeUp(beast: Beast, state: GameState, dt: number): void {
    const t = state.phaseTime - WAKE.aliveAt, u = clamp(t / 0.7), roar = clamp(1 - Math.abs(t - 1.15) / 0.55), landed = t - 0.7;
    const squash = u < 1 ? 0.5 * (1 - smooth(u * 4)) - 0.35 * Math.sin(PI * u) : Math.exp(-landed * 5) * Math.cos(landed * 13) * 0.9 + roar * -0.15;
    beast.root.position.set(0, mix(TABLE_H, 0, u) + Math.sin(PI * u) * 5, mix(0, JUMP_TO, smooth(u)));
    beast.root.rotation.set(0, state.turn, 0);
    beast.move({ t: state.phaseTime, speed: u < 1 ? 6 : 0.6, squash, roar, dance: t > 2.4 ? 0.35 : 0 }, dt);
    if (this.nextConfetti === 0 && u >= 1) {
      this.nextConfetti = 1;
      this.c.parts.shoot({ x: 0, y: 0.4, z: JUMP_TO, count: 34, spread: 14, vy: 3, size: 0.3, colors: [WHITE, col('#d3a25f'), col('#f0dc9a')], life: 0.8 });
    } else if (this.nextConfetti === 1 && t > 1.1) {
      this.nextConfetti = 2;
      this.c.parts.trick(beast.model.trick, { ...beast.mouth(a), vz: 9, vy: 3, spread: 5, count: 26 }, SEAT[0]);
    }
  }

  private camera(state: GameState, beast: Beast, dt: number, snap: boolean): void {
    const { stage } = this.c, pts: { x: number; y: number; z: number }[] = [], w = beast.wide + 0.5;
    const top = TABLE_H + beast.top;
    let yaw = 0, pitch = 0.36, margin = 1.2;
    if (state.phase === 'decorate') {
      yaw = 0.16; pitch = 0.16; margin = 0.8;
      pts.push({ x: -w - 4.2, y: 2, z: 4.4 }, { x: w + 4.2, y: 2, z: 4.4 }, { x: 0, y: top + 2, z: 0 }, { x: 0, y: 0.5, z: 5 });
    } else if (state.phase === 'wake' && state.phaseTime > WAKE.aliveAt) {
      const up = smooth((state.phaseTime - WAKE.mountAt + 0.4) / 0.8); // then round to where the riders sit
      yaw = mix(0.42, beast.frontYaw, up); pitch = mix(0.2, 0.46, up);
      pts.push({ x: -w - 2, y: 0, z: JUMP_TO }, { x: w + 2, y: 0, z: JUMP_TO }, { x: 0, y: beast.peak + 0.4, z: JUMP_TO }, { x: 0, y: beast.top + 1 + beast.root.position.y, z: beast.root.position.z }, { x: 0, y: 0, z: JUMP_TO + 6 });
    } else {
      pts.push({ x: -TABLE_R, y: 0, z: 0 }, { x: TABLE_R, y: 0, z: 0 }, { x: 0, y: top + 0.8, z: 0 }, { x: CRANE_AT.x - 1.6, y: this.cabY + 4.4, z: CRANE_AT.z + 3 });
      if (state.crane.part >= 0 && state.crane.phase !== 'bring') pts.push({ x: 0, y: this.hook.y + 0.6, z: 0 });
      for (const k of KIDS) if (state.kids[k].present) { const { x, z } = state.kids[k]; pts.push({ x, y: 0, z: z + 0.5 }, { x, y: 3.4, z }); }
      for (const cube of state.cubes) if (cube.state === 'rest' || cube.state === 'falling') pts.push({ x: clamp(cube.x, FLOOR.minX, FLOOR.maxX), y: 0, z: cube.z + 1 });
    }
    stage.frame(pts, { yaw, pitch, minDistance: 14, maxDistance: 60, margin, snap }, dt);
    const z = beast.root.position.z * 0.7;
    stage.sky.focus(0, 3, z + 1, 20);
  }
}
