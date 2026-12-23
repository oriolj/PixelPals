/** The creature: shown whole while choosing, built block by block, then alive. */
import { SEAT_COLORS, type BlockSwarm, type Crumbs, type Kit } from '@shared/blocks/contract.ts';
import { CREATURE_AT, PARTY_BPM, type Cell, type GameState } from '../contract.ts';
import { BuildingView } from './building.ts';
import { arc, type Draw } from './draw.ts';

interface Spot { x: number; y: number; z: number }
/** What it stands on is drawn loose, so wheels can turn and paws can walk. */
const isLeg = (c: Cell): boolean => c.part === 'piece0';

export class CreatureView {
  readonly building: BuildingView;
  private readonly pose = { x: 0, y: 0, z: 0, yaw: 0, roll: 0 };
  private readonly spot: Spot = { x: 0, y: 0, z: 0 };
  private rolled = 0;
  constructor(kit: Kit) { this.building = new BuildingView(kit, isLeg); }
  reset(): void { this.building.reset(); this.rolled = 0; }

  toWorld(p: Spot, out: Spot): void {
    const { x, y, z, yaw, roll } = this.pose, px = p.x, pz = p.z;
    out.x = x + px * Math.cos(yaw) + pz * Math.sin(yaw);
    out.y = y + p.y + px * roll;
    out.z = z - px * Math.sin(yaw) + pz * Math.cos(yaw);
  }

  update(s: GameState, dt: number, swarm: BlockSwarm, crumbs: Crumbs, draw: Draw): void {
    const c = s.creature, group = this.building.group;
    group.visible = s.phase === 'choose' || s.phase === 'build' || s.phase === 'smash' || s.phase === 'party';
    if (!group.visible) return;
    const p = this.pose, awake = s.phase === 'smash' || s.phase === 'party', { under } = c, m = s.smash;
    const beat = Math.abs(Math.sin(((s.phaseTime * PARTY_BPM) / 60) * Math.PI));
    p.x = awake ? c.x : CREATURE_AT.x; p.z = awake ? c.z : CREATURE_AT.z; p.y = p.yaw = p.roll = 0;
    if (s.phase === 'choose') p.yaw = Math.sin(s.phaseTime * 0.6) * 0.55;
    if (awake) {
      // A head-butt goes forward and down, a tail swipe turns the whole back, a stomp goes up and comes down hard.
      const butt = arc(m.butt), swipe = Math.sin(m.swipe * Math.PI * 2) * m.swipe, up = m.stomp > 0.25 ? arc((m.stomp - 0.25) / 0.75) : 0;
      p.yaw = c.heading + swipe * 0.55;
      p.x += Math.cos(p.yaw) * butt * 1.3; p.z -= Math.sin(p.yaw) * butt * 1.3;
      p.y = up * 2.6 + c.bounce * Math.abs(Math.sin(c.bounce * Math.PI * 2)) * 1.1 + beat * (s.phase === 'party' ? 0.45 : under === 'springs' ? 0.4 : 0.1);
      p.roll = Math.sin(s.phaseTime * Math.PI * 2) * 0.03 - butt * 0.16 + up * 0.12;
      this.rolled += c.speed * dt;
    } else if (c.alive && s.phase === 'build') { // it wakes up
      p.y = beat * 0.4;
      p.roll = Math.sin(s.time * 12) * 0.04;
    }
    group.position.set(p.x, p.y, p.z);
    group.rotation.set(0, p.yaw, 0);
    group.rotateZ(p.roll);
    this.building.update(c, s.phase !== 'build', dt, swarm, crumbs);

    const at = this.spot;
    c.plan.forEach((cell, i) => {
      if (!isLeg(cell) || !this.building.isUp(i)) return;
      const front = cell.x >= 0, near = cell.z >= 0;
      let turn = 0, x = cell.x + 0.5, y = cell.y + 0.5 - p.y; // the feet stay on the grass while the body bounces
      if (awake && under === 'wheels') {
        turn = -this.rolled;
        const axle = front ? 2 : -3, dx = x - axle, dy = cell.y - 0.5, cs = Math.cos(turn), sn = Math.sin(turn);
        x = axle + dx * cs - dy * sn; y = 1 + dx * sn + dy * cs - p.y;
      } else if (awake && under === 'paws') {
        const step = this.rolled * 1.6 + (front === near ? 0 : Math.PI);
        x += Math.sin(step) * (cell.y ? 0.16 : 0.4); y += Math.max(0, Math.cos(step)) * 0.4;
      } else if (cell.y) y += p.y * 0.6;
      at.x = x; at.y = y; at.z = cell.z + 0.5;
      this.toWorld(at, at);
      swarm.add(cell.block, at.x, Math.max(0.3, at.y), at.z, 1, 0, p.yaw, turn);
    });
    if (s.phase === 'choose') this.arrows(s, draw);
  }

  /** Arrows left and right of the part each seat may change; a tick once it is taken. */
  private arrows(s: GameState, draw: Draw): void {
    const at = this.spot;
    for (const seat of [0, 1, 2] as const) {
      at.x = seat === 0 ? 0 : seat === 1 ? 4.2 : -5; at.y = seat ? 8.9 : 1; at.z = seat ? 0 : 2.8;
      if (seat) this.toWorld(at, at); else { at.x = CREATURE_AT.x; at.z += CREATURE_AT.z; }
      const { x, y, z } = at, tint = SEAT_COLORS[seat];
      if (s.creature.locked[seat]) {
        const pop = 1 + Math.max(0, Math.sin(s.time * 5)) * 0.08;
        draw.bright.add('#ffffff', x, y, z, 1.5 * pop, 1.5 * pop, 0.2);
        draw.bright.add(tint, x, y, z + 0.08, 1.3 * pop, 1.3 * pop, 0.2);
        draw.bright.add('#ffffff', x - 0.27, y - 0.14, z + 0.25, 0.2, 0.55, 0.1, 0, 0, Math.PI / 4);
        draw.bright.add('#ffffff', x + 0.17, y + 0.03, z + 0.25, 0.2, 0.95, 0.1, 0, 0, -Math.PI / 4);
        continue;
      }
      const out = (seat ? 0.6 : 1.5) + Math.abs(Math.sin(s.time * 3.5)) * 0.35;
      for (const side of [-1, 1]) { // the arrow points down by itself: a quarter turn makes it left or right
        draw.arrow.add('#ffffff', x + side * (out + 1.38), y, z - 0.06, 1.15, 1.15, 1, 0, 0, side * (Math.PI / 2));
        draw.arrow.add(tint, x + side * (out + 1.27), y, z + 0.08, 0.92, 0.92, 1, 0, 0, side * (Math.PI / 2));
      }
    }
  }
}
