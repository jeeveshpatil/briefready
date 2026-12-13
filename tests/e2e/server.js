// Local test server: serves public/ and runs the real Worker code for /analyze.
// Gemini is replaced by a fixture so the test runs without a key or network.
import http from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import worker, { _resetRateLimit } from "../../worker/src/index.js";

// Serve the same security headers as production (vercel.json), so CSP problems show up in tests.
const VERCEL = JSON.parse(await readFile(new URL("../../vercel.json", import.meta.url), "utf8"));
const SEC = Object.fromEntries(VERCEL.headers[0].headers.filter((h) => h.key !== "Strict-Transport-Security").map((h) => [h.key, h.value]));

const ROOT = new URL("../../public/", import.meta.url).pathname;
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8" };

export function fixtureFetch(fixture) {
  return async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(fixture) }] } }] }));
}

// fixture.current answers /analyze; fixture.merge and fixture.extract answer the
// other routes. Any of them can be a function of the request body (see scripts/dev.js).
// Pass realEnv to call the real Gemini API instead (npm run dev with a key).
export function start(fixture, port = 0, realEnv = null) {
  const env = realEnv || { GEMINI_API_KEY: "fixture", ALLOWED_ORIGINS: "*" };
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    if (!realEnv && url.pathname === "/api/health") {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ ok: true, mock: true, keyConfigured: false, note: "Demo mode: canned AI answers, no Gemini key." }));
    }
    if (url.pathname.startsWith("/api/")) {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const r = new Request(`http://${req.headers.host || "localhost"}${url.pathname.slice(4)}`, {
        method: req.method, headers: req.headers, body: ["GET", "HEAD", "OPTIONS"].includes(req.method) ? undefined : Buffer.concat(chunks),
      });
      const route = url.pathname.slice(5); // "analyze", "merge", "extract"
      const body = Buffer.concat(chunks).toString("utf8");
      let pick = route === "merge" ? fixture.merge : route === "extract" ? fixture.extract : fixture.current;
      if (typeof pick === "function") { try { pick = pick(JSON.parse(body || "{}")); } catch { pick = {}; } }
      if (fixture.delayMs) await new Promise((ok) => setTimeout(ok, fixture.delayMs));
      if (fixture.status) {
        res.writeHead(fixture.status, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ error: { code: "busy", message: "The AI service is busy right now. Please try again in a minute." } }));
      }
      // Many tests share one IP; the rate limit has its own unit tests, so it is off with fixtures.
      if (!realEnv && !fixture.rateLimit) _resetRateLimit();
      const out = await worker.fetch(r, env, {}, realEnv ? fetch : fixtureFetch(pick));
      res.writeHead(out.status, Object.fromEntries(out.headers));
      return res.end(Buffer.from(await out.arrayBuffer()));
    }
    if (url.pathname === "/config.js") {
      res.writeHead(200, { "Content-Type": "text/javascript", ...SEC });
      return res.end(`window.BRIEFREADY_API = "/api";`);
    }
    const p = normalize(join(ROOT, url.pathname === "/" ? "index.html" : url.pathname));
    if (!p.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
    try {
      const body = await readFile(p);
      res.writeHead(200, { "Content-Type": TYPES[extname(p)] || "application/octet-stream", ...SEC });
      res.end(body);
    } catch { res.writeHead(404); res.end("not found"); }
  });
  return new Promise((ok) => server.listen(port, () => ok(server)));
}
