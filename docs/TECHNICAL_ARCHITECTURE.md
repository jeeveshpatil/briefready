# Technical architecture

## Request flow

1. The user pastes a message (max 6,000 characters) and clicks **Check this request** (or presses Ctrl Enter). Over 6,000 characters, the counter turns red and the page explains how much to cut; nothing is cut silently. A **Cancel** button stops a slow request, and the page gives up after 70 s.
2. `public/js/app.js` sends `POST {API}/analyze` with `{ "text": "..." }`. `{API}` comes from `public/config.js` (`/api` on Vercel).
3. The handler in `worker/src/index.js`:
   - answers CORS preflight; allows origins listed in `ALLOWED_ORIGINS`;
   - refuses if the key is missing (500 `not_configured`), the IP made more than 10 requests in the last minute (429), the body is not JSON or `text` is not a string (400), shorter than 10 or longer than 6,000 characters (400 / 413);
   - calls Gemini `v1beta/models/{GEMINI_MODEL}:generateContent` with the key in the `x-goog-api-key` header, a 20 s timeout per model and 28 s for all models together, temperature 0.2, `responseMimeType: application/json` and a JSON schema (`worker/src/prompt.js`);
   - keeps only the expected fields with bounded lengths and returns `{ summary, items[] }`;
   - maps failures to plain-language errors (busy 503, timeout 504, unreadable output 502, refused 422). It logs only the failure kind and message length, never the text.
4. Back in the browser, `verifyItems()` in `public/js/brief.js` applies the trust rules:
   - **Confirmed** stays Confirmed only if its quote is found in the original message (after normalising curly quotes, dashes, non-breaking spaces and repeated whitespace; case and wording must match). The quote must also be whole words with at least four letters or digits, every number in the label or detail must be in the quote, and at least one meaningful word of the label or detail must appear in the quote (so a real quote can't back an unrelated invented fact). Otherwise it becomes **Unclear**, its detail is prefixed with the reason ("Not in the message. AI guessed:", "Number not in the quoted words. AI said:" or "Not backed by the quoted words. AI said:"), the card shows a matching note, it gets a neutral confirmation question, and it is raised to at least Scope risk. The AI summary is labelled "AI summary, not checked" because it is not verified.
   - **Unclear** keeps its quote only if the quote is real.
   - **Missing** never carries a quote, and shows "To be confirmed".
   - Unknown categories become Unclear; unknown priorities become Scope risk. At most 40 points.
5. The page renders cards and highlights verified quotes in the original message. All model text is inserted with `textContent` / text nodes, never as HTML.
6. **Copy brief** builds plain text from the edited cards. The reply studio (`public/js/studio.js`, state in `public/js/editor.js`) writes the reply from the cards in the chosen tone, keeps the first version unchanged for **Revert to original**, and gives undo/redo, preview, copy and **Send to client** (WhatsApp, email, share sheet). Questions are ordered Blocker → Scope risk → Nice to have.

## Output schema (from Gemini)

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
| `public/js/app.js` | UI: input, API call with cancel and timeout, rendering, editing points, Mark as answered, Back to your brief, copy brief. |
| `public/js/studio.js` | Reply studio: editor, preview, tone, toolbar, phone dock, send menu, keyboard shortcuts. |
| `public/js/editor.js` | `ReplyDraft`: immutable original, undo/redo history, word and character counts, WhatsApp and email links. Pure, unit-tested. |
| `public/js/ui.js` | Toast, copy to clipboard, confirm dialog. |
| `public/js/theme.js` | Dark and light theme, saved in the browser, applied before first paint. |
| `public/js/brief.js` | Pure logic: quote verification, brief and reply text. Shared with tests. |
| `public/js/samples.js` | Three example requests written by the team. |
| `public/config.js` | API address. No secrets. |
| `worker/src/index.js` | API handler (validation, rate limit, Gemini call, error mapping). |
| `worker/src/prompt.js` | System instruction, JSON schema, message wrapping. |
| `worker/wrangler.toml` | Cloudflare Worker config. |
| `api/analyze.js`, `api/health.js` | Vercel Function adapters around the same handler. |
| `vercel.json` | Output directory and security headers. |
| `tests/` | Unit tests (`node --test`) and browser tests (Playwright). |

## Configuration

| Variable | Where | Default |
|---|---|---|
| `GEMINI_API_KEY` | Vercel env var or Worker secret | required |
| `GEMINI_MODEL` | Vercel env var or `wrangler.toml` | `gemini-3.8-flash` |
| `GEMINI_FALLBACK_MODELS` | Vercel env var | `gemini-3.6-flash,gemini-3.5-flash-lite,gemini-3.1-flash-lite` (tried in order when a model is overloaded) |
| `ALLOWED_ORIGINS` | Vercel env var or `wrangler.toml` | empty (same-origin only). Never `*`. |
