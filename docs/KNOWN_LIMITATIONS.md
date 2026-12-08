# Known limitations

- **Gemini can be overloaded.** On the first live test Google answered 503 "high demand". The API now tries a list of fallback models (`gemini-3.6-flash`, `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`) within 28 seconds in total, and the page retries once. If all are busy, the user sees "The AI service is busy" and can try again; they can also cancel while waiting. Answers usually take about 5 to 11 seconds.
- **The AI can still be wrong in the safe direction.** It may miss a point, call something Unclear that is clear, or write a clumsy question. The quote check only stops false Confirmed points; it does not find what the AI missed. The freelancer should read and edit the brief.
- **Quote matching is strict.** If the AI changes even one word or the letter case, a true fact is shown as Unclear. A quote must also be whole words with at least four letters or digits, and every number in a confirmed detail must appear in the quote, so a one-word confirmation such as "logo" shows as Unclear. This is on purpose: a wrong Confirmed costs more than one extra question.
- **The "quote is about the point" check is a simple word match.** It catches a quote used for an unrelated fact (an "Audience" backed by "10 slides"), but a Confirmed detail can still add words the client didn't say, e.g. "Needed by Friday" backed by "need it soon". So Confirmed cards label the detail "AI's wording" and show the client's exact words under it; the quote is the evidence, not the detail.
- **Rate limit is per server instance.** 10 requests per minute per IP, counted in memory, so it slows casual abuse but is not a hard global limit. A platform rate-limit rule would be needed for real traffic.
- **Free-tier quotas.** If the team's Gemini key runs out of free quota, users see "The AI service is busy".
- **6,000 character limit** per message. Long email threads need trimming.
- **Mixed-language messages** (Hinglish, Devanagari) are accepted and quotes keep the original script, and the reply to the client switches to Hinglish when the message looks Hinglish. The brief itself (labels and details) is in English. Not yet tested with real users.
- **No accounts, no history.** Closing the tab loses the brief. Copy it first.
- **Clipboard** needs a secure (https) page; there is a fallback for older browsers, and if both fail the user is told to copy by hand.
- **No user testing yet.** The planned sessions with 4 to 5 student and local freelancers have not happened at the time of writing.
