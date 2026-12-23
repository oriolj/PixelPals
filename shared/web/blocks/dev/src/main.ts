/**
 * Everything the kit draws, one screen each: ?demo=day|sunset|night|cave|actors|poses|tools|blocks|xray|join|party|sun|dusk|moon|roster|back
 * plus the usual t, freeze (see ../../../README.md) and who=<actor> for the poses.
 */
import { Players } from '@shared/input/players.ts';
import { createRng } from '@shared/rng.ts';
import { run } from '@shared/runtime/run.ts';
import { cyclePick, pickOf } from '@shared/runtime/picks.ts';
import { createActor } from '../../actors.ts';
import { ROSTER, type CharacterId } from '../../models.ts';
import { BLOCKS, kit, SEAT_COLORS, type Actor, type ActorId, type Block, type Pose, type Tool } from '../../index.ts';

const SCREENS = ['day', 'sunset', 'night', 'cave', 'actors', 'poses', 'tools', 'blocks', 'xray', 'join', 'party', 'sun', 'dusk', 'moon', 'roster', 'back'];
const IDS: ActorId[] = ['heroA', 'heroB', 'grownup', 'zombie', 'wolf', 'sheep', 'chicken', 'pig'];
const POSES: Pose[] = ['idle', 'walk', 'run', 'mine', 'carry', 'place', 'push', 'cheer', 'dance', 'sit', 'ride', 'fall', 'sleep', 'wave', 'laugh'];

const cast = kit.castFromUrl();
const stage = kit.createStage(document.querySelector<HTMLCanvasElement>('#game')!);
const world = kit.createWorld(), swarm = kit.createSwarm(600), crumbs = kit.createCrumbs(), xray = kit.createXRay(stage);
stage.scene.add(world.object, swarm.object, crumbs.object);
let join: ReturnType<typeof kit.createJoinScene> | null = null;
let actors: { a: Actor; go?: (t: number) => void }[] = [];
let screen = 'day', t = 0, fresh = true;

type Cell = [number, number, number, Block];
function add(id: ActorId, x: number, y: number, z: number, turn = 0, pose: Pose = 'idle', seat = -1, tool: Tool = 'none', speed = 2.5, who?: CharacterId): Actor {
  const a = who ? createActor(id, who) : kit.createActor(id, cast);
  a.object.position.set(x, y, z); a.object.rotation.y = turn; a.pose = pose; a.speed = speed; a.setTool(tool);
  if (seat >= 0) { a.setSeatColor(SEAT_COLORS[seat]); xray.add(a, SEAT_COLORS[seat]); }
  stage.scene.add(a.object); actors.push({ a });
  return a;
}

function meadow(): Cell[] {
  const out: Cell[] = [], rng = createRng(9);
  const height = (x: number, z: number) => Math.max(0, Math.round(2.2 * Math.sin(x * 0.13) + 1.8 * Math.cos(z * 0.17 + 1) + (z < -8 ? (-z - 8) * 0.35 : 0)));
  for (let x = -32; x < 32; x++) for (let z = -32; z < 32; z++) {
    const lake = Math.hypot((x - 13) / 8, (z - 4) / 6), plain = Math.hypot(x, z) < 9;
    const h = lake < 1 ? 0 : plain ? 1 : lake < 1.3 ? 1 : height(x, z) + 1;
    for (let y = -2; y < h; y++) out.push([x, y, z, y < h - 2 ? 'stone' : y < h - 1 ? 'dirt' : lake < 1.35 ? 'sand' : h > 7 ? 'snow' : 'grass']);
    if (lake < 1) { out.push([x, 0, z, 'water'], [x, -1, z, 'sand']); }
    if (!plain && lake > 1.4 && h < 7 && rng() < 0.018) {
      const crown: Block = rng() < 0.25 ? 'pink' : 'leaves';
      for (let i = 0; i < 3; i++) out.push([x, h + i, z, 'wood']);
      for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) for (let dy = 0; dy < 3; dy++) if (Math.abs(dx) + Math.abs(dz) + dy < 4) out.push([x + dx, h + 3 + dy, z + dz, crown]);
    }
  }
  // a cottage with a lamp inside
  for (let x = -7; x <= -2; x++) for (let z = -7; z <= -3; z++) for (let y = 1; y < 5; y++) {
    if (!(x === -7 || x === -2 || z === -7 || z === -3)) continue;
    const door = z === -3 && x === -5 && y < 3, window = y === 2 && (x === -3 && z === -3 || z === -5);
    if (!door) out.push([x, y, z, window ? 'glass' : y === 1 ? 'cobble' : (x === -7 || x === -2) && (z === -7 || z === -3) ? 'wood' : 'planks']);
  }
  for (let k = 0; k < 4; k++) for (let x = -8; x <= -1; x++) for (const z of [-8 + k, -2 - k]) if (k < 4) out.push([x, 4 + k, z, 'brick']);
  out.push([-4, 3, -5, 'lamp'], [2, 1, -4, 'wood'], [2, 2, -4, 'lamp'], [-8, 1, 0, 'wood'], [-8, 2, 0, 'lamp']);
  return out;
}
function cavern(): Cell[] {
  const out: Cell[] = [], rng = createRng(3), ore: Block[] = ['coal', 'gold', 'diamond', 'ruby', 'emerald'];
  for (let x = -14; x < 14; x++) for (let y = -2; y < 9; y++) for (let z = -8; z < 6; z++) {
    const inside = y >= 0 && (y < 5 && z > -5 + Math.round(1.3 * Math.sin(x * 0.7) + y * 0.4)) || z > 1 && y >= 0;
    if (inside) continue;
    out.push([x, y, z, y < 0 && Math.hypot(x - 7, z - 1) < 3 && y === -1 ? 'water' : rng() < 0.1 ? ore[Math.floor(rng() * 5)] : y < 0 && rng() < 0.3 ? 'cobble' : 'stone']);
  }
  for (const [x, y, z] of [[-9, 2, -3], [-1, 3, -4], [5, 1, -3], [11, 0, 0]] as const) out.push([x, y, z, 'lamp']);
  return out;
}

