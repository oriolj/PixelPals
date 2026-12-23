/**
 * The blocks still missing: tinted glass with bright edges. The first pass writes depth only, so
 * just the nearest ghost faces are painted and a deep figure never turns into fog.
 */
import * as THREE from 'three';

const VERT = /* glsl */`
attribute float aAlpha; attribute vec3 aTint;
varying vec2 vUv; varying vec3 vN; varying vec3 vTint; varying float vAlpha; varying vec3 vW;
void main() {
  vUv = uv; vTint = aTint; vAlpha = aAlpha;
  vN = normalize(mat3(modelMatrix) * normal);
  vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const FRAG = /* glsl */`
uniform float uTime;
varying vec2 vUv; varying vec3 vN; varying vec3 vTint; varying float vAlpha; varying vec3 vW;
void main() {
  vec2 d = min(vUv, 1.0 - vUv);
  float e = min(d.x, d.y), w = fwidth(e);
  float edge = 1.0 - smoothstep(0.05, 0.05 + w * 1.5, e);
  float pulse = 0.5 + 0.5 * sin(uTime * 2.6 - vW.y * 0.55);
  float light = 0.8 + 0.2 * vN.y + 0.1 * vN.z;
  vec3 body = mix(vTint, vec3(1.0), 0.04 + 0.12 * pulse) * light;
  float lum = dot(vTint, vec3(0.3, 0.6, 0.1));
  vec3 line = lum > 0.55 ? mix(vTint * vec3(0.3, 0.42, 0.62), vTint, 0.25 * pulse) : mix(vTint, vec3(1.0), 0.45 + 0.3 * pulse);
  gl_FragColor = vec4(mix(body, line, edge), clamp(vAlpha * mix(0.55 + 0.13 * pulse, 0.95, edge), 0.0, 1.0));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Ghosts {
  private depth: THREE.InstancedMesh;
  private paint: THREE.InstancedMesh;
  private tint: THREE.InstancedBufferAttribute;
  private alpha: THREE.InstancedBufferAttribute;
  private time = { value: 0 };
  private n = 0;
  readonly object = new THREE.Group();
  private m = new THREE.Matrix4();

  constructor(parent: THREE.Object3D, private max: number) {
    const g = new THREE.BoxGeometry(1, 1, 1);
    this.tint = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    this.alpha = new THREE.InstancedBufferAttribute(new Float32Array(max), 1);
    g.setAttribute('aTint', this.tint);
    g.setAttribute('aAlpha', this.alpha);
    const shader = { vertexShader: VERT, fragmentShader: FRAG, uniforms: { uTime: this.time }, transparent: true };
    this.depth = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({ ...shader, colorWrite: false }), max);
    this.paint = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({ ...shader, depthWrite: false, depthFunc: THREE.LessEqualDepth }), max);
    this.paint.instanceMatrix = this.depth.instanceMatrix;
    this.depth.renderOrder = 10; this.paint.renderOrder = 11;
    for (const mesh of [this.depth, this.paint]) { mesh.frustumCulled = false; this.object.add(mesh); }
    parent.add(this.object);
  }
  begin(dt: number): void { this.n = 0; this.time.value += dt; }
  add(x: number, y: number, z: number, color: THREE.Color, alpha: number, scale: number): void {
    if (this.n >= this.max) return;
    const i = this.n++;
    this.m.makeScale(scale, scale, scale).setPosition(x, y, z).toArray(this.depth.instanceMatrix.array, i * 16);
    this.tint.setXYZ(i, color.r, color.g, color.b);
    this.alpha.setX(i, alpha);
  }
  end(): void {
    this.depth.count = this.paint.count = this.n;
    this.depth.visible = this.paint.visible = this.n > 0;
    this.depth.instanceMatrix.needsUpdate = this.tint.needsUpdate = this.alpha.needsUpdate = true;
  }
}
