import { test, expect } from "@playwright/test";

test("catalog renders personas from the API", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Refactor Rex")).toBeVisible();
});
