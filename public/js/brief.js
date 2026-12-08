// Pure logic shared by the page and the tests. No DOM access here.

export const CATEGORIES = ["confirmed", "unclear", "missing"];
export const PRIORITIES = ["blocker", "scope_risk", "nice_to_have"];

export const CATEGORY_LABEL = {
  confirmed: "Confirmed",
  unclear: "Unclear",
  missing: "Missing",
};

export const PRIORITY_LABEL = {
  blocker: "Blocker",
  scope_risk: "Scope risk",
  nice_to_have: "Nice to have",
};

const PRIORITY_RANK = { blocker: 0, scope_risk: 1, nice_to_have: 2 };

// Normalise only what chat apps and models routinely change: curly quotes,
// dashes, non-breaking spaces and runs of whitespace. Case and wording must match.
export function normalizeForMatch(s) {
  return String(s ?? "")
    .replace(/[‘’‚‛′]/g, "'")
    .replace(/[“”„‟″]/g, '"')
    .replace(/[–—−]/g, "-")
    .replace(/[   ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const WORD_CHAR = /[\p{L}\p{N}\p{M}]/u;
const MIN_QUOTE_CHARS = 4; // "10" or "on" proves nothing; "10 slides" does

// A quote must carry at least a few letters or digits to count as evidence.
function substantial(q) {
  return (q.match(/[\p{L}\p{N}]/gu) || []).length >= MIN_QUOTE_CHARS;
}

// First index of q in norm that starts and ends on word boundaries, so "on"
// never matches inside "Make a presentation" and "10" never matches inside "100".
function findWhole(q, norm) {
  let from = 0;
  for (;;) {
    const at = norm.indexOf(q, from);
    if (at === -1) return -1;
    const before = norm[at - 1], after = norm[at + q.length];
    const startOk = !WORD_CHAR.test(q[0]) || !before || !WORD_CHAR.test(before);
    const endOk = !WORD_CHAR.test(q[q.length - 1]) || !after || !WORD_CHAR.test(after);
    if (startOk && endOk) return at;
    from = at + 1;
  }
}

// True only when the quote is a substantial, exact (after normalisation) run of whole words.
export function quoteIsInText(quote, text) {
  const q = normalizeForMatch(quote);
  if (!substantial(q)) return false;
  return findWhole(q, normalizeForMatch(text)) !== -1;
}

// Every number the AI states as confirmed must be in the client's quoted words.
// Stops "Budget: ₹10,000 agreed" riding on a quote of "10 slides".
export function numbersBackedByQuote(detail, quote) {
  const nums = (t) => (String(t ?? "").replace(/(\d),(?=\d)/g, "$1").match(/\d+(?:\.\d+)?/g) || []);
  const have = new Set(nums(quote));
  return nums(detail).every((n) => have.has(n));
}

// Find where a verified quote sits in the original text, so the page can highlight it.
// Returns [start, end] in the ORIGINAL string, or null.
export function locateQuote(quote, text) {
  const q = normalizeForMatch(quote);
  if (!substantial(q)) return null;
  // Build normalised text with a map back to original indices.
  const src = String(text ?? "");
  let norm = "";
  const map = [];
  let lastSpace = true; // trims leading whitespace
  for (let i = 0; i < src.length; i++) {
    const ch = /\s|[\u00a0\u2007\u202f]/.test(src[i]) ? " " : normalizeForMatch(src[i]);
    if (ch === " ") {
      if (lastSpace) continue;
      lastSpace = true;
    } else {
      lastSpace = false;
    }
    norm += ch;
    map.push(i);
  }
  const at = findWhole(q, norm);
  if (at === -1) return null;
  return [map[at], map[at + q.length - 1] + 1];
}

// Words that carry no meaning on their own, ignored when checking a quote backs a point.
const STOP = new Set("the and for with from that this have has are was were will would should could can need needs want wants like about into your their they them our its it's not but all any some more most very just also only than then what when where which who how why".split(" "));
const words = (t) => (String(t ?? "").toLowerCase().match(/[\p{L}\p{N}]+/gu) || []);
const stem = (w) => w.slice(0, 4);

// A confirmed point must be about what its quote says: at least one meaningful word
// (or number) of the label or detail must appear, roughly, in the quote. Catches a real
// quote used to back an invented fact, e.g. "Budget agreed" backed by "logo for my bakery".
export function quoteBacksPoint(label, detail, quote) {
  const q = new Set(words(quote).map(stem));
  return words(`${label} ${detail}`).some((w) => (w.length >= 3 || /\d/.test(w)) && !STOP.has(w) && q.has(stem(w)));
}

/** Why a Confirmed point failed the checks, or "" if it passed. */
export function confirmProblem(label, detail, quote, originalText) {
  if (!quote || !quoteIsInText(quote, originalText)) return "quote_missing";
  if (!numbersBackedByQuote(`${label} ${detail}`, quote)) return "number_unbacked";
  if (!quoteBacksPoint(label, detail, quote)) return "quote_unrelated";
  return "";
}

export const DOWNGRADE_NOTE = {
  quote_missing: "The AI called this confirmed, but those words aren't in the message. Ask to be sure.",
  number_unbacked: "The AI added a number the client's quoted words don't show. Ask to be sure.",
  quote_unrelated: "The AI called this confirmed, but the words it quoted are about something else. Ask to be sure.",
};
const DOWNGRADE_PREFIX = {
  quote_missing: "Not in the message. AI guessed:",
  number_unbacked: "Number not in the quoted words. AI said:",
  quote_unrelated: "Not backed by the quoted words. AI said:",
};

function clip(s, n) {
  s = String(s ?? "").trim();
  return s.length > n ? s.slice(0, n - 1) + "…" : s;
}

/**
 * Apply the trust rules to whatever the model returned.
 * - A Confirmed item survives only if its quote is found in the original text.
 *   Otherwise it becomes Unclear with a question, so a model mistake costs one
 *   extra question instead of a false fact.
 * - An Unclear item keeps its quote only if the quote is real.
 * - A Missing item never carries a quote.
 * - Unknown categories or priorities fall back to the safe side.
 */
export function verifyItems(items, originalText) {
  if (!Array.isArray(items)) return [];
  const out = [];
  for (const raw of items.slice(0, 40)) {
    if (!raw || typeof raw !== "object") continue;
    let category = CATEGORIES.includes(raw.category) ? raw.category : "unclear";
    let priority = PRIORITIES.includes(raw.priority) ? raw.priority : "scope_risk";
    const label = clip(raw.label, 60) || "Point";
    let detail = clip(raw.detail, 300);
    let quote = clip(raw.quote, 300);
    let question = clip(raw.question, 300);
    let downgraded = false, reason = "";

    const quoteOk = quote ? quoteIsInText(quote, originalText) : false;

    if (category === "confirmed") {
      reason = confirmProblem(label, detail, quote, originalText);
      if (reason) {
        category = "unclear";
        downgraded = true;
        quote = "";
        if (priority === "nice_to_have") priority = "scope_risk";
        // The AI's value is a guess: keep it visible as a guess, never as a fact,
        // and ask a neutral question that doesn't put the guess in the client's mouth.
        if (detail) detail = clip(`${DOWNGRADE_PREFIX[reason]} ${detail}`, 300);
        // Never put the AI's (possibly injected) values in front of the client: no numbers, no guesses.
        const topic = label.replace(/[^\s]*\d[^\s]*/g, "").replace(/\s+/g, " ").trim().toLowerCase() || "this point";
        question = `Can you confirm the ${topic}?`;
      } else {
        question = ""; // confirmed points need no question
      }
    } else if (category === "unclear") {
      if (!quoteOk) quote = "";
    } else {
      quote = "";
    }

    if (category !== "confirmed" && !question) {
      question = `What should the ${label.toLowerCase()} be?`;
    }
    if (category === "missing" && !detail) detail = "To be confirmed";

    out.push({ category, priority, label, detail, quote, question, downgraded, reason });
  }
  return out;
}

export function sortQuestions(items) {
  return items
    .filter((it) => it.category !== "confirmed" && it.question)
    .slice()
    .sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]);
}

export function buildBriefText(items, { title = "Project brief" } = {}) {
  const lines = [title, ""];
  for (const cat of CATEGORIES) {
    const group = items.filter((it) => it.category === cat);
    if (!group.length) continue;
    lines.push(`${CATEGORY_LABEL[cat].toUpperCase()}`);
    for (const it of group) {
      let line = `- ${it.label}: `;
      if (cat === "missing") line += it.detail && it.detail !== "To be confirmed" ? `To be confirmed (${it.detail})` : "To be confirmed";
      else line += it.detail || (it.answered ? "(answer not written yet)" : "(no detail)");
      if (cat === "confirmed" && it.quote && !it.answered) line = line.replace(/: /, ": [AI wording] ");
      if (cat !== "missing" && it.quote) line += it.answered ? ` [first said: "${it.quote}"]` : ` [client said: "${it.quote}"]`;
      if (it.downgraded && !it.answered) line += " [not in the client's words, unverified]";
      if (it.answered) line += " [confirmed by you]";
      if (cat !== "confirmed") line += ` [${PRIORITY_LABEL[it.priority]}]`;
      lines.push(line);
    }
    lines.push("");
  }
  return lines.join("\n").trim() + "\n";
}

// Reply wording. "friendly" is the default; "formal" for agencies and companies;
// "hinglish" for clients who write in Hindi-English mix, as many do on WhatsApp.
export const TONES = {
  friendly: {
    label: "Friendly",
    greeting: "Hi,",
    intro: "Thanks for reaching out. Before I start, could you help me with a few quick questions so I get it right the first time?",
    outro: "Once I have these, I'll confirm the scope and timeline.",
    signoff: "Thanks!",
    none: "Thanks for the details. I have everything I need to get started and will share a first draft soon.",
  },
  formal: {
    label: "Formal",
    greeting: "Hello,",
    intro: "Thank you for getting in touch. To make sure my quote is accurate, could you please confirm the following?",
    outro: "Once I have your answers, I will send the scope, timeline and quote.",
    signoff: "Best regards,",
    none: "Thank you for the details. I have everything I need and will send the scope, timeline and quote shortly.",
  },
  hinglish: {
    label: "Hinglish",
    greeting: "Hi!",
    intro: "Message ke liye thanks. Kaam shuru karne se pehle kuch quick questions hain, taaki pehli baar mein hi sahi bane:",
    outro: "Ye mil jaaye, phir scope aur timeline confirm karte hain.",
    signoff: "Thanks!",
    none: "Details ke liye thanks. Sab clear hai, jaldi hi pehla draft share karte hain.",
  },
};

// A light guess, used only to pick the starting tone. The person can change it.
const HINGLISH_WORDS = /\b(hai|hain|chahiye|kya|karna|karo|kar|mujhe|humein|hume|aap|apna|nahi|bhi|jaldi|accha|achha|bhai|yaar|wala|wali|kuch|sab|kab|kitna|dena|banana|bana)\b/gi;
export function guessTone(text) {
  const hits = String(text ?? "").match(HINGLISH_WORDS);
  return hits && hits.length >= 3 ? "hinglish" : "friendly";
}

export function buildClientReply(items, { tone = "friendly" } = {}) {
  const t = TONES[tone] || TONES.friendly;
  const qs = sortQuestions(items);
  if (!qs.length) return `${t.greeting}\n\n${t.none}\n`;
  const lines = [t.greeting, "", t.intro, ""];
  qs.forEach((it, i) => lines.push(`${i + 1}. ${it.question}`));
  lines.push("", t.outro, "", t.signoff);
  return lines.join("\n") + "\n";
}

export function countByCategory(items) {
  const c = { confirmed: 0, unclear: 0, missing: 0 };
  for (const it of items) c[it.category]++;
  return c;
}
