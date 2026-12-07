import handler from "../worker/src/index.js";
export async function GET(request) {
  const url = new URL(request.url);
  url.pathname = "/health";
  return handler.fetch(new Request(url), {
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    GEMINI_MODEL: process.env.GEMINI_MODEL,
    GEMINI_FALLBACK_MODELS: process.env.GEMINI_FALLBACK_MODELS,
    ALLOWED_ORIGINS: "*",
  }, {});
}
