// BriefReady API: a Cloudflare Worker that is the only place the Gemini key lives.
// POST /analyze  { "text": "<client message>" }  ->  { "summary": "...", "items": [...] }
// Nothing is stored. The message text is never logged.

import { buildGeminiRequest } from "./prompt.js";

export const MAX_CHARS = 6000;
export const MIN_CHARS = 10;
const RATE_LIMIT = 10; // requests
const RATE_WINDOW_MS = 60_000; // per minute, per IP, per Worker instance
const GEMINI_TIMEOUT_MS = 20_000; // one model
const TOTAL_BUDGET_MS = 28_000;   // all models together, so a person never waits minutes
const DEFAULT_MODEL = "gemini-3.8-flash"; // override with the GEMINI_MODEL variable
// Tried in order when the main model is overloaded. GEMINI_FALLBACK_MODELS="" turns this off.
const DEFAULT_FALLBACK_MODELS = "gemini-3.6-flash,gemini-3.5-flash-lite,gemini-3.1-flash-lite";

// Best-effort limiter. Each Worker instance keeps its own counts, so this slows
// down casual abuse but is not a hard global limit (documented in KNOWN_LIMITATIONS.md).
const hits = new Map();
export function rateLimited(ip, now = Date.now()) {
  const list = (hits.get(ip) || []).filter((t) => now - t < RATE_WINDOW_MS);
  if (list.length >= RATE_LIMIT) {
    hits.set(ip, list);
    return true;
  }
  list.push(now);
  hits.set(ip, list);
  if (hits.size > 5000) hits.clear();
  return false;
}
// Also cap total traffic per instance, so a botnet spread over many IPs can't
// burn the whole Gemini quota quickly.
const GLOBAL_LIMIT = 120; // requests per minute per instance
let globalHits = [];
export function globallyLimited(now = Date.now()) {
  globalHits = globalHits.filter((t) => now - t < RATE_WINDOW_MS);
  if (globalHits.length >= GLOBAL_LIMIT) return true;
  globalHits.push(now);
  return false;
}
export function _resetRateLimit() {
  hits.clear();
  globalHits = [];
}

// A browser on another site may still *send* a simple POST even when CORS hides
// the answer. Refuse it outright, so other sites can't spend our quota.
export function originAllowed(request, env) {
  const origin = request.headers.get("Origin");
  if (!origin) return true; // same-origin GETs, curl, server-to-server
  if (origin === new URL(request.url).origin) return true;
  const allowed = String(env.ALLOWED_ORIGINS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return allowed.includes("*") || allowed.includes(origin);
}

function corsHeaders(request, env) {
  const origin = request.headers.get("Origin") || "";
  const allowed = String(env.ALLOWED_ORIGINS ?? "*")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  let allow = "";
  if (allowed.includes("*")) allow = "*";
  else if (allowed.includes(origin)) allow = origin;
  const h = {
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
  if (allow) h["Access-Control-Allow-Origin"] = allow;
  return h;
}

function json(body, status, request, env, extra = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...corsHeaders(request, env),
      ...extra,
    },
  });
}

function error(code, message, status, request, env, extra) {
  return json({ error: { code, message } }, status, request, env, extra);
}

const str = (v, n) => (typeof v === "string" ? v.slice(0, n) : "");

// Keep only the fields we expect, with bounded sizes. Trust checks on quotes
// happen in the page (public/js/brief.js), where the original text is shown.
export function shapeResult(parsed) {
  const items = Array.isArray(parsed?.items) ? parsed.items.slice(0, 40) : [];
  return {
    summary: str(parsed?.summary, 400),
    items: items
      .filter((it) => it && typeof it === "object")
      .map((it) => ({
        category: str(it.category, 20),
        label: str(it.label, 80),
        detail: str(it.detail, 400),
        quote: str(it.quote, 400),
        question: str(it.question, 400),
        priority: str(it.priority, 20),
      })),
  };
}

// Try the main model, then each fallback model once, if Google says a model is
// overloaded (429/500/503), times out or can't be reached. Other errors (bad key,
// bad request) stop at once.
export function modelChain(env) {
  const primary = env.GEMINI_MODEL || DEFAULT_MODEL;
  const raw = env.GEMINI_FALLBACK_MODELS ?? env.GEMINI_FALLBACK_MODEL ?? DEFAULT_FALLBACK_MODELS;
  const fallbacks = String(raw).split(",").map((m) => m.trim()).filter(Boolean);
  return [...new Set([primary, ...fallbacks])];
}

export async function callGemini(text, env, fetchImpl = fetch) {
  const models = modelChain(env);
  const budget = env.TOTAL_BUDGET_MS ?? TOTAL_BUDGET_MS;
  const started = Date.now();
  let lastErr;
  for (let i = 0; i < models.length; i++) {
    const left = budget - (Date.now() - started);
    if (i > 0 && left < 3000) break; // not enough time left for another model
    try {
      return await callGeminiModel(models[i], text, env, fetchImpl, Math.min(GEMINI_TIMEOUT_MS, Math.max(left, 3000)));
    } catch (e) {
      lastErr = e;
      if (!["busy", "timeout", "network"].includes(e.kind)) throw e;
      if (i < models.length - 1 && env.RETRY_DELAY_MS !== 0) await new Promise((r) => setTimeout(r, env.RETRY_DELAY_MS ?? 400));
    }
  }
  throw lastErr;
}

