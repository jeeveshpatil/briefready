import {
  verifyItems, locateQuote, buildBriefText, buildClientReply, countByCategory,
  CATEGORIES, CATEGORY_LABEL, DOWNGRADE_NOTE, guessTone,
} from "./brief.js";
import { SAMPLES } from "./samples.js";
import { createStudio } from "./studio.js";
import { toast, copy, confirmDialog } from "./ui.js";

const MAX = 6000;
const API = String(window.BRIEFREADY_API || "").replace(/\/+$/, "");
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const $ = (id) => document.getElementById(id);
const els = {
  form: $("form"), input: $("input"), counter: $("counter"), analyze: $("analyze"),
  formError: $("form-error"), intake: $("intake"), loading: $("loading"), loadingText: $("loading-text"),
  review: $("review"), summary: $("summary"), counts: $("counts"), meter: $("meter"),
  readiness: $("readiness-text"), original: $("original"), gaps: $("gaps"), gapList: $("gap-list"),
  groups: $("groups"), tpl: $("card-tpl"), replyText: $("reply-text"), toast: $("toast"),
};

const state = { text: "", summary: "", items: [], filter: "all", nextId: 1 };
const studio = createStudio({
  buildReply: (tone) => buildClientReply(state.items, { tone }),
  hasUnsavedPoints: () => Boolean(state.edited),
});
let inflight = null; // AbortController of the running request

// ---------- intake ----------
function updateCounter() {
  const n = els.input.value.length;
  els.counter.textContent = n > MAX ? `${n} / ${MAX}: ${n - MAX} too many` : `${n} / ${MAX}`;
  els.counter.classList.toggle("over", n > MAX);
}
els.input.addEventListener("input", () => {
  updateCounter();
  showError("");
  document.querySelectorAll(".chip.loaded").forEach((c) => c.classList.remove("loaded"));
});
updateCounter();

document.querySelectorAll("[data-sample]").forEach((b) =>
  b.addEventListener("click", () => {
    els.input.value = SAMPLES[b.dataset.sample];
    updateCounter();
    showError("");
    document.querySelectorAll(".chip.loaded").forEach((c) => c.classList.remove("loaded"));
    b.classList.add("loaded");
    els.input.focus();
  })
);

els.input.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
    e.preventDefault();
    els.form.requestSubmit();
  }
});

function showError(msg) {
  els.formError.textContent = msg;
  els.formError.hidden = !msg;
}

function show(section) {
  els.intake.hidden = section !== "intake";
  els.loading.hidden = section !== "loading";
  els.review.hidden = section !== "review";
  document.body.classList.toggle("reviewing", section === "review");
}

const LOADING_STEPS = ["Reading the request…", "Checking every quote against their words…", "Sorting what to ask first…"];
let loadingTimer;
function startLoadingText() {
  let i = 0;
  els.loadingText.textContent = LOADING_STEPS[0];
  loadingTimer = setInterval(() => {
    i = Math.min(i + 1, LOADING_STEPS.length - 1);
    els.loadingText.textContent = LOADING_STEPS[i];
  }, 2200);
}

