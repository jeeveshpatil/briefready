// Run BriefReady on your computer: the page and the same API handler as production.
//   npm run dev         uses the real Gemini API (needs GEMINI_API_KEY in your environment)
//   npm run dev:mock    no key needed: canned AI answers for the three samples, their
//                       sample replies and a sample screenshot (labelled demo data)
import { start } from "../tests/e2e/server.js";
import { ANALYSIS, EXTRACT, mergeFor, sampleKey } from "../tests/fixtures/samples.js";

const mock = process.argv.includes("--mock");
const port = Number(process.env.PORT || 5173);

if (!mock && !process.env.GEMINI_API_KEY) {
  console.error("GEMINI_API_KEY is not set. Run `GEMINI_API_KEY=your-key npm run dev`, or `npm run dev:mock` to try it without a key.");
  process.exit(1);
}

const DEMO_OTHER = {
  summary: "Demo mode: no AI key is set, so this is a placeholder brief. Use a sample request, or run npm run dev with a key.",
  items: [
    { category: "missing", label: "Deliverable", detail: "", quote: "", question: "What exactly do you need me to make?", priority: "blocker" },
    { category: "missing", label: "Deadline", detail: "", quote: "", question: "When do you need it by?", priority: "blocker" },
    { category: "missing", label: "Budget", detail: "", quote: "", question: "What budget do you have in mind?", priority: "blocker" },
    { category: "missing", label: "Revisions", detail: "", quote: "", question: "How many rounds of changes do you expect?", priority: "scope_risk" },
  ],
};

const fixture = {
  current: (body) => ANALYSIS[sampleKey(body.text)] || DEMO_OTHER,
  merge: mergeFor,
  extract: () => EXTRACT,
};

const env = mock ? null : {
  GEMINI_API_KEY: process.env.GEMINI_API_KEY,
  GEMINI_MODEL: process.env.GEMINI_MODEL,
  GEMINI_FALLBACK_MODELS: process.env.GEMINI_FALLBACK_MODELS,
  ALLOWED_ORIGINS: "",
};
const server = await start(fixture, port, env);
console.log(`BriefReady running at http://localhost:${server.address().port}/ (${mock ? "demo mode, canned AI answers" : "real Gemini"})`);
