# Roadmap and future development

BriefReady today covers one scoping loop for one freelancer: request, brief, questions, answers, scope of work. The plan below starts with what we most need to learn, and keeps the trust rule (nothing is Confirmed without the client's own words) at the centre of every step.

## Next 4 weeks: prove it with real freelancers
| What | Why | How we'll know |
|---|---|---|
| Sessions with 5 to 8 student and local freelancers using their own client chats (with names removed) | We have not yet tested with real users. This is the most important gap. | Record per brief: points the AI missed, false Unclear points, questions they rewrote, whether they sent the scope. Target: fewer than 1 missed blocker per brief. |
| Looser but still safe quote matching (letter case, Hinglish spelling variants like "chahiye/chaiye") | True facts sometimes show as Unclear because matching is exact. | Share of correct Unclear downgrades in the session data. |
| Brief in the client's language (Hindi labels and details), not only the questions | Many clients and freelancers write Hinglish. | Session feedback. |

## 1 to 3 months: from a tool to a habit
- **Accounts and history (opt-in):** keep briefs and scopes across devices, with encryption, for freelancers who want it. Today work stays in one browser on purpose.
- **Templates by kind of work** (logo, deck, website, video edit, social posts): the checklist of points a freelancer needs differs, and so do sensible "not included" defaults.
- **Change requests after agreement:** paste a later client message and see what is outside the agreed scope, with a polite reply and an extra-cost line. This is where unpaid rework actually happens.
- **WhatsApp share target** on Android (share a chat straight into BriefReady) and a PWA install.
- **Price helper:** a quote range from the confirmed scope, based on the freelancer's own past prices.

## 3 to 6 months: sustainable product
- **Freemium:** free for a few briefs a month; a low monthly plan (around ₹99) for unlimited briefs, history and branded scope PDFs.
- **Client confirmation link:** send the scope as a link the client can open and press "Agreed", giving the freelancer a timestamped record.
- **Teams and small studios:** shared templates and briefs.
- **Strict rate limiting** at the platform edge (Vercel Firewall or Cloudflare) and usage dashboards, replacing today's per-instance limits.

## Technical work alongside
- Live tests against Gemini in CI on a schedule (today live checks are by hand), with a small labelled set of real (anonymised) client messages to track accuracy per model.
- Model-agnostic API layer so a cheaper or faster model can be swapped in per route (screenshots and merges are smaller tasks than analysis).
- Accessibility audit with a screen-reader user.
