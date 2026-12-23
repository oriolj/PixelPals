import * as THREE from 'three';
import { createRng } from '../rng.ts';
import { pickOf } from '../runtime/picks.ts';
import { createActor } from './actors.ts';
import { SEAT_COLORS, type ActorId, type Block, type BlockStage, type JoinScene, type JoinSeat, type Pose } from './contract.ts';
import { createCrumbs } from './crumbs.ts';
import { createSwarm } from './swarm.ts';
import { createWorld } from './world.ts';

const WHO: ActorId[] = ['grownup', 'heroA', 'heroB'];
const PAINT: Block[] = ['yellow', 'blue', 'orange'];
const STEP = 4, TOP = 2; // between pedestals; where the actors stand
const xOf = (seat: number) => (seat - 1) * STEP + 0.5;

/** Icons made of the same blocks as everything else. o = white, x = the seat's colour, k = dark. */
const PAD = ['..ooo...ooo..', '.ooooooooooo.', 'ookooooooxxoo', 'okkkoooooxxoo', 'ookooooooooo'.padEnd(13, 'o'), 'ooooooooooooo', 'oooo.....oooo', '.oo.......oo.'];
const KEYS = ['....ooooo....', '....oxxxo....', '....oxxxo....', '....ooooo....', 'oooo.ooo.oooo', 'okko.oko.okko', 'okko.oko.okko', 'oooo.ooo.oooo'];
const LEFT = ['..xx', '.xx.', 'xx..', '.xx.', '..xx'], RIGHT = LEFT.map((r) => [...r].reverse().join(''));
const UP = ['..o..', '.ooo.', 'ooooo'], DOWN = [...UP].reverse();
const PLAY = ['x...', 'xx..', 'xxx.', 'xxxx', 'xxx.', 'xx..', 'x...'];

function island(): [number, number, number, Block][] {
  const out: [number, number, number, Block][] = [], rng = createRng(4);
  const put = (x: number, y: number, z: number, b: Block) => out.push([x, y, z, b]);
  for (let x = -13; x <= 13; x++) for (let z = -9; z <= 5; z++) {
    const edge = Math.hypot(x / 13.4, (z + 2) / 7.4) + rng() * 0.05;
    if (edge > 1) continue;
    const pond = Math.hypot((x - 7.5) / 2.6, (z - 2.2) / 1.7) < 1;
    put(x, 0, z, pond ? 'water' : Math.hypot((x - 7.5) / 3.7, (z - 2.2) / 2.7) < 1 ? 'sand' : 'grass');
    const deep = Math.floor((1 - edge) * 5 + rng() * 1.6) + 1;
    for (let d = 1; d <= deep; d++) put(x, -d, z, pond && d === 1 ? 'sand' : d < 3 ? 'dirt' : 'stone');
    if (z < -5 && edge < 0.93) { put(x, 1, z, 'grass'); put(x, 0, z, 'dirt'); if (z < -7 && Math.abs(x) < 7) { put(x, 1, z, 'dirt'); put(x, 2, z, 'grass'); } }
  }
  const tree = (x: number, y: number, z: number, h: number, crown: Block) => {
    for (let i = 0; i < h; i++) put(x, y + i, z, 'wood');
    for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) for (let dy = 0; dy < 4; dy++) {
      if (Math.abs(dx) + Math.abs(dz) + Math.max(0, dy - 1) * 1.4 + (dy === 0 ? 1 : 0) < 3.6 && (dx || dz || dy > 1)) put(x + dx, y + h - 1 + dy, z + dz, crown);
    }
  };
  tree(-9, 1, -3, 3, 'leaves'); tree(9, 2, -6, 3, 'pink'); tree(-6, 2, -6, 4, 'leaves'); tree(4, 3, -8, 3, 'leaves');
  for (const x of [-11, 11]) { put(x, 1, 0, 'planks'); put(x, 2, 0, 'planks'); put(x, 3, 0, 'lamp'); }
  for (let s = 0; s < 3; s++) {
    const cx = (s - 1) * STEP;
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) put(cx + dx, 1, dz, dx && dz ? 'white' : PAINT[s]);
  }
  return out;
}