function build(name: string): void {
  screen = name; t = 0; fresh = true;
  for (const { a } of actors) { xray.remove(a); a.dispose(); }
  actors = []; world.clear(); join?.dispose(); join = null;
  world.object.visible = name !== 'join';
  stage.sky.setCave(name === 'cave' ? 1 : 0);
  stage.sky.setTime(({ sunset: 0.745, night: 0, party: 0.77, sun: 0.5, dusk: 0.74, moon: 0.02 } as Record<string, number>)[name] ?? 0.42);
  if (name === 'join') { join = kit.createJoinScene(stage, cast); stage.scene.add(join.object); return; }
  if (['day', 'sunset', 'night', 'party', 'sun', 'dusk', 'moon'].includes(name)) {
    world.fill(meadow());
    const p: Pose = name === 'party' ? 'dance' : 'idle';
    add('grownup', 0, 1, 0.5, 0.2, name === 'party' ? p : 'wave', 0, name === 'night' ? 'lamp' : 'none');
    add('heroA', 2.4, 1, 2, -0.3, name === 'party' ? p : 'cheer', 1); add('heroB', -2.4, 1, 2.2, 0.4, name === 'party' ? p : 'carry', 2);
    add('sheep', 5, 1, -1.5, -0.8, p); add('chicken', 4.3, 1, 3.2, 0.3, p); add('pig', -5.5, 1, 1.4, 0.9, p); add('wolf', -4.6, 1, 4.2, 0.5, name === 'party' ? p : 'sit');
    if (!['day', 'sun'].includes(name)) add('zombie', 1.2, 1, -2.8, 0.1, name === 'party' ? p : 'walk');
  } else if (name === 'cave') {
    world.fill(cavern());
    add('grownup', -3, 0, 0, Math.PI - 0.5, 'mine', 0, 'pick'); add('heroA', 1, 0, 1, 0.5, 'walk', 1, 'lamp'); add('heroB', 3.5, 0, -1.5, 2.6, 'mine', 2, 'hammer'); add('wolf', -6.5, 0, 1.5, 0.6, 'mine');
  } else if (name === 'xray') {
    world.fill(meadow());
    for (let x = -4; x <= 4; x++) for (let y = 1; y < 4; y++) if (x % 3 || y > 2) world.set(x, y, 3, y === 3 ? 'planks' : 'brick');
    add('grownup', 0.5, 1, 1.4, 0, 'wave', 0); add('heroA', -2.2, 1, 1.6, 0.3, 'run', 1); add('heroB', 2.6, 1, 1.6, -0.3, 'cheer', 2);
  } else {
    for (let x = -16; x < 16; x++) for (let z = -10; z < 8; z++) world.set(x, -1, z, name === 'blocks' ? 'white' : (x + z) & 1 ? 'grass' : 'grass');
    if (name === 'actors') IDS.forEach((id, i) => { const a = add(id, (i - 3.5) * 1.75, 0, 0, -0.05 * (i - 3.5) + 0.25, 'idle', i < 3 ? (i + 1) % 3 : -1); a.object.position.z = i % 2 ? 0.4 : 0; });
    if (name === 'poses') { const who = (new URLSearchParams(location.search).get('who') ?? 'heroA') as CharacterId; POSES.forEach((p, i) => add('heroA', ((i % 5) - 2) * 2.5, 0, (Math.floor(i / 5) - 1) * 3.1, 0.35, p, who === 'heroB' ? 2 : 1, 'none', 2.5, who)); }
    if (name === 'roster' || name === 'back') ROSTER.forEach((who, i) => add('heroA', ((i % 6) - 2.5) * 1.9, 0, (Math.floor(i / 6) - 1) * 2.6, name === 'back' ? Math.PI - 0.5 : 0.25, 'idle', i % 3, 'none', 0, who));
    if (name === 'tools') (['heroA', 'heroB', 'grownup', 'wolf'] as const).forEach((id, i) => (['pick', 'hammer', 'lamp'] as const).forEach((tool, k) => add(id, (i - 1.5) * 3.6 + (k - 1) * 1.15, 0, k === 1 ? 0.6 : 0, 0.7, tool === 'lamp' ? 'idle' : 'mine', -1, tool)));
    if (name === 'blocks') BLOCKS.forEach((b, i) => { const x = (i % 10) * 2 - 10, z = Math.floor(i / 10) * 3 - 4; world.set(x, 0, z, b); world.set(x + 1, 0, z, b); world.set(x, 1, z, b); });
  }
}

