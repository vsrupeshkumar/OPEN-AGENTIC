import { defineConfig } from '@playwright/test';

/** Browser tests against the production build served by `vite preview` (sandbox mode), and three team sites beside it. */
export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  use: { baseURL: 'http://localhost:4173', trace: 'off' },
  webServer: [
    {
      command: 'npx vite preview --port 4173 --strictPort',
      url: 'http://localhost:4173',
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
    {
      command: 'node scripts/serve-teams.mjs',
      url: 'http://localhost:4183/agent-manifest.json',
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
  ],
});
