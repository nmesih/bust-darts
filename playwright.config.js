import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  webServer: { command: 'python3 -m http.server 4173', port: 4173, reuseExistingServer: true },
  use: {
    baseURL: 'http://localhost:4173/',
    viewport: { width: 375, height: 812 },
    serviceWorkers: 'block',
  },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
});
