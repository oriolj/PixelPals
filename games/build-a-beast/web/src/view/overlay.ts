/** One full-screen quad: the round wipe between scenes, a flash, and the dimmed pause with its two bars. */
import * as THREE from 'three';

export class Overlay {
  private u = { uWipe: { value: 1 }, uFlash: { value: 0 }, uPause: { value: 0 }, uAspect: { value: 16 / 9 } };
  private mesh: THREE.Mesh;
  private wipe = 1;
  constructor(scene: THREE.Scene) {
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false,
      vertexShader: 'varying vec2 vP; void main() { vP = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: /* glsl */`
        varying vec2 vP; uniform float uWipe, uFlash, uPause, uAspect;
        float bar(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
        void main() {
          vec2 p = vec2(vP.x * uAspect, vP.y);
          vec4 c = vec4(0.05, 0.08, 0.2, 0.62 * uPause);
          float d = length(p), ink = fwidth(p.y) * 1.5;
          float ring = smoothstep(ink, -ink, abs(d - 0.36) - 0.03);
          float bars = smoothstep(ink, -ink, min(bar(p - vec2(0.11, 0.0), vec2(0.05, 0.17), 0.03), bar(p + vec2(0.11, 0.0), vec2(0.05, 0.17), 0.03)));
          c = mix(c, vec4(1.0, 0.85, 0.29, 1.0), max(ring, bars) * uPause);
          c = mix(c, vec4(1.0, 1.0, 0.94, 1.0), uFlash);
          c = mix(c, vec4(0.25, 0.66, 0.95, 1.0), smoothstep(-ink, ink, d - uWipe * 2.3));
          gl_FragColor = c;
          #include <colorspace_fragment>
        }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1000;
    scene.add(this.mesh);
  }
  /** Open the round window on a new scene. */
  open(): void { this.wipe = 0; }
  flash(): void { this.u.uFlash.value = 0.85; }
  update(dt: number, aspect: number, paused: boolean): void {
    this.wipe = Math.min(1, this.wipe + dt / 0.55);
    this.u.uWipe.value = this.wipe * this.wipe;
    this.u.uFlash.value *= Math.exp(-dt * 5);
    if (this.u.uFlash.value < 0.01) this.u.uFlash.value = 0;
    this.u.uAspect.value = aspect;
    this.u.uPause.value = paused ? 1 : 0;
    this.mesh.visible = this.wipe < 1 || paused || this.u.uFlash.value > 0;
  }
}
