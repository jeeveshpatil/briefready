// Vercel Function that runs the same handler as the Cloudflare Worker, so the
// site and its API can live on one Vercel project. The Gemini key is read from
// the GEMINI_API_KEY environment variable set in Vercel, never from the page.
import handler from "../worker/src/index.js";

function envFromProcess() {
  return {
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    GEMINI_MODEL: process.env.GEMINI_MODEL,
    // Same-origin only by default: the page and API share one Vercel domain.
    ALLOWED_ORIGINS: process.env.ALLOWED_ORIGINS ?? "",
    GEMINI_FALLBACK_MODELS: process.env.GEMINI_FALLBACK_MODELS,
  };
}

export async function forward(request, path) {
  const url = new URL(request.url);
  url.pathname = path;
  const headers = new Headers(request.headers);
  // x-real-ip is set by Vercel's edge and can't be forged by the client.
  // Without it, use the last hop of x-forwarded-for (added by the nearest proxy), never the first, which a client can write.
  const ip = request.headers.get("x-real-ip") || (request.headers.get("x-forwarded-for") || "").split(",").pop().trim();
  if (ip) headers.set("CF-Connecting-IP", ip);
  const inner = new Request(url, {
    method: request.method,
    headers,
    body: ["GET", "HEAD", "OPTIONS"].includes(request.method) ? undefined : await request.arrayBuffer(),
  });
  return handler.fetch(inner, envFromProcess(), {});
}

// Room for the 55 s model budget in worker/src/index.js.
export const maxDuration = 60;

const run = (request) => forward(request, "/analyze");
export const POST = run;
export const OPTIONS = run;
export const GET = run;
