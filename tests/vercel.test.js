import { test } from "node:test";
import assert from "node:assert/strict";
import { POST, GET } from "../api/analyze.js";
import { GET as health } from "../api/health.js";

test("Vercel adapter rejects bad input with the same rules as the Worker", async () => {
  process.env.GEMINI_API_KEY = "k";
  const res = await POST(new Request("https://x.vercel.app/api/analyze", { method: "POST", body: JSON.stringify({ text: "hi" }), headers: { "content-type": "application/json", "x-forwarded-for": "9.9.9.9, 1.1.1.1" } }));
  assert.equal(res.status, 400);
  assert.equal((await res.json()).error.code, "too_short");
  assert.equal((await GET(new Request("https://x.vercel.app/api/analyze"))).status, 405);
});

test("health reports whether the key is configured, never the key", async () => {
  delete process.env.GEMINI_API_KEY;
  const body = await (await health(new Request("https://x.vercel.app/api/health"))).json();
  assert.equal(body.keyConfigured, false);
  process.env.GEMINI_API_KEY = "secret-value";
  const text = await (await health(new Request("https://x.vercel.app/api/health"))).text();
  assert.ok(!text.includes("secret-value"));
});
