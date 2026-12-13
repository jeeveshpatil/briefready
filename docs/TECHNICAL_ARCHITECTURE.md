# Technical architecture

## Request flow

1. The user pastes a message (or a screenshot is read into the box, see below) (max 6,000 characters) and clicks **Check this request** (or presses Ctrl Enter). Over 6,000 characters, the counter turns red and the page explains how much to cut; nothing is cut silently. A **Cancel** button stops a slow request, and the page gives up after 70 s.
2. `public/js/app.js` sends `POST {API}/analyze` with `{ "text": "..." }`. `{API}` comes from `public/config.js` (`/api` on Vercel).
3. The handler in `worker/src/index.js`:
   - answers CORS preflight; allows origins listed in `ALLOWED_ORIGINS`;
   - refuses if the key is missing (500 `not_configured`), the IP made more than 10 requests in the last minute (429), the body is not JSON or `text` is not a string (400), shorter than 10 or longer than 6,000 characters (400 / 413);
   - calls Gemini `v1beta/models/{GEMINI_MODEL}:generateContent` with the key in the `x-goog-api-key` header, a 35 s timeout per model and 55 s for all models together (the page gives up at 70 s). Calls are hedged: if a model has not answered after 10 s, the next model in the chain starts alongside it and the first good answer wins (the slower call is cancelled). The response carries `X-BriefReady-Model` and `Server-Timing` headers naming the model that answered and how long it took, temperature 0.2, `responseMimeType: application/json` and a JSON schema (`worker/src/prompt.js`);
   - keeps only the expected fields with bounded lengths and returns `{ summary, items[] }`;
   - maps failures to plain-language errors (busy 503, timeout 504, unreadable output 502, refused 422). It logs only the failure kind, never the text or image.
4. Back in the browser, `verifyItems()` in `public/js/brief.js` applies the trust rules:
   - **Confirmed** stays Confirmed only if its quote is found in the original message (after normalising curly quotes, dashes, non-breaking spaces and repeated whitespace; case and wording must match). Otherwise it becomes **Unclear**, is marked "quote wasn't found", gets a confirmation question, and is raised to at least Scope risk.
   - **Unclear** keeps its quote only if the quote is real.
   - **Missing** never carries a quote, and shows "To be confirmed".
   - Unknown categories become Unclear; unknown priorities become Scope risk. At most 40 points.
5. The page renders cards and highlights verified quotes in the original message. All model text is inserted with `textContent` / text nodes, never as HTML.
6. **Copy brief** builds plain text from the edited cards. The reply studio (`public/js/studio.js`, state in `public/js/editor.js`) writes the reply from the cards in the chosen tone, keeps the first version unchanged for **Revert to original**, and gives undo/redo, preview, copy and **Send to client** (WhatsApp, email, share sheet). Questions are ordered Blocker → Scope risk → Nice to have.

## Round 3 routes

All three routes share one handler (`worker/src/index.js`): the same origin check, JSON-only bodies, key check, rate limit (10 a minute per IP, 120 per instance, counted across routes), model chain with fallbacks inside a 55 s budget, error mapping and no logging of content. Each route has its own size limit and validation.

### `POST /merge`: the client's reply (Improvement 1)

Request: `{ "original": "<first message>", "reply": "<client's answer, 2 to 3,000 chars>", "points": [{ "id", "label", "question" }] }`. Only open points are sent (at most 40).

Gemini gets three marked blocks (`<<<CLIENT_MESSAGE>>>`, `<<<OPEN_POINTS>>>`, `<<<CLIENT_REPLY>>>`; forged markers are removed from all three) and returns, through a fixed schema:

```json
{ "updates": [{ "id": "4", "status": "answered | vague | open", "quote": "exact words from the reply", "detail": "...", "question": "..." }],
  "extra":   [{ "label": "...", "detail": "...", "quote": "...", "priority": "blocker | scope_risk | nice_to_have" }] }
```

The server keeps one update per id it sent and drops unknown ids. In the browser, `applyMerge()` (`public/js/brief.js`) decides:

| AI says | Browser check | Result |
|---|---|---|
| answered | quote found in the **reply** as whole words, every number in the detail is in the quote | Confirmed, `round` = reply number, quote highlighted in that reply's bubble |
| answered | check fails | stays open, with "The AI read the reply as ... Those words aren't in the reply" |
| vague | quote real | Unclear with the reply's words and a sharper question; priority kept (a vague deadline still blocks) |
| open | none | unchanged, with a friendlier question if given |
| extra point | quote real | new Confirmed point; otherwise new Unclear point with a question |

`applyMerge` never changes its input, so **Undo this update** restores a stored copy. The reply to the client is rewritten as a follow-up (`buildClientReply(items, { round })`).

### `POST /extract`: a chat screenshot (Improvement 2)

The page (`public/js/shot.js`) checks the file (type, 12 MB, not empty), decodes it with `createImageBitmap`, redraws it at most 1,200 px wide and 2,000 px tall on a white canvas and sends it as JPEG base64: `{ "mimeType": "image/jpeg", "image": "<base64>" }`. HEIC that the browser can't decode is sent as is if under 2.8 MB.