els.form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const text = els.input.value.trim();
  if (!text) return showError("Paste the client's full message first.");
  if (text.length < 10) return showError(`That's only ${text.length} characters. Paste the whole message (at least 10).`);
  if (text.length > MAX) return showError(`That's ${text.length} characters. Trim it to under ${MAX}.`);
  if (!API) return showError("This copy of BriefReady isn't connected to its server (config.js has no API address).");

  if (!backBtn.hidden && (studio.handEdited || state.edited)) {
    const ok = await confirmDialog({
      title: "Replace your current brief?",
      body: "Checking this message makes a new brief and reply. Your edited points and reply will be replaced. Copy or send them first if you still need them.",
      ok: "Check and replace",
    });
    if (!ok) return;
  }
  els.analyze.disabled = true;
  show("loading");
  $("cancel").focus(); // keyboard and screen-reader users can stop the wait straight away
  startLoadingText();
  inflight = new AbortController();
  // One limit for the whole wait, retry included, so nobody stares at a spinner for minutes.
  const giveUp = setTimeout(() => inflight?.abort("timeout"), 70_000);
  try {
    const send = () => fetch(`${API}/analyze`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
      signal: inflight.signal,
    });
    let res = await send();
    if (res.status === 503) {
      // Google's AI is briefly overloaded: wait a moment and try once more.
      clearInterval(loadingTimer);
      els.loadingText.textContent = "Google's AI is busy. Trying again in a few seconds…";
      await new Promise((r) => setTimeout(r, 4000));
      els.loadingText.textContent = "Reading the request…";
      res = await send();
    }
    let data = null;
    try { data = await res.json(); } catch { /* handled below */ }
    if (!res.ok || !data || data.error) {
      throw new Error(data?.error?.message || `The server answered with an error (${res.status}). Try again.`);
    }
    state.text = text;
    state.summary = typeof data.summary === "string" ? data.summary : "";
    state.items = verifyItems(data.items, text).map((it) => ({ ...it, id: state.nextId++ }));
    state.filter = "all";
    if (!state.items.length) throw new Error("No points came back for this message. Try again.");
    state.edited = false;
    backBtn.hidden = true;
    studio.start(guessTone(text));
    show("review");
    renderReview({ reveal: true });
    window.scrollTo({ top: 0 });
    $("review-title").focus({ preventScroll: true });
  } catch (err) {
    show("intake");
    const reason = inflight?.signal.aborted ? inflight.signal.reason : null;
    if (reason === "cancel") showError("");
    else if (reason === "timeout") showError("The AI is taking too long right now. Your text is still here, so try again in a minute.");
    else showError(err instanceof TypeError
      ? "Couldn't reach the server. Check your connection and try again."
      : err.message);
    els.input.focus();
  } finally {
    clearTimeout(giveUp);
    clearInterval(loadingTimer);
    inflight = null;
    els.analyze.disabled = false;
  }
});

$("cancel").addEventListener("click", () => inflight?.abort("cancel"));

// Going back to the message keeps the brief: nothing is lost until a new check replaces it.
const backBtn = $("back-to-brief");
$("start-over").addEventListener("click", () => {
  show("intake");
  backBtn.hidden = false;
  window.scrollTo({ top: 0 });
  els.input.focus();
  els.input.select(); // typing or pasting replaces the old message straight away
});
backBtn.addEventListener("click", () => {
  show("review");
  window.scrollTo({ top: 0 });
  $("review-title").focus({ preventScroll: true });
});

// Any change to the points counts as work worth keeping.
els.groups.addEventListener("input", () => { state.edited = true; });
els.groups.addEventListener("change", () => { state.edited = true; });
els.groups.addEventListener("click", (e) => { if (e.target.closest(".remove, .link-btn")) state.edited = true; });

// ---------- linking marks and points ----------
const pointEl = (id) => els.groups.querySelector(`.point[data-id="${id}"]`);
const markEls = (id) => document.querySelectorAll(`[data-for="${id}"]`);

function setActive(id, on) {
  markEls(id).forEach((m) => m.classList.toggle("active", on));
  pointEl(id)?.classList.toggle("active", on);
}

function goToPoint(id) {
  const it = state.items.find((x) => x.id === id);
  if (!it) return;
  if (state.filter !== "all" && !matchesFilter(it)) setFilter("all");
  const el = pointEl(id);
  if (!el) return;
  el.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "center" });
  els.groups.querySelectorAll(".point.flash").forEach((p) => p.classList.remove("flash"));
  void el.offsetWidth;
  el.classList.add("flash");
  (el.querySelector(".question-input:not([hidden])") || el.querySelector(".label-input"))?.focus({ preventScroll: true });
}

