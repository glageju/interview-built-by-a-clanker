import { describe, it, expect } from "vitest";
import { buildApp } from "../src/app.js";

async function signedIn() {
  const app = await buildApp({ logger: false });
  const email = `u${Date.now()}${Math.random().toString(36).slice(2)}@example.com`;
  const res = await app.inject({
    method: "POST",
    url: "/auth/register",
    payload: { username: "tester", email, password: "secret123" },
  });
  const { token } = res.json();
  return { app, headers: { authorization: `Bearer ${token}` } };
}

describe("#10 minPrice is an inclusive lower bound", () => {
  it("minPrice=80 returns only prices >= 80", async () => {
    const app = await buildApp({ logger: false });
    const res = await app.inject({ url: "/personas?minPrice=80" });
    const prices: number[] = res.json().map((p: { price: number }) => p.price);
    expect(prices.length).toBeGreaterThan(0);
    expect(prices.every((p) => p >= 80)).toBe(true);
  });
});

describe("#12 catalog filters are validated by personaFilterSchema", () => {
  it.each(["minPrice=abc", "specialty=Bogus", "sort=zzz"])("%s → 400", async (qs) => {
    const app = await buildApp({ logger: false });
    expect((await app.inject({ url: `/personas?${qs}` })).statusCode).toBe(400);
  });

  it("minPrice=0 is a real bound, not ignored, and keeps all 15", async () => {
    const app = await buildApp({ logger: false });
    const res = await app.inject({ url: "/personas?minPrice=0" });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toHaveLength(15);
  });

  it("empty-string params are treated as absent", async () => {
    const app = await buildApp({ logger: false });
    const res = await app.inject({
      url: "/personas?q=&specialty=&tier=&minPrice=&maxPrice=&sort=",
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toHaveLength(15);
  });
});

describe("#11 checkout empties the cart", () => {
  it("cart is empty after checkout and a second checkout is 400", async () => {
    const { app, headers } = await signedIn();
    await app.inject({
      method: "POST",
      url: "/cart",
      headers,
      payload: { personaId: "p-001", quantity: 1 },
    });
    const body = { name: "Ada", email: "ada@example.com" };
    const first = await app.inject({ method: "POST", url: "/checkout", headers, payload: body });
    expect(first.statusCode).toBe(201);
    const cart = await app.inject({ url: "/cart", headers });
    expect(cart.json().items).toHaveLength(0);
    const second = await app.inject({ method: "POST", url: "/checkout", headers, payload: body });
    expect(second.statusCode).toBe(400);
  });
});

describe("#13 POST /favorites validates its body", () => {
  it("no body → 400", async () => {
    const { app, headers } = await signedIn();
    const res = await app.inject({ method: "POST", url: "/favorites", headers });
    expect(res.statusCode).toBe(400);
  });

  it('{ personaId: "" } → 400 with flattened field errors', async () => {
    const { app, headers } = await signedIn();
    const res = await app.inject({
      method: "POST",
      url: "/favorites",
      headers,
      payload: { personaId: "" },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.fieldErrors.personaId).toBeDefined();
  });
});

describe("#27 merged cart line never exceeds the 99 quantity cap", () => {
  it("add 99 then add 1 → 400 and the line stays 99", async () => {
    const { app, headers } = await signedIn();
    const add = (quantity: number) =>
      app.inject({ method: "POST", url: "/cart", headers, payload: { personaId: "p-001", quantity } });
    expect((await add(99)).statusCode).toBe(200);
    expect((await add(1)).statusCode).toBe(400);
    const cart = await app.inject({ url: "/cart", headers });
    expect(cart.json().items[0].quantity).toBe(99);
  });
});
