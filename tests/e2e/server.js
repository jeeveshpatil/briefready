// Local test server: serves public/ and runs the real Worker code for /analyze.
// Gemini is replaced by a fixture so the test runs without a key or network.
import http from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import worker from "../../worker/src/index.js";

// Serve the same security headers as production (vercel.json), so CSP problems show up in tests.
const VERCEL = JSON.parse(await readFile(new URL("../../vercel.json", import.meta.url), "utf8"));
const SEC = Object.fromEntries(VERCEL.headers[0].headers.filter((h) => h.key !== "Strict-Transport-Security").map((h) => [h.key, h.value]));

const ROOT = new URL("../../public/", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2" };

export function fixtureFetch(fixture) {
  return async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(fixture) }] } }] }));
}

export function start(fixture, port = 0) {
  const env = { GEMINI_API_KEY: "fixture", ALLOWED_ORIGINS: "*" };
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    if (url.pathname.startsWith("/api/")) {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const r = new Request(`http://localhost${url.pathname.slice(4)}`, {
        method: req.method, headers: req.headers, body: ["GET", "HEAD", "OPTIONS"].includes(req.method) ? undefined : Buffer.concat(chunks),
      });
      const out = await worker.fetch(r, env, {}, fixtureFetch(fixture.current));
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
