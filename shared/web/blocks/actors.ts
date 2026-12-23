import * as THREE from 'three';
import { pickOf, setCast } from '../runtime/picks.ts';
import type { Actor, ActorId, Pose, Tool } from './contract.ts';
import { glows, lampLight, litWorlds, type Glow } from './lamps.ts';
import { actorMaterial, U } from './materials.ts';
import { BONES, model, ROSTER, type Bone, type CharacterId } from './models.ts';
import { rest, strike, type Joint, type Joints } from './poses.ts';

setCast(ROSTER.length);
/** These three are places at the table, not people: the player of that seat chooses who sits there. */
const SEAT_OF: Partial<Record<ActorId, number>> = { grownup: 0, heroA: 1, heroB: 2 };

/** How fast the character of this seat runs: Zippy is quick, everybody else is 1. Games hand it to their sim as `pace`. */
export const paceOf = (seat: number): number => (ROSTER[pickOf(seat)] === 'cheetah' ? 1.6 : 1);

const BLEND = 0.16; // seconds from one pose to the next
const POP = 0.35;   // seconds a new character takes to settle
const FIELDS = ['rx', 'ry', 'rz', 'x', 'y', 'z', 's', 'sy'] as const;
const FACE = new Set<Bone>(['eyes', 'happy', 'closed', 'smile', 'open', 'oh', 'jet']); // these switch, they do not blend
const joints = (): Joints => { const j = Object.fromEntries(BONES.map((b) => [b, {} as Joint])) as Joints; rest(j); return j; };

/** The drawn mesh of an actor, for the x-ray. */
export const meshes = new WeakMap<Actor, THREE.SkinnedMesh>();
let born = 0;

/** `fixed` = this character whatever the players choose (the dev page, a crowd). */
export function createActor(id: ActorId, fixed?: CharacterId): Actor {
  const seatNo = fixed ? undefined : SEAT_OF[id];
  const who = (): CharacterId => fixed ?? (seatNo === undefined ? id : ROSTER[pickOf(seatNo)] ?? id);
  // The height belongs to the role: games read it once to place carts, labels and stacks.
  const height = model(id).height;
  let character = who(), m = model(character), pop = 1;
  const look = actorMaterial(), object = new THREE.Group(), seed = (born++ * 2.399) % 6.28;
  object.name = id;
  const bones = Object.fromEntries(BONES.map((b) => { const o = new THREE.Bone(); o.name = b; return [b, o]; })) as Record<Bone, THREE.Bone>;
  const base = {} as Record<Bone, THREE.Vector3>;
  const measure = () => {
    for (const b of BONES) {
      const p = m.parent[b], at = new THREE.Vector3(...m.pivot[b]);
      base[b] = p ? at.sub(new THREE.Vector3(...m.pivot[p])) : at;
      bones[b].position.copy(base[b]);
    }
  };
  measure();
  for (const b of BONES) { const p = m.parent[b]; if (p) bones[p].add(bones[b]); }
  // the ring stays on the ground while the body jumps
  bones.root.remove(bones.ring);
  const mesh = new THREE.SkinnedMesh(m.geometry, look.material);
  mesh.add(bones.root, bones.ring);
  mesh.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(BONES.map((b) => bones[b]));
  mesh.bind(skeleton);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.renderOrder = 2; // after the world and the silhouettes
  mesh.frustumCulled = false; // poses leave the resting bounds; there are never many
  object.add(mesh);
  const fit = () => mesh.scale.setScalar(height / m.height * (1 + 0.45 * Math.sin(pop * Math.PI * 2.5) * (1 - pop) ** 2 - 0.35 * (1 - pop) ** 4));
  fit();
  /** Somebody else takes the place: same object, same bones, another body. Everyone in the roster has the same skeleton. */
  function become(next: CharacterId): void {
    character = next; m = model(next); pop = 0;
    mesh.geometry = m.geometry;
    for (const c of mesh.children) if ((c as THREE.SkinnedMesh).isSkinnedMesh) (c as THREE.SkinnedMesh).geometry = m.geometry; // its silhouettes
    measure();
    BONES.forEach((b, i) => { const [x, y, z] = m.pivot[b]; skeleton.boneInverses[i].makeTranslation(-x, -y, -z); });
  }

  const now = joints(), from = joints(), aim = joints();
  let shown: Pose | null = null, t = 0, poseT = 0, stride = 0, blend = 1, tool: Tool = 'none', seat: string | null = null;
  const glow: Glow = { object, at: new THREE.Vector3(), strength: 1 };

  function apply(): void {
    for (const b of BONES) {
      const o = bones[b], j = now[b], p = base[b];
      o.position.set(p.x + j.x, p.y + j.y, p.z + j.z);
      o.rotation.set(j.rx, j.ry, j.rz);
      o.scale.set(j.s, j.s * j.sy, j.s);
    }
    for (const k of ['pick', 'hammer', 'lamp'] as const) bones[k].scale.setScalar(k === tool ? 1 : 0.0001);
    bones.ring.scale.setScalar(seat && actor.pose !== 'ride' ? 1 : 0.0001);
    // a lantern hangs straight down whatever the arm does
    if (tool === 'lamp') bones.lamp.rotation.set(-now.armR.rx - now.torso.rx, 0, m.parent.lamp === 'armR' ? -now.armR.rz : 0);
  }

  const actor: Actor = {
    id, object, height, pose: 'idle', speed: 0, beat: 0,
    setTool(next) { tool = next; if (tool === 'lamp') glows.add(glow); else glows.delete(glow); },
    setSeatColor(color) {
      seat = color;
      look.seatOn.value = color ? 1 : 0;
      if (color) look.seat.value.set(color);
    },
    update(dt) {
      const step = Number.isFinite(dt) ? dt : 0, speed = Number.isFinite(actor.speed) ? Math.abs(actor.speed) : 0;
      const next = who();
      if (next !== character) become(next);
      if (pop < 1) { pop = Math.min(1, pop + step / POP); fit(); }
      t += step; poseT += step;
      stride += step * Math.min(19, speed * (m.kind === 'person' ? 2.6 / (m.leg + 0.12) : 8)); // short legs go faster
      if (shown !== actor.pose) {
        for (const b of BONES) Object.assign(from[b], now[b]);
        blend = shown === null ? 1 : 0;
        shown = actor.pose; poseT = 0;
      }
      blend = Math.min(1, blend + step / BLEND);
      const once = actor.pose === 'mine' || actor.pose === 'place' || actor.pose === 'cheer'; // these start at their beginning
      strike(aim, m, { pose: actor.pose, t: once ? poseT : t, stride, speed, beat: Number.isFinite(actor.beat) ? actor.beat : 0, seed });
      const k = blend * blend * (3 - 2 * blend);
      for (const b of BONES) for (const f of FIELDS) now[b][f] = FACE.has(b) ? aim[b][f] : from[b][f] + (aim[b][f] - from[b][f]) * k;
      apply();
      const p = object.position;
      look.lamp.value = U.uLampGain.value > 0.35 ? lampLight(p.x, p.y + height * 0.6, p.z, litWorlds()) : 0;
      if (tool === 'lamp') { object.updateWorldMatrix(true, true); bones.lamp.getWorldPosition(glow.at); glow.strength = 1 + 0.05 * Math.sin(t * 9 + seed); }
    },
    dispose() { glows.delete(glow); look.material.dispose(); skeleton.dispose(); object.removeFromParent(); },
  };
  meshes.set(actor, mesh);
  apply();
  return actor;
}
