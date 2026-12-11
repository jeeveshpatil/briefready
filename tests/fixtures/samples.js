// What a good Gemini answer looks like for each sample request, its sample
// client reply and a sample screenshot. Used by the browser tests and by
// `npm run dev:mock`, so the whole product can be tried without an AI key.
// Every quote here is copied from the sample text, as the real prompt requires.
import { SAMPLES, SAMPLE_REPLIES } from "../../public/js/samples.js";

const c = (label, detail, quote) => ({ category: "confirmed", label, detail, quote, question: "", priority: "nice_to_have" });
const u = (label, detail, quote, question, priority = "scope_risk") => ({ category: "unclear", label, detail, quote, question, priority });
const m = (label, detail, question, priority = "scope_risk") => ({ category: "missing", label, detail, quote: "", question, priority });

export const ANALYSIS = {
  slides: {
    summary: "A 10-slide presentation on computers.",
    items: [
      c("Deliverable", "A presentation", "Make a presentation"),
      c("Slide count", "10 slides", "10 slides"),
      u("Topic focus", "\"Computers\" is very broad.", "on the topic computers", "Which part of computers should it focus on?"),
      m("Deadline", "", "When do you need the final file?", "blocker"),
      m("Content source", "Who writes the text?", "Will you send the content, or should I write it?", "blocker"),
      m("Audience", "", "Who will watch this presentation?"),
      m("File format", "", "Do you need PowerPoint, Google Slides or PDF?", "nice_to_have"),
      m("Revisions", "", "How many rounds of changes do you expect?"),
    ],
  },
  poster: {
    summary: "A poster for the college fest Technova 2026 on 14-15 Feb, with the main events and the logo.",
    items: [
      c("Deliverable", "Poster for the college fest Technova 2026", "need a poster for our college fest Technova 2026"),
      c("Event dates", "Fest on 14-15 Feb", "14-15 Feb"),
      c("Content", "Main events and the logo", "put the main events and the logo"),
      u("Style", "\"Clean\", \"modern\" and \"Apple style\" can mean many things.", "clean and modern, something like the apple style", "Could you share one or two posters you like?"),
      u("Deadline", "\"Soon\" is not a date.", "need it soon pls", "By what date do you need the final poster?", "blocker"),
      u("Budget", "\"Low\" is not a number.", "budget is low", "What budget do you have in mind?", "blocker"),
      m("Size and format", "", "What size do you need: A3 or A4 print, an Instagram post, or both?", "blocker"),
      m("Revisions", "", "How many rounds of changes do you expect?"),
      m("Colours", "", "Any colours you want, or should I match the logo?", "nice_to_have"),
    ],
  },
  website: {
    summary: "A website for Chai Adda, a café in Pune, with menu, photos and a contact page.",
    items: [
      c("Deliverable", "A website for the café", "ek website chahiye"),
      c("Business", "Chai Adda, a café in Pune", "Name is Chai Adda, Pune"),
      c("Pages", "Menu, photos and contact page", "Menu, photos aur contact page"),
      u("Style", "\"Instagram jaisa vibe\" can mean many looks.", "Instagram jaisa vibe", "Koi 1-2 websites ya Instagram pages bhej sakte ho jo pasand hain?"),
      u("Budget", "\"Thoda kam\" is not a number.", "Price thoda kam rakhna", "Aapka budget kitna hai?", "blocker"),
      m("Deadline", "", "Website kab tak live chahiye?", "blocker"),
      m("Photos and text", "Who supplies photos and menu text?", "Photos aur menu ka text aap doge ya mujhe arrange karna hai?", "blocker"),
      m("Domain and hosting", "", "Domain aur hosting already hai, ya woh bhi setup karna hai?"),
      m("Phone layout", "", "Mobile pe kaisa dikhna chahiye, koi preference?", "nice_to_have"),
    ],
  },
};

const ans = (quote, detail) => ({ status: "answered", quote, detail, question: "" });
const vague = (quote, detail, question) => ({ status: "vague", quote, detail, question });
const open = (question) => ({ status: "open", quote: "", detail: "", question });

// By point label, so it works whatever ids the page gives the points.
export const MERGE = {
  slides: {
    byLabel: {
      "Topic focus": ans("Focus on the history of computers", "History of computers"),
      Deadline: ans("Need it by Monday 16 Dec", "By Monday 16 Dec"),
      "Content source": ans("I will send the content in a doc", "Client sends the content in a doc; design only"),
      Audience: ans("audience is first year students", "First year students, for a class presentation"),
      "File format": ans("PowerPoint file please", "PowerPoint"),
      Revisions: ans("1 round of changes is enough", "1 round of changes"),
    },
    extra: [],
  },
  poster: {
    byLabel: {
      Style: open("Could you share one or two posters you like the look of?"),
      Deadline: ans("Need the final by 5 Feb", "Final poster by 5 Feb"),
      Budget: ans("Budget is 1500 rupees", "1500 rupees"),
      "Size and format": ans("Size A3 for printing, plus one square version for Instagram", "A3 print, plus a square Instagram version"),
      Revisions: ans("2 revisions ok", "2 revisions"),
      // A deliberate AI slip: these words are not in the reply ("neon" is missing),
      // so the page keeps the point open instead of confirming it.
      Colours: ans("black and green", "Black and green"),
    },
    extra: [{ label: "Logo and events", detail: "Client sends the logo and the list of events today", quote: "I'll send the logo and the list of events today", priority: "nice_to_have" }],
  },
  website: {
    byLabel: {
      Style: open("Koi 1-2 websites ya Instagram pages bhej sakte ho jo pasand hain?"),
      Budget: ans("Budget 8000 rupees tak hai", "Up to 8000 rupees"),
      Deadline: vague("2 weeks mein ho jaye toh best", "About 2 weeks, but no fixed date", "Koi fixed launch date hai, ya 2 weeks ke andar kabhi bhi chalega?"),
      "Photos and text": ans("Photos main khud dunga", "Client gives the photos"),
      "Domain and hosting": ans("Domain abhi nahi hai, aap help kar dena", "No domain yet; help set it up"),
      "Phone layout": ans("Mobile pe achha dikhna chahiye", "Must look good on phones"),
    },
    extra: [{ label: "Page count", detail: "3 pages: home, menu and contact", quote: "sirf 3 pages chahiye: home, menu aur contact", priority: "nice_to_have" }],
  },
};

export const EXTRACT = {
  messages: [
    { from: "client", text: "Hi, I saw your designs on Instagram 😊" },
    { from: "client", text: "Need a logo for my bakery, Sweet Crumbs" },
    { from: "me", text: "Hi! Sure, happy to help. Tell me a bit more?" },
    { from: "client", text: "something modern and clean. can you do it by next week? budget around 2000" },
  ],
  note: "",
};

export function sampleKey(text) {
  return Object.keys(SAMPLES).find((k) => SAMPLES[k].trim() === String(text ?? "").trim()) || "";
}

/** A merge answer for whatever points the page sent, as the real API would shape it. */
export function mergeFor(body) {
  const key = sampleKey(body?.original);
  const table = MERGE[key];
  const points = Array.isArray(body?.points) ? body.points : [];
  if (!table || String(body?.reply ?? "").trim() !== SAMPLE_REPLIES[key]) {
    return { updates: points.map((p) => ({ id: String(p.id), ...open(p.question || "") })), extra: [] };
  }
  return {
    updates: points.map((p) => ({ id: String(p.id), ...(table.byLabel[p.label] || open(p.question || "")) })),
    extra: table.extra,
  };
}
