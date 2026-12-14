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
    let downgraded = false;

    const quoteOk = quote ? quoteIsInText(quote, originalText) : false;

    if (category === "confirmed") {
      if (!quoteOk || !numbersBackedByQuote(detail, quote)) {
        category = "unclear";
        downgraded = true;
        quote = "";
        if (priority === "nice_to_have") priority = "scope_risk";
        // The AI's value is a guess: keep it visible as a guess, never as a fact,
        // and ask a neutral question that doesn't put the guess in the client's mouth.
        if (detail) detail = clip(`Not in the message. AI guessed: ${detail}`, 300);
        if (!question) question = `Can you confirm the ${label.toLowerCase()}?`;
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

    out.push({ category, priority, label, detail, quote, question, downgraded });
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
      else line += it.detail || "(no detail)";
      if (cat !== "missing" && it.quote) {
        if (it.answered) line += ` [first said: "${it.quote}"]`;
        else if (it.round) line += ` [client replied: "${it.quote}"]`;
        else line += ` [client said: "${it.quote}"]`;
      }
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
    followIntro: (n) => `Thanks for the answers, that helps a lot! Just ${n === 1 ? "one more thing" : `${n} more things`} before I quote:`,
    followNone: "Thanks for the answers! That covers everything. I'll send the scope of work and quote shortly.",
  },
  formal: {
    label: "Formal",
    greeting: "Hello,",
    intro: "Thank you for getting in touch. To make sure my quote is accurate, could you please confirm the following?",
    outro: "Once I have your answers, I will send the scope, timeline and quote.",
    signoff: "Best regards,",
    none: "Thank you for the details. I have everything I need and will send the scope, timeline and quote shortly.",
    followIntro: (n) => `Thank you for your answers. To finalise the quote, could you please confirm ${n === 1 ? "one more point" : `${n} more points`}?`,
    followNone: "Thank you for your answers. That covers everything; I will send the scope of work and quote shortly.",
  },
  hinglish: {
    label: "Hinglish",
    greeting: "Hi!",
    intro: "Message ke liye thanks. Kaam shuru karne se pehle kuch quick questions hain, taaki pehli baar mein hi sahi bane:",
    outro: "Ye mil jaaye, phir scope aur timeline confirm karte hain.",
    signoff: "Thanks!",
    none: "Details ke liye thanks. Sab clear hai, jaldi hi pehla draft share karte hain.",
    followIntro: (n) => `Answers ke liye thanks! Bas ${n === 1 ? "ek cheez" : `${n} cheezein`} aur confirm karni hain:`,
    followNone: "Answers ke liye thanks! Sab clear ho gaya. Scope of work aur quote jaldi bhejte hain.",
  },
};

// A light guess, used only to pick the starting tone. The person can change it.
const HINGLISH_WORDS = /\b(hai|hain|chahiye|kya|karna|karo|kar|mujhe|humein|hume|aap|apna|nahi|bhi|jaldi|accha|achha|bhai|yaar|wala|wali|kuch|sab|kab|kitna|dena|banana|bana)\b/gi;
export function guessTone(text) {
  const hits = String(text ?? "").match(HINGLISH_WORDS);
  return hits && hits.length >= 3 ? "hinglish" : "friendly";
}

// round 0 is the first reply; after a client reply is merged, round 1+ writes a shorter follow-up.
export function buildClientReply(items, { tone = "friendly", round = 0 } = {}) {
  const t = TONES[tone] || TONES.friendly;
  const qs = sortQuestions(items);
  if (!qs.length) return `${t.greeting}\n\n${round ? t.followNone : t.none}\n`;
  const lines = [t.greeting, "", round ? t.followIntro(qs.length) : t.intro, ""];
  qs.forEach((it, i) => lines.push(`${i + 1}. ${it.question}`));
  lines.push("", t.outro, "", t.signoff);
  return lines.join("\n") + "\n";
}

export function countByCategory(items) {
  const c = { confirmed: 0, unclear: 0, missing: 0 };
  for (const it of items) c[it.category]++;
  return c;
}

/**
 * Improvement 1: apply the client's reply to the brief, with the same trust rules.
 * - "answered" moves a point to Confirmed only if its quote is found, as whole words,
 *   in the REPLY, and every number in the detail is in that quote. Otherwise the
 *   point stays open with the AI's reading shown as a guess.
 * - "vague" keeps the point open (as Unclear) with the reply's vague words, if real.
 * - "open" keeps the point as it was, with the new question if one was given.
 * - New requirements ("extra") become Confirmed only with a real quote, else Unclear.
 * Returns { items, report } and never mutates its inputs.
 */
export function applyMerge(items, result, reply, round) {
  const updates = new Map((Array.isArray(result?.updates) ? result.updates : []).map((u) => [String(u?.id), u]));
  const report = { answered: [], vague: [], open: [], rejected: [], added: [] };
  const out = items.map((it) => {
    if (it.category === "confirmed") return it;
    const u = updates.get(String(it.id));
    const status = ["answered", "vague", "open"].includes(u?.status) ? u.status : "open";
    const quote = clip(u?.quote, 300);
    const detail = clip(u?.detail, 300);
    const question = clip(u?.question, 300);
    const quoteOk = quote && quoteIsInText(quote, reply);
    const prev = { category: it.category, detail: it.detail, quote: it.quote, question: it.question, priority: it.priority, round: it.round || 0, downgraded: it.downgraded, mergeNote: it.mergeNote };
    if (status === "answered" && quoteOk && numbersBackedByQuote(detail, quote)) {
      report.answered.push(it.label);
      return { ...it, category: "confirmed", quote, detail: detail || quote, question: "", round, downgraded: false, mergeNote: "", prev };
    }
    if (status === "answered") {
      report.rejected.push(it.label);
      const reading = detail.replace(/[.\s]+$/, "");
      const lower = /^[A-Z][a-z]/.test(reading) ? reading[0].toLowerCase() + reading.slice(1) : reading;
      return {
        ...it, prev,
        // The reply did touch this point, so it is no longer "never mentioned": it is
        // open to reading, which is what Unclear means.
        category: it.category === "missing" ? "unclear" : it.category,
        mergeNote: reading ? clip(`The AI read the reply as “${lower}”, but those words aren't in the reply. Ask again to be sure.`, 300) : "The AI thought the reply answered this, but the words aren't in the reply. Ask again to be sure.",
        // They did answer, so don't ask the same question again: ask them to confirm the reading.
        // The AI's reading stays in the note for the freelancer; the client gets a neutral question.
        question: clip(`Could you confirm the exact ${String(it.label || "details").toLowerCase()}?`, 300),
      };
    }
    if (status === "vague") {
      report.vague.push(it.label);
      return {
        ...it, prev, category: "unclear",
        quote: quoteOk ? quote : it.quote, round: quoteOk ? round : it.round || 0,
        detail: detail || it.detail, question: question || it.question, mergeNote: "",
      };
    }
    report.open.push(it.label);
    return { ...it, prev, question: question || it.question, mergeNote: "" };
  });
  for (const x of Array.isArray(result?.extra) ? result.extra.slice(0, 10) : []) {
    const label = clip(x?.label, 60);
    if (!label) continue;
    const quote = clip(x?.quote, 300);
    const detail = clip(x?.detail, 300);
    const ok = quote && quoteIsInText(quote, reply) && numbersBackedByQuote(detail, quote);
    const priority = PRIORITIES.includes(x?.priority) ? x.priority : "scope_risk";
    report.added.push(label);
    out.push(ok
      ? { category: "confirmed", priority: "nice_to_have", label, detail: detail || quote, quote, question: "", round, downgraded: false, added: true }
      : { category: "unclear", priority: priority === "nice_to_have" ? "scope_risk" : priority, label, detail: detail ? clip(`New in the reply, not in their exact words: ${detail}`, 300) : "Mentioned in the reply", quote: "", question: `Can you confirm the ${label.toLowerCase()}?`, round: 0, downgraded: true, added: true });
  }
  return { items: out, report };
}

export function openBlockers(items) {
  return items.filter((it) => it.category !== "confirmed" && it.priority === "blocker");
}
