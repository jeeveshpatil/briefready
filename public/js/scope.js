// Improvement 3: the one-page scope of work. Pure logic, no DOM, tested in Node.
// It only uses what the brief already holds: confirmed points (with the client's
// own words as references), open points as clearly labelled assumptions, and
// the few things only the freelancer can fill in (names, price, revisions).

import { openBlockers } from "./brief.js";

export const DEFAULT_NOT_INCLUDED = [
  "Anything not listed under Deliverables",
  "Revisions beyond the number included (charged separately)",
  "Printing, hosting, domains or paid assets such as fonts and stock photos, unless listed",
  "Big changes of direction after the first draft is approved",
].join("\n");

// "Delivery" and "Deadline" are dates; "Deliverable" and "Event dates" are not.
const DEADLINE = [/deadline/i, /\b(due|timeline|time ?frame|delivery|deliver by|by when|kab tak|launch)\b/i];
const REVISIONS = /revision|changes|edits|iteration/i;
const PRICE = /budget|price|cost|fee|rate|payment|paisa|kharcha/i;
// Things the client hands over (their logo, their text, photos) are not deliverables.
const CLIENT_GIVES = /\b(client|they|customer)\b.*\b(send|sends|provide|provides|share|shares|give|gives|supply|supplies)\b|content source|assets? from|materials?\b|source files? from/i;
// Already shown under Terms, so not repeated as a deliverable.
// Background facts (the event, the business, the audience) belong in the project
// details, not in "What will be delivered".
const CONTEXT = /\b(event|occasion|fest|business|company|brand name|caf[eé] name|shop|audience|target|topic|subject|location|venue|city|purpose|about|organi[sz]ation|college|client name)\b/i;
const isContext = (it) => CONTEXT.test(it.label) && !/deliverable|design|page|slide|logo|poster|video|post|format|size/i.test(it.label);
const isTerm = (it) => DEADLINE.some((re) => re.test(it.label)) || REVISIONS.test(it.label) || PRICE.test(it.label);
const isClientTask = (it) => CLIENT_GIVES.test(it.label) || CLIENT_GIVES.test(it.detail || "");

// What the point says now: for a point the freelancer marked as answered, only
// their own answer counts (the client's earlier vague words are not the answer).
const valueOf = (it) => (it.answered ? it.detail : it.detail || it.quote) || "";

function find(items, patterns) {
  for (const re of [].concat(patterns)) {
    const hit = items.find((it) => it.category === "confirmed" && re.test(it.label));
    if (hit) return hit;
  }
  return null;
}

/** Starting values for the form, taken from confirmed points where there are any. */
export function scopeDefaults(items) {
  const deadline = find(items, DEADLINE);
  const revisions = find(items, REVISIONS);
  const revNum = revisions && String(valueOf(revisions)).match(/\d+/);
  return {
    freelancer: "",
    client: "",
    // The client's budget is not the freelancer's price: it is shown as a hint, never pre-filled.
    price: "",
    delivery: deadline ? valueOf(deadline) : "",
    revisions: revNum ? revNum[0] : "2",
    notIncluded: DEFAULT_NOT_INCLUDED,
  };
}

function sourceOf(it) {
  if (it.answered) return "confirmed by you";
  if (it.round) return "client's reply";
  return "client's request";
}

/** The client's stated budget, as a hint beside the Price field ("" if none). */
export function budgetHint(items) {
  const b = find(items, PRICE);
  return b ? String(valueOf(b)).trim().slice(0, 120) : "";
}

// "Pages" and "Page count" are the same thing: keep the newest answer only.
const stem = (label) => String(label).toLowerCase().replace(/\b(count|number|no\.?|of|total|how many)\b/g, " ").replace(/[^a-z\u0900-\u097f]+/g, " ").trim().split(" ")[0].replace(/s$/, "");
function newestPerTopic(list) {
  const best = new Map();
  for (const it of list) {
    const k = stem(it.label) || `#${it.id}`;
    const cur = best.get(k);
    if (!cur || (it.round || 0) >= (cur.round || 0)) best.set(k, it);
  }
  return list.filter((it) => best.get(stem(it.label) || `#${it.id}`) === it);
}

export function scopeReady(items) {
  return openBlockers(items).length === 0 && items.some((it) => it.category === "confirmed");
}

