# Features

Everything here is in the live product and covered by automated tests (see [TEST_REPORT.md](TEST_REPORT.md)). New in Round 3 is marked **(R3)**.

## 1. Getting the request in
- Paste a client's message (10 to 6,000 characters), with a live character counter that says how much to cut.
- **(R3) Screenshot input:** press **Use a chat screenshot**, paste an image into the box, or drop it on the box. PNG, JPEG, WebP and HEIC (where the browser can open it), up to 12 MB. The image is shrunk in the browser before upload.
- **(R3)** Gemini transcribes the chat bubbles. The client's messages go into the box; your own messages are left out (and counted), with **Include my messages too** to bring them back. The text is highlighted as "read from your screenshot, check it", and nothing is analysed until you press Check, so every quote is checked against text you approved.
- Three sample requests (a 10-slide deck, a college fest poster, a café website in Hinglish).
- Ctrl+Enter to check.

## 2. The brief
- Every point is **Confirmed**, **Unclear** or **Missing**, grouped, counted and shown on a readiness meter that says how many Blocker questions to ask before quoting.
- The client's message is shown as a chat bubble with highlighter marks (green confirmed, yellow vague) and pins for decisions never mentioned. Click or tap a mark or pin to jump to its point.
- **Quote check in the browser:** a point stays Confirmed only if the client's exact whole words are in the message, every number in the point is in those words, and the words are about the point. Otherwise it becomes Unclear, labelled "Not in the message. AI guessed: ...", with a neutral question.
- Missing points show "To be confirmed", never a guess.
- Priority on every open point (Blocker, Scope risk, Nice to have), changeable.
- Every point editable: name, detail, question, priority. Add points the AI missed; remove wrong ones.
- Mark as answered (when the client answers in a call or chat you don't paste) and Reopen.
- Tabs: All, To ask, Confirmed (arrow keys work).
- Copy brief as plain text, with where each fact came from: client said, client replied, confirmed by you, or unverified.

## 3. The reply to the client
- A ready message with the open questions, Blockers first, in Friendly, Formal or Hinglish tone (Hinglish chosen automatically for Hinglish messages; the AI writes questions in the client's language).
- A full editor: undo and redo, Edited/Original label, word and character counts, Preview, and Revert to original (the first version is always kept).
- Send to client: WhatsApp or email with the reply filled in, or the phone's share sheet; Copy reply.
- **(R3)** After the client's answers are merged, the reply becomes a short follow-up ("Thanks for the answers! Just 2 more things...") with only what is still open, or a closing note when nothing is.

## 4. (R3) The client's answers: reply merge
- **Client answered? Paste their reply** under the brief. **Update the brief** sends the reply and the open points (not the confirmed ones) to Gemini.
- A point moves to Confirmed only when the client's exact words are found in the **reply** and every number matches. Those words are highlighted in a second client bubble ("Client's reply") and the point shows "They replied ...".
- Vague answers ("2 weeks mein ho jaye toh best") keep the point open as Unclear with a sharper question and keep its priority, so a vague deadline still blocks the scope.
- If the AI claims an answer whose words aren't in the reply, the point stays open with "The AI read the reply as “...”, but those words aren't in the reply. Ask again to be sure." A Missing point the reply talked about moves to Unclear, so it is no longer pinned as "Not mentioned at all", and its question to the client is a neutral "Could you confirm the exact colours?" (the AI's reading is shown only to you).
- New requirements in the reply ("I'll send the logo today") are added as new points, Confirmed only with a real quote.
- A summary says what changed and how many questions are left; **Undo this update** restores the brief and puts their reply back in the box, and still works after a refresh (the last 3 updates). The same reply can't be added twice.
- Works for any number of rounds. **Try a sample answer** is offered for each sample request.

## 5. (R3) Scope of work
- **Make scope of work** unlocks when no Blockers are left and something is confirmed; until then it says how many Blockers are left and jumps to the first one.
- A one-page A4 scope: project summary and project details (the business, event, audience); what will be delivered, each with the client's own words and where they said it (request or reply); what the client will provide (their logo, text, photos), kept apart from the deliverables; delivery, revisions and price, each with the client's words when they said it; what is still to agree (open non-blocker points, labelled as assumptions); what is not included (editable defaults); signature lines.
- Delivery and revisions are pre-filled from confirmed points when there are any; for a point you marked as answered, only your answer is used. The client's budget is shown as a hint beside Price, never typed in as your price. When the reply updates a point (for example "3 pages" after "menu, photos and contact page"), only the newest answer is listed.
- An editable project title. Project title, delivery and revisions follow the brief (after a merge, an undo or Mark as answered) until you type in them.
- Before **Download PDF**, **Copy** or **Send**, the page says what is still blank (your name, the client's name, price, delivery) and lets you fill it in or go ahead; blanks print as lines to fill in by hand.
- **Download PDF** (the browser's Save as PDF, so Hindi script and ₹ print correctly; the file is named after the client), **Copy for WhatsApp** (WhatsApp *bold* formatting), **Send on WhatsApp**, **Email** (with a subject line).

## 6. (R3) Holds up without you
- Work is saved in this browser only: a refresh, a closed tab or a phone killing the browser doesn't lose the message, the brief, the client's replies, your reply edits or the scope form. Saved work expires after 7 days; **Start fresh** deletes it at once.
- Saved data is re-checked on the way in: a Confirmed point must still quote the saved text, unknown fields are dropped, broken data is ignored.
- The browser Back button moves between message, brief and scope.
- Every network action runs once at a time: double clicks, Enter and Ctrl+Enter together send one request.
- Plain-language errors for empty, too short, too long, wrong file type, unreadable image, no messages in the image, rate-limited, busy AI, timeout, offline. Your text always stays.
- Cancel button and a 70-second limit while waiting; automatic retry and fallback models when Google's AI is busy.

## 7. Everywhere
- Light and dark themes (follows the phone's or computer's setting until you choose); phone layout with a bottom toolbar (show reply, undo, redo, preview, copy, send).
- Keyboard use throughout, visible focus, screen-reader labels and live regions.
- Gemini API key on the server only; input size limits; per-IP and per-instance rate limits; other websites blocked from using the API; nothing stored on the server, message text and images never logged.

## Voice typing and languages (added 14 Dec)
- **Speak** next to the message box: dictate the client's request; live words appear while speaking and are added after anything already typed. Clear states (Listening, Stop) and plain messages when the microphone is blocked or nothing was heard. Hidden with a note in browsers without speech recognition.
- **Language** menu with Auto-detect and 12 languages (English, Hindi, Marathi, Spanish, French, German, Portuguese, Arabic, Japanese, Korean, Mandarin Chinese, Tamil). It sets the voice-typing language and is passed to Gemini as a hint, outside the client's message; quotes always stay in the client's own script. Remembered in this browser.
- Phones: form fields are at least 16 px so iPhone Safari doesn't zoom, controls are at least 44 px tall on touch screens, and the page uses the dynamic viewport height and the safe area for the home bar.