function wireLink(node, id, label) {
  node.dataset.for = id;
  node.setAttribute("role", "button");
  node.setAttribute("aria-label", `Go to point: ${label}`);
  node.addEventListener("mouseenter", () => setActive(id, true));
  node.addEventListener("mouseleave", () => setActive(id, false));
  node.addEventListener("focus", () => setActive(id, true));
  node.addEventListener("blur", () => setActive(id, false));
  node.addEventListener("click", () => goToPoint(id));
  node.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); goToPoint(id); }
  });
}

// ---------- review rendering ----------
function renderOriginal() {
  // Text nodes only: model output never becomes HTML.
  const ranges = [];
  for (const it of state.items) {
    if (!it.quote || it.category === "missing") continue;
    const r = locateQuote(it.quote, state.text);
    if (r) ranges.push({ start: r[0], end: r[1], it });
  }
  ranges.sort((a, b) => a.start - b.start || b.end - a.end);
  const frag = document.createDocumentFragment();
  let pos = 0, n = 0;
  for (const r of ranges) {
    if (r.start < pos) continue; // overlapping quotes: keep the first
    frag.append(document.createTextNode(state.text.slice(pos, r.start)));
    const m = document.createElement("mark");
    // A point the freelancer answered is not the client's confirmation: it gets its own mark.
    const kind = r.it.answered ? "Answered by you" : CATEGORY_LABEL[r.it.category];
    m.className = `m m-${r.it.answered ? "answered" : r.it.category}`;
    m.style.setProperty("--i", n++);
    m.tabIndex = 0;
    m.title = `${kind}: ${r.it.label}`;
    m.textContent = state.text.slice(r.start, r.end);
    wireLink(m, r.it.id, `${r.it.label} (${kind})`);
    frag.append(m);
    pos = r.end;
  }
  frag.append(document.createTextNode(state.text.slice(pos)));
  els.original.replaceChildren(frag);
}

function renderGaps() {
  const missing = state.items.filter((it) => it.category === "missing");
  els.gaps.hidden = !missing.length;
  els.gapList.replaceChildren(...missing.map((it) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "gap-pin";
    b.textContent = it.label || "Untitled";
    wireLink(b, it.id, `${it.label || "Untitled"} (Missing)`);
    return b;
  }));
}

const COLORS = { confirmed: "#3fcf8e", unclear: "#f5c400", missing: "#ff6fa6" };
function renderReadiness() {
  const c = countByCategory(state.items);
  const total = state.items.length || 1;
  els.meter.replaceChildren(...CATEGORIES.filter((k) => c[k]).map((k) => {
    const s = document.createElement("span");
    s.className = `s-${k}`;
    s.style.flexGrow = c[k];
    return s;
  }));
  els.meter.setAttribute("aria-label", `${c.confirmed} of ${total} points confirmed`);
  els.counts.setAttribute("aria-label", CATEGORIES.map((k) => `${c[k]} ${CATEGORY_LABEL[k].toLowerCase()}`).join(", "));
  els.counts.replaceChildren(...CATEGORIES.map((k) => {
    const p = document.createElement("span");
    const dot = document.createElement("span");
    dot.className = "dot";
    dot.style.background = COLORS[k];
    const b = document.createElement("b");
    b.textContent = c[k];
    p.append(dot, b, ` ${CATEGORY_LABEL[k].toLowerCase()}`);
    return p;
  }));
  const blockers = state.items.filter((it) => it.category !== "confirmed" && it.priority === "blocker").length;
  els.readiness.textContent = !state.items.length
    ? "No points left. Add one, or check another request."
    : blockers
    ? `Ask ${blockers} blocker question${blockers === 1 ? "" : "s"} before you quote.`
    : c.unclear + c.missing
      ? "No blockers left. You could quote now, with the open points as assumptions."
      : "Everything is confirmed. You're ready to quote.";

  const open = c.unclear + c.missing;
  document.querySelector('[data-count="all"]').textContent = state.items.length;
  document.querySelector('[data-count="open"]').textContent = open;
  document.querySelector('[data-count="confirmed"]').textContent = c.confirmed;
}

const GROUP_NOTE = {
  confirmed: "in their own words",
  unclear: "said, but open to more than one reading",
  missing: "never mentioned, so to be confirmed",
};

