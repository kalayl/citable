import { test, expect } from "@playwright/test";

test("navigation routes stay accessible", async ({ page }) => {
  await page.route("**/api/auth/session", route => route.fulfill({ json: {} }));
  for (const route of ["/watch", "/tools", "/fix", "/release-check", "/questions", "/sharing", "/onboarding", "/signin", "/checks/llms-txt", "/checks/ai-visibility", "/checks/content-gaps", "/support", "/privacy", "/terms"]) {
    const response = await page.goto(route);
    expect(response?.status(), route).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    await expect(page.getByRole("link", { name: "LLMScore home" })).toBeVisible();
  }
});
