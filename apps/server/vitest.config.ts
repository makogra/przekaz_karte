import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Resolve the shared and engine packages from source so tests run without a build.
const sharedSrc = fileURLToPath(new URL('../../packages/shared/src/index.ts', import.meta.url));
const engineSrc = fileURLToPath(new URL('../../packages/game-engine/src/index.ts', import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@cardgame/shared': sharedSrc,
      '@cardgame/game-engine': engineSrc,
    },
  },
  test: {
    environment: 'node',
  },
});