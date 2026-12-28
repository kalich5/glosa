import { defineConfig } from '@playwright/test'

// E2E tests of the Electron app. The app and the server are built first (npm run test:e2e).
export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  workers: 1,
  // On GitHub also as annotations of the run: they are visible without signing in.
  reporter: process.env.CI ? [['list'], ['github']] : [['list']],
  use: { trace: 'retain-on-failure' }
})
