/** Chase camera that solves its own distance, and free shots; everything is eased. */
import * as THREE from 'three';

const f = new THREE.Vector3();
const r = new THREE.Vector3();
const u = new THREE.Vector3();
const p = new THREE.Vector3();
const look = new THREE.Vector3();

export class CameraRig {
  readonly camera = new THREE.PerspectiveCamera(46, 16 / 9, 0.5, 1400);
  private eye = new THREE.Vector3();
  private look = new THREE.Vector3(0, 0, -1);
  private subjects = Array.from({ length: 6 }, () => ({ p: new THREE.Vector3(), r: 1 }));
  private count = 0;
  private dist = 14;
  private yaw = 0;
  private bump = 0;
  private t = 0;
  private fresh = true;

  /** next frame jumps instead of easing */
  cut() { this.fresh = true; }
  shake(a: number) { this.bump = Math.min(0.5, Math.max(this.bump, a)); }

  begin() { this.count = 0; }
  subject(at: THREE.Vector3, radius: number) {
    const s = this.subjects[this.count++];
    s.p.copy(at); s.r = radius;
  }

  /**
   * `target` (already eased by the caller) sits at height `anchorY` on screen (NDC), the view
   * tilts down by `pitch`. The distance is the smallest that keeps every subject in the margins.
   */
  chase(target: THREE.Vector3, yaw: number, pitch: number, anchorY: number, minDist: number, dt: number) {
    this.yaw = this.fresh ? yaw : this.yaw + (yaw - this.yaw) * (1 - Math.exp(-1.6 * dt));
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    f.set(-Math.sin(this.yaw) * cp, -sp, -Math.cos(this.yaw) * cp);
    r.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    u.crossVectors(r, f);
    const tv = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const th = tv * this.camera.aspect;
    let d = minDist;
    let must = 0; // never let anybody touch the edge, however fast they move
    for (let i = 0; i < this.count; i++) {
      const s = this.subjects[i];
      p.subVectors(s.p, target);
      const pf = p.dot(f), pr = Math.abs(p.dot(r)) + s.r, pu = p.dot(u);
      d = Math.max(d, pr / (0.84 * th) - pf);
      must = Math.max(must, pr / (0.98 * th) - pf);
      d = Math.max(d, (-(pu - s.r) / tv - 0.88 * pf) / (0.88 + anchorY));
      d = Math.max(d, ((pu + s.r) / tv - 0.74 * pf) / (0.74 - anchorY));
    }
    const rate = d > this.dist ? 3.2 : 1.1; // open quickly, close in slowly
    this.dist = this.fresh ? d : this.dist + (d - this.dist) * (1 - Math.exp(-rate * dt));
    this.dist = Math.max(this.dist, must);
    this.eye.copy(target).addScaledVector(f, -this.dist).addScaledVector(u, -anchorY * this.dist * tv);
    this.look.copy(this.eye).addScaledVector(f, 30);
    this.apply(dt);
  }

  /** A framed shot; eases there from wherever the camera was. */
  shot(toEye: THREE.Vector3, toLook: THREE.Vector3, rate: number, dt: number) {
    const k = this.fresh ? 1 : 1 - Math.exp(-rate * dt);
    // compare at equal reach, so the turn is as smooth as the move
    look.subVectors(toLook, toEye).normalize().multiplyScalar(30).add(toEye);
    this.eye.lerp(toEye, k);
    this.look.lerp(look, k);
    f.subVectors(this.look, this.eye).normalize();
    this.yaw = Math.atan2(-f.x, -f.z);
    this.apply(dt);
  }

  private apply(dt: number) {
    this.fresh = false;
    this.t += dt;
    this.bump *= Math.exp(-7 * dt);
    const c = this.camera;
    c.position.copy(this.eye);
    c.lookAt(this.look);
    c.position.y += Math.sin(this.t * 38) * this.bump * 0.55;
    c.updateMatrixWorld();
  }
}
