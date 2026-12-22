const { defineConfig } = require('@playwright/test');
module.exports = defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  reporter: 'line',
  use: { baseURL: process.env.BASE_URL || 'http://127.0.0.1:3430' },
});
