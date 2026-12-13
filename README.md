# BriefReady

**Paste what a client sent you, or a screenshot of the chat. See what they actually confirmed, what is vague and what they never said. Send the questions, paste their answers, and finish with a one-page scope of work you both agree on.**

BriefReady is for solo freelancers (designers, deck makers, web builders, editors) who get project requests as one-line WhatsApp or Instagram messages, quote on a guess, and then do unpaid rework when the client meant something else.

Team **ScopeLock**, built for CodeAstra India 2026.

- **Live:** https://briefready-rouge.vercel.app/
- **Try it in 60 seconds:** press **College fest poster**, **Check this request**, open **Client answered? Paste their reply**, press **Try a sample answer**, **Update the brief**, then **Make scope of work**. (The **Café website, in Hinglish** sample shows a second round: its sample answer leaves the deadline vague, so the scope stays locked until you ask again or press **Mark as answered** on Deadline and type the date.)

## The main journey

| Step | What you do | What BriefReady does |
|---|---|---|
| 1. Request | Paste the client's message, or press **Use a chat screenshot** (or paste / drop an image). | A screenshot is read by Gemini into text that you check and correct first. Your own messages in the chat are left out, so only the client's words count. |
| 2. Brief | Press **Check this request**. | Every point is marked **Confirmed** (their exact words, highlighted in their message), **Unclear** (vague words like "soon", "clean", "cheap") or **Missing** (never said, never guessed). Open points get a question and a priority: **Blocker**, **Scope risk** or **Nice to have**. |
| 3. Ask | Edit anything, then **Send to client** (WhatsApp, email, share sheet) or **Copy**. | The reply lists the questions, Blockers first, in a Friendly, Formal or Hinglish tone. It is a full editor with undo, redo, preview and Revert to original. |
| 4. Their answers | Paste the client's reply under **Client answered?** and press **Update the brief**. | Points their reply answers move to Confirmed, **only if their exact words are in the reply**. Vague answers stay open, new requirements are added, and the reply to the client becomes a short follow-up with only what is still open. **Undo this update** reverses it. Repeat for as many rounds as needed. |
| 5. Agree | When no Blockers are left, press **Make scope of work**. | A one-page scope: deliverables with the client's own words as references, delivery, revisions, price, what is still to agree, what is not included, and signature lines. **Download PDF**, **Copy for WhatsApp**, or send it. |

Your work is saved in your browser only (nothing on any server), so a refresh or a closed tab doesn't lose it. **Start fresh** deletes it. Saved work expires after 7 days.

## Why it can be trusted

Language models paraphrase and sometimes invent details, which is exactly what a brief must not do. So the AI never decides what is Confirmed on its own:

- A point is Confirmed only if its quote is found, as whole words, in the client's message (or, for answers, in the client's reply), and every number in the point is in those words. This check runs in your browser (`public/js/brief.js`).
- If the check fails, the point stays open with the AI's reading labelled as a guess, and a question to confirm it. A model mistake costs one extra question, never a false fact.
- Screenshots are turned into text that you approve before anything is checked, so quotes are verified against text you have seen.
- The client's text is sent to the model as marked data, never mixed with our instructions, and model output is shown as text only, never as HTML.

## Run it on your computer

Needs **Node 20 or newer**. No install step: the app has no dependencies.

```bash
git clone https://github.com/jeeveshpatil/briefready
cd briefready

# Without an AI key: demo mode with canned AI answers for the three samples,
# their sample replies and a sample screenshot.
npm run dev:mock            # open http://localhost:5173

# With the real AI (get a free key at https://aistudio.google.com/apikey):
GEMINI_API_KEY=your-key npm run dev        # macOS / Linux
# Windows PowerShell:  $env:GEMINI_API_KEY="your-key"; npm run dev
```

`npm run dev` serves `public/` and runs the same API handler as production (`worker/src/index.js`) at `/api/analyze`, `/api/merge` and `/api/extract`. Use `PORT=8080` to change the port.

## Tests

```bash
npm test             # unit tests: quote checks, merge rules, scope, saving, API validation, injection
npm run test:e2e     # browser tests of every journey on desktop and phone (needs Playwright + Chromium)
npm run test:all     # both
```

The browser tests need Playwright: `npm i -D playwright && npx playwright install chromium` if it isn't installed globally. They replace Gemini with the fixtures in `tests/fixtures/samples.js`, so they run offline and without a key. Results and what was tested by hand are in [docs/TEST_REPORT.md](docs/TEST_REPORT.md).

## Deploy

**Vercel (site and API together):** import this repository in Vercel, add the environment variable `GEMINI_API_KEY`, deploy. No build step; `vercel.json` sets the output folder and security headers. Optional: `GEMINI_MODEL` and `GEMINI_FALLBACK_MODELS`.

**Cloudflare Worker (API only):** `cd worker && npx wrangler secret put GEMINI_API_KEY && npx wrangler deploy`, put the Worker URL in `public/config.js`, and set `ALLOWED_ORIGINS` in `worker/wrangler.toml` to your site's address.

## How it is built

```
Browser (public/, plain HTML/CSS/JS)                          Server (one handler, no database)
  paste or screenshot ─────────── POST /api/extract ────────▶  image → Gemini → messages
  check request ───────────────── POST /api/analyze ────────▶  text  → Gemini → points (JSON schema)
  client's reply ──────────────── POST /api/merge ──────────▶  reply + open points → Gemini → updates
     ▲ every Confirmed is re-checked here against the client's own words
     ▲ brief, reply editor, scope of work, saving in localStorage
```

Details: [docs/TECHNICAL_ARCHITECTURE.md](docs/TECHNICAL_ARCHITECTURE.md).

## Docs

- [Features](docs/FEATURES.md): everything the product does
- [Round 3 improvements](docs/ROUND3_IMPROVEMENTS.md): the three we committed to, and what else changed
- [Technical architecture](docs/TECHNICAL_ARCHITECTURE.md)
- [Test report](docs/TEST_REPORT.md)
- [Roadmap](docs/ROADMAP.md)
- [Known limitations](docs/KNOWN_LIMITATIONS.md)
- [Security](docs/SECURITY.md)
- [Contributions and AI use](docs/CONTRIBUTIONS.md)

## AI use disclosure

- The product calls **Google Gemini** to read messages, screenshots and replies.
- **Claude** (Anthropic, via Claude Code) wrote a large part of this repository's code, tests and docs, directed and reviewed by the team. See [docs/CONTRIBUTIONS.md](docs/CONTRIBUTIONS.md).

## License

MIT. The interface typeface is Schibsted Grotesk, served from `public/fonts/` under the SIL Open Font License 1.1 (see `public/fonts/OFL.txt`).
