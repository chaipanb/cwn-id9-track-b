// Records /telemetry (admin1, reload every 2 s) for DURATION_S while staff1 keeps submitting ORDER images,
// so upstream up/down is visible during load c3 and failover. Video -> gpu-load.gif / gpu-failover.gif.
const { test, expect } = require("@playwright/test");
const fs = require("node:fs");
const path = require("node:path");
const HID = "/workspace/hw9b/hidden_eval";
const BASE = process.env.BASE_URL || "http://127.0.0.1:3431";
const DUR = Number(process.env.DURATION_S || 30) * 1000;
test.use({ baseURL: BASE, video: { mode: "on", size: { width: 960, height: 540 } }, viewport: { width: 960, height: 540 } });
test.setTimeout(DUR + 120000);
async function login(page, u) {
  await page.goto("/login");
  await page.getByTestId("login-username").fill(u);
  await page.getByTestId("login-password").fill("Hw-test-pass");
  await page.getByTestId("login-submit").click();
  await expect(page).not.toHaveURL(/\/login(?:\?|$)/);
}
test("gpu telemetry scene", async ({ page, browser }) => {
  const ids = fs.readFileSync(path.join(HID, "manifest.csv"), "utf8").split(/\r?\n/).slice(1).filter(Boolean).map((l) => l.split(",")[0]);
  const staff = await browser.newContext({ baseURL: BASE });
  const sp = await staff.newPage(); await login(sp, "staff1");
  await login(page, "admin1");
  await page.goto("/telemetry");
  console.log("SCENE_START_MS " + Date.now());
  const end = Date.now() + DUR; let k = 0;
  while (Date.now() < end) {
    const batch = ids.slice(k % ids.length, (k % ids.length) + 6); k += 6;
    sp.request.post("/api/submit", { multipart: Object.fromEntries([["files", { name: batch[0] + ".jpg", mimeType: "image/jpeg", buffer: fs.readFileSync(path.join(HID, batch[0] + ".jpg")) }]]) }).catch(() => {});
    await page.waitForTimeout(2000);
    await page.reload().catch(() => {});
  }
  await staff.close();
});
