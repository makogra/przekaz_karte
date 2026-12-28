import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import swc from 'unplugin-swc';

// Resolve the shared and engine packages from source so tests run without a build.
const sharedSrc = fileURLToPath(new URL('../../packages/shared/src/index.ts', import.meta.url));
const engineSrc = fileURLToPath(new URL('../../packages/game-engine/src/index.ts', import.meta.url));

export default defineConfig({
  plugins: [swc.vite({
    // NestJS constructor-injection relies on emitDecoratorMetadata
    // (design:paramtypes), which the default esbuild transform does not emit.
    // SWC provides the same behaviour as `tsc` so full-app integration tests
    // (playgame.integration) get properly-injected providers.
    tsconfigFile: 'tsconfig.json',
  })],
  resolve: {
    alias: {
      '@cardgame/shared': sharedSrc,
      '@cardgame/game-engine': engineSrc,
    },
  },
  test: {
    environment: 'node',
    // Integration files share one Postgres schema (migrations + seed data);
    // run files one after another to avoid truncation/migration races.
    fileParallelism: false,
  },
});