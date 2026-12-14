# Round 3 improvements

At Round 2 we named three improvements for Round 3. All three are built and tested in the browser with fixtures (see the test report). All three routes were also checked against the real Gemini API on the live site on 13 Dec, at ~21:30 IST, on the build merged as #6. The fixes made after that check (PR #7: faster model fallback, scope and merge refinements) went live on 14 Dec; the re-check that day brought requests from 37–43 s down to 10–26 s. This page shows each one against what we promised, then the other work done in Round 3.

## The three improvements we committed to

### 1. Client reply merge
**Promised:** "Paste the client's answers to our questions, and BriefReady updates the same brief. Missing and Unclear points become Confirmed only when the client's new words quote them, and anything still open is listed for a second, shorter round of questions."

**Delivered:**
- **Client answered? Paste their reply** under the brief; **Update the brief** sends the reply and only the open points to a new API route, `/api/merge`.
- A point becomes Confirmed only when the AI's quote is found, as whole words, **in the reply**, and every number in it matches. The words are highlighted in a "Client's reply" bubble and linked to the point. A quote from the first message, or invented words, can't confirm anything.
- Still-open points are listed in a second, shorter reply ("Thanks for the answers! Just 2 more things..."), in the same tone, including Hinglish. Vague answers stay open with a sharper question and keep their priority. New requirements in the reply are added as points.
- A summary says what was answered, what is still vague, and what the AI claimed but couldn't quote. **Undo this update** reverses it. Any number of rounds.
- **Try a sample answer** for each sample, so a judge can try the loop in one click.

**Evidence:** `public/js/brief.js` (`applyMerge`), `worker/src/prompt.js` (`MERGE_INSTRUCTION`, `MERGE_SCHEMA`), `worker/src/index.js` (`handleMerge`); 13 unit tests and 4 browser tests (see [TEST_REPORT.md](TEST_REPORT.md)).

### 2. Screenshot input
**Promised:** "Upload a WhatsApp or Instagram chat screenshot instead of copying text. We extract the text with Gemini's image input, show it for the user to correct, and then run the same quote check, so quotes are verified against text the user approved."

**Delivered:**
- **Use a chat screenshot**, or paste an image into the message box, or drop it on the box (desktop).
- The image is checked (type, size) and shrunk in the browser, then sent to `/api/extract`, which uses Gemini's image input with a strict transcription prompt and schema (who sent each bubble, and the exact text).
- The client's messages are put in the box, marked "Read from your screenshot. Check the words match before you press Check". The freelancer's own messages are left out by default (with **Include my messages too**). Nothing is analysed until the person presses Check, so the quote check runs on text they approved.
- Clear messages for wrong file types, images that can't be opened, and images with no chat in them.

**Evidence:** `public/js/shot.js`, `worker/src/prompt.js` (`EXTRACT_INSTRUCTION`), `worker/src/index.js` (`handleExtract`); 7 unit tests and 2 browser tests.

### 3. Scope agreement export
**Promised:** "Once the brief has no Blockers left, generate a one-page scope of work (deliverables, quantities, format, deadline, revisions included, what is not included, and the client's confirmed words as references), downloadable as PDF or copyable for WhatsApp."

**Delivered:**
- **Make scope of work** unlocks only when no Blockers are left (it says how many are left until then and jumps to the first).
- A one-page scope built from the brief: the project; the confirmed deliverables with the client's own words and whether they came from the request or the reply; what the client will provide; delivery, revisions and price (pre-filled from confirmed points, with the client's words); what is still to agree; what is not included (editable defaults); signature lines.
- **Download PDF** (A4, one page for a typical brief, checked by a browser test that prints it, through the browser's Save as PDF, named after the client), **Copy for WhatsApp** (WhatsApp formatting), **Send on WhatsApp**, **Email**.

**Evidence:** `public/js/scope.js`, `public/js/scopeview.js`, print styles in `public/styles.css`; 5 unit tests and 3 browser tests (including the print layout).

## Other work in Round 3

**Reliability**
- The whole session is saved in the browser: refresh, closing the tab or the phone killing the browser no longer loses the brief. Saved data is re-checked on load. **Start fresh** deletes it.
- Browser Back and Forward move between message, brief and scope.
- Every network action runs once at a time (double clicks and repeated Ctrl+Enter send one request).

**Interface**
- The intake page shows the three steps of the whole journey.
- Next steps are visible where they are needed: the reply box under the brief, and the scope button inside the readiness card with the reason it is locked.

**Documentation and running locally**
- `npm run dev:mock` runs the whole product locally without an AI key; `npm run dev` with a key uses real Gemini. README rewritten around the main journey.
- New: [FEATURES.md](FEATURES.md), [ROADMAP.md](ROADMAP.md), this page; architecture, test report, limitations and security updated.

## Not done
- **Sessions with real freelancers** (item 4 of our Round 2 plan, not one of the three code improvements) have still not happened. We say so in the PDF and in [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md), and it is first on the roadmap.