function autosize(ta) {
  ta.style.height = "auto";
  ta.style.height = `${ta.scrollHeight}px`;
}

function makePoint(it) {
  const node = els.tpl.content.firstElementChild.cloneNode(true);
  node.classList.add(it.category);
  node.dataset.id = it.id;
  node.addEventListener("mouseenter", () => markEls(it.id).forEach((m) => m.classList.add("active")));
  node.addEventListener("mouseleave", () => markEls(it.id).forEach((m) => m.classList.remove("active")));

  const label = node.querySelector(".label-input");
  label.value = it.label;
  label.addEventListener("input", () => {
    it.label = label.value;
    markEls(it.id).forEach((m) => {
      if (m.classList.contains("gap-pin")) m.textContent = it.label || "Untitled";
      m.title = it.label || "Untitled";
      m.setAttribute("aria-label", `Go to point: ${it.label || "Untitled"}`);
    });
    refreshReply();
  });

  const sel = node.querySelector(".prio-select");
  sel.value = it.priority;
  sel.className = `prio-select p-${it.priority}`;
  sel.addEventListener("change", () => {
    it.priority = sel.value;
    sel.className = `prio-select p-${it.priority}`;
    renderReadiness();
    refreshReply();
  });

  const detail = node.querySelector(".detail-input");
  detail.value = it.category === "missing" && !it.detail ? "To be confirmed" : it.detail;
  detail.addEventListener("input", () => { it.detail = detail.value; autosize(detail); });

  const quote = node.querySelector(".quote");
  if (it.quote) {
    quote.hidden = false;
    const m = document.createElement("mark");
    m.className = `m m-${it.answered ? "answered" : it.category}`;
    m.textContent = `“${it.quote}”`;
    quote.classList.toggle("was", Boolean(it.answered));
    quote.append(m);
  }

  // On a confirmed point only the quote is the client's; the detail is the AI's paraphrase.
  node.querySelector(".ai-wording").hidden = !(it.category === "confirmed" && it.quote && !it.answered);
  const note = node.querySelector(".downgrade");
  note.hidden = !it.downgraded || it.answered;
  if (it.downgraded) note.textContent = DOWNGRADE_NOTE[it.reason] || DOWNGRADE_NOTE.quote_missing;

  // The client answered in chat: move the point to Confirmed, and let it be reopened.
  const answerBtn = node.querySelector(".answer"), reopenBtn = node.querySelector(".reopen");
  answerBtn.hidden = it.category === "confirmed";
  reopenBtn.hidden = !it.answered;
  node.querySelector(".answered-note").hidden = !it.answered;
  answerBtn.setAttribute("aria-label", `Mark “${it.label}” as answered`);
  reopenBtn.setAttribute("aria-label", `Reopen “${it.label}”`);
  answerBtn.addEventListener("click", () => {
    it.before = { category: it.category, question: it.question, detail: it.detail };
    it.answered = true;
    it.category = "confirmed";
    it.question = "";
    it.detail = ""; // the old wording is kept in it.before for Reopen; the answer starts fresh
    renderReview();
    const d = els.groups.querySelector(`[data-id="${it.id}"] .detail-input`);
    if (d) { d.placeholder = "Write what the client answered"; d.focus(); }
    toast(`“${it.label}” moved to Confirmed. Add their answer.`);
  });
  reopenBtn.addEventListener("click", () => {
    const b = it.before || { category: "unclear", question: `Can you confirm the ${it.label.toLowerCase()}?`, detail: it.detail };
    Object.assign(it, b, { answered: false });
    delete it.before;
    renderReview();
    toast(`“${it.label}” is open again`);
  });

  const q = node.querySelector(".question-input");
  q.value = it.question;
  q.hidden = it.category === "confirmed";
  q.addEventListener("input", () => { it.question = q.value; autosize(q); refreshReply(); });

  node.querySelector(".remove").addEventListener("click", () => {
    if (node.classList.contains("leaving")) return; // a double click must not remove a second point
    node.classList.add("leaving");
    setTimeout(() => {
      const i = state.items.indexOf(it);
      if (i === -1) return;
      // Keep keyboard focus nearby: the next point's remove button, else Add a point.
      const order = [...els.groups.querySelectorAll(".point")].map((n) => Number(n.dataset.id));
      const nextId = order[order.indexOf(it.id) + 1] ?? order[order.indexOf(it.id) - 1];
      state.items.splice(i, 1);
      renderReview();
      const next = els.groups.querySelector(`.point[data-id="${nextId}"] .remove`);
      (next || $("add-point")).focus({ preventScroll: true });
      toast(`Removed “${it.label}”`);
    }, reduceMotion ? 0 : 220);
  });
  return node;
}

