import { test, expect, type Page } from "@playwright/test";

const API = "http://localhost:3001";
const BASE = process.env.PW_BASE_URL;
// TODO: remove PW_API_UPSTREAM once #1 (batch S) is merged.
// Optional: send API traffic to another real API instance (e.g. one started
// with ENFORCE_AUTH=true) while the SPA still calls :3001.
const UPSTREAM = process.env.PW_API_UPSTREAM ?? API;
if (BASE) test.use({ baseURL: BASE });

// When running the SPA on a non-5173 port, pass API calls through to the real
// API and only add the CORS header for our origin. Bodies are never mocked.
async function corsPassthrough(page: Page) {
  if (!BASE) return;
  const origin = new URL(BASE).origin;
  await page.route(`${API}/**`, async (route) => {
    if (route.request().method() === "OPTIONS") {
      return route.fulfill({
        status: 204,
        headers: {
          "access-control-allow-origin": origin,
          "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
          "access-control-allow-headers": "content-type,authorization",
        },
      });
    }
    const res = await route.fetch({ url: route.request().url().replace(API, UPSTREAM) });
    await route.fulfill({
      response: res,
      headers: { ...res.headers(), "access-control-allow-origin": origin },
    });
  });
}

const cards = (page: Page) => page.locator('a[href^="/personas/"]');

async function login(page: Page) {
  const n = `${Date.now()}${Math.floor(Math.random() * 1e6)}`;
  const res = await page.request.post(`${UPSTREAM}/auth/register`, {
    data: { username: `w2u${n}`, email: `w2-${n}@example.com`, password: "password123" },
  });
  expect(res.status()).toBe(201);
  const { token } = await res.json();
  await page.addInitScript((t) => localStorage.setItem("auth_token", t), token);
  return token as string;
}

test.beforeEach(async ({ page }) => {
  await corsPassthrough(page);
});

test("#19 search / specialty / tier / sort change the grid without reload (J1.2-J1.6)", async ({ page }) => {
  await page.goto("/");
  await expect(cards(page)).toHaveCount(15);
  const firstDefault = await cards(page).first().textContent();

  await page.getByPlaceholder(/Search personas/).fill("security");
  await expect(page).toHaveURL(/q=security/);
  await expect(cards(page)).not.toHaveCount(15);

  await page.goto("/");
  await expect(cards(page)).toHaveCount(15);
  await page.getByRole("button", { name: "Design", exact: true }).click();
  await expect(page).toHaveURL(/specialty=Design/);
  await expect(cards(page)).not.toHaveCount(15);

  await page.goto("/");
  await expect(cards(page)).toHaveCount(15);
  await page.getByRole("button", { name: "Enterprise", exact: true }).click();
  await expect(page).toHaveURL(/tier=Enterprise/);
  await expect(cards(page)).not.toHaveCount(15);

  await page.goto("/");
  await expect(cards(page)).toHaveCount(15);
  await page.locator("select").selectOption("name-asc");
  await expect(page).toHaveURL(/sort=name-asc/);
  await expect(cards(page).first()).not.toHaveText(firstDefault!);
});

test("#20 card for p-001 shows $49.99/mo", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator('a[href="/personas/p-001"]')).toContainText("$49.99/mo");
});

test("#23 each partial-star gradient id is unique on the catalog", async ({ page }) => {
  await page.goto("/");
  await expect(cards(page)).toHaveCount(15);
  const ids = await page.locator("linearGradient").evaluateAll((els) => els.map((e) => e.id));
  expect(ids.length).toBeGreaterThan(1);
  expect(new Set(ids).size).toBe(ids.length);
  const fills = await page
    .locator('svg[fill^="url(#"]')
    .evaluateAll((els) => els.map((e) => e.getAttribute("fill")!.slice(5, -1)));
  for (const f of fills) expect(ids).toContain(f);
});

async function personasQuery(page: Page, path: string) {
  const req = page.waitForRequest(
    (r) => r.url().startsWith(`${API}/personas`) && r.method() === "GET",
  );
  await page.goto(path);
  return new URL((await req).url()).searchParams;
}

test("#24 0 price bounds reach the API; empty bounds stay absent", async ({ page }) => {
  expect((await personasQuery(page, "/?minPrice=0")).get("minPrice")).toBe("0");
  expect((await personasQuery(page, "/?maxPrice=0")).get("maxPrice")).toBe("0");
  expect((await personasQuery(page, "/?minPrice=")).has("minPrice")).toBe(false);
});

test("#21 first heart click on an unfavorited persona sends POST /favorites (J5.1)", async ({ page }) => {
  await login(page);
  const methods: string[] = [];
  page.on("request", (r) => {
    if (r.url().startsWith(`${API}/favorites`) && r.method() !== "GET" && r.method() !== "OPTIONS")
      methods.push(r.method());
  });
  await page.goto("/personas/p-002");
  await expect(page.getByRole("button", { name: "Add to Cart" })).toBeVisible();
  const heart = page.getByRole("button", { name: "Add to Cart" }).locator("xpath=following-sibling::button");
  const resp = page.waitForResponse(
    (r) => r.url().startsWith(`${API}/favorites`) && r.request().method() !== "GET" && r.request().method() !== "OPTIONS",
  );
  await heart.click();
  await resp;
  expect(methods[0]).toBe("POST");
  await expect(heart.locator("svg")).toHaveAttribute("fill", "currentColor");
});

test("#22 favorites -> detail -> favorites never white-screens and shows the favorite (J5.2)", async ({ page }) => {
  const token = await login(page);
  const add = await page.request.post(`${UPSTREAM}/favorites`, {
    data: { personaId: "p-003" },
    headers: { Authorization: `Bearer ${token}` },
  });
  expect(add.ok()).toBe(true);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await page.goto("/favorites");
  await expect(page.locator('a[href="/personas/p-003"]')).toBeVisible();
  await page.locator('a[href="/personas/p-003"]').click();
  await expect(page.getByRole("button", { name: "Add to Cart" })).toBeVisible();
  const heart = page.getByRole("button", { name: "Add to Cart" }).locator("xpath=following-sibling::button");
  await expect(heart.locator("svg")).toHaveAttribute("fill", "currentColor");
  await page.goBack();
  await expect(page.getByText("Your Favorites")).toBeVisible();
  await expect(page.locator('a[href="/personas/p-003"]')).toBeVisible();
  expect(errors).toEqual([]);
});
