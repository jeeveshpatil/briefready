# Round 2 features and Round 3 plan

The same text the team submits on the form, kept here so it can be checked against the code.

## Features completed in Round 2

- Paste a client's message (up to 6,000 characters) and get a draft brief in one click; three sample requests to try it, including one in Hinglish
- Points labelled Confirmed, Unclear or Missing, grouped, counted and shown on a readiness meter that says how many blocker questions to ask before quoting
- The client's message shown as a chat bubble with highlighter marks (green confirmed, yellow vague) and pins for decisions they never mentioned; click or tap a mark or pin to jump to its point
- Browser-side quote check: a point stays Confirmed only if the client's exact whole words are in the message, every number in the point is in those words, and the words are about that point (a simple word match, so the AI's detail on Confirmed cards is labelled "AI's wording" with the client's words as evidence); otherwise it becomes Unclear, labelled with the reason (e.g. "Not in the message. AI guessed: ..."), with a neutral question to confirm it. The AI's one-line summary is labelled "not checked"
- Missing points shown as "To be confirmed", never guessed
- Priority on every open point (Blocker, Scope risk, Nice to have), changeable
- Every point editable: name, detail, question and priority; add points the AI missed and remove wrong ones
- Mark as answered: when the client replies in chat, move a point to Confirmed and type their answer; Reopen puts it back
- Copy the brief as plain text, with guessed and freelancer-confirmed points labelled
- Reply studio: a ready message to the client asking the open questions, Blockers first, in Friendly, Formal or Hinglish tone (Hinglish chosen automatically for Hinglish messages, and the AI writes its questions in the client's language)
- Edit the reply directly, with undo and redo, an Edited or Original label, word and character counts, Preview, and Revert to original (the first version is always kept)
- Send to client: open WhatsApp or email with the edited reply already filled in, or use the phone's share sheet; Copy reply
- Going back to the message keeps the brief; checking a new message asks before replacing edited work; closing the tab with an edited reply asks first
- Dark and light themes (following the device setting); phone layout with a bottom toolbar (show reply, undo, redo, preview, copy, send)
- Keyboard use: Ctrl+Enter to check, Ctrl+Z / Ctrl+Shift+Z / Ctrl+E in the reply, arrow keys on the filter tabs, visible focus everywhere
- Cancel button and a time limit while waiting; automatic retry and fallback models when Google's AI is busy
- Plain-language errors for empty, too-long, rate-limited and failed requests, keeping the pasted text
- Gemini API key kept on the server only; input size limit, per-IP rate limit, other websites blocked from using our API; nothing stored and message text never logged

## What changed from the Round 1 proposal

1. The API runs as a Vercel Function instead of a Cloudflare Worker. The handler code is the same and still deploys to Cloudflare (worker/), but hosting the site and API on one Vercel project meant one deployment, one place for the key, and no cross-site setup for judges' requests.
2. Added a confirmation step for failed quotes: when the AI calls something confirmed but its quote isn't in the message, we now show it as Unclear with a note and a ready question, and raise its priority to at least Scope risk, instead of just hiding it.
3. Added sample requests and an "Add a point" button, so judges and new users can try the tool without their own message and can add things the AI missed.
4. The plan ended at "copy the questions". We added a reply studio (edit, undo, revert, tones including Hinglish, send to WhatsApp or email) and Mark as answered, because the questions go straight into a chat like WhatsApp and the answers come back there, so the last step had to be sending, not copying.
The planned sessions with 4 to 5 freelancers have not happened yet; they move to Round 3.

## What does not work yet

- Briefs are not saved; closing the tab loses them (by design, nothing is stored), so users must copy first.
- The AI can still miss a point or mark something Unclear that is actually clear. The quote check only prevents false Confirmed points.
- Quote matching is strict: if the AI changes a word or letter case, a true fact shows as Unclear.
- The rate limit is counted per server instance, so it is not a hard global limit.
- If Gemini is overloaded on all four models, or our free quota runs out, users see "The AI service is busy". Answers take about 5 to 11 seconds.
- Mixed-language messages work and the reply can be Hinglish, but the brief itself is in English.
- Answers are entered by hand with Mark as answered; pasting the client's reply to update the brief automatically is Improvement 1.
- We have not yet tested with real freelancers.

More detail: [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md).

## Planned for Round 3

1. Client reply merge: paste the client's answers to our questions, and BriefReady updates the same brief. Missing and Unclear points become Confirmed only when the client's new words quote them, and anything still open is listed for a second, shorter round of questions. This turns one-shot analysis into a full scoping loop until the brief is complete.

2. Screenshot input: upload a WhatsApp or Instagram chat screenshot instead of copying text. We extract the text with Gemini's image input, show it for the user to correct, and then run the same quote check, so quotes are verified against text the user approved. Most requests arrive in chats where copying multiple messages is awkward on a phone.

3. Scope agreement export: once the brief has no Blockers left, generate a one-page scope of work (deliverables, quantities, format, deadline, revisions included, what is not included, and the client's confirmed words as references), downloadable as PDF or copyable for WhatsApp. This gives solo freelancers the written agreement they usually lack, which is what prevents unpaid rework.

4. Sessions with 4 to 5 freelancers using their own client messages, recording where the brief was wrong or a question was missing. These have not happened yet.