const VIEWS: Record<string, [number, number, number, number, number]> = { // half width, height, depth, pitch, margin
  actors: [7.2, 2.2, 0, 0.16, 0.5], poses: [5.6, 1.8, 3.6, 0.42, 0.6], tools: [6.6, 2, 0, 0.18, 0.4], blocks: [9.5, 1.5, 4, 0.62, 0.6], cave: [8.5, 4, 1, 0.3, 0.6], xray: [4, 3, 3, 0.3, 1], party: [6, 3, 3, 0.36, 1], sun: [9, 9, 0, 0.03, 0], dusk: [9, 9, 0, 0.03, 0], moon: [9, 9, 0, 0.03, 0], roster: [5.3, 1.8, 2, 0.34, 0.6], back: [5.3, 1.8, 2, 0.34, 0.6],
};
const players = new Players();
run<never>({
  update() {}, running: () => false, tick: () => [], goto: build,
  draw(_events, dt) {
    t += dt;
    if (join) {
      // ?picks=5,9,11: these characters, changed one flick at a time after two seconds
      const wish = new URLSearchParams(location.search).get('picks')?.split(',').map(Number);
      if (wish && t > 6) wish.forEach((w, i) => { if (pickOf(i) !== w) cyclePick(i, 1, [true, true, true]); });
      const s = (i: number) => ({ joined: t > 1 + i * 1.2 && !(i === 2 && t < 6), device: i === 1 ? 'keys' as const : 'pad' as const, pressed: (t + i * 0.4) % 2 < 0.2 });
      join.show([s(0), s(1), s(2)], Math.min(1, Math.max(0, (t - 7) / 3)), dt);
      return stage.render();
    }
    for (const { a } of actors) { a.beat = t * 2; a.update(dt); }
    swarm.begin();
    for (const { a } of actors) if (a.pose === 'carry') swarm.add('ruby', a.object.position.x + Math.sin(a.object.rotation.y) * 0.62, a.object.position.y + 0.72, a.object.position.z + Math.cos(a.object.rotation.y) * 0.62, 0.55, 0, a.object.rotation.y, 0);
    if (screen === 'day') for (let i = 0; i < 12; i++) swarm.add(BLOCKS[i * 2 + 1], 4 + Math.sin(t + i) * 3, 4 + Math.sin(t * 2 + i * 2) * 0.7, -3 + Math.cos(t + i) * 3, 0.5, t + i, t * 0.7, 0);
    swarm.end();
    if (screen === 'party' && fresh) for (const x of [-4, 0, 4]) crumbs.confetti(x, 3, 0, 120);
    if (screen === 'cave' && Math.floor(t * 2.6) !== Math.floor((t - dt) * 2.6)) crumbs.burst({ x: -3.4, y: 1, z: -1.4, block: 'gold' });
    crumbs.update(dt); world.update(dt);
    const [w, h, d, pitch, margin] = VIEWS[screen] ?? [7.5, 4, 4, 0.42, 1];
    stage.sky.focus(0, 1, 0, 20);
    stage.frame([{ x: -w, y: 0, z: d }, { x: w, y: 0, z: d }, { x: 0, y: h, z: -d }], { yaw: screen === 'day' ? 0.15 : 0, pitch, minDistance: 6, maxDistance: 60, margin, snap: fresh }, dt);
    stage.sky.update(dt);
    fresh = false;
    stage.render();
  },
}, { players, view: stage, audio: { unlock() {}, setMuted() {} }, tick: 1 / 60, debug: { screens: SCREENS, stage, world } });
if (!new URLSearchParams(location.search).has('demo')) build('day');
