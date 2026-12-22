const { chromium, expect } = require('@playwright/test');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const base = process.env.BASE_URL || 'http://127.0.0.1:3431';
const compose = path.resolve(__dirname, '../docker-compose.yml');
const override = path.resolve(__dirname, '../compose.smoke.override.yml');
const args = ['compose', '-f', compose, '-f', override, '-p', 'stormeye-hw9b'];
(async () => {
  const browser = await chromium.launch();
  try {
    execFileSync('docker', [...args, 'stop', 'mock-ai-1'], { stdio: 'inherit' });
    const page = await browser.newPage({ baseURL: base });
    const reset = await page.request.post('/api/test/reset', { headers: { 'X-Test-Key': 'hw-test-key' } });
    if (!reset.ok()) throw new Error(`reset ${reset.status()}`);
    await page.goto('/login');
    await page.getByTestId('login-username').fill('staff1');
    await page.getByTestId('login-password').fill('Hw-test-pass');
    await page.getByTestId('login-submit').click();
    await page.getByTestId('submit-files').setInputFiles(path.join(__dirname, 'e2e/fixtures/generated/p10.png'));
    const responsePromise = page.waitForResponse((r) => r.url().includes('/api/batches') && r.request().method() === 'POST');
    await page.getByTestId('submit-send').click();
    const response = await responsePromise;
    if (response.status() !== 201) throw new Error(`submit ${response.status()}`);
    await expect.poll(async () => {
      const result = await (await page.request.get('/api/results')).json();
      const item = result.items.find((x) => x.file_name === 'p10.png');
      return item && item.status === 'OK' && /8001/.test(item.upstream || '') ? item.status : null;
    }, { timeout: 30000 }).toBe('OK');
    console.log('PASS: dispatcher returned OK via surviving mock-ai-0 (8001) after mock-ai-1 stopped');
  } finally {
    await browser.close();
    execFileSync('docker', [...args, 'start', 'mock-ai-1'], { stdio: 'inherit' });
  }
})().catch((e) => { console.error(e); process.exitCode = 1; });
