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

// Real stack: no stubs. By default the app's API at :3001 is hit directly. Set
// S_API_URL to point the browser's :3001 calls at another API build (only the
// host and CORS headers are rewritten; bodies pass through untouched).
const APP_API = "http://localhost:3001";
const API = process.env.S_API_URL ?? APP_API;

async function routeToApi(page: Page) {
  if (API === APP_API) return;
  await page.route(`${APP_API}/**`, async (route) => {
    const req = route.request();
    const origin = (await req.headerValue("origin")) ?? "";
    const response = await route.fetch({ url: req.url().replace(APP_API, API) });
    const headers = { ...response.headers(), "access-control-allow-origin": origin };
    await route.fulfill({ response, headers });
  });
}

async function registerUser(page: Page) {
  const tag = `${Date.now()}${Math.floor(Math.random() * 1e6)}`;
  const creds = { username: `s${tag}`.slice(0, 30), email: `s${tag}@x.com`, password: "secret123" };
  const res = await page.request.post(`${API}/auth/register`, { data: creds });
  expect(res.status()).toBe(201);
  const { token } = await res.json();
  return { ...creds, token: token as string };
}

test("#5 real API: sign out clears the token and the previous user's cached data", async ({ page }) => {
  await routeToApi(page);
  const a = await registerUser(page);
  const b = await registerUser(page);
  const added = await page.request.post(`${API}/cart`, {
    headers: { authorization: `Bearer ${a.token}` },
    data: { personaId: "p-001", quantity: 1 },
  });
  expect(added.status()).toBe(200);

  const badge = page.locator('nav a[href="/cart"] span');
  await page.goto("/");
  await page.evaluate((t) => localStorage.setItem("auth_token", t), a.token);
  await page.reload();
  await expect(page.getByText(a.username)).toBeVisible();
  await expect(badge).toHaveText("1");

  await page.getByRole("button", { name: "Sign out" }).click();
  expect(await token(page)).toBeNull();

  // Same tab, no reload: B must not see A's cached cart count (pins queryClient.clear()).
  await page.getByRole("link", { name: "Sign in" }).click(); // client-side nav keeps the query cache
  await page.getByPlaceholder("you@example.com").fill(b.email);
  await page.getByPlaceholder("Your password").fill(b.password);
  await page.locator('button[type="submit"]').click();
  await expect(page.getByText(b.username)).toBeVisible();
  await expect(badge).toHaveCount(0);

  await page.getByRole("button", { name: "Sign out" }).click();
  await page.reload();
  await expect(page.getByRole("link", { name: "Sign in" })).toBeVisible();
  expect(await token(page)).toBeNull();
});

// Stubbed on purpose: with #1/#4 fixed, the real API answers /auth/me only with
// 200 or 401, so no real-API path yields the non-401 4xx this guards against.
test("#9 session restore drops the token on a non-401 4xx from /auth/me", async ({ page }) => {
  await stubApi(page, 403);
  await page.goto("/");
  await page.evaluate(() => localStorage.setItem("auth_token", "t"));
  await page.reload();
  await expect(page.getByRole("link", { name: "Sign in" })).toBeVisible();
  await expect.poll(() => token(page)).toBeNull();
});
