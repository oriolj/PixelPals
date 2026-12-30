/** The trackers, away from the game's thread: finding three bodies takes longer than a frame. */
import { PoseLandmarker } from '@mediapipe/tasks-vision';
import loader from '@mediapipe/tasks-vision/vision_wasm_module_internal.js?url';
import binary from '@mediapipe/tasks-vision/vision_wasm_module_internal.wasm?url';
import model from '../../../.tools/models/pose_landmarker_lite.task?url';
import { oneLaneEach, sliceOf, toBody, type Body } from './contract.ts';

export type ToWorker = { lanes: number } | { frame: VideoFrame; at: number };
export type FromWorker = { ready: true } | { bodies: (Body | null)[]; at: number; tookMs: number } | { failed: string };

interface Lane { tracker: PoseLandmarker; canvas: OffscreenCanvas; pen: OffscreenCanvasRenderingContext2D }
let lanes: Lane[] = [];
let clock = 0; // MediaPipe wants a rising number per frame
let loads = 0;
let had: boolean[] = [];
const full = (url: string) => new URL(url, self.location.href).href;
const post = (message: FromWorker) => self.postMessage(message);

async function setLanes(count: number) {
  for (const lane of lanes) lane.tracker.close();
  lanes = [];
  const next: Lane[] = [];
  for (let i = 0; i < count; i++) {
    const tracker = await PoseLandmarker.createFromOptions(
      // Each tracker uses its loader up, and an imported URL never runs twice: a new address for each.
      { wasmLoaderPath: `${full(loader)}?${loads++}`, wasmBinaryPath: full(binary) },
      { baseOptions: { modelAssetPath: full(model), delegate: 'GPU' }, runningMode: 'VIDEO', numPoses: 1 },
    );
    const canvas = new OffscreenCanvas(256, 256), pen = canvas.getContext('2d')!;
    // The first picture takes a second or two (shaders): spend it now, not on a player.
    pen.fillRect(0, 0, 256, 256);
    tracker.detectForVideo(canvas, ++clock);
    next.push({ tracker, canvas, pen });
  }
  lanes = next;
  had = [];
  post({ ready: true });
}

function track(frame: VideoFrame, at: number) {
  const started = performance.now();
  const { displayWidth, displayHeight } = frame;
  clock = Math.max(clock + 1, Math.round(started));
  const found = lanes.map(({ tracker, canvas, pen }, i) => {
    const slice = sliceOf(i, lanes.length, displayWidth);
    const width = Math.round(slice.width);
    if (canvas.width !== width || canvas.height !== displayHeight) { canvas.width = width; canvas.height = displayHeight; }
    pen.drawImage(frame, slice.x, 0, slice.width, displayHeight, 0, 0, width, displayHeight);
    const marks = tracker.detectForVideo(canvas, clock).landmarks[0];
    return marks ? toBody(marks, i, lanes.length) : null;
  });
  const bodies = oneLaneEach(found, had, displayWidth / displayHeight);
  had = bodies.map((b) => !!b);
  post({ bodies, at, tookMs: performance.now() - started });
}

// One message at a time, in order: a frame never meets half-made lanes.
let queue = Promise.resolve();
self.onmessage = ({ data }: MessageEvent<ToWorker>) => {
  queue = queue.then(async () => {
    if ('lanes' in data) return setLanes(data.lanes);
    try { track(data.frame, data.at); } finally { data.frame.close(); }
  }).catch((e) => post({ failed: String(e?.message ?? e) }));
};
