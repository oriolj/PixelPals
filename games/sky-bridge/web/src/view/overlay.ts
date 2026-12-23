/** The last layer: a soft white fade when a screen changes, and the pause sign. */
import * as THREE from 'three';

export class Overlay {
  private scene = new THREE.Scene();
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private u = { uAspect: { value: 16 / 9 }, uFade: { value: 0 }, uPause: { value: 0 } };
  constructor() {
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false, toneMapped: false, uniforms: this.u,
      vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: /* glsl */`
        varying vec2 vP; uniform float uAspect, uFade, uPause;
        float bar(vec2 p, vec2 b){ vec2 q = abs(p) - b + 0.03; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 0.03; }
        float on(float d){ return clamp(0.5 - d / fwidth(d), 0.0, 1.0); }
        void main(){
          vec2 p = vec2(vP.x * uAspect, vP.y);
          vec4 c = vec4(0.06, 0.1, 0.28, 0.5 * uPause);
          float r = length(p);
          c = mix(c, vec4(1.0), on(r - 0.36) * uPause);
          c = mix(c, vec4(0.56, 0.36, 0.84, 1.0), on(r - 0.32) * uPause);
          c = mix(c, vec4(1.0), on(min(bar(p - vec2(0.1, 0.0), vec2(0.05, 0.16)), bar(p + vec2(0.1, 0.0), vec2(0.05, 0.16)))) * uPause);
          c = mix(c, vec4(0.95, 0.98, 1.0, 1.0), uFade);
          gl_FragColor = c;
        }`,
    }));
    quad.frustumCulled = false;
    this.scene.add(quad);
  }
  resize(aspect: number): void { this.u.uAspect.value = aspect; }
  render(renderer: THREE.WebGLRenderer, fade: number, pause: number): void {
    if (fade <= 0.002 && pause <= 0.002) return;
    this.u.uFade.value = fade; this.u.uPause.value = pause;
    const auto = renderer.autoClear;
    renderer.autoClear = false;
    renderer.render(this.scene, this.cam);
    renderer.autoClear = auto;
  }
}
