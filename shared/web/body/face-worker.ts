/**
 * Looks at one face at a time, for all lanes in turns, away from the skeletons' workers: they come first.
 * The model is Google's Face Landmarker with its expression scores (Apache-2.0). Nothing is saved or sent.
 */
import { FaceLandmarker } from '@mediapipe/tasks-vision';
import loader from '@mediapipe/tasks-vision/vision_wasm_module_internal.js?url';
import binary from '@mediapipe/tasks-vision/vision_wasm_module_internal.wasm?url';
import model from '../../../.tools/models/face_landmarker.task?url';
import type { Box } from './contract.ts';
import { faceOf, type FaceSeen } from './face.ts';
import type { Delegate } from './worker.ts';

export type ToFaceWorker = { delegate: Delegate } | { frame: VideoFrame; box: Box };
export type FromFaceWorker = { ready: true } | { seen: FaceSeen | null; tookMs: number } | { failed: string };

const SIZE = 256; // the model's own
const full = (url: string) => new URL(url, self.location.href).href;
const post = (message: FromFaceWorker) => self.postMessage(message);
let finder: FaceLandmarker, pen: OffscreenCanvasRenderingContext2D;

async function load(delegate: Delegate) {
  pen = new OffscreenCanvas(SIZE, SIZE).getContext('2d', { willReadFrequently: delegate === 'CPU' })!;
  pen.imageSmoothingQuality = 'high';
  finder = await FaceLandmarker.createFromOptions(
    { wasmLoaderPath: full(loader), wasmBinaryPath: full(binary) },
    // Every picture for itself: the next one is another player's, and the tracking between pictures would make a blink late.
    { baseOptions: { modelAssetPath: full(model), delegate }, runningMode: 'IMAGE', numFaces: 1, outputFaceBlendshapes: true, outputFacialTransformationMatrixes: true },
  );
  pen.fillRect(0, 0, SIZE, SIZE);
  finder.detect(pen.canvas);
  post({ ready: true });
}

function look(frame: VideoFrame, { x, y, size }: Box) {
  const started = performance.now(), { displayWidth: w, displayHeight: h } = frame;
  // Grey, not the last face, where the box leaves the picture.
  pen.fillStyle = '#777';
  pen.fillRect(0, 0, SIZE, SIZE);
  pen.drawImage(frame, x * w - size / 2, y * h - size / 2, size, size, 0, 0, SIZE, SIZE);
  post({ seen: faceOf(finder.detect(pen.canvas)), tookMs: performance.now() - started });
}

self.onmessage = async ({ data }: MessageEvent<ToFaceWorker>) => {
  try {
    if ('frame' in data) look(data.frame, data.box); else await load(data.delegate);
  } catch (e) { post({ failed: String((e as Error)?.message ?? e) }); } finally { if ('frame' in data) data.frame.close(); }
};
