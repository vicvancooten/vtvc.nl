import { defineConfig, devices } from '@playwright/test';

// Several checkouts can run their tests at the same time, so each run picks its own port. The
// workers inherit it through the environment.
process.env['TEST_PORT'] ??= String(20_000 + Math.floor(Math.random() * 20_000));
const url = `http://localhost:${process.env['TEST_PORT']}`;

export default defineConfig({
  testDir: 'tests/browser',
  outputDir: 'test-results',
  forbidOnly: !!process.env['CI'],
  reporter: process.env['CI'] ? [['list'], ['github']] : 'line',
  use: { ...devices['Desktop Chrome'], baseURL: url, trace: 'retain-on-failure' },
  projects: [
    { name: 'pages', testIgnore: 'speed.spec.ts' },
    // Last and by itself: Lighthouse reads a slower page while other tests load the machine.
    { name: 'speed', testMatch: 'speed.spec.ts', dependencies: ['pages'] },
  ],
  webServer: {
    // Without --ignore-lock, Astro moves its preview to the background when an agent runs it, and
    // Playwright can no longer wait for it or stop it.
    command: `pnpm exec astro preview --ignore-lock --port ${process.env['TEST_PORT']}`,
    url,
    reuseExistingServer: false,
  },
});