function matchesFilter(it) {
  if (state.filter === "open") return it.category !== "confirmed";
  if (state.filter === "confirmed") return it.category === "confirmed";
  return true;
}

function renderGroups() {
  const out = [];
  for (const cat of CATEGORIES) {
    const group = state.items.filter((it) => it.category === cat && matchesFilter(it));
    if (!group.length) continue;
    const sec = document.createElement("section");
    sec.className = "group";
    const h = document.createElement("h3");
    h.className = "group-title";
    h.append(CATEGORY_LABEL[cat]);
    const small = document.createElement("small");
    small.textContent = GROUP_NOTE[cat];
    h.append(small);
    sec.append(h, ...group.map(makePoint));
    out.push(sec);
  }
  if (!out.length) {
    const p = document.createElement("p");
    p.className = "empty-filter";
    p.textContent = state.filter === "confirmed" ? "Nothing is confirmed yet. Every point needs a question." : "Nothing left to ask.";
    out.push(p);
  }
  els.groups.replaceChildren(...out);
  els.groups.querySelectorAll("textarea").forEach(autosize);
}

function refreshReply() {
  studio.refresh();
}

function renderReview({ reveal = false } = {}) {
  // The summary is the AI's own words and is not checked against the message, so it says so.
  els.summary.textContent = state.summary ? `AI summary, not checked: ${state.summary}` : "";
  els.review.classList.toggle("reveal", reveal && !reduceMotion);
  renderOriginal();
  renderGaps();
  renderReadiness();
  renderGroups();
  refreshReply();
}

// tabs
const tabs = [...document.querySelectorAll(".tab")];
function setFilter(f) {
  state.filter = f;
  els.groups.setAttribute("aria-labelledby", `tab-${f}`);
  tabs.forEach((t) => {
    const on = t.dataset.filter === f;
    t.setAttribute("aria-selected", String(on));
    t.tabIndex = on ? 0 : -1;
  });
  els.review.classList.remove("reveal");
  renderGroups();
}
tabs.forEach((t, i) => {
  t.tabIndex = t.getAttribute("aria-selected") === "true" ? 0 : -1;
  t.addEventListener("click", () => setFilter(t.dataset.filter));
  t.addEventListener("keydown", (e) => {
    const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const next = tabs[(to + tabs.length) % tabs.length];
    setFilter(next.dataset.filter);
    next.focus();
  });
});

$("add-point").addEventListener("click", () => {
  const it = { id: state.nextId++, category: "missing", priority: "scope_risk", label: "New point", detail: "To be confirmed", quote: "", question: "Could you tell me what you'd like for this?", downgraded: false };
  state.items.push(it);
  state.edited = true;
  if (state.filter === "confirmed") setFilter("all");
  els.review.classList.remove("reveal");
  renderReview();
  const el = pointEl(it.id);
  el?.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "center" });
  el?.querySelector(".label-input").select();
});

window.addEventListener("resize", () => els.groups.querySelectorAll("textarea").forEach(autosize));

$("copy-brief").addEventListener("click", () =>
  copy(buildBriefText(state.items, { title: state.summary ? `Project brief\nAI summary (not checked against the message): ${state.summary}` : "Project brief" }), "Brief copied"));

