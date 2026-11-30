import { describe, it, expect } from "vitest";
import { addToCartSchema, updateCartItemSchema, checkoutSchema } from "@acme/shared";
import { buildApp } from "../src/app.js";

type App = Awaited<ReturnType<typeof buildApp>>;
const reg = (app: App, username: string, email: string) =>
  app.inject({ method: "POST", url: "/auth/register", payload: { username, email, password: "secret123" } });

describe("#25 email case and blank names", () => {
  it("rejects a second registration differing only in email case", async () => {
    const app = await buildApp({ logger: false });
    expect((await reg(app, "alice", "a@x.com")).statusCode).toBeLessThan(300);
    expect((await reg(app, "alice2", "A@X.com")).statusCode).toBe(409);
  });

  it("logs in with a differently-cased email", async () => {
    const app = await buildApp({ logger: false });
    expect((await reg(app, "bob", "b@x.com")).statusCode).toBeLessThan(300);
    const res = await app.inject({ method: "POST", url: "/auth/login", payload: { email: "B@X.com", password: "secret123" } });
    expect(res.statusCode).toBe(200);
  });

  it("rejects a whitespace-only username", async () => {
    const app = await buildApp({ logger: false });
    expect((await reg(app, "   ", "c@x.com")).statusCode).toBe(400);
  });

  it("rejects a whitespace-only checkout name", () => {
    expect(checkoutSchema.safeParse({ name: "  ", email: "a@x.com" }).success).toBe(false);
  });
});

describe("#26 unbounded quantity", () => {
  it("rejects quantity 1000", () => {
    expect(addToCartSchema.safeParse({ personaId: "p1", quantity: 1000 }).success).toBe(false);
    expect(updateCartItemSchema.safeParse({ quantity: 1000 }).success).toBe(false);
  });

  it("accepts quantity 99", () => {
    expect(addToCartSchema.safeParse({ personaId: "p1", quantity: 99 }).success).toBe(true);
  });
});
