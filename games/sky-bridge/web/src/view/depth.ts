/**
 * The sky gets deeper the further down one looks, so the white guides of a bridge and both children's markers stand
 * out against it. It fades in below the kit's sun and moon and never touches them.
 */
import * as THREE from 'three';

export class Depth {
  private low = { value: new THREE.Color() };
  constructor(home: THREE.Object3D) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.ShaderMaterial({
      // custom blending, not `transparent`: it must be drawn right after the kit's dome (-10), before the world
      side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false, toneMapped: false, blending: THREE.CustomBlending, uniforms: { uLow: this.low },
      vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0)).xyww; }',
      fragmentShader: /* glsl */`
        varying vec3 vDir; uniform vec3 uLow;
        void main() {
          vec3 deep = mix(uLow, vec3(0.2, 0.42, 1.0) * max(0.09, dot(uLow, vec3(0.45, 0.35, 0.2))), 0.72);
          gl_FragColor = vec4(deep, 0.85 * smoothstep(0.24, 0.72, -normalize(vDir).y));
          #include <colorspace_fragment>
        }`,
    }));
    mesh.frustumCulled = false;
    mesh.renderOrder = -9;
    home.add(mesh);
  }
  update(fog: THREE.Fog): void { this.low.value.copy(fog.color); }
}
