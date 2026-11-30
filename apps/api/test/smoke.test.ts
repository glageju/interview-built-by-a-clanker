import { describe, it, expect } from "vitest";
import { buildApp } from "../src/app.js";

describe("smoke", () => {
  it("serves health and personas", async () => {
    const app = await buildApp({ logger: false });
    expect((await app.inject({ url: "/health" })).statusCode).toBe(200);
    const res = await app.inject({ url: "/personas" });
    expect(res.statusCode).toBe(200);
    expect(res.json().length).toBeGreaterThan(0);
  });
});
