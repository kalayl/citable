import { test, expect } from "@playwright/test";

test.describe("auth", () => {
  test("signin page offers only the sign-in options that work", async ({ page }) => {
    const res = await page.goto("/signin");
    expect(res?.status()).toBe(200);

    await expect(
      page.getByRole("heading", { name: /sign in/i })
    ).toBeVisible();

    // GitHub + Google buttons
    await expect(
      page.getByRole("button", { name: /continue with github/i })
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: /continue with google/i })
    ).toBeVisible();

    // Email codes only appear once an approved sender is set up. An option that can't work isn't offered.
    await expect(page.locator("#signin-email")).toHaveCount(0);
  });

  test("auth CSRF endpoint responds", async ({ request }) => {
    const res = await request.get("/api/auth/csrf");
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(typeof body.csrfToken).toBe("string");
    expect(body.csrfToken.length).toBeGreaterThan(10);
  });
});
