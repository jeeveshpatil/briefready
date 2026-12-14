// BriefReady API: a Cloudflare Worker that is the only place the Gemini key lives.
// POST /analyze  { "text": "<client message>" }  ->  { "summary": "...", "items": [...] }
// POST /merge    { "original", "reply", "points": [{id,label,question}] }  ->  { "updates": [...], "extra": [...] }
// POST /extract  { "mimeType", "image": "<base64>" }  ->  { "messages": [{from,text}], "note" }
// Nothing is stored. The message text is never logged.

import { buildGeminiRequest, buildMergeRequest, buildExtractRequest } from "./prompt.js";

export const MAX_CHARS = 6000;
export const MIN_CHARS = 10;
const RATE_LIMIT = 10; // requests
const RATE_WINDOW_MS = 60_000; // per minute, per IP, per Worker instance
const GEMINI_TIMEOUT_MS = 35_000; // one model
const TOTAL_BUDGET_MS = 55_000;   // all models together; the page itself gives up at 70 s
const HEDGE_MS = 10_000;          // start the next model too if the current one is this slow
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
  const allowed = String(env.ALLOWED_ORIGINS ?? "")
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

// Says which model answered and how long it took, so slowness can be seen from
// the browser's network panel. No client text is in these headers.
function timing(result, started) {
  return { "X-BriefReady-Model": result?._model || "", "Server-Timing": `gemini;dur=${Date.now() - started}` };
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

export function callGemini(text, env, fetchImpl = fetch, lang) {
  return runGemini(buildGeminiRequest(text, lang), shapeResult, env, fetchImpl);
}

// Shared by all three routes: the same models, fallbacks, time budget and errors.
// Hedged: if the main model has not answered after HEDGE_MS, the next model is
// started alongside it and the first good answer wins (the other is aborted).
// A model that fails with busy/timeout/network starts the next one at once.
// Live, the main model sometimes hung until its timeout, so every request took
// about 38 s; hedging caps that wait at roughly HEDGE_MS plus the fallback's time.
export async function runGemini(body, shape, env, fetchImpl = fetch) {
  const models = modelChain(env);
  const budget = env.TOTAL_BUDGET_MS ?? TOTAL_BUDGET_MS;
  const hedgeMs = env.HEDGE_MS ?? HEDGE_MS;
  const started = Date.now();
  const controllers = [];
  return await new Promise((resolve, reject) => {
    let next = 0, running = 0, done = false, lastErr, hedgeTimer;
    const finish = (fn, v) => {
      if (done) return;
      done = true;
      clearTimeout(hedgeTimer);
      for (const c of controllers) c.abort();
      fn(v);
    };
    const launch = () => {
      if (done || next >= models.length) return false;
      const left = budget - (Date.now() - started);
      if (next > 0 && left < 3000) return false; // not enough time left for another model
      const model = models[next++];
      const ctrl = new AbortController();
      controllers.push(ctrl);
      running++;
      clearTimeout(hedgeTimer);
      if (hedgeMs > 0) hedgeTimer = setTimeout(launch, hedgeMs);
      callGeminiModel(model, body, shape, env, fetchImpl, Math.min(GEMINI_TIMEOUT_MS, Math.max(left, 3000)), ctrl.signal)
        .then((result) => { result && Object.defineProperty(result, "_model", { value: model, enumerable: false }); finish(resolve, result); })
        .catch(async (e) => {
          running--;
          if (done) return;
          lastErr = e;
          if (!["busy", "timeout", "network"].includes(e.kind)) return finish(reject, e);
          if (next < models.length && env.RETRY_DELAY_MS !== 0) await new Promise((r) => setTimeout(r, env.RETRY_DELAY_MS ?? 400));
          if (!launch() && running === 0) finish(reject, lastErr);
        });
      return true;
    };
    launch();
  });
}

async function callGeminiModel(model, body, shape, env, fetchImpl, timeoutMs = GEMINI_TIMEOUT_MS, outer = null) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const onOuter = () => ctrl.abort();
  outer?.addEventListener("abort", onOuter);
  let res;
  try {
    res = await fetchImpl(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
  } catch (e) {
    const err = new Error(e?.name === "AbortError" ? "timeout" : "network");
    err.kind = err.message;
    throw err;
  } finally {
    clearTimeout(timer);
    outer?.removeEventListener("abort", onOuter);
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
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    const err = new Error("bad json");
    err.kind = "bad_output";
    throw err;
  }
  return shape(parsed);
}

// ---------- merge (Improvement 1) ----------
export const MAX_REPLY_CHARS = 3000;
const MAX_POINTS = 40;
const MERGE_STATUSES = ["answered", "vague", "open"];
const PRIORITIES = ["blocker", "scope_risk", "nice_to_have"];

// Keep only updates for ids we sent, one each, with bounded sizes.
export function shapeMerge(parsed, ids = null) {
  const seen = new Set();
  const updates = [];
  for (const u of Array.isArray(parsed?.updates) ? parsed.updates.slice(0, MAX_POINTS * 2) : []) {
    if (!u || typeof u !== "object") continue;
    const id = str(u.id, 40);
    if (!id || seen.has(id) || (ids && !ids.has(id))) continue;
    seen.add(id);
    updates.push({
      id,
      status: MERGE_STATUSES.includes(u.status) ? u.status : "open",
      quote: str(u.quote, 400),
      detail: str(u.detail, 400),
      question: str(u.question, 400),
    });
  }
  const extra = (Array.isArray(parsed?.extra) ? parsed.extra.slice(0, 10) : [])
    .filter((x) => x && typeof x === "object")
    .map((x) => ({
      label: str(x.label, 80),
      detail: str(x.detail, 400),
      quote: str(x.quote, 400),
      priority: PRIORITIES.includes(x.priority) ? x.priority : "scope_risk",
    }));
  return { updates, extra };
}

// ---------- extract (Improvement 2) ----------
export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"];
export const MAX_IMAGE_B64 = 4_000_000; // about 3 MB of image; the page shrinks screenshots well below this
const SPEAKERS = ["client", "me", "unknown"];

export function shapeExtract(parsed) {
  const messages = (Array.isArray(parsed?.messages) ? parsed.messages.slice(0, 80) : [])
    .filter((m) => m && typeof m === "object" && typeof m.text === "string" && m.text.trim())
    .map((m) => ({ from: SPEAKERS.includes(m.from) ? m.from : "unknown", text: str(m.text.trim(), 2000) }));
  return { messages, note: str(parsed?.note, 300) };
}

const cleanText = (v) => (typeof v === "string" ? v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim() : null);

const ERRORS = {
  timeout: ["timeout", "The AI took too long to answer. Please try again.", 504],
  busy: ["busy", "The AI service is busy right now. Please try again in a minute.", 503],
  blocked: ["blocked", "The AI refused to process this. Try removing unrelated content.", 422],
  bad_output: ["bad_output", "The AI returned an answer we could not read. Please try again.", 502],
  empty: ["bad_output", "The AI returned an empty answer. Please try again.", 502],
};

async function handleAnalyze(body, request, env, fetchImpl) {
  const text = cleanText(body?.text);
  if (text === null) return error("bad_request", "The field \"text\" must be a string.", 400, request, env);
  if (text.length < MIN_CHARS) return error("too_short", "Please paste the client's full message (at least a few words).", 400, request, env);
  if (text.length > MAX_CHARS) return error("too_long", `Please paste at most ${MAX_CHARS} characters. This one has ${text.length}.`, 413, request, env);
  const t0 = Date.now();
  const result = await callGemini(text, env, fetchImpl, body?.lang);
  if (!result.items.length) return error("bad_output", "The AI returned no points for this message. Please try again.", 502, request, env);
  return json(result, 200, request, env, timing(result, t0));
}

async function handleMerge(body, request, env, fetchImpl) {
  const original = cleanText(body?.original);
  const reply = cleanText(body?.reply);
  if (original === null || reply === null || !Array.isArray(body?.points)) {
    return error("bad_request", "Send JSON like {\"original\": \"...\", \"reply\": \"...\", \"points\": [...]}.", 400, request, env);
  }
  if (original.length < MIN_CHARS || original.length > MAX_CHARS) return error("bad_request", "The first message is missing or too long.", 400, request, env);
  if (reply.length < 2) return error("too_short", "Paste what the client answered first.", 400, request, env);
  if (reply.length > MAX_REPLY_CHARS) return error("too_long", `Please paste at most ${MAX_REPLY_CHARS} characters of the client's reply. This one has ${reply.length}.`, 413, request, env);
  const points = body.points.slice(0, MAX_POINTS)
    .filter((p) => p && typeof p === "object" && (typeof p.id === "string" || typeof p.id === "number"))
    .map((p) => ({ id: String(p.id).slice(0, 40), label: str(p.label, 80), question: str(p.question, 400) }));
  if (!points.length) return error("nothing_open", "There are no open points to update.", 400, request, env);
  const t0 = Date.now();
  const result = await runGemini(buildMergeRequest(original, reply, points), (x) => shapeMerge(x, new Set(points.map((p) => p.id))), env, fetchImpl);
  return json(result, 200, request, env, timing(result, t0));
}

async function handleExtract(body, request, env, fetchImpl) {
  const mimeType = typeof body?.mimeType === "string" ? body.mimeType.toLowerCase() : "";
  const data = typeof body?.image === "string" ? body.image : "";
  if (!IMAGE_TYPES.includes(mimeType)) return error("bad_image", "Upload a PNG, JPEG or WebP screenshot.", 415, request, env);
  if (!data) return error("bad_image", "No image was received. Try choosing it again.", 400, request, env);
  if (data.length > MAX_IMAGE_B64) return error("too_large", "That image is too large. Crop it to the messages and try again.", 413, request, env);
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(data)) return error("bad_image", "That file could not be read as an image.", 400, request, env);
  const t0 = Date.now();
  const result = await runGemini(buildExtractRequest(mimeType, data), shapeExtract, env, fetchImpl);
  return json(result, 200, request, env, timing(result, t0));
}