async function callGeminiModel(model, text, env, fetchImpl, timeoutMs = GEMINI_TIMEOUT_MS) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let res;
  try {
    res = await fetchImpl(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
      body: JSON.stringify(buildGeminiRequest(text)),
      signal: ctrl.signal,
    });
  } catch (e) {
    const err = new Error(e?.name === "AbortError" ? "timeout" : "network");
    err.kind = err.message;
    throw err;
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    // Log Google's own error text (never the client's message) to help diagnose.
    let detail = "";
    try { detail = String((await res.json())?.error?.message || "").slice(0, 300); } catch { /* ignore */ }
    console.log(JSON.stringify({ event: "gemini_error", status: res.status, model, detail }));
    const err = new Error(`upstream ${res.status}`);
    err.kind = [429, 500, 503].includes(res.status) ? "busy" : "upstream";
    throw err;
  }
  const data = await res.json();
  const cand = data?.candidates?.[0];
  const raw = (cand?.content?.parts || []).map((p) => p?.text || "").join("");
  if (!raw) {
    const err = new Error("empty");
    err.kind = data?.promptFeedback?.blockReason || cand?.finishReason === "SAFETY" ? "blocked" : "empty";
    throw err;
  }
  try {
    return shapeResult(JSON.parse(raw));
  } catch {
    const err = new Error("bad json");
    err.kind = "bad_output";
    throw err;
  }
}

export default {
  async fetch(request, env, ctx, fetchImpl = fetch) {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(request, env) });
    }
    if (url.pathname === "/health" && request.method === "GET") {
      return json({ ok: true, model: env.GEMINI_MODEL || DEFAULT_MODEL, fallbacks: modelChain(env).slice(1), keyConfigured: Boolean(env.GEMINI_API_KEY) }, 200, request, env);
    }
    if (url.pathname !== "/analyze") return error("not_found", "Not found.", 404, request, env);
    if (request.method !== "POST") return error("method", "Use POST.", 405, request, env);

    if (!env.GEMINI_API_KEY) {
      return error("not_configured", "The server is missing its AI key. Please tell the site owner.", 500, request, env);
    }

    if (!originAllowed(request, env)) {
      return error("forbidden_origin", "This site is not allowed to use the BriefReady API.", 403, request, env);
    }
    const ctype = request.headers.get("Content-Type") || "";
    if (!ctype.toLowerCase().startsWith("application/json")) {
      return error("bad_request", "Send JSON with Content-Type: application/json.", 415, request, env);
    }

    const ip = request.headers.get("CF-Connecting-IP") || "unknown";
    if (rateLimited(ip) || globallyLimited()) {
      return error("rate_limited", "Too many requests. Please wait a minute and try again.", 429, request, env, { "Retry-After": "60" });
    }

    const len = Number(request.headers.get("Content-Length") || 0);
    if (len > MAX_CHARS * 4 + 1000) {
      return error("too_long", `Please paste at most ${MAX_CHARS} characters.`, 413, request, env);
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return error("bad_request", "Send JSON like {\"text\": \"...\"}.", 400, request, env);
    }
    // Drop control characters (keep tabs and line breaks).
    const text = typeof body?.text === "string" ? body.text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim() : null;
    if (text === null) return error("bad_request", "The field \"text\" must be a string.", 400, request, env);
    if (text.length < MIN_CHARS) return error("too_short", "Please paste the client's full message (at least a few words).", 400, request, env);
    if (text.length > MAX_CHARS) return error("too_long", `Please paste at most ${MAX_CHARS} characters. This one has ${text.length}.`, 413, request, env);

    try {
      const result = await callGemini(text, env, fetchImpl);
      if (!result.items.length) {
        return error("bad_output", "The AI returned no points for this message. Please try again.", 502, request, env);
      }
      return json(result, 200, request, env);
    } catch (e) {
      const map = {
        timeout: ["timeout", "The AI took too long to answer. Please try again.", 504],
        busy: ["busy", "The AI service is busy right now. Please try again in a minute.", 503],
        blocked: ["blocked", "The AI refused to process this message. Try removing unrelated content.", 422],
        bad_output: ["bad_output", "The AI returned an answer we could not read. Please try again.", 502],
        empty: ["bad_output", "The AI returned an empty answer. Please try again.", 502],
      };
      const [code, msg, status] = map[e.kind] || ["upstream", "Could not reach the AI service. Please try again.", 502];
      console.log(JSON.stringify({ event: "analyze_failed", kind: e.kind || "unknown", chars: text.length }));
      return error(code, msg, status, request, env);
    }
  },
};
