import { test, expect } from "@playwright/test";

test("quota error explains cooldown, not URL accessibility; retry is manual and single-flight", async ({ page }) => {
  let calls = 0;
  await page.route("**/api/audit", async route => { calls++; await new Promise(r => setTimeout(r, 100)); await route.fulfill({ status: 429, headers: { "Retry-After": "2" }, json: { error: "Too many audits. Please wait before trying again.", code: "rate_limited", retryAfterSeconds: 2 } }); });
  await page.goto("/");
  await page.getByLabel("Website address").fill("llmscore.io");
  await page.locator(".audit-form").evaluate(form => { form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
  await expect(page.locator(".audit-note[role=alert]")).toContainText("Wait");
  await expect(page.locator(".audit-note[role=alert]")).not.toContainText("publicly accessible");
  await expect(page.getByRole("button", { name: /Wait/ })).toBeDisabled();
  expect(calls).toBe(1);
  await expect(page.getByRole("button", { name: "Try again", exact: true })).toBeEnabled();
  expect(calls).toBe(1);
  await page.getByRole("button", { name: "Try again", exact: true }).click();
  await expect.poll(() => calls).toBe(2);
});

test("unconfigured service is honest and does not blame site or auto-retry", async ({ page }) => {
  let calls = 0;
  await page.route("**/api/audit", route => { calls++; return route.fulfill({ status: 503, headers: { "Retry-After": "60" }, json: { error: "Audits are temporarily unavailable. Please try again later.", code: "audit_temporarily_unavailable", retryAfterSeconds: 60 } }); });
  await page.goto("/"); await page.getByLabel("Website address").fill("llmscore.io");
  await page.getByRole("button", { name: "Check my site" }).click();
  await expect(page.locator(".audit-note[role=alert]")).toContainText("fault on our side");
  await expect(page.locator(".audit-note[role=alert]")).not.toContainText("publicly accessible");
  expect(calls).toBe(1);
});
