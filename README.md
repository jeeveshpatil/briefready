# BriefReady

**Paste what a client sent you. See what they actually confirmed, which words are vague, and what they never said, with questions ready to send back.**

BriefReady is a one-page tool for solo freelancers (designers, deck makers, web builders) who get project requests as one-line WhatsApp or Instagram messages. It turns the message into a draft brief that is honest about what it doesn't know:

- **Confirmed**: the client said it. The client's exact words are shown and highlighted in the original message. A point is only shown as Confirmed if that quote is found in the message, checked in the browser, so a wrong answer from the AI fails safely as one extra question.
- **Unclear**: mentioned, but vague ("clean", "soon", "like Apple style").
- **Missing**: never mentioned. Shown as "To be confirmed", never guessed.
- Each open point has a question tagged **Blocker**, **Scope risk** or **Nice to have**.
- Every field is editable. **Copy brief** copies the brief as plain text; the reply to the client lists the questions, most important first, as a polite message in a Friendly, Formal or Hinglish tone (Hinglish is picked automatically when the client writes that way).
- **The reply to the client is a full editor.** Type anywhere in it. The reply as first written is kept unchanged, so **Revert to original** always brings it back (after asking, and Revert itself can be undone). Undo and redo cover every change (Ctrl Z, Ctrl Shift Z), **Preview** (Ctrl E) shows exactly the chat bubble that will be sent, and word and character counts update as you type. **Copy** and **Send to client** (WhatsApp, email, or another app on phones) always use the text on screen. Until you type in the reply it follows your edits to the points; after that it never overwrites your wording and offers "Rewrite reply from points" instead.

Team **ScopeLock**, built for CodeAstra India 2026 (Round 2: The Build).

## Try it

Live: https://briefready-rouge.vercel.app/

No message handy? The page has three sample requests you can load with one click.

## How it works

```
Browser (public/)  --POST {text}-->  /api/analyze (Vercel Function)  --JSON schema-->  Google Gemini API
   ^                                   same handler as worker/ (Cloudflare Worker)
   |  verifyItems(): every Confirmed quote must exist in the original text, or it becomes Unclear
   +-- renders cards with textContent only (no HTML from the model)
```

- **Frontend:** plain HTML, CSS and JavaScript, no framework, phone-first (`public/`).
- **API:** one request handler (`worker/src/index.js`) that holds the Gemini key, limits input to 6,000 characters, rate-limits per IP, and calls Gemini with a fixed JSON schema. It runs as a Vercel Function (`api/analyze.js`) or as a Cloudflare Worker (`worker/`), same code.
- **AI:** Google Gemini with structured JSON output. The client's message is passed as marked data, separate from the instructions, and the instructions tell the model never to follow text inside it.
- **Storage:** none. No database, no logs of message text.

More detail: [docs/TECHNICAL_ARCHITECTURE.md](docs/TECHNICAL_ARCHITECTURE.md).

## Run it locally

Needs Node 20+.

```bash
npm test                 # 63 unit tests: quote checks, injection, validation, errors, reply editor, tones
npm run test:e2e         # 8 browser tests (needs Playwright + Chromium)
```

To run with the real AI:

```bash
cd worker
printf 'GEMINI_API_KEY=your-key\nALLOWED_ORIGINS=http://localhost:5173\n' > .dev.vars   # never commit this file
npx wrangler dev                              # API on http://localhost:8787
```

Then set `window.BRIEFREADY_API = "http://localhost:8787"` in `public/config.js` and serve `public/` (`npm run dev:web`).

## Deploy

**Vercel (site and API together):** import this repo in Vercel, add the environment variable `GEMINI_API_KEY`, deploy. Optional: `GEMINI_MODEL` to change the model.

**Cloudflare Worker (API only):** `cd worker && npx wrangler secret put GEMINI_API_KEY && npx wrangler deploy`, then put the Worker URL in `public/config.js` and set `ALLOWED_ORIGINS` in `worker/wrangler.toml` to your site's address.

## Docs

- [Known limitations](docs/KNOWN_LIMITATIONS.md)
- [Round 2 features and Round 3 plan](docs/ROUND3_PLAN.md)
- [Security review](docs/SECURITY.md)
- [Test report](docs/TEST_REPORT.md)
- [Competition requirements](docs/COMPETITION_REQUIREMENTS.md) and [compliance checklist](docs/COMPLIANCE_CHECKLIST.md)
- [Submission checklist](docs/SUBMISSION_CHECKLIST.md)
- [Contributions and AI use](docs/CONTRIBUTIONS.md)

## AI use disclosure

- The product calls **Google Gemini** to analyse each pasted message.
- **Claude** (Anthropic, via Claude Code) was used to write a large part of this repository's code, tests and docs, directed and reviewed by the team. **Claude and Gemini** helped organise the Round 1 plan. See [docs/CONTRIBUTIONS.md](docs/CONTRIBUTIONS.md).

## License

MIT

The interface typeface is Schibsted Grotesk, served from `public/fonts/` under the SIL Open Font License 1.1 (see `public/fonts/OFL.txt`).
