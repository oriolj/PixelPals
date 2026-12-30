/**
 * The two models, on one processor core: never the GPU, which the pose trackers and the game need every frame.
 *
 *  - parts: MediaPipe's selfie multiclass, says for every pixel hair, skin, clothes or "something worn" (hat, glasses, shoes);
 *  - words: the picture half of OpenAI's CLIP. The text half ran once, offline: see words.py.
 */
import { loadAndCompile, loadLiteRt, Tensor, type CompiledModel } from '@litertjs/core';
import loader from '@litertjs/core/wasm/litert_wasm_internal.js?url';
import binary from '@litertjs/core/wasm/litert_wasm_internal.wasm?url';
import type { Square } from './crops.ts';
import type { Part } from './words.ts';
import { lightOf, OUTSIDE, relight } from './light.ts';
import { SIDE, type Patch } from './measure.ts';

// Too big to copy into every build: the TV host and the dev server hand them out from .tools/models (make look-models).
const PARTS = '/__models/selfie_multiclass_256x256.tflite', WORDS = '/__models/clip_vit_b32_image.tflite';
const WORDS_SIDE = 224, MEAN = [0.48145466, 0.4578275, 0.40821073], STD = [0.26862954, 0.26130258, 0.27577711]; // CLIP's own

const full = (url: string) => new URL(url, self.location.href).href;
let parts: CompiledModel, words: CompiledModel;

export async function load(): Promise<void> {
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
  parts = await loadAndCompile(full(PARTS), { accelerator: 'wasm' });
  words = await loadAndCompile(full(WORDS), { accelerator: 'wasm' });
}

async function run(model: CompiledModel, input: Float32Array, shape: number[]): Promise<Float32Array> {
  const tensor = new Tensor(input, shape), [out] = await model.run([tensor]);
  const data = (await out.data()).slice() as Float32Array;
  tensor.delete();
  out.delete();
  return data;
}

const paper = () => new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true })!; // in ordinary memory, not on the GPU
const pen = paper(), copy = paper();

/** One look at one player. Everything it needs is cut out at once: the picture may be closed right after. */
export class Glance {
  private readonly patches: Record<'whole' | 'head', Uint8ClampedArray>;
  private readonly close: Record<Part, Uint8ClampedArray>;

  /** `lane`: the player's part of the picture. The rest becomes grey, or somebody else's hat is found. */
  constructor(picture: ImageBitmap, lane: { x: number; width: number }, squares: Record<Part, Square>) {
    // One trip from the GPU for all the squares.
    copy.canvas.width = picture.width;
    copy.canvas.height = picture.height;
    copy.drawImage(picture, 0, 0);
    this.patches = { whole: this.cut(squares.whole, SIDE, lane), head: this.cut(squares.head, SIDE, lane) };
    this.close = Object.fromEntries(Object.entries(squares).map(([part, from]) => [part, this.cut(from, WORDS_SIDE, lane)])) as Record<Part, Uint8ClampedArray>;
    const light = lightOf(this.patches.whole);
    for (const rgba of [...Object.values(this.patches), ...Object.values(this.close)]) relight(rgba, light);
  }

  private cut(from: Square, side: number, lane: { x: number; width: number }): Uint8ClampedArray {
    const { canvas } = pen, scale = side / from.size;
    canvas.width = canvas.height = side; // also clears the pen
    pen.fillStyle = `rgb(${OUTSIDE} ${OUTSIDE} ${OUTSIDE})`;
    pen.fillRect(0, 0, side, side);
    pen.beginPath();
    pen.rect((lane.x - from.x) * scale, 0, lane.width * scale, side);
    pen.clip();
    pen.imageSmoothingQuality = 'high';
    pen.setTransform(scale, 0, 0, scale, -from.x * scale, -from.y * scale);
    pen.drawImage(copy.canvas, 0, 0);
    return pen.getImageData(0, 0, side, side).data;
  }

  async patch(of: 'whole' | 'head'): Promise<Patch> {
    const rgba = this.patches[of], input = new Float32Array(SIDE * SIDE * 3), part = new Uint8Array(SIDE * SIDE);
    for (let i = 0; i < part.length; i++) for (let c = 0; c < 3; c++) input[i * 3 + c] = rgba[i * 4 + c] / 255;
    const sure = await run(parts, input, [1, SIDE, SIDE, 3]), kinds = sure.length / part.length;
    for (let i = 0; i < part.length; i++) for (let k = 1; k < kinds; k++) if (sure[i * kinds + k] > sure[i * kinds + part[i]]) part[i] = k;
    return { rgba, part };
  }

  /** The square as 512 numbers, to compare with the ones in words.ts. */
  async words(of: Part): Promise<Float32Array> {
    const rgba = this.close[of], size = WORDS_SIDE * WORDS_SIDE, input = new Float32Array(size * 3);
    for (let i = 0; i < size; i++) for (let c = 0; c < 3; c++) input[c * size + i] = (rgba[i * 4 + c] / 255 - MEAN[c]) / STD[c];
    return run(words, input, [1, 3, WORDS_SIDE, WORDS_SIDE]);
  }
}
