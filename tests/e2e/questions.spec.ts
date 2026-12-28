import { expect, test } from "@playwright/test";
const none = { level: "no", url: null, heading: null, text: null, missing: ["x"] };
export const RESULT = { headline: "You cover 1 of 4 questions. rival.example covers 1.", you: { domain: "shop.example", pagesRead: 31, pagesFound: 120 }, them: { domain: "rival.example", pagesRead: 18, pagesFound: 18 }, rows: [
  { question: "Do you repair electric bikes?", group: "behind", you: { ...none, missing: ["repair", "electric"] }, them: { level: "yes", url: "https://rival.example/repairs", heading: "Repairs", text: "We repair every make of electric bike, usually within three days.", missing: [] } },
  { question: "Can I return a sale item?", group: "nobody", you: none, them: none },
  { question: "Which bike suits a ten-year-old?", group: "level", you: { level: "part", url: "https://shop.example/children/a-rather-long-address-for-a-page", heading: "Children", text: "Our children's bikes come in four sizes.", missing: ["ten"] }, them: { level: "part", url: "https://rival.example/kids", heading: null, text: "Kids' bikes.", missing: ["ten", "suits"] } },
  { question: "How much does delivery cost?", group: "ahead", you: { level: "yes", url: "https://shop.example/delivery", heading: "Delivery", text: "Delivery costs £4, or nothing over £50.", missing: [] }, them: none }] };
for (const width of [1280, 360]) test(`questions are compared side by side at ${width}px`, async ({ page }) => {
  let sent = ""; await page.setViewportSize({ width, height: 844 });
  await page.route("**/api/questions", route => { sent = route.request().postData()!; return route.fulfill({ json: RESULT }); });
  await page.goto("/questions"); await page.getByLabel("Your website").fill("shop.example"); await page.getByLabel(/^A rival/).fill("rival.example");
  await page.getByLabel(/^Questions customers ask/).fill("Do you repair electric bikes?\n\n  How much does delivery cost? \n"); await page.getByRole("button", { name: "Find the answers" }).click();
  await expect(page.getByRole("heading", { name: RESULT.headline })).toBeVisible(); expect(JSON.parse(sent).questions).toEqual(["Do you repair electric bikes?", "How much does delivery cost?"]);
  await page.locator("summary", { hasText: "Do you repair electric bikes?" }).click(); await expect(page.getByText("We repair every make of electric bike")).toBeVisible();
  await page.locator("summary", { hasText: "Which bike suits" }).click(); expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
