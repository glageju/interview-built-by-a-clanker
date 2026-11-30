import { test, expect, type Page } from "@playwright/test";

// Runs against the REAL API on :3001. The passthrough only rewrites CORS
// headers so a dev server on a non-5173 port can talk to it; bodies are never mocked.
const WEB = process.env.W1_BASE_URL ?? "http://localhost:5201";

test.use({ baseURL: WEB });

async function corsPassthrough(page: Page) {
  await page.route("http://localhost:3001/**", async (route) => {
    const cors = {
      "access-control-allow-origin": WEB,
      "access-control-allow-credentials": "true",
      "access-control-allow-methods": "GET,POST,PUT,DELETE,OPTIONS",
      "access-control-allow-headers": "content-type,authorization",
    };
    if (route.request().method() === "OPTIONS") {
      return route.fulfill({ status: 204, headers: cors });
    }
    try {
      const response = await route.fetch();
      await route.fulfill({ response, headers: { ...response.headers(), ...cors } });
    } catch {
      // The page closed while a background refetch was in flight; nothing to deliver.
    }
  });
}

function uniqueUser() {
  const id = `w1${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;
  return { username: id, email: `${id}@example.com`, password: "secret123" };
}

async function registerViaUi(page: Page) {
  const u = uniqueUser();
  await page.goto("/register");
  await page.getByPlaceholder("Your username").fill(u.username);
  await page.getByPlaceholder("you@example.com").fill(u.email);
  await page.getByPlaceholder("Min 6 characters").fill(u.password);
  await page.getByRole("button", { name: /create account|sign up|register/i }).click();
  await expect(page.getByText(u.username)).toBeVisible();
  return u;
}

const badge = (page: Page) => page.locator('a[href="/cart"] span');

// Client-side navigation keeps the in-memory session (a full reload re-reads
// /auth/me, which only works once batch S fixes the protected routes).
async function openRex(page: Page) {
  await page.getByRole("link", { name: "Browse" }).click();
  await page.getByText("Refactor Rex").first().click();
  await expect(page.getByRole("button", { name: "Add to Cart" })).toBeVisible();
}
async function openCart(page: Page) {
  await page.locator('a[href="/cart"]').click();
}

test.beforeEach(async ({ page }) => {
  await corsPassthrough(page);
});

test("#14 body-less DELETE does not claim a JSON body (J4.6/J5.3)", async ({ page }) => {
  await registerViaUi(page);
  await openRex(page);

  const del = page.waitForRequest(
    (r) => r.method() === "DELETE" && r.url().includes("localhost:3001/"),
  );
  // Seed a favorite then toggle, so whichever branch fires, a DELETE goes out.
  await page.locator("button:has(svg path[d^='M4.318'])").click();
  await page.waitForTimeout(300);
  await page.locator("button:has(svg path[d^='M4.318'])").click();
  const req = await del;
  expect(req.postData()).toBeNull();
  expect(req.headers()["content-type"]).toBeUndefined();
  const res = await req.response();
  expect(await res?.text()).not.toContain("FST_ERR_CTP_EMPTY_JSON_BODY");
});

// J5.3: green once S (#1 auth, #7 CORS DELETE) and W2 (#21 inverted heart toggle) land.
test("#14 unfavorite sends a DELETE that succeeds (J5.3)", async ({ page }) => {
  await registerViaUi(page);
  const token = await page.evaluate(() => localStorage.getItem("auth_token"));
  await page.request.post("http://localhost:3001/favorites", {
    headers: { authorization: `Bearer ${token}` },
    data: { personaId: "p-001" },
  });
  await openRex(page);
  const heart = page.locator("button:has(svg path[d^='M4.318'])");
  await expect(heart.locator("svg")).toHaveAttribute("fill", "currentColor");

  const del = page.waitForResponse(
    (r) => r.request().method() === "DELETE" && r.url() === "http://localhost:3001/favorites/p-001",
  );
  await heart.click();
  const res = await del;
  expect(res.request().headers()["content-type"]).toBeUndefined();
  expect(res.status()).toBeGreaterThanOrEqual(200);
  expect(res.status()).toBeLessThan(300);
});

test("#17 zod 400 renders a readable message, not [object Object]", async ({ page }) => {
  await page.goto("/register");
  // Skip the browser's minLength check so the request reaches the API's zod validation.
  await page.locator("form").evaluate((f: HTMLFormElement) => (f.noValidate = true));
  await page.getByPlaceholder("Your username").fill("ab");
  await page.getByPlaceholder("you@example.com").fill(`w1z${Date.now()}@example.com`);
  await page.getByPlaceholder("Min 6 characters").fill("secret123");
  await page.getByRole("button", { name: /create account|sign up|register/i }).click();
  const msg = page.locator("p.text-red-600");
  await expect(msg).toBeVisible();
  await expect(msg).not.toContainText("[object Object]");
  await expect(msg).toContainText(/username/i);
  await expect(msg).toContainText(/at least 3/i);
});

test("#18 queries do not retry 4xx responses", async ({ page }) => {
  let hits = 0;
  page.on("request", (r) => {
    if (r.method() === "GET" && r.url() === "http://localhost:3001/personas/p-999") hits++;
  });
  await page.goto("/personas/p-999");
  await page.waitForTimeout(2500); // default retryDelay for the first retry is 1s
  expect(hits).toBe(1);
});

test("#15 badge tracks add-to-cart and checkout (J4.1, J6.2)", async ({ page }) => {
  const u = await registerViaUi(page);
  await openRex(page);
  await page.getByRole("button", { name: "Add to Cart" }).click();
  await expect(badge(page)).toHaveText("1");
  await page.getByRole("button", { name: "Add to Cart" }).click();
  await expect(badge(page)).toHaveText("2");

  await openCart(page);
  await page.getByRole("button", { name: "Proceed to Checkout" }).click();
  await page.getByPlaceholder("Jane Doe").fill("Jane Doe");
  await page.getByPlaceholder("jane@example.com").fill(u.email);
  await page.getByRole("button", { name: "Place Order" }).click();
  await expect(badge(page)).toHaveCount(0);
});

test("#16 − disabled at quantity 1; remove works; mutation errors render", async ({ page }) => {
  await registerViaUi(page);
  await openRex(page);
  await page.getByRole("button", { name: "Add to Cart" }).click();
  await expect(badge(page)).toHaveText("1");

  await openCart(page);
  const minus = page.getByRole("button", { name: "-", exact: true });
  await expect(minus).toBeDisabled();
  await page.getByRole("button", { name: "+", exact: true }).click();
  await expect(minus).toBeEnabled();

  const del = page.waitForResponse(
    (r) => r.request().method() === "DELETE" && r.url().startsWith("http://localhost:3001/cart/"),
  );
  await page.getByRole("button", { name: "Remove" }).click();
  const res = await del; // J4.6: the remove DELETE itself succeeds
  expect(res.request().headers()["content-type"]).toBeUndefined();
  expect(res.status()).toBeGreaterThanOrEqual(200);
  expect(res.status()).toBeLessThan(300);
  await expect(page.getByText("Your cart is empty")).toBeVisible();
});

test("#16 failed cart mutation shows an error instead of nothing", async ({ page }) => {
  await registerViaUi(page);
  await openRex(page);
  await page.getByRole("button", { name: "Add to Cart" }).click();
  await expect(badge(page)).toHaveText("1");
  await openCart(page);
  await expect(page.getByRole("button", { name: "Remove" })).toBeVisible();
  // Remove the item behind the page's back so the UI's DELETE hits a real 404.
  const token = await page.evaluate(() => localStorage.getItem("auth_token"));
  const cart = await (
    await page.request.get("http://localhost:3001/cart", {
      headers: { authorization: `Bearer ${token}` },
    })
  ).json();
  await page.request.delete(`http://localhost:3001/cart/${cart.items[0].id}`, {
    headers: { authorization: `Bearer ${token}` },
  });
  await page.getByRole("button", { name: "Remove" }).click();
  await expect(page.getByRole("alert")).toBeVisible();
});
