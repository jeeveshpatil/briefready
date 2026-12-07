# Compliance checklist

Statuses: NOT STARTED, IN PROGRESS, VERIFIED, BLOCKED, REQUIRES CONFIRMATION. Updated 7 Dec 2026.

| # | Official requirement | Source | Implementation | How verified | Status | Evidence |
|---|---|---|---|---|---|---|
| 1 | Working product, core flow end to end | Announcement, form | Paste → review → edit → copy | Browser tests with fixture AI | IN PROGRESS | `tests/e2e/flow.test.js` passes; live AI check pending deploy |
| 2 | Usable without help | Announcement | Sample buttons, plain-language errors, hints | Browser tests | IN PROGRESS | Needs a live run by someone outside the team |
| 3 | Live link loads for anyone, not signed in | Form Q5 | Vercel deployment, no login | Private-window check | BLOCKED | Waiting for the team to deploy with their Gemini key |
| 4 | Public repository | Form Q6 | github.com/jeeveshpatil/briefready | Created as public | VERIFIED | Repo page loads without sign-in |
| 5 | Updated PDF on Drive, anyone with link | Form Q7 | Team to update the Round 1 PDF | Private-window check | NOT STARTED | — |
| 6 | Features listed are finished | Form Q8 | Only tested features listed in the submission pack | Tests | IN PROGRESS | Re-check after live test |
| 7 | Explain changes from proposal | Form Q10 | Vercel Function instead of Cloudflare Worker (Worker kept) | Written in pack | VERIFIED | `SUBMISSION_PACK.md` |
| 8 | List what doesn't work | Form Q11 | `docs/KNOWN_LIMITATIONS.md` | Written | VERIFIED | File in repo |
| 9 | Three substantial Round 3 improvements | Form Q12-14 | Reply merge, screenshot input, scope agreement | Written | VERIFIED | `SUBMISSION_PACK.md` |
| 10 | Built inside the event window | Rules | All commits on 7 Dec 2026 | Git history | VERIFIED | `git log` |
| 11 | Disclose significant AI tools | Event FAQ, rule 8 | README "AI use disclosure", `docs/CONTRIBUTIONS.md`, technology answer | Written | VERIFIED | README |
| 12 | Libraries and APIs allowed | Rules | Gemini API, Vercel, Cloudflare; no third-party code copied | Review | VERIFIED | No dependencies in `package.json` |
| 13 | Team's own work, not plagiarised | Declaration | Original code; AI assistance disclosed | Review | REQUIRES CONFIRMATION | The team should read and understand the code before ticking the declaration |
| 14 | Only the leader submits, once, on Lufolio and the form | Form, announcement | Nakul submits | — | REQUIRES CONFIRMATION | Also confirm whether members file individually |
| 15 | Deadline | Announcements | Submit before 8 Dec 10:00 IST to be safe | — | REQUIRES CONFIRMATION | 8 Dec vs 9 Dec conflict |
| 16 | No secrets exposed | Good practice | Key only in server env; never in page, URL or logs | Tests | VERIFIED | `tests/worker.test.js`, `tests/vercel.test.js` |
