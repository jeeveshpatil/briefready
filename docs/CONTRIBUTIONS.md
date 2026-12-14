# Contributions and AI use

## Planned roles (from Round 1)
- **Nakul Ghyar**: integration and deployment, team leader.
- **Aarya Sabale**: interface (UI/UX).
- **Yashita Agrawal**: Gemini instructions, JSON schema and API logic.
- **Jeevesh Patil**: QA, edge-case testing, documentation.

## How this repository was produced
- The first full version of the code, tests and docs (commits on 7 Dec 2026) was written with **Claude** (Anthropic's Claude Code), working from the team's Round 1 plan and answers, in a session run by Jeevesh. The 8 Dec updates (reply editor, themes, tones, Mark as answered, stricter quote check) were made the same way, with fixes driven by AI-judged review rounds against the hackathon criteria. The 9 Dec visual redesign (light paper-and-highlighter look, new typeface, flatter controls; no change to features or flow) was also made with Claude at the team's request.
- Round 3 (the Round 3 window (11 Dec, 11:59 PM IST to 14 Dec, 11:59 PM IST) 2026): the three committed improvements (client reply merge, screenshot input, scope of work), saving in the browser, the Back button, local demo mode, the new tests and the rewritten docs were also written with Claude in a session run by Jeevesh, working from the team's Round 2 commitments, and checked with automated tests and on the live site.
- 14 Dec: voice typing, the language menu and the phone fixes were Yashita Agrawal's idea, built by Nakul Ghyar with Claude, with their tests.

| Member | What they did | Commits / evidence |
|---|---|---|
| Nakul Ghyar | Team leader. Set the team's roles and plan from Round 1 and submitted the Round 1 and Round 2 forms for the team. Reviewed each Round 3 change on the live site before it went in: merged the faster-answers and scope fixes (#7), voice typing, the language menu and phone fixes (#9), and the live re-check docs (#8). Asked for the 9 Dec redesign; built Yashita's voice-typing idea with Claude (voice typing, the 12-language menu and phone fixes, #9); tested voice typing on a phone and reported that Auto-detect listened in English, which led to the device-language fix. Reviewed and updated the Round 2 and Round 3 reports. | [#7](https://github.com/jeeveshpatil/briefready/pull/7), [#8](https://github.com/jeeveshpatil/briefready/pull/8), [#9](https://github.com/jeeveshpatil/briefready/pull/9) |
| Aarya Sabale | Role: interface (UI/UX), from the team's Round 1 plan. Suggested many ideas for the product and its interface and brainstormed features with the team; Nakul and Jeevesh built them into the code. In the team pitch, presents the live demo (the poster sample on a phone, through to Send to client) and answers questions on Hinglish support and on points the AI misses. No commits in this repository. (Row written by Jeevesh Patil on Aarya's behalf, from the team's plan and pitch script; ideas added by Nakul Ghyar.) | Team pitch script |
| Yashita Agrawal | Role: Gemini instructions, JSON schema and API logic, from the team's Round 1 plan. Suggested many feature ideas and brainstormed with the team; voice input was her idea, which Nakul built (#9). In the team pitch, explains why BriefReady can't invent facts (the browser quote check and the Gemini fallback models) and answers questions on Gemini outages and on why a chatbot isn't enough. No commits in this repository. (Row written by Jeevesh Patil on Yashita's behalf, from the team's plan and pitch script; ideas and voice input added by Nakul Ghyar.) | Team pitch script · [#9](https://github.com/jeeveshpatil/briefready/pull/9) (her idea) |
| Jeevesh Patil | Set up the GitHub repo and the Vercel deployment. Ran and directed the Claude Code sessions that built the product from the team's Round 1 and Round 2 plans: the first version (7 Dec), the reply editor and quote-check fixes (8 Dec), the redesign (9 Dec), and the three Round 3 improvements: client reply merge, screenshot input and scope of work (12 Dec). Ran the review rounds against the judging criteria and decided which fixes to make. Checked the live site against the real Gemini API: on 13 Dec requests took 37–43 s; after the backup-model fix went live on 14 Dec, 10–26 s. Owned the test report, the known limitations and the Round 3 submission pack. | Repo created and most commits by jeeveshpatil: https://github.com/jeeveshpatil/briefready/commits/main · PRs #1, #3, #5, #6, #7, #8 · first commit e6072b2 |

## AI tools used
| Tool | Used for |
|---|---|
| Google Gemini API | Runs inside the product: analyses each message, reads chat screenshots, and reads the client's replies. |
| Claude (Claude Code) | Wrote much of the code, tests and documentation in this repo. |
| Claude and Gemini (chat) | Helped organise the Round 1 plan document. |
