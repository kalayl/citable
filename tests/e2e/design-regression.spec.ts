import { test, expect } from "@playwright/test";

test("navigation routes and sign-in failure stay accessible", async ({ page }) => {
  await page.route("**/api/auth/session", route => route.fulfill({ json: {} }));
  for (const route of ["/visibility", "/schedules", "/sharing", "/onboarding", "/signin", "/checks/llms-txt", "/checks/ai-visibility", "/checks/content-gaps", "/support", "/privacy", "/terms"]) {
    const response = await page.goto(route);
    expect(response?.status(), route).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    await expect(page.getByRole("link", { name: "LLMScore home" })).toBeVisible();
  }
  await page.goto("/signin");
  await page.route("**/api/auth/pin", route => route.fulfill({ status: 503, json: { error: "Email sign-in unavailable" } }));
  await page.getByLabel("Email address", { exact: true }).fill("fixture@example.com");
  await page.getByRole("button", { name: "Send sign-in code" }).click();
  await expect(page.getByText("Email sign-in unavailable")).toBeVisible();
});
