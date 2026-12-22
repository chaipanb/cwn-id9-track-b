// C1 (Track B): send the first 10 ORDER items through the local web (AI_MODE=gpu) and wait for final statuses,
// then show /telemetry as admin1. Video -> gpu-e2e.gif. Run only during the GPU session.
const { test, expect } = require("@playwright/test");
const path = require("node:path");
const HID = "/workspace/hw9b/hidden_eval";
const ORDER10 = ["3083b43b","aa6409c2","651dcc42","a70a027b","94e7e302","c2524d2d","72fb0b68","91cf01c7","5d7520ee","35bcfc27"];
test.use({ baseURL: process.env.BASE_URL || "http://127.0.0.1:3431", video: { mode: "on", size: { width: 960, height: 540 } }, viewport: { width: 960, height: 540 } });
test.setTimeout(600000);
async function login(page, u) {
  await page.goto("/login");
  await page.getByTestId("login-username").fill(u);
  await page.getByTestId("login-password").fill("Hw-test-pass");
  await page.getByTestId("login-submit").click();
  await expect(page).not.toHaveURL(/\/login(?:\?|$)/);
}
test("C1 gpu e2e 10 ORDER items", async ({ page }) => {
  await login(page, "staff1");
  await page.goto("/submit");
  await page.getByTestId("submit-files").setInputFiles(ORDER10.map((i) => path.join(HID, i + ".jpg")));
  await page.getByTestId("submit-send").click();
  await page.waitForTimeout(1500);
  await page.goto("/results");
  await expect(page.getByTestId("result-row")).toHaveCount(10, { timeout: 60000 });
  await expect.poll(async () => { try { await page.reload(); return await page.getByTestId("result-row").evaluateAll((rs) => rs.filter((r) => !["QUEUED","PROCESSING"].includes(r.dataset.status)).length); } catch { return -1; } }, { timeout: 480000, intervals: [3000] }).toBe(10);
  await page.waitForTimeout(2500);
  await page.context().clearCookies();
  await login(page, "admin1");
  await page.goto("/telemetry");
  await expect(page.getByTestId("upstream-row").first()).toBeVisible({ timeout: 30000 });
  await page.waitForTimeout(4000);
});
