import { defineConfig } from '@playwright/test';

export default defineConfig({
  globalSetup: './scripts/build-identity.mjs', testDir: './tests/desktop', outputDir: 'test-results/desktop', workers: 1, retries: 0, forbidOnly: true,
  reporter: 'list', timeout: 30_000, expect: { timeout: 5_000 },
});
