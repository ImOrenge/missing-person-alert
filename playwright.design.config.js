const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  testDir: './tests/e2e',
  testMatch: 'public-portal-design-local.spec.js',
  timeout: 45_000,
  expect: { timeout: 10_000 },
  workers: 1,
  reporter: [['list']],
  outputDir: 'artifacts/design-refactor/playwright-results',
  use: { serviceWorkers: 'block', baseURL: 'http://127.0.0.1:4173', trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  webServer: {
    command: 'node scripts/serve-static-build.mjs',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: true,
  },
});
