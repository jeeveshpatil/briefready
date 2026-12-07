# Known limitations

- **Not yet tested against the live Gemini API from this repo.** All tests use a recorded-shape fixture instead of the real API. The model name (`gemini-3.8-flash`) and request fields follow Google's docs as read on 7 Dec 2026; if Google answers with an error, change `GEMINI_MODEL` or the `generationConfig` field names in `worker/src/prompt.js`.
- **The AI can still be wrong in the safe direction.** It may miss a point, call something Unclear that is clear, or write a clumsy question. The quote check only stops false Confirmed points; it does not find what the AI missed. The freelancer should read and edit the brief.
- **Quote matching is strict.** If the AI changes even one word or the letter case, a true fact is shown as Unclear. This is on purpose.
- **Rate limit is per server instance.** 10 requests per minute per IP, counted in memory, so it slows casual abuse but is not a hard global limit. A platform rate-limit rule would be needed for real traffic.
- **Free-tier quotas.** If the team's Gemini key runs out of free quota, users see "The AI service is busy".
- **6,000 character limit** per message. Long email threads need trimming.
- **Mixed-language messages** (Hinglish, Devanagari) are accepted and quotes keep the original script, but answers are in English. Not yet tested with real users.
- **No accounts, no history.** Closing the tab loses the brief. Copy it first.
- **Clipboard** needs a secure (https) page; there is a fallback for older browsers, and if both fail the user is told to copy by hand.
- **No user testing yet.** The planned sessions with 4 to 5 student and local freelancers have not happened at the time of writing.
