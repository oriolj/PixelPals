/**
 * Looks at one player's hands at a time, on one processor core. The model is the second half of Google's Hand Landmarker (21 points of a
 * hand in a close-up). Its first half searches the picture for hands: the skeleton knows where they are, and the search missed
 * one hand in six and took longer than all the rest. Nothing is saved or sent.
 */
import { loadAndCompile, loadLiteRt, Tensor, type CompiledModel } from '@litertjs/core';
import loader from '@litertjs/core/wasm/litert_wasm_internal.js?url';
import binary from '@litertjs/core/wasm/litert_wasm_internal.wasm?url';
import model from '../../../.tools/models/hand_landmarks_detector.tflite?url';
import type { HandBox, HandBoxes } from './contract.ts';
import { curlOf, type HandSeen, type HandsSeen } from './hand.ts';
import type { FromLooker } from './looker.ts';

export type ToHandWorker = { load: true } | { frame: VideoFrame; boxes: HandBoxes };

const SIZE = 224; // the model's own
const full = (url: string) => new URL(url, self.location.href).href;
const post = (message: FromLooker<HandsSeen>) => self.postMessage(message);
const pen = new OffscreenCanvas(SIZE, SIZE).getContext('2d', { willReadFrequently: true })!, input = new Float32Array(SIZE * SIZE * 3);
let hand: CompiledModel;

async function load() {
  // LiteRT loads its script with importScripts, which a module worker has but refuses to run.
  const scope = self as unknown as { importScripts: (url: string) => void; Module?: object };
  scope.importScripts = (url) => {
    const get = new XMLHttpRequest();
    get.open('GET', url, false);
    get.send();
    (0, eval)(get.responseText);
  };
  scope.Module = { locateFile: () => full(binary) };
  await loadLiteRt(full(loader));
  hand = await loadAndCompile(full(model), { accelerator: 'wasm' });
  await read(cut()); // the first one is slow
  post({ ready: true });
}

const cut = () => pen.getImageData(0, 0, SIZE, SIZE).data;

async function read(data: Uint8ClampedArray): Promise<HandSeen> {
  for (let i = 0, k = 0; k < input.length; i += 4) { input[k++] = data[i] / 255; input[k++] = data[i + 1] / 255; input[k++] = data[i + 2] / 255; }
  const tensor = new Tensor(input, [1, SIZE, SIZE, 3]), outs = await hand.run([tensor]);
  // In this order: the points in the picture, is it a hand, is it a right one, the points in metres.
  const points = await outs[0].data() as Float32Array, sure = await outs[1].data() as Float32Array, seen = { curl: curlOf(points), sure: sure[0] };
  tensor.delete();
  for (const o of outs) o.delete();
  return seen;
}

/** The close-up, turned so that the fingers of a stretched hand point up. */
function closeUp(frame: VideoFrame, { x, y, size, angle }: HandBox): Uint8ClampedArray {
  pen.resetTransform();
  pen.fillStyle = '#777'; // where the box leaves the picture
  pen.fillRect(0, 0, SIZE, SIZE);
  pen.translate(SIZE / 2, SIZE / 2);
  pen.rotate(-angle);
  pen.scale(SIZE / size, SIZE / size);
  pen.drawImage(frame, -x * frame.displayWidth, -y * frame.displayHeight, frame.displayWidth, frame.displayHeight);
  return cut();
}

async function look(frame: VideoFrame, boxes: HandBoxes) {
  const started = performance.now(), left = boxes.left && closeUp(frame, boxes.left), right = boxes.right && closeUp(frame, boxes.right);
  frame.close(); // the camera has few pictures: do not keep one while thinking
  post({ seen: { left: left && await read(left), right: right && await read(right) }, tookMs: performance.now() - started });
}

self.onmessage = async ({ data }: MessageEvent<ToHandWorker>) => {
  try {
    if ('frame' in data) await look(data.frame, data.boxes); else await load();
  } catch (e) { post({ failed: String((e as Error)?.message ?? e) }); } finally { if ('frame' in data) data.frame.close(); }
};
