/** Immediate-mode drawing of many small models in one draw call: begin(), add() each, end(), every frame. */
import * as THREE from 'three';

const NONE = new THREE.Matrix4().makeScale(0, 0, 0);
const v4 = new THREE.Vector4();
const WHITE = new THREE.Color('#ffffff');

export class Batch<K extends string> {
  readonly mesh: THREE.BatchedMesh;
  private ids = new Map<K, number>();
  private n = 0;
  private shown = 0;

  constructor(parent: THREE.Object3D, models: Record<K, () => THREE.BufferGeometry>, private max: number, material: THREE.Material, shadow: boolean) {
    const geos = (Object.keys(models) as K[]).map((k) => [k, models[k]()] as const);
    this.mesh = new THREE.BatchedMesh(max, geos.reduce((n, [, g]) => n + g.attributes.position.count, 0), 0, material);
    this.mesh.perObjectFrustumCulled = this.mesh.sortObjects = this.mesh.frustumCulled = false;
    this.mesh.castShadow = this.mesh.receiveShadow = shadow;
    for (const [k, g] of geos) { this.ids.set(k, this.mesh.addGeometry(g)); g.dispose(); }
    const first = this.ids.values().next().value!;
    for (let i = 0; i < max; i++) { const id = this.mesh.addInstance(first); this.mesh.setMatrixAt(id, NONE); this.mesh.setVisibleAt(id, false); }
    parent.add(this.mesh);
  }
  begin(): void { this.n = 0; }
  add(kind: K, matrix: THREE.Matrix4, color: THREE.Color = WHITE, alpha = 1): void {
    if (this.n >= this.max) return;
    const i = this.n++;
    this.mesh.setGeometryIdAt(i, this.ids.get(kind)!);
    this.mesh.setMatrixAt(i, matrix);
    this.mesh.setColorAt(i, v4.set(color.r, color.g, color.b, alpha));
  }
  end(): void {
    for (let i = this.shown; i < this.n; i++) this.mesh.setVisibleAt(i, true);
    for (let i = this.n; i < this.shown; i++) this.mesh.setVisibleAt(i, false);
    this.shown = this.n;
    this.mesh.visible = this.n > 0;
  }
}
