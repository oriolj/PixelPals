/**
 * One lane's tracker, away from the game's thread. Every lane has its own worker, so lanes run at the same time.
 * MediaPipe's loader also runs only once per worker, which suits that.
 */
import { PoseLandmarker } from '@mediapipe/tasks-vision';
import loader from '@mediapipe/tasks-vision/vision_wasm_module_internal.js?url';
import binary from '@mediapipe/tasks-vision/vision_wasm_module_internal.wasm?url';
import model from '../../../.tools/models/pose_landmarker_lite.task?url';
import { faceBox, handBoxes, OVER, sliceOf, toBody, type Body, type Box, type HandBoxes } from './contract.ts';

export type Delegate = 'CPU' | 'GPU';
export type ToWorker = { lane: number; lanes: number; delegate: Delegate } | { frame: VideoFrame; /** This lane has a player: look past its lines too. */ wide: boolean };
export type FromWorker = { ready: true } | { body: Body | null; /** Where a face and hands could be read. */ box: Box | null; hands: HandBoxes | null; tookMs: number } | { failed: string };

const full = (url: string) => new URL(url, self.location.href).href;
const post = (message: FromWorker) => self.postMessage(message);
let lane = 0, lanes = 1, tracker: PoseLandmarker;
let pen: OffscreenCanvasRenderingContext2D;
let clock = 0; // MediaPipe wants a rising number per frame

async function load(delegate: Delegate) {
  // For the CPU the picture must be in ordinary memory: reading it back from the GPU would wait for the game.
  pen = new OffscreenCanvas(256, 256).getContext('2d', { willReadFrequently: delegate === 'CPU' })!;
  tracker = await PoseLandmarker.createFromOptions(
    { wasmLoaderPath: full(loader), wasmBinaryPath: full(binary) },
    { baseOptions: { modelAssetPath: full(model), delegate }, runningMode: 'VIDEO', numPoses: 1 },
  );
  // The first picture takes a second or two on the GPU (shaders): spend it now, not on a player.
  pen.fillRect(0, 0, 256, 256);
  tracker.detectForVideo(pen.canvas, ++clock);
  post({ ready: true });
}

function track(frame: VideoFrame, wide: boolean) {
  const started = performance.now(), { displayWidth, displayHeight } = frame, { canvas } = pen;
  const slice = sliceOf(lane, lanes, displayWidth, OVER);
  // The model looks at 256 x 256: half of a 720p picture loses nothing and costs a quarter.
  const scale = Math.min(1, 360 / displayHeight), width = Math.round(slice.width * scale), height = Math.round(displayHeight * scale);
  if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
  // Always the same picture size: the tracker remembers where in it the player was. What it must not see yet is black.
  const part = wide ? slice : sliceOf(lane, lanes, displayWidth);
  if (!wide) { pen.fillStyle = '#000'; pen.fillRect(0, 0, width, height); }
  pen.drawImage(frame, part.x, 0, part.width, displayHeight, (part.x - slice.x) * scale, 0, part.width * scale, height);
  clock = Math.max(clock + 1, Math.round(started));
  const marks = tracker.detectForVideo(canvas, clock).landmarks[0];
  const where = [lane, lanes, OVER, displayWidth, displayHeight] as const;
  post({ body: marks ? toBody(marks, lane, lanes, OVER, displayWidth / displayHeight) : null, box: marks ? faceBox(marks, ...where) : null, hands: marks ? handBoxes(marks, ...where) : null, tookMs: performance.now() - started });
}

self.onmessage = async ({ data }: MessageEvent<ToWorker>) => {
  try {
    if ('lanes' in data) { ({ lane, lanes } = data); await load(data.delegate); } else track(data.frame, data.wide);
  } catch (e) { post({ failed: String((e as Error)?.message ?? e) }); } finally { if ('frame' in data) data.frame.close(); }
};
