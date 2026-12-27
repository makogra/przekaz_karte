import { defineConfig, devices } from '@playwright/test';

/**
 * Phase 4 acceptance: three browser contexts play a full game. Only runs in the
 * docker-gated e2e service (`docker compose -f docker-compose.e2e.yml …`), which
 * points MY_WEB_URL at the built client and MY_API_URL at the running server.
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 90_000,
  retries: 0,
  use: {
    baseURL: process.env['MY_WEB_URL'] ?? 'http://127.0.0.1:5173',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
  ],
});