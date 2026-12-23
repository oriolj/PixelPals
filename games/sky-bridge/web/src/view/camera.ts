/**
 * The camera: always from the +z side, so right on the stick is right on the screen. It finds the nearest
 * place that sees every point (people first, then what they build), and glides there.
 */
import * as THREE from 'three';
import { CASTLE, KIDS, LEGS, PARTY, slidePoint, type GameState } from '../contract.ts';
import { castleX } from './castle.ts';
import { clamp } from './paint.ts';

const FILL = 0.95; // how much of the picture the points may use
const LEAD = 0.75; // seconds
interface Shot { yaw: number; pitch: number; min: number; max: number }
const SHOTS: Record<'travel' | 'launch' | 'treasure' | 'slide' | 'party', Shot> = {
  travel: { yaw: -0.1, pitch: 0.7, min: 14, max: 42 },
  launch: { yaw: -0.2, pitch: 0.42, min: 24, max: 46 },
  treasure: { yaw: -0.07, pitch: 0.3, min: 20, max: 42 },
  slide: { yaw: -0.12, pitch: 0.5, min: 16, max: 24 },
  party: { yaw: 0, pitch: 0.36, min: 18, max: 34 },
};

export class Camera {
  /** Middle of what is seen, for the shadows. */
  readonly focus = new THREE.Vector3();
  distance = 25;
  private at = new THREE.Vector3();
  private speed = new THREE.Vector3();
  private yaw = 0; private pitch = 0.7;
  private snap = true;
  private points: number[] = [];
  private right = new THREE.Vector3(); private up = new THREE.Vector3(); private ahead = new THREE.Vector3();
  private want = new THREE.Vector3();

  cut(): void { this.snap = true; }

  private add(x: number, y: number, z: number, side = 0.8, head = 2.4): void {
    this.points.push(x - side, y, z, x + side, y, z, x, y + head, z);
  }

  private collect(s: GameState, dragonFace: THREE.Vector3): Shot {
    const c = s.cart, { islands, bridges, slide } = s.layout;
    this.points.length = 0;
    this.add(c.x, c.y, c.z);
    if (c.mode === 'walk' && s.phase === 'travel') this.add(c.grownup.x + c.vx * LEAD, c.y, c.grownup.z + c.vz * LEAD);
    // Also where a running child will be in a moment, or the glide always trails behind them.
    for (const i of KIDS) { const k = s.kids[i]; if (k.present && k.mode === 'walk') this.add(k.x + k.vx * LEAD, k.y, k.z + k.vz * LEAD); }
    for (const i of KIDS) { const k = s.kids[i]; if (k.present) this.add(k.x, k.mode === 'fall' ? Math.max(k.y, c.y - 5) : k.y, k.z, 1.6, 2.4 + k.stack.length * 0.42); }
    const castle = islands[CASTLE];
    switch (s.phase) {
      case 'travel': {
        if (c.mode === 'fly') {
          this.add(castle.x0 + 8, castle.top, castle.cz, 3, 8);
          return SHOTS.launch;
        }
        if (c.x > castle.x0) { this.add(castleX(castle), castle.top, castle.cz, 9, 7); return SHOTS.treasure; }
        this.add(c.grownup.x, c.grownup.y, c.grownup.z);
        const bridge = bridges[s.leg], next = islands[s.leg + 1];
        let left = c.x;
        for (const i of KIDS) if (s.kids[i].present) left = Math.min(left, s.kids[i].x);
        const reach = (x: number): number => Math.min(x, left + 25);
        if (bridge && !bridge.done) for (const r of bridge.routes) {
          const row = r.rows.find((o) => o.cells.some((e) => e.at < 0));
          if (row) this.add(reach(row.x + 2.5), row.top, row.z0 + row.width / 2, 1.5, 1.5);
        }
        if (s.leg < LEGS - 1) this.add(reach(next.x0 + 1), next.top, next.cz, 0.5, 1);
        else this.add(reach(bridge.routes[0].rows[bridge.routes[0].rows.length - 1].x), bridge.routes[0].rows.at(-1)!.top, next.cz, 1, 3);
        if (s.dragon.mode === 'asleep' && s.leg === 4 && c.x > dragonFace.x - 17) this.add(dragonFace.x, dragonFace.y, dragonFace.z, 1.6, 1);
        if (s.dragon.mode === 'waking' && s.dragon.modeTime < 3) this.add(Math.max(dragonFace.x, c.x - 12), clamp(dragonFace.y, c.y - 4, c.y + 6), clamp(dragonFace.z, -9, 6), 1.5, 2);
        return SHOTS.travel;
      }
      case 'treasure':
        this.add(castleX(castle), castle.top, castle.cz - 6, 10.5, 12.5);
        return SHOTS.treasure;
      case 'slide': {
        this.add(c.grownup.x, c.grownup.y, c.grownup.z);
        const q = slidePoint(slide, Math.min(1, s.slide.t + 0.09));
        this.add(q.x, q.y, q.z, 2, 1);
        return SHOTS.slide;
      }
      case 'party': {
        const isle = islands[PARTY];
        this.add(c.grownup.x, c.grownup.y, c.grownup.z);
        this.add(isle.cx, isle.top, isle.cz + 1.5, 9, 3);
        this.add(isle.cx, isle.top, isle.cz - 6, 9.5, 4.5);
        if (s.dragon.modeTime > 2) this.add(dragonFace.x, dragonFace.y, dragonFace.z, 1.8, 1.8);
        return SHOTS.party;
      }
    }
  }

  update(cam: THREE.PerspectiveCamera, s: GameState, dragonFace: THREE.Vector3, dt: number, jolt: number, time: number): void {
    const shot = this.collect(s, dragonFace), P = this.points, turn = this.snap ? 1 : 1 - Math.exp(-dt * 1.6);
    this.yaw += (shot.yaw - this.yaw) * turn;
    this.pitch += (shot.pitch - this.pitch) * turn;
    const { right, up, ahead, want } = this;
    cam.rotation.set(-this.pitch, this.yaw, 0, 'YXZ');
    cam.updateMatrixWorld();
    cam.matrixWorld.extractBasis(right, up, ahead);
    ahead.negate();
    const tv = Math.tan((cam.fov * Math.PI) / 360) * FILL, th = tv * cam.aspect;
    let a = -1e9, b = -1e9, c = -1e9, d = -1e9, near = 1e9, far = -1e9;
    for (let i = 0; i < P.length; i += 3) {
      const x = P[i] * right.x + P[i + 1] * right.y + P[i + 2] * right.z, y = P[i] * up.x + P[i + 1] * up.y + P[i + 2] * up.z, f = P[i] * ahead.x + P[i + 1] * ahead.y + P[i + 2] * ahead.z;
      a = Math.max(a, x - f * th); b = Math.max(b, -x - f * th); c = Math.max(c, y - f * tv); d = Math.max(d, -y - f * tv);
      near = Math.min(near, f); far = Math.max(far, f);
    }
    // the nearest point along the view that still sees everything
    const mid = (near + far) / 2, back = clamp(mid + (a + b) / (2 * th), shot.min, shot.max), back2 = clamp(mid + (c + d) / (2 * tv), shot.min, shot.max);
    const dist = Math.max(back, back2), f = mid - dist;
    want.copy(right).multiplyScalar((a - b) / 2).addScaledVector(up, (c - d) / 2).addScaledVector(ahead, f);
    if (this.snap) { this.at.copy(want); this.speed.set(0, 0, 0); this.distance = dist; }
    else {
      // a critically damped spring: no jerk when somebody runs off or a new row begins
      const w = s.phase === 'slide' ? 4.5 : s.cart.mode === 'fly' ? 3.6 : 4, e = Math.exp(-w * dt);
      for (const k of ['x', 'y', 'z'] as const) {
        const off = this.at[k] - want[k], t = (this.speed[k] + w * off) * dt;
        this.speed[k] = (this.speed[k] - w * t) * e;
        this.at[k] = want[k] + (off + t) * e;
      }
      this.distance += (dist - this.distance) * (1 - Math.exp(-dt * 2.5));
    }
    this.snap = false;
    cam.position.copy(this.at);
    if (jolt > 0) cam.position.addScaledVector(up, Math.sin(time * 47) * jolt * 0.12);
    this.focus.copy(this.at).addScaledVector(ahead, this.distance);
  }
}
