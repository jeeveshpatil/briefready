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
  const revNum = revisions && String(revisions.detail || revisions.quote).match(/\d+/);
  return {
    freelancer: "",
    client: "",
    price: "",
    delivery: deadline ? (deadline.detail || deadline.quote) : "",
    revisions: revNum ? revNum[0] : "2",
    notIncluded: DEFAULT_NOT_INCLUDED,
  };
}

function sourceOf(it) {
  if (it.answered) return "confirmed by you";
  if (it.round) return "client's reply";
  return "client's request";
}

export function scopeReady(items) {
  return openBlockers(items).length === 0 && items.some((it) => it.category === "confirmed");
}

/** The scope as plain data, so the page, the PDF and the WhatsApp text all say the same thing. */
export function buildScope({ summary = "", items = [], meta = {}, date = new Date() }) {
  const clean = (v, n = 200) => String(v ?? "").trim().slice(0, n);
  const deliverables = items.filter((it) => it.category === "confirmed").map((it) => ({
    label: clean(it.label, 60) || "Point",
    detail: clean(it.detail, 300),
    quote: clean(it.quote, 300),
    source: sourceOf(it),
  }));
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
  L.push("*What I will deliver*");
  scope.deliverables.forEach((d) => L.push(`- ${d.label}: ${d.detail}${d.quote ? ` (you said: "${d.quote}")` : ""}`));
  L.push("");
  if (scope.delivery || scope.revisionsText || scope.price) {
    L.push("*Terms*");
    if (scope.delivery) L.push(`- Delivery: ${scope.delivery}`);
    if (scope.revisionsText) L.push(`- ${scope.revisionsText}`);
    if (scope.price) L.push(`- Price: ${scope.price}`);
    L.push("");
  }
  if (scope.assumptions.length) {
    L.push("*Still to agree (I'll assume a sensible default unless you tell me)*");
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
