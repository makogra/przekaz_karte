import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Shared package is consumed straight from source so edits don't need a rebuild.
const sharedSrc = fileURLToPath(new URL('../../packages/shared/src/index.ts', import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@cardgame/shared': sharedSrc,
    },
  },
  server: {
    port: 5173,
  },
});