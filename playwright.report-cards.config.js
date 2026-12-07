const base = require('./playwright.design.config');
module.exports = {
  ...base,
  testMatch: 'public-report-cards-local.spec.js',
  outputDir: 'artifacts/public-report-cards/playwright-results',
};
