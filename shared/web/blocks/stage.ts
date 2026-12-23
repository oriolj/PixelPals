import * as THREE from 'three';
import type { BlockStage } from './contract.ts';
import { createFraming } from './framing.ts';
import { glows, shown } from './lamps.ts';
import { MAX_GLOWS, U } from './materials.ts';
import { createSky } from './sky.ts';

export function createStage(canvas: HTMLCanvasElement): BlockStage {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.NeutralToneMapping;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.5, 500);
  camera.position.set(0, 12, 20);
  camera.lookAt(0, 0, 0);
  const sky = createSky(scene, camera);
  let width = 1280, height = 720, ratio = 1;
  const apply = () => {
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    camera.aspect = width / Math.max(1, height);
    camera.updateProjectionMatrix();
  };
  return {
    scene, camera, renderer, sky,
    frame: createFraming(camera),
    render() {
      // the carried lamps nearest to the action
      const near = [...glows].filter((g) => shown(g.object)).sort((a, b) => a.at.distanceToSquared(sky.center) - b.at.distanceToSquared(sky.center));
      for (let i = 0; i < MAX_GLOWS; i++) {
        const g = near[i], v = U.uGlows.value[i];
        if (g) v.set(g.at.x, g.at.y, g.at.z, g.strength); else v.set(0, -999, 0, 0);
      }
      renderer.render(scene, camera);
    },
    resize(w, h) { width = w; height = h; apply(); },
    setQuality(pixelRatio, shadows) { ratio = pixelRatio; sky.shadows(shadows, pixelRatio > 0.7); apply(); },
    stats: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures }),
  };
}
