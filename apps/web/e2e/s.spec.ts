import { test, expect, type Page } from "@playwright/test";

// API responses are stubbed so these pin the client's session handling (#5, #9)
// regardless of which API build is running on :3001.
const USER = { id: "u-1", username: "sessionuser", email: "s@x.com" };

async function stubApi(page: Page, meStatus: number) {
  await page.route("http://localhost:3001/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/auth/me") {
      return meStatus === 200
        ? route.fulfill({ json: USER })
        : route.fulfill({ status: meStatus, json: { error: "nope" } });
    }
    if (path === "/cart") return route.fulfill({ json: { items: [], total: 0 } });
    return route.fulfill({ json: [] });
  });
}

const token = (page: Page) => page.evaluate(() => localStorage.getItem("auth_token"));

test("#5 sign out removes the token, and reload stays signed out", async ({ page }) => {
  await stubApi(page, 200);
  await page.goto("/");
  await page.evaluate(() => localStorage.setItem("auth_token", "t"));
  await page.reload();
  await expect(page.getByText(USER.username)).toBeVisible();

  await page.getByRole("button", { name: "Sign out" }).click();
  expect(await token(page)).toBeNull();

  await page.reload();
  await expect(page.getByRole("link", { name: "Sign in" })).toBeVisible();
  await expect(page.getByText(USER.username)).toHaveCount(0);
});

test("#9 session restore drops the token on a non-401 4xx from /auth/me", async ({ page }) => {
  await stubApi(page, 403);
  await page.goto("/");
  await page.evaluate(() => localStorage.setItem("auth_token", "t"));
  await page.reload();
  await expect(page.getByRole("link", { name: "Sign in" })).toBeVisible();
  await expect.poll(() => token(page)).toBeNull();
});
