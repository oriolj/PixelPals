import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const shared = fileURLToPath(new URL('.', import.meta.url)).replace(/\/$/, '');
const root = path.resolve(shared, '../..');

/** The one Vite + Vitest config. A web/vite.config.ts is `export default gameConfig(import.meta.url)`. */
export function gameConfig(configUrl: string) {
  const own = path.relative(root, path.dirname(fileURLToPath(configUrl)));
  return defineConfig({
    base: './',
    // One dependency cache per game, in the root node_modules.
    cacheDir: path.join(root, 'node_modules/.vite', own.replaceAll('/', '-')),
    resolve: { alias: { '@shared': shared } },
    server: { host: '127.0.0.1', fs: { allow: [root] } },
    build: { target: 'es2023', chunkSizeWarningLimit: 2000 },
    worker: { format: 'es' },
    test: { include: ['tests/**/*.test.ts'] },
  });
}