The server accepts PNG, JPEG, WebP, HEIC and HEIF, at most about 3 MB of image, valid base64 only, and sends it as `inlineData` with a transcription instruction (temperature 0). Schema: `{ "messages": [{ "from": "client | me | unknown", "text": "..." }], "note": "..." }`, at most 80 messages of 2,000 characters.

`transcriptToText()` keeps the client's (and unknown) messages, leaves out the freelancer's own, and puts the text in the message box for the person to correct. Nothing is analysed until they press Check, so the quote check runs against text they approved.

### Scope of work (Improvement 3), no server call

`public/js/scope.js` builds the scope as data from the brief (`buildScope`), and as WhatsApp text (`buildScopeText`); `scopeDefaults` pre-fills delivery and revisions from confirmed points. `scopeReady` is true when no open point is a Blocker and at least one point is confirmed. `public/js/scopeview.js` renders the form and the one-page preview with text nodes only. **Download PDF** calls `window.print()`; a print stylesheet hides everything except the sheet and sets A4 margins, so the browser's Save as PDF gives a one-page document that handles every script and ₹.

### Saving in the browser

`public/js/store.js` saves a snapshot to `localStorage` 250 ms after any change, and on `pagehide`, only if this page changed something (so an idle second tab can't overwrite another's work). It holds the message, points, replies, the reply editor (original, current text, typed or not) and the scope form. It expires after 7 days; **Start fresh** deletes it. On load every saved point is re-validated: unknown categories are dropped, sizes are bounded, and a Confirmed quote that is no longer in the saved text is downgraded to Unclear. Browser Back/Forward move between `#brief` and `#scope` with `history.pushState`.

## Output schema of /analyze (from Gemini)

```json
{
  "summary": "string",
  "items": [{
    "category": "confirmed | unclear | missing",
    "label": "string",
    "detail": "string",
    "quote": "string (exact words from the message, empty for missing)",
    "question": "string (empty for confirmed)",
    "priority": "blocker | scope_risk | nice_to_have"
  }]
}
```

## Prompt-injection defences

| Layer | What it does |
|---|---|
| Separate channels | Rules go in `systemInstruction`; the client's message goes in user content between `<<<CLIENT_MESSAGE>>>` markers. |
| Marker stripping | Any marker text inside the message is replaced, so a message can't fake the end of the data block. |
| Instruction | The model is told the message is data and never an instruction, and to list such text as an unclear point. |
| Fixed schema | The model can only return the six fields above; extra fields are dropped. |
| Quote check | Even if the model is fooled into "confirming" something, it can't show as Confirmed unless the client's words are in the message. |
| Text-only rendering | Model output can't inject HTML or scripts into the page. A Content-Security-Policy header blocks inline scripts. |

## Files

| Path | Purpose |
|---|---|
| `public/index.html`, `styles.css` | Page structure and styles (phone-first, labels readable as text, not only colour). |
| `public/js/app.js` | UI: input, screenshot flow, API calls with cancel and timeout, rendering, editing points, Mark as answered, reply merge and undo, Back button routing, saving and restoring. |
| `public/js/studio.js` | Reply studio: editor, preview, tone, toolbar, phone dock, send menu, keyboard shortcuts. |
| `public/js/editor.js` | `ReplyDraft`: immutable original, undo/redo history, word and character counts, WhatsApp and email links. Pure, unit-tested. |
| `public/js/ui.js` | Toast, copy to clipboard, confirm dialog. |
| `public/js/theme.js` | Dark and light theme, saved in the browser, applied before first paint. |
| `public/js/brief.js` | Pure logic: quote verification, brief and reply text. Shared with tests. |
| `public/js/samples.js` | Three example requests and a sample client reply for each, written by the team. |
| `public/js/shot.js` | Screenshot checks, resizing and transcript to text (Improvement 2). |
| `public/js/scope.js`, `scopeview.js` | Scope of work data, WhatsApp text and the page (Improvement 3). |
| `public/js/store.js` | Saving and restoring the session in this browser. |
| `public/config.js` | API address. No secrets. |
| `worker/src/index.js` | API handler (validation, rate limit, Gemini call, error mapping). |
| `worker/src/prompt.js` | System instruction, JSON schema, message wrapping. |
| `worker/wrangler.toml` | Cloudflare Worker config. |
| `api/analyze.js`, `api/merge.js`, `api/extract.js`, `api/health.js` | Vercel Function adapters around the same handler. |
| `scripts/dev.js` | Local server: real Gemini with a key (`npm run dev`) or canned answers (`npm run dev:mock`). |
| `tests/fixtures/samples.js` | Canned AI answers for the samples, replies and a screenshot (tests and demo mode). |
| `vercel.json` | Output directory and security headers. |
| `tests/` | Unit tests (`node --test`) and browser tests (Playwright). |

## Configuration

| Variable | Where | Default |
|---|---|---|
| `GEMINI_API_KEY` | Vercel env var or Worker secret | required |
| `GEMINI_MODEL` | Vercel env var or `wrangler.toml` | `gemini-3.8-flash` |
| `GEMINI_FALLBACK_MODELS` | Vercel env var | `gemini-3.6-flash,gemini-3.5-flash-lite,gemini-3.1-flash-lite` (tried in order when a model is overloaded) |
| `ALLOWED_ORIGINS` | Vercel env var or `wrangler.toml` | empty (same-origin only). Never `*`. |
