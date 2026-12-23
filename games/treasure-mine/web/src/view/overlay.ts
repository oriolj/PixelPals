/** Over everything: square tiles that open a new scene, the pause symbol. Drawn inside the scene, so stats stay whole. */
import * as THREE from 'three';

export class Overlay {
  readonly object: THREE.Mesh;
  private u = { uAspect: { value: 16 / 9 }, uClose: { value: 0 }, uPause: { value: 0 }, uTime: { value: 0 } };
  /** 1 = all covered .. 0 = open */
  close = 0;
  private pause = 0;
  constructor() {
    this.object = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false, toneMapped: false, uniforms: this.u,
      vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: /* glsl */`
        varying vec2 vP; uniform float uAspect, uClose, uPause, uTime;
        float box(vec2 p, vec2 b){ vec2 q = abs(p) - b; return max(q.x, q.y); }
        void main(){
          vec2 p = vec2(vP.x * uAspect, vP.y);
          vec4 c = vec4(0.0);
          if (uPause > 0.0) {
            c = vec4(0.02, 0.012, 0.05, 0.6 * uPause);
            float k = 0.7 + 0.3 * uPause + 0.01 * sin(uTime * 3.0);
            vec2 q = p / k;
            if (box(q, vec2(0.36)) < 0.0) c = vec4(1.0, 0.72, 0.16, uPause);
            if (box(q, vec2(0.31)) < 0.0) c = vec4(0.24, 0.1, 0.05, uPause);
            if (min(box(q - vec2(0.1, 0.0), vec2(0.055, 0.18)), box(q + vec2(0.1, 0.0), vec2(0.055, 0.18))) < 0.0) c = vec4(1.0, 0.95, 0.8, uPause);
          }
          if (uClose > 0.0) {
            vec2 g = p * 4.0, id = floor(g), f = abs(fract(g) - 0.5);
            float h = fract(sin(dot(id, vec2(12.99, 78.23))) * 43758.5);
            float size = clamp(uClose * 2.0 - length(id + 0.5) / 9.0 - h * 0.25 + 0.2, 0.0, 1.0) * 0.52;
            if (max(f.x, f.y) < size) c = vec4(mix(vec3(0.05, 0.022, 0.03), vec3(0.1, 0.05, 0.055), h) * (max(f.x, f.y) > size - 0.05 ? 1.5 : 1.0), 1.0);
          }
          if (c.a < 0.003) discard;
          gl_FragColor = c;
          #include <colorspace_fragment>
        }`,
    }));
    this.object.frustumCulled = false;
    this.object.renderOrder = 1000;
  }
  resize(aspect: number): void { this.u.uAspect.value = aspect; }
  update(paused: boolean, dt: number): void {
    this.u.uTime.value += dt;
    this.close = Math.max(0, this.close - dt / 0.7);
    this.pause = Math.max(0, Math.min(1, this.pause + (paused ? dt : -dt) * 6));
    this.u.uClose.value = this.close;
    this.u.uPause.value = this.pause;
    this.object.visible = this.close > 0.001 || this.pause > 0.001;
  }
}