const ROUTES = {
  "/analyze": { run: handleAnalyze, maxBytes: MAX_CHARS * 4 + 1000 },
  "/merge": { run: handleMerge, maxBytes: 120_000 },
  "/extract": { run: handleExtract, maxBytes: MAX_IMAGE_B64 + 2000 },
};

export default {
  async fetch(request, env, ctx, fetchImpl = fetch) {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(request, env) });
    }
    if (url.pathname === "/health" && request.method === "GET") {
      return json({ ok: true, model: env.GEMINI_MODEL || DEFAULT_MODEL, fallbacks: modelChain(env).slice(1), keyConfigured: Boolean(env.GEMINI_API_KEY) }, 200, request, env);
    }
    const route = ROUTES[url.pathname];
    if (!route) return error("not_found", "Not found.", 404, request, env);
    if (request.method !== "POST") return error("method", "Use POST.", 405, request, env);

    if (!originAllowed(request, env)) {
      return error("forbidden_origin", "This site is not allowed to use the BriefReady API.", 403, request, env);
    }
    const ctype = request.headers.get("Content-Type") || "";
    if (!ctype.toLowerCase().startsWith("application/json")) {
      return error("bad_request", "Send JSON with Content-Type: application/json.", 415, request, env);
    }
    if (!env.GEMINI_API_KEY) {
      return error("not_configured", "The server is missing its AI key. Please tell the site owner.", 500, request, env);
    }

    const ip = request.headers.get("CF-Connecting-IP") || "unknown";
    if (rateLimited(ip) || globallyLimited()) {
      return error("rate_limited", "Too many requests. Please wait a minute and try again.", 429, request, env, { "Retry-After": "60" });
    }

    const len = Number(request.headers.get("Content-Length") || 0);
    if (len > route.maxBytes) {
      return url.pathname === "/extract"
        ? error("too_large", "That image is too large. Crop it to the messages and try again.", 413, request, env)
        : error("too_long", `Please paste at most ${MAX_CHARS} characters.`, 413, request, env);
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return error("bad_request", "Send JSON like {\"text\": \"...\"}.", 400, request, env);
    }

    try {
      return await route.run(body, request, env, fetchImpl);
    } catch (e) {
      const [code, msg, status] = ERRORS[e.kind] || ["upstream", "Could not reach the AI service. Please try again.", 502];
      console.log(JSON.stringify({ event: `${url.pathname.slice(1)}_failed`, kind: e.kind || "unknown" }));
      return error(code, msg, status, request, env);
    }
  },
};
