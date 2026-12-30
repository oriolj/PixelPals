import { createReadStream } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { modelFile } from './host/models.mjs';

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
    plugins: [{
      name: 'big-models', // what play.mjs does on the TV
      configureServer(server) {
        server.middlewares.use(async (req, res, next) => {
          const file = await modelFile(new URL(req.url ?? '/', 'http://localhost').pathname);
          if (file) createReadStream(file).pipe(res); else next();
        });
      },
    }],
    test: { include: ['tests/**/*.test.ts'] },
  });
}
