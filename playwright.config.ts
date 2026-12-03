import { defineConfig, devices } from '@playwright/test';

// PREVIEW_URL pilote AUSSI le webServer. Sans ça, sur un poste partagé (plusieurs
// worktrees/agents avec chacun leur `vite preview` sur ports fixes), le
// reuseExistingServer réutilise le serveur d'un AUTRE agent : les tests
// tourneraient contre son build → fausse preuve verte (mission V-01, 2026-11-29).
const PREVIEW_URL = process.env.PREVIEW_URL || 'http://localhost:4173';

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: [['html', { outputFolder: 'test-results/report' }], ['line']],

  use: {
    baseURL: PREVIEW_URL,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },

  projects: [
    {
      name: 'mobile-chromium',
      use: {
        ...devices['iPhone 12'],
        userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15',
      },
    },
  ],

  webServer: {
    command: `npx vite preview --port ${new URL(PREVIEW_URL).port || 4173}`,
    url: PREVIEW_URL,
    reuseExistingServer: !process.env.CI,
    timeout: 30000,
  },
});
