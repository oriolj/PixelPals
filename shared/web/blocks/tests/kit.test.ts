import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { cyclePick, pickOf, resetPicks, setCast } from '../../runtime/picks.ts';
import { createActor, meshes } from '../actors.ts';
import { glows } from '../lamps.ts';
import { BONES, model, ROSTER, type CharacterId } from '../models.ts';
import { kit, SEAT_COLORS, type BlockStage, type JoinSeat, type Pose } from '../index.ts';

const IDS = [...new Set<CharacterId>([...ROSTER, 'zombie', 'wolf', 'sheep', 'chicken', 'pig'])];
const POSES: Pose[] = ['idle', 'walk', 'run', 'mine', 'carry', 'place', 'push', 'cheer', 'dance', 'sit', 'ride', 'fall', 'sleep', 'wave', 'laugh'];
const finite = (o: THREE.Object3D) => { let ok = true; o.updateMatrixWorld(true); o.traverse((c) => { ok &&= c.matrixWorld.elements.every(Number.isFinite); }); return ok; };

it('there is one cast', () => {
  expect(kit.castFromUrl()).toBe('own');
  expect(kit.castFromUrl('?cast=anything&demo=x')).toBe('own');
});

describe.each(IDS)('%s', (id) => {
  it('is one mesh and holds every pose, with bad numbers too', () => {
    const a = createActor('heroA', id);
    let drawn = 0;
    a.object.traverse((o) => { if ((o as THREE.Mesh).isMesh) drawn++; });
    expect(drawn).toBe(1);
    a.setSeatColor(SEAT_COLORS[1]);
    for (const pose of POSES) {
      a.pose = pose; a.speed = 3;
      for (let i = 0; i < 40; i++) { a.beat += 0.05; a.update(1 / 60); }
      expect(finite(a.object)).toBe(true);
    }
    a.speed = NaN; a.beat = NaN; a.update(NaN); a.update(1 / 60);
    expect(finite(a.object)).toBe(true);
    for (const tool of ['pick', 'hammer', 'lamp'] as const) { a.setTool(tool); a.update(1 / 60); }
    expect(glows.size).toBe(1);
    a.dispose();
    expect(glows.size).toBe(0);
  });
});

it('swarm: counts, stops at its maximum, ignores NaN', () => {
  const s = kit.createSwarm(3), mesh = s.object as THREE.InstancedMesh;
  s.begin(); s.add('gold', NaN, 0, 0); for (let i = 0; i < 9; i++) s.add('ruby', i, 0, 0); s.end();
  expect(mesh.count).toBe(3);
  s.begin(); s.end();
  expect(mesh.count).toBe(0);
  s.dispose();
});

it('crumbs live, stay under the maximum and vanish', () => {
  const c = kit.createCrumbs(50), mesh = c.object as THREE.InstancedMesh;
  for (let i = 0; i < 9; i++) { c.burst({ x: 0, y: 0, z: 0, block: 'grass' }); c.confetti(0, 0, 0, 20); }
  c.update(1 / 60);
  expect(mesh.count).toBe(50);
  for (let i = 0; i < 300; i++) c.update(1 / 60);
  expect(mesh.count).toBe(0);
  c.dispose();
});

it('x-ray adds two shapes and takes them away', () => {
  const x = kit.createXRay({} as BlockStage), a = kit.createActor('heroB', 'own');
  const count = () => { let n = 0; a.object.traverse((o) => { if ((o as THREE.Mesh).isMesh) n++; }); return n; };
  x.add(a, '#ff0000'); x.add(a, '#00ff00');
  expect(count()).toBe(3);
  x.remove(a);
  expect(count()).toBe(1);
});

it('join scene plays through and cleans up', () => {
  const sky = { setCave() {}, setTime() {}, focus() {}, update() {} }, stage = { sky, frame() {} } as unknown as BlockStage;
  const j = kit.createJoinScene(stage, 'own'), scene = new THREE.Scene();
  scene.add(j.object);
  const seat = (joined: boolean): JoinSeat => ({ joined, device: joined ? 'keys' : null, pressed: joined });
  for (let i = 0; i < 200; i++) j.show([seat(i > 20), seat(i > 60), seat(false)], i / 200, 1 / 60);
  expect(finite(j.object)).toBe(true);
  j.dispose();
  expect(scene.children).toHaveLength(0);
});

describe('choosing a character', () => {
  const all = [true, true, true];
  it('starts with the three originals and offers the whole roster', () => {
    resetPicks(); setCast(ROSTER.length);
    expect(ROSTER.slice(0, 3)).toEqual(['grownup', 'heroA', 'heroB']);
    expect(new Set(ROSTER).size).toBe(ROSTER.length);
    const seen = new Set<number>();
    for (let i = 0; i < ROSTER.length; i++) { cyclePick(1, 1, all); seen.add(pickOf(1)); }
    expect(seen.size).toBe(ROSTER.length - 2); // the other two are taken
    resetPicks(); setCast(ROSTER.length);
  });
  it('changes the same actor live, silhouettes included, and keeps its height', () => {
    const a = kit.createActor('heroA', 'own'), x = kit.createXRay({} as BlockStage), mesh = meshes.get(a)!, { object, height } = a;
    x.add(a, '#fff'); a.update(1 / 60);
    expect(mesh.geometry).toBe(model('heroA').geometry);
    cyclePick(1, 1, all); a.update(1 / 60);
    const now = model(ROSTER[pickOf(1)]);
    expect(now).not.toBe(model('heroA'));
    mesh.traverse((o) => { if ((o as THREE.Mesh).isMesh) expect((o as THREE.Mesh).geometry).toBe(now.geometry); });
    for (let i = 0; i < 60; i++) a.update(1 / 60);
    expect([a.object === object, a.height, mesh.scale.x]).toEqual([true, height, height / now.height]);
    x.remove(a); a.dispose(); resetPicks(); setCast(ROSTER.length);
  });
  it('a swapped body moves exactly like one built that way', () => {
    const swapped = kit.createActor('heroB', 'own');
    swapped.update(0);
    cyclePick(2, 1, all);
    const built = createActor('heroB', ROSTER[pickOf(2)]);
    for (const a of [swapped, built]) { a.pose = 'sleep'; for (let i = 0; i < 90; i++) a.update(1 / 60); a.object.updateMatrixWorld(true); }
    const inverses = (a: typeof built) => meshes.get(a)!.skeleton.boneInverses.flatMap((m) => m.elements).map((v) => v + 0);
    inverses(swapped).forEach((v, i) => expect(v).toBeCloseTo(inverses(built)[i], 5));
    expect(BONES).toHaveLength(meshes.get(built)!.skeleton.bones.length);
    swapped.dispose(); built.dispose(); resetPicks(); setCast(ROSTER.length);
  });
  it.each(ROSTER)('%s wears the seat colour on the head and at the neck, and is a person', (id) => {
    const { geometry: g, kind } = model(id), fx = g.attributes.aFx, bone = g.attributes.skinIndex, worn = new Set<string>();
    for (let i = 0; i < fx.count; i++) if (fx.getX(i) === 1) worn.add(BONES[bone.getX(i)]);
    expect(kind).toBe('person');
    expect([...worn]).toEqual(expect.arrayContaining(['head', 'torso']));
  });
});