export function createJoinScene(stage: BlockStage): JoinScene {
  const object = new THREE.Group();
  const world = createWorld(), swarm = createSwarm(900), crumbs = createCrumbs(260);
  world.fill(island());
  world.update(0);
  object.add(world.object, swarm.object, crumbs.object);
  const guests = WHO.map((id, seat) => {
    const actor = createActor(id);
    actor.object.position.set(xOf(seat), TOP, 0.5);
    actor.setSeatColor(SEAT_COLORS[seat]);
    object.add(actor.object);
    return { actor, here: 0, was: false, cheer: 0, held: false, pick: pickOf(seat), nudge: 0 };
  });
  const friends = ([['sheep', -8.5, 1, 1.6, 0.5], ['chicken', 5.2, 1, 3, -0.4], ['pig', 1, 2, -5.5, 0.2]] as const).map(([id, x, y, z, turn]) => {
    const a = createActor(id);
    a.object.position.set(x, y, z); a.object.rotation.y = turn;
    object.add(a.object);
    return a;
  });
  let t = 0, first = true;

  function icon(rows: string[], color: Block, x: number, y: number, z: number, cell: number, lift: number): void {
    rows.forEach((row, j) => [...row].forEach((ch, i) => {
      if (ch === '.') return;
      const up = ch === 'x' ? lift : 0;
      swarm.add(ch === 'x' ? color : ch === 'k' ? 'black' : 'white', x + (i - (row.length - 1) / 2) * cell, y + ((rows.length - 1) / 2 - j) * cell, z + up, cell, 0, 0, 0, 0.3);
    }));
  }

  return {
    object,
    show(seats: readonly JoinSeat[], go, dt) {
      t += dt;
      if (first) stage.sky.setCave(0);
      stage.sky.setTime(0.53);
      stage.sky.focus(0, 1, -1, 15);
      stage.sky.update(dt);
      stage.frame([{ x: -4.9, y: 0.7, z: 2 }, { x: 5.9, y: 0.7, z: 2 }, { x: 0.5, y: 6.5, z: 0.5 }], { yaw: 0, pitch: 0.16, minDistance: 8, maxDistance: 60, margin: 0.4, snap: first }, dt);
      first = false;
      swarm.begin();
      guests.forEach((g, seat) => {
        const s = seats[seat], x = xOf(seat), joined = s?.joined ?? false, color = PAINT[seat];
        if (joined && !g.was) { g.here = 0; g.cheer = 1.1; crumbs.confetti(x, TOP + 1.8, 0.6, 34); crumbs.burst({ x, y: TOP + 0.2, z: 0.9, color: SEAT_COLORS[seat], count: 16 }); }
        if (joined && s.pressed && !g.held) { g.cheer = 0.75; crumbs.burst({ x, y: TOP + 0.2, z: 1, color: SEAT_COLORS[seat], count: 8, speed: 3 }); }
        const pick = pickOf(seat);
        if (pick !== g.pick) {
          if (joined && g.was) { g.cheer = 0.6; g.nudge = 1; crumbs.burst({ x, y: TOP + 0.8, z: 0.6, color: SEAT_COLORS[seat], count: 22, speed: 4 }); }
          g.pick = pick;
        }
        g.nudge = Math.max(0, g.nudge - dt * 4);
        g.was = joined; g.held = s?.pressed ?? false;
        g.cheer = Math.max(0, g.cheer - dt);
        g.here = joined ? Math.min(1, g.here + dt / 0.45) : 0;
        const a = g.actor, k = 1 - g.here;
        a.object.visible = joined;
        a.object.position.y = TOP + k * k * 5; // drops in from above
        const size = g.here < 1 ? 0.5 + 0.5 * g.here : 1;
        a.object.scale.setScalar(size * 1.12);
        a.pose = (g.here < 0.95 ? 'fall' : g.cheer > 0 ? 'cheer' : (t + seat * 2.1) % 7 < 1.3 ? 'wave' : 'idle') as Pose;
        a.update(dt);
        if (joined) { // another character this way, and that way
          const out = 1.28 + 0.07 * Math.sin(t * 4 + seat) + 0.16 * g.nudge;
          icon(LEFT, color, x - out, TOP + 0.75, 0.9, 0.115, 0); icon(RIGHT, color, x + out, TOP + 0.75, 0.9, 0.115, 0);
        }
        if (joined) icon(s.device === 'keys' ? KEYS : PAD, color, x, 1.5, 2.09, 0.11, s.pressed ? -0.03 : 0.05);
        else {
          // an empty place: pad and keyboard take turns, their button going up and down
          const press = Math.sin(t * 6 + seat) > 0.2 ? 0.02 : 0.13, turn = (t / 1.8 + seat * 0.5) % 2;
          icon(turn < 1 ? PAD : KEYS, color, x, TOP + 1.35 + 0.1 * Math.sin(t * 2.2 + seat * 1.4), 0.6, 0.16, press);
        }
      });
      for (const seat of [0, 1]) { // up or down: two neighbours change places, as these two blocks keep doing
        if (!guests[seat].was && !guests[seat + 1].was) continue;
        const x = xOf(seat) + STEP / 2, y = 1.62, z = 2.05, turn = (t / 1.6) % 2, k = Math.min(1, (turn % 1) / 0.45), a = Math.PI * (k * k * (3 - 2 * k) + Math.floor(turn));
        const bob = 0.03 * Math.sin(t * 5);
        icon(UP, 'white', x, y + 0.42 + bob, z, 0.085, 0); icon(DOWN, 'white', x, y - 0.42 - bob, z, 0.085, 0);
        for (const [i, half] of [[seat, Math.PI], [seat + 1, 0]] as const) swarm.add(PAINT[i], x + Math.cos(a + half) * 0.21, y + Math.sin(a + half) * 0.13, z + Math.sin(a + half) * 0.15, 0.23, 0, 0, 0, 0.35);
      }
      if (guests[0].was) { // hold A: the squares light up one by one round the arrow
        const cx = xOf(0), cy = TOP + 3.75, n = 20, lit = go * n;
        icon(PLAY, 'yellow', cx + 0.06, cy, 0.6, 0.135 * (1 + 0.12 * go + 0.05 * Math.sin(t * 5)), 0);
        for (let i = 0; i < n; i++) {
          const a = Math.PI / 2 - ((i + 0.5) / n) * Math.PI * 2, on = Math.min(1, Math.max(0, lit - i));
          swarm.add(on > 0 ? 'yellow' : 'white', cx + Math.cos(a) * 0.78, cy + Math.sin(a) * 0.78, 0.6, 0.15 + 0.08 * on, 0, 0, a, 0.3 + on * 0.5);
        }
      }
      swarm.end();
      for (const f of friends) f.update(dt);
      friends[2].pose = 'sleep';
      crumbs.update(dt);
      world.update(dt);
    },
    dispose() {
      for (const a of [...guests.map((g) => g.actor), ...friends]) a.dispose();
      swarm.dispose(); crumbs.dispose(); world.dispose();
      object.removeFromParent();
    },
  };
}
