// Vercel Function that runs the same handler as the Cloudflare Worker, so the
// site and its API can live on one Vercel project. The Gemini key is read from
// the GEMINI_API_KEY environment variable set in Vercel, never from the page.
import handler from "../worker/src/index.js";

function envFromProcess() {
  return {
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    GEMINI_MODEL: process.env.GEMINI_MODEL,
    ALLOWED_ORIGINS: process.env.ALLOWED_ORIGINS || "*",
  };
}

async function run(request) {
  const url = new URL(request.url);
  url.pathname = "/analyze";
  const headers = new Headers(request.headers);
  const ip = (request.headers.get("x-forwarded-for") || "").split(",")[0].trim();
  if (ip) headers.set("CF-Connecting-IP", ip);
  const inner = new Request(url, {
    method: request.method,
    headers,
    body: ["GET", "HEAD", "OPTIONS"].includes(request.method) ? undefined : await request.arrayBuffer(),
  });
  return handler.fetch(inner, envFromProcess(), {});
}

export const POST = run;
export const OPTIONS = run;
export const GET = run;
