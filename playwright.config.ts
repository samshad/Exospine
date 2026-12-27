import { defineConfig, devices } from '@playwright/test';

// One real-browser test against the production build.
// `npm run test:browser` builds first; it is not part of `npm run check`.
export default defineConfig({
  testDir: 'e2e',
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  use: { baseURL: 'http://localhost:4173' },
  webServer: {
    command: 'npx wrangler dev --port 4173',
    url: 'http://localhost:4173',
    reuseExistingServer: !process.env.CI,
  },
});
