import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'mobile',
      use: { ...devices['Pixel 7'] },
    },
  ],
  webServer: {
    command: 'npx wrangler dev --port 4173 --ip 127.0.0.1 --local',
    url: 'http://127.0.0.1:4173/api/v1/health',
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
})
