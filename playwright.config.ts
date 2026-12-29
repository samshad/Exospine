import { defineConfig, devices } from '@playwright/test';

// Real-browser tests against the production build.
// `npm run test:browser` builds first; it is not part of `npm run check`.
export default defineConfig({
  testDir: 'e2e',
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  use: { baseURL: 'http://localhost:4173' },
  webServer: [
    {
      command: 'npx wrangler dev --port 4173',
      url: 'http://localhost:4173',
      reuseExistingServer: !process.env.CI,
    },
    // The same build behind the login server and a fake Google, for the sign-in test.
    {
      command:
        'npx wrangler dev --config e2e/login/wrangler.jsonc --port 4174 --inspector-port 9339',
      url: 'http://localhost:4174',
      reuseExistingServer: !process.env.CI,
    },
  ],
});
