# Round 3 compliance checklist

Round 3 window: 11 Dec 2026 11:59 PM IST to 14 Dec 2026 11:59 PM IST. Statuses: DONE, IN PROGRESS, TEAM TO DO.

| # | Round 3 requirement | Where it is met | Status |
|---|---|---|---|
| 1 | Deliver exactly the three improvements named at Round 2 | [ROUND3_IMPROVEMENTS.md](ROUND3_IMPROVEMENTS.md): reply merge, screenshot input, scope of work | DONE |
| 2 | Finish open features, no half-working ones | [FEATURES.md](FEATURES.md); every listed feature has automated tests | DONE |
| 3 | Holds up without the team: bad input, empty states, refresh, repeated actions | Saved session, Back button, single-flight requests, plain errors; browser tests in `tests/e2e/round3.test.js` | DONE |
| 4 | A stranger can complete the main journey without a walkthrough | Three steps on the first screen, journey indicator on the brief, sample request and sample answer buttons | DONE |
| 5 | Main journeys tested end to end, fixes made | [TEST_REPORT.md](TEST_REPORT.md) | DONE |
| 6 | Someone can clone and run it from the README | README "Run it on your computer": `npm run dev:mock` (no key) or `npm run dev` | DONE |
| 7 | Built inside the event window | Round 3 commits are dated 11 to 14 Dec 2026 (`git log`) | DONE |
| 8 | Submission: live link, repo, final PDF, feature list, architecture, improvements, testing, roadmap | Live link and repo in README; docs above; PDF and form answers prepared for the team leader | IN PROGRESS |
| 9 | AI use disclosed, team's own work | README and [CONTRIBUTIONS.md](CONTRIBUTIONS.md) | TEAM TO DO: each member fills in their row |
| 10 | One submission by the team leader before the deadline | — | TEAM TO DO |
