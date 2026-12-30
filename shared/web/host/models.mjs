import { stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const MODELS = new URL('../../../.tools/models/', import.meta.url);

/** A model too big to copy into every build, for GET /__models/<name>: straight from .tools/models (its files may be links). */
export async function modelFile(pathname) {
  const name = /^\/__models\/([a-z0-9_]+\.tflite)$/.exec(pathname)?.[1];
  if (!name) return null;
  const file = fileURLToPath(new URL(name, MODELS));
  return (await stat(file).catch(() => null))?.isFile() ? file : null;
}