/** The scope as plain data, so the page, the PDF and the WhatsApp text all say the same thing. */
export function buildScope({ summary = "", items = [], meta = {}, date = new Date() }) {
  const clean = (v, n = 200) => String(v ?? "").trim().slice(0, n);
  const asRef = (it) => ({
    label: clean(it.label, 60) || "Point",
    detail: clean(it.detail, 300),
    quote: it.answered ? "" : clean(it.quote, 300),
    source: sourceOf(it),
  });
  const confirmed = newestPerTopic(items.filter((it) => it.category === "confirmed"));
  const context = confirmed.filter((it) => !isTerm(it) && !isClientTask(it) && isContext(it)).map(asRef);
  const clientProvides = confirmed.filter((it) => !isTerm(it) && isClientTask(it)).map(asRef);
  const kindOf = (it) => DEADLINE.some((re) => re.test(it.label)) ? "delivery" : REVISIONS.test(it.label) ? "revisions" : "price";
  const terms = confirmed.filter(isTerm).map((it) => ({ ...asRef(it), kind: kindOf(it) }));
  const termQuote = (kind) => terms.find((t) => t.kind === kind && t.quote)?.quote || "";
  let deliverables = confirmed.filter((it) => !isTerm(it) && !isClientTask(it) && !isContext(it)).map(asRef);
  // Never an empty "What will be delivered": fall back to everything confirmed.
  if (!deliverables.length) deliverables = confirmed.map(asRef);
  const assumptions = items.filter((it) => it.category !== "confirmed").map((it) => ({
    label: clean(it.label, 60) || "Point",
    detail: clean(it.detail && it.detail !== "To be confirmed" ? it.detail : "", 300),
    question: clean(it.question, 300),
    blocker: it.priority === "blocker",
  }));
  const notIncluded = String(meta.notIncluded ?? "").split("\n").map((l) => l.replace(/^[-•*]\s*/, "").trim()).filter(Boolean).slice(0, 12);
  const revisions = clean(meta.revisions, 20);
  return {
    title: "Scope of work",
    date: date.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" }),
    project: clean(summary, 400),
    freelancer: clean(meta.freelancer, 80),
    client: clean(meta.client, 80),
    price: clean(meta.price, 80),
    delivery: clean(meta.delivery, 160),
    revisions,
    revisionsText: revisions === "" ? "" : revisions === "0" ? "No revisions included" : `${revisions} round${revisions === "1" ? "" : "s"} of revisions included`,
    deliverables,
    context,
    clientProvides,
    terms,
    // No quote under Price: the client's budget is theirs, the price is the freelancer's.
    termQuotes: { delivery: termQuote("delivery"), revisions: termQuote("revisions"), price: "" },
    assumptions,
    notIncluded,
    blockersLeft: openBlockers(items).length,
  };
}

/** WhatsApp-ready text: *bold* headings, simple lists, the client's words in quotes. */
export function buildScopeText(scope) {
  const L = [];
  L.push(`*${scope.title}*${scope.project ? `: ${scope.project}` : ""}`);
  const who = [scope.freelancer && `By: ${scope.freelancer}`, scope.client && `For: ${scope.client}`, `Date: ${scope.date}`].filter(Boolean);
  L.push(who.join(" | "), "");
  if (scope.context?.length) {
    L.push("*Project details*");
    scope.context.forEach((d) => L.push(`- ${d.label}: ${d.detail}`));
    L.push("");
  }
  L.push("*What I will deliver*");
  scope.deliverables.forEach((d) => L.push(`- ${d.label}: ${d.detail}${d.quote ? ` (you said: "${d.quote}")` : ""}`));
  L.push("");
  if (scope.clientProvides?.length) {
    L.push("*You will send me*");
    // In their own words ("I'll send the logo"), not "Client sends ...", which reads oddly to them.
    scope.clientProvides.forEach((d) => L.push(`- ${d.label}${d.quote ? `: "${d.quote}"` : d.detail ? `: ${d.detail}` : ""}`));
    L.push("");
  }
  if (scope.delivery || scope.revisionsText || scope.price) {
    L.push("*Terms*");
    const said = (k) => scope.termQuotes?.[k] ? ` (you said: "${scope.termQuotes[k]}")` : "";
    if (scope.delivery) L.push(`- Delivery: ${scope.delivery}${said("delivery")}`);
    if (scope.revisionsText) L.push(`- ${scope.revisionsText}${said("revisions")}`);
    if (scope.price) L.push(`- Price: ${scope.price}${said("price")}`);
    L.push("");
  }
  if (scope.assumptions.length) {
    L.push("*Still to agree (please tell me before I start)*");
    scope.assumptions.forEach((a) => L.push(`- ${a.label}${a.question ? `: ${a.question}` : ""}`));
    L.push("");
  }
  if (scope.notIncluded.length) {
    L.push("*Not included*");
    scope.notIncluded.forEach((n) => L.push(`- ${n}`));
    L.push("");
  }
  L.push("Please reply \"Agreed\" if this looks right, or tell me what to change.");
  return L.join("\n").trim() + "\n";
}
