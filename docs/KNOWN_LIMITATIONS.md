# Known limitations

Updated for Round 3 (December 2026).

- **No testing with real freelancers yet.** The sessions planned since Round 1 have not happened. All results here come from our own sample messages and automated tests. This is the first item on the [roadmap](ROADMAP.md).
- **The AI can still be wrong in the safe direction.** It may miss a point, call something Unclear that is clear, or misread a reply. The quote check stops false Confirmed points (in the first message and in replies); it does not find what the AI missed. The freelancer should read and edit the brief.
- **Quote matching is strict.** If the AI changes a word or the letter case, a true fact shows as Unclear (or a true answer stays open). A quote must be whole words with at least four letters or digits, and every number in a confirmed detail must appear in the quote. This is on purpose: a wrong Confirmed costs more than one extra question.
- **Screenshots are only as good as the transcription.** Gemini can misread small or blurry text, mix up who sent a bubble in unusual chat apps, or miss messages cut off at the edge. That is why the text is shown for correction before anything is checked, and the person's own messages are left out by default. Very long chats should be split into several screenshots or pasted as text. Most browsers can't open HEIC photos; iPhone screenshots are PNG and work.
- **Download PDF uses the browser's print window** ("Save as PDF"). It works in Chrome, Edge, Firefox and Safari on desktop and on Android and iOS, but the steps differ slightly by browser; the tip under the button says what to choose. The scope is a plain agreement template, not legal advice.
- **Saving is per browser.** Work is kept in this browser's local storage for 7 days. It doesn't sync between devices, and clearing site data or private browsing windows lose it. Two tabs editing different briefs at the same time keep whichever saved last.
- **Rate limit is per server instance.** 10 requests per minute per IP and 120 per instance, counted in memory, so it slows casual abuse but is not a hard global limit.
- **Gemini can be overloaded or out of quota.** The API tries fallback models within 55 seconds and the page retries once; if all are busy users see "The AI service is busy" and keep their text. On 13 Dec the live site took about 38 to 43 seconds per request because the main model was answering slowly; requests are now hedged to a fallback model after 10 seconds, so the expected wait is about 10 to 20 seconds. Screenshots take a little longer.
- **Limits:** 6,000 characters per message, 3,000 per client reply, 12 MB per screenshot.
- **Mixed-language messages** (Hinglish, Devanagari) work, quotes keep the original script, and the questions and reply can be in Hinglish. The brief's own labels and details are in English.
- **Clipboard** needs a secure (https) page; there is a fallback for older browsers, and if both fail the user is told to copy by hand.
