import { describe, it, expect, beforeAll } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../src/app.js";
import { verifyPassword } from "../src/routes/auth.js";

let app: FastifyInstance;
let n = 0;

async function register(password = "secret123") {
  const i = ++n;
  const res = await app.inject({
    method: "POST",
    url: "/auth/register",
    payload: { username: `user${i}x`, email: `u${i}-${Date.now()}@x.com`, password },
  });
  expect(res.statusCode).toBe(201);
  const body = res.json();
  return { ...body, password, auth: { authorization: `Bearer ${body.token}` } };
}

beforeAll(async () => {
  app = await buildApp({ logger: false });
});

describe("#1 protected routes require a valid token", () => {
  it("valid token → 200 on /cart and /auth/me", async () => {
    const a = await register();
    expect((await app.inject({ url: "/cart", headers: a.auth })).statusCode).toBe(200);
    expect((await app.inject({ url: "/auth/me", headers: a.auth })).statusCode).toBe(200);
  });

  it("missing or tampered token → 401", async () => {
    const a = await register();
    expect((await app.inject({ url: "/cart" })).statusCode).toBe(401);
    expect((await app.inject({ url: "/auth/me" })).statusCode).toBe(401);
    const tampered = { authorization: `Bearer ${a.token.slice(0, -2)}xx` };
    expect((await app.inject({ url: "/cart", headers: tampered })).statusCode).toBe(401);
  });
});

describe("#2 DELETE /cart/:itemId is owner-only", () => {
  it("user B cannot delete user A's item", async () => {
    const a = await register();
    const b = await register();
    const added = await app.inject({
      method: "POST", url: "/cart", headers: a.auth,
      payload: { personaId: "p-002", quantity: 1 },
    });
    const itemId = added.json().items[0].id;
    const del = await app.inject({ method: "DELETE", url: `/cart/${itemId}`, headers: b.auth });
    expect(del.statusCode).toBe(404);
    const cart = await app.inject({ url: "/cart", headers: a.auth });
    expect(cart.json().items.map((i: { id: string }) => i.id)).toContain(itemId);
  });
});

describe("#4 token identity", () => {
  it("token forged for a nonexistent user → 401", async () => {
    const forged = app.jwt.sign({ id: "user-999", email: "ghost@x.com" });
    const headers = { authorization: `Bearer ${forged}` };
    expect((await app.inject({ url: "/cart", headers })).statusCode).toBe(401);
    expect((await app.inject({ url: "/auth/me", headers })).statusCode).toBe(401);
  });

  it("issued token has exp", async () => {
    const a = await register();
    const decoded = app.jwt.decode<{ exp?: number }>(a.token);
    expect(decoded?.exp).toBeTypeOf("number");
  });

  it("user ids are unguessable, not counters", async () => {
    const a = await register();
    expect(a.user.id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("a token from another boot is rejected", async () => {
    const a = await register();
    const other = await buildApp({ logger: false });
    expect((await other.inject({ url: "/auth/me", headers: a.auth })).statusCode).toBe(401);
  });
});

describe("#3 password hashing", () => {
  it("colliding password → 401, right password → 200", async () => {
    const a = await register("AaAaAa");
    const login = (password: string) =>
      app.inject({ method: "POST", url: "/auth/login", payload: { email: a.user.email, password } });
    expect((await login("BBBBBB")).statusCode).toBe(401);
    expect((await login("AaAaAa")).statusCode).toBe(200);
  });
});

describe("#7 CORS", () => {
  it("preflight for DELETE lists DELETE", async () => {
    const res = await app.inject({
      method: "OPTIONS",
      url: "/cart/x",
      headers: { origin: "http://localhost:5173", "access-control-request-method": "DELETE" },
    });
    expect(res.headers["access-control-allow-methods"]).toContain("DELETE");
  });
});

describe("#8 login response", () => {
  it("user includes username", async () => {
    const a = await register();
    const res = await app.inject({
      method: "POST", url: "/auth/login",
      payload: { email: a.user.email, password: a.password },
    });
    expect(res.json().user).toEqual({ id: a.user.id, username: a.user.username, email: a.user.email });
  });
});

describe("#3 verifyPassword", () => {
  it("rejects a malformed stored hash instead of matching any password", async () => {
    expect(await verifyPassword("anything", "scrypt$ab$zz")).toBe(false);
    expect(await verifyPassword("anything", "scrypt$$")).toBe(false);
    expect(await verifyPassword("anything", `scrypt$${"00".repeat(16)}$${"00".repeat(8)}`)).toBe(false);
  });
});
