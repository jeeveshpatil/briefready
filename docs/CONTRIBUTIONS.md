# Contributions and AI use

## Planned roles (from Round 1)
- **Nakul Ghyar**: integration and deployment, team leader.
- **Aarya Sabale**: interface (UI/UX).
- **Yashita Agrawal**: Gemini instructions, JSON schema and API logic.
- **Jeevesh Patil**: QA, edge-case testing, documentation.

## How this repository was produced
- The first full version of the code, tests and docs (commits on 7 Dec 2026) was written with **Claude** (Anthropic's Claude Code), working from the team's Round 1 plan and answers, in a session run by Jeevesh. The 8 Dec updates (reply editor, themes, tones, Mark as answered, stricter quote check) were made the same way, with fixes driven by AI-judged review rounds against the hackathon criteria. The 9 Dec visual redesign (light paper-and-highlighter look, new typeface, flatter controls; no change to features or flow) was also made with Claude at the team's request.
- Round 3 (the Round 3 window (11 Dec, 11:59 PM IST to 14 Dec, 11:59 PM IST) 2026): the three committed improvements (client reply merge, screenshot input, scope of work), saving in the browser, the Back button, local demo mode, the new tests and the rewritten docs were also written with Claude in a session run by Jeevesh, working from the team's Round 2 commitments, and checked with automated tests and on the live site.
- 14 Dec: voice typing, the language menu and the phone fixes were written with Claude at the team's request (Milind Ghyar), with their tests.
- **Team members: add what each of you reviewed, changed or built below, with commit links, before submitting.** Judges may ask for proof of development, and the declaration on the form says the product is the team's own work.

| Member | What they did | Commits / evidence |
|---|---|---|
| Nakul Ghyar | _to fill in_ | |
| Aarya Sabale | _to fill in_ | |
| Yashita Agrawal | _to fill in_ | |
| Jeevesh Patil | Set up the GitHub repo and the Vercel deployment. Ran and directed the Claude Code sessions that built the product from the team's Round 1 and Round 2 plans: the first version (7 Dec), the reply editor and quote-check fixes (8 Dec), the redesign (9 Dec), and the three Round 3 improvements: client reply merge, screenshot input and scope of work (12 Dec). Ran the review rounds against the judging criteria and decided which fixes to make. Checked the live site against the real Gemini API: on 13 Dec requests took 37–43 s; after the backup-model fix went live on 14 Dec, 10–26 s. Owned the test report, the known limitations and the Round 3 submission pack. | Repo created and most commits by jeeveshpatil: https://github.com/jeeveshpatil/briefready/commits/main · PRs #1, #3, #5, #6, #7, #8 · first commit e6072b2 |

## AI tools used
| Tool | Used for |
|---|---|
| Google Gemini API | Runs inside the product: analyses each message, reads chat screenshots, and reads the client's replies. |
| Claude (Claude Code) | Wrote much of the code, tests and documentation in this repo. |
| Claude and Gemini (chat) | Helped organise the Round 1 plan document. |
