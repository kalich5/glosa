import { defineConfig } from '@playwright/test'

// E2E testy Electronu. Před spuštěním sestaví aplikaci i server (npm run test:e2e).
export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  workers: 1,
  reporter: [['list']],
  use: { trace: 'retain-on-failure' }
})
