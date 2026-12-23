/** Full-screen layer: the snowy iris between scenes, and the pause symbol. */
import * as THREE from 'three';

export class Overlay {
  private scene = new THREE.Scene();
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private mat = new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
    uniforms: { uAspect: { value: 16 / 9 }, uClose: { value: 0 }, uPause: { value: 0 }, uTime: { value: 0 } },
    vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: /* glsl */`
      varying vec2 vP; uniform float uAspect, uClose, uPause, uTime;
      float box(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
      float cov(float d){ return clamp(0.5 - d / fwidth(d), 0.0, 1.0); }
      void main(){
        vec2 p = vec2(vP.x * uAspect, vP.y);
        vec4 c = vec4(0.72, 0.85, 1.0, 0.0);
        if (uPause > 0.0) {
          c = vec4(0.05, 0.09, 0.25, 0.58 * uPause);
          float pop = 0.36 * (0.7 + 0.3 * uPause) * (1.0 + 0.02 * sin(uTime * 3.0));
          float d = length(p) - pop;
          c = mix(c, vec4(0.03, 0.06, 0.2, 0.6), cov(length(p + vec2(0.0, 0.03)) - pop - 0.03) * uPause);
          c = mix(c, vec4(1.0), cov(d - 0.03) * uPause);
          c = mix(c, vec4(0.91, 0.31, 0.36, 1.0), cov(d + 0.015) * uPause);
          float bars = min(box(p - vec2(0.105, 0.0), vec2(0.055, 0.175), 0.04), box(p + vec2(0.105, 0.0), vec2(0.055, 0.175), 0.04));
          c = mix(c, vec4(1.0), cov(bars) * uPause);
        }
        if (uClose > 0.0) {
          float a = atan(p.y, p.x);
          float edge = 1.0 + 0.045 * sin(a * 9.0 + uTime) + 0.03 * sin(a * 17.0 - uTime * 1.4);
          float R = (1.0 - uClose) * 2.3 * edge;
          float r = length(p);
          c = mix(c, vec4(0.72, 0.85, 1.0, 1.0), smoothstep(R - 0.01, R + 0.01, r));
          c = mix(c, vec4(0.95, 0.975, 1.0, 1.0), smoothstep(R + 0.13, R + 0.15, r));
        }
        if (c.a < 0.003) discard;
        gl_FragColor = c;
      }`,
  });
  private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat);
  /** 0 open .. 1 all snow */
  close = 0;
  pause = 0;

  constructor() { this.quad.frustumCulled = false; this.scene.add(this.quad); }
  resize(aspect: number) { this.mat.uniforms.uAspect.value = aspect; }

  render(renderer: THREE.WebGLRenderer, dt: number) {
    const u = this.mat.uniforms;
    u.uTime.value += dt;
    if (this.close <= 0.001 && this.pause <= 0.001) return;
    u.uClose.value = this.close;
    u.uPause.value = this.pause;
    renderer.render(this.scene, this.cam);
  }
  dispose() { this.quad.geometry.dispose(); this.mat.dispose(); }
}
