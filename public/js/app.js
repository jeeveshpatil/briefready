import {
  verifyItems, locateQuote, buildBriefText, buildClientReply, countByCategory,
  CATEGORIES, CATEGORY_LABEL, guessTone, applyMerge, openBlockers,
} from "./brief.js";
import { SAMPLES, SAMPLE_REPLIES } from "./samples.js";
import { createStudio } from "./studio.js";
import { toast, hideToast, copy, confirmDialog } from "./ui.js";
import * as store from "./store.js";
import { checkFile, prepareImage, transcriptToText } from "./shot.js";
import { createScopeView } from "./scopeview.js";
import { LANGUAGES, createVoice } from "./voice.js";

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

// replies: the client's answers merged so far (Improvement 1); undo: snapshots before each merge.
const state = { text: "", summary: "", items: [], filter: "all", nextId: 1, replies: [], undo: [], sample: "", view: "intake", scopeMeta: null };
let storageOk = true;
const studio = createStudio({
  buildReply: (tone) => buildClientReply(state.items, { tone, round: state.replies.length }),
  hasUnsavedPoints: () => !storageOk && Boolean(state.edited || studio.handEdited),
  onChange: () => persistSoon(),
});
const scopeView = createScopeView({
  getState: () => state,
  onChange: () => persistSoon(),
  onBack: () => go("review"),
  onOpen: () => go("scope"),
});
let inflight = null; // AbortController of the running request

// "Skip the marks" links: move focus without touching the URL (the hash drives Back).
document.addEventListener("click", (e) => {
  const a = e.target.closest?.("a[data-skip]");
  if (!a) return;
  e.preventDefault();
  const target = document.getElementById(a.dataset.skip);
  target?.focus({ preventScroll: true });
  target?.scrollIntoView({ block: "center" });
});

// ---------- saving in this browser ----------
function snapshot() {
  return {
    view: state.view, text: state.text, summary: state.summary, items: state.items, nextId: state.nextId,
    replies: state.replies, edited: Boolean(state.edited), sample: state.sample,
    draft: els.input.value, mergeDraft: $("merge-input").value,
    reply: studio.snapshot(), scopeMeta: state.scopeMeta,
    // The last few merges stay undoable after a refresh, with their summary.
    undo: state.undo.slice(-3), mergeReport: merge.report.hidden ? "" : merge.reportText.textContent,
  };
}
// Only a page that changed something saves, so an idle second tab (or the page
// being reloaded) never overwrites work saved by another.
let dirty = false;
function persist() {
  if (!dirty) return;
  dirty = false;
  if (!state.items.length && !els.input.value.trim() && !$("merge-input").value.trim()) { store.clear(); return; }
  storageOk = store.save(snapshot());
}
let persistTimer;
function persistSoon() {
  dirty = true;
  clearTimeout(persistTimer);
  persistTimer = setTimeout(persist, 250);
}
// Every edit anywhere on the page is saved a moment later (after its own handler has run).
["input", "change", "click"].forEach((ev) => document.addEventListener(ev, persistSoon));
window.addEventListener("pagehide", persist);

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

// ---------- language and voice typing ----------
const langSelect = $("lang");
for (const [code, name] of LANGUAGES) langSelect.add(new Option(`${name} (${code})`, code));
try {
  const saved = localStorage.getItem("briefready-lang");
  if (saved && [...langSelect.options].some((o) => o.value === saved)) langSelect.value = saved;
} catch { /* storage blocked: keep Auto-detect */ }
langSelect.addEventListener("change", () => { try { localStorage.setItem("briefready-lang", langSelect.value); } catch { /* ignore */ } });
const voice = createVoice({
  button: $("voice-btn"),
  status: $("voice-status"),
  textarea: els.input,
  getLang: () => langSelect.value,
  onChange: () => els.input.dispatchEvent(new Event("input")),
});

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
  if (section !== state.view) hideToast(); // a toast about the last screen never covers the next one
  els.intake.hidden = section !== "intake";
  els.loading.hidden = section !== "loading";
  els.review.hidden = section !== "review";
  $("scope").hidden = section !== "scope";
  document.body.classList.toggle("reviewing", section === "review");
  if (section !== "loading") state.view = section;
}

// The browser's Back button moves between the message, the brief and the scope.
const HASH = { intake: "", review: "#brief", scope: "#scope" };
function go(view, { push = true, focus = true } = {}) {
  if (view === "review" && !state.items.length) view = "intake";
  if (view === "scope" && !scopeView.ready()) view = state.items.length ? "review" : "intake";
  show(view);
  backBtn.hidden = !(view === "intake" && state.items.length);
  if (view === "review") renderReview();
  if (view === "scope") scopeView.open();
  const want = HASH[view];
  if (push && location.hash !== want) history.pushState({ view }, "", want || location.pathname + location.search);
  window.scrollTo({ top: 0 });
  if (!focus) return;
  if (view === "review") $("review-title").focus({ preventScroll: true });
  else if (view === "scope") $("scope-title").focus({ preventScroll: true });
  else els.input.focus({ preventScroll: true });
  persistSoon();
}
window.addEventListener("popstate", () => {
  const view = location.hash === "#scope" ? "scope" : location.hash === "#brief" ? "review" : "intake";
  if (inflight) inflight.abort("cancel");
  go(view, { push: false });
});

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
  if (inflight) return; // one request at a time, whatever was pressed twice
  const text = els.input.value.trim();
  if (!text) return showError("Paste the client's full message first.");
  if (text.length < 10) return showError(`That's only ${text.length} characters. Paste the whole message (at least 10).`);
  if (text.length > MAX) return showError(`That's ${text.length} characters. Trim it to under ${MAX}.`);
  if (!API) return showError("This copy of BriefReady isn't connected to its server (config.js has no API address).");

  if (state.items.length && (studio.handEdited || state.edited || state.replies.length)) {
    const ok = await confirmDialog({
      title: "Replace your current brief?",
      body: "Checking this message makes a new brief and reply. Your edited points and reply will be replaced. Copy or send them first if you still need them.",
      ok: "Check and replace",
    });
    if (!ok) return;
  }
  els.analyze.disabled = true;
  voice.stop();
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
      body: JSON.stringify(langSelect.value === "auto" ? { text } : { text, lang: langSelect.value }),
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
    state.replies = [];
    state.undo = [];
    state.scopeMeta = null;
    state.sample = Object.keys(SAMPLES).find((k) => SAMPLES[k].trim() === text) || "";
    resetMergeUi();
    studio.start(guessTone(text));
    go("review", { focus: false });
    renderReview({ reveal: true });
    $("review-title").focus({ preventScroll: true });
    dirty = true;
    persist();
  } catch (err) {
    show("intake");
    backBtn.hidden = !state.items.length;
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
  go("intake");
  els.input.select(); // typing or pasting replaces the old message straight away
});
backBtn.addEventListener("click", () => go("review"));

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
// round 0 is the first message; round n is the client's n-th reply.
function markedText(source, round) {
  // Text nodes only: model output never becomes HTML.
  const ranges = [];
  for (const it of state.items) {
    if (!it.quote || it.category === "missing" || (it.round || 0) !== round) continue;
    const r = locateQuote(it.quote, source);
    if (r) ranges.push({ start: r[0], end: r[1], it });
  }
  ranges.sort((a, b) => a.start - b.start || b.end - a.end);
  const frag = document.createDocumentFragment();
  let pos = 0, n = 0;
  for (const r of ranges) {
    if (r.start < pos) continue; // overlapping quotes: keep the first
    frag.append(document.createTextNode(source.slice(pos, r.start)));
    const m = document.createElement("mark");
    // A point the freelancer answered is not the client's confirmation: it gets its own mark.
    const kind = r.it.answered ? "Answered by you" : CATEGORY_LABEL[r.it.category];
    m.className = `m m-${r.it.answered ? "answered" : r.it.category}`;
    m.style.setProperty("--i", n++);
    m.tabIndex = 0;
    m.title = `${kind}: ${r.it.label}`;
    m.textContent = source.slice(r.start, r.end);
    wireLink(m, r.it.id, `${r.it.label} (${kind})`);
    frag.append(m);
    pos = r.end;
  }
  frag.append(document.createTextNode(source.slice(pos)));
  return frag;
}

function renderOriginal() {
  els.original.replaceChildren(markedText(state.text, 0));
  $("replies").replaceChildren(...state.replies.map((reply, i) => {
    const wrap = document.createElement("div");
    wrap.className = "reply-round";
    const th = document.createElement("div");
    th.className = "thread";
    const who = document.createElement("span");
    who.className = "who";
    who.textContent = `Client's reply${state.replies.length > 1 ? ` ${i + 1}` : ""}`;
    th.append(who);
    const b = document.createElement("div");
    b.className = "bubble bubble-in original";
    b.tabIndex = 0;
    b.setAttribute("role", "region");
    b.setAttribute("aria-label", `The client's reply${state.replies.length > 1 ? ` ${i + 1}` : ""}, with marks`);
    b.append(markedText(reply, i + 1));
    wrap.append(th, b);
    return wrap;
  }));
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
  els.readiness.textContent = blockers
    ? `Ask ${blockers} blocker question${blockers === 1 ? "" : "s"} before you quote.`
    : c.unclear + c.missing
      ? "No blockers left. You can quote now, with the open points listed as still to agree."
      : "Everything is confirmed. You're ready to quote.";

  scopeView.renderGate();
  renderJourney(blockers);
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

  // Every per-point control names its point, so screen readers can tell them apart.
  const named = (sel, text) => node.querySelector(sel)?.setAttribute("aria-label", `${text} “${it.label || "Untitled"}”`);
  named(".label-input", "Name of point");
  named(".prio-select", "Priority of");
  named(".detail-input", "Detail of");
  named(".question-input", "Question for the client about");
  named(".remove", "Remove");
  const label = node.querySelector(".label-input");
  label.value = it.label;
  label.addEventListener("input", () => {
    it.label = label.value;
    markEls(it.id).forEach((m) => { if (m.classList.contains("gap-pin")) m.textContent = it.label || "Untitled"; });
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
    quote.classList.toggle("from-reply", !it.answered && Boolean(it.round));
    quote.append(m);
  }

  const note = node.querySelector(".downgrade");
  if (it.mergeNote && it.category !== "confirmed") {
    note.textContent = it.mergeNote;
    note.hidden = false;
  } else {
    note.hidden = !it.downgraded || it.answered;
  }

  // The client answered in chat: move the point to Confirmed, and let it be reopened.
  const answerBtn = node.querySelector(".answer"), reopenBtn = node.querySelector(".reopen");
  answerBtn.hidden = it.category === "confirmed";
  reopenBtn.hidden = !it.answered;
  node.querySelector(".answered-note").hidden = !it.answered;
  answerBtn.setAttribute("aria-label", `Mark “${it.label}” as answered`);
  reopenBtn.setAttribute("aria-label", `Reopen “${it.label}”`);
  answerBtn.addEventListener("click", () => {
    it.before = { category: it.category, question: it.question, detail: it.detail, quote: it.quote, round: it.round || 0 };
    it.answered = true;
    it.category = "confirmed";
    it.question = "";
    it.detail = ""; // the old wording is kept in it.before for Reopen; the answer starts fresh
    it.quote = ""; // their earlier vague words are not the answer
    renderReview();
    const d = els.groups.querySelector(`[data-id="${it.id}"] .detail-input`);
    if (d) { d.placeholder = "Write what the client answered"; d.focus(); }
    toast(`“${it.label}” moved to Confirmed. Add their answer.`);
  });
  reopenBtn.addEventListener("click", () => {
    const b = it.before || { category: "unclear", question: `Can you confirm the ${it.label.toLowerCase()}?`, detail: it.detail };
    Object.assign(it, b, { answered: false, detail: it.detail || b.detail, quote: b.quote ?? it.quote ?? "", round: b.round || 0 });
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
      state.items.splice(i, 1);
      renderReview();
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
  els.summary.textContent = state.summary;
  renderMergePanel();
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
  copy(buildBriefText(state.items, { title: state.summary ? `Project brief: ${state.summary}` : "Project brief" }), "Brief copied"));


// The three steps of the journey, so a first-time user always sees what comes next.
function renderJourney(blockers) {
  const steps = Object.fromEntries([...document.querySelectorAll("#journey li")].map((li) => [li.dataset.step, li]));
  const ready = scopeView.ready();
  const set = (li, st) => {
    li.dataset.state = st;
    if (st === "current") li.setAttribute("aria-current", "step"); else li.removeAttribute("aria-current");
  };
  set(steps.brief, state.replies.length || ready ? "done" : "current");
  set(steps.answers, ready ? "done" : state.replies.length ? "current" : "next");
  set(steps.scope, ready ? "current" : "next");
  const n = state.replies.length;
  steps.answers.querySelector(".j-text").textContent = n ? `Their answers (${n} ${n === 1 ? "reply" : "replies"})` : blockers ? `Their answers (${blockers} blocker${blockers === 1 ? "" : "s"} to ask)` : "Their answers";
}

// ---------- Improvement 1: merge the client's reply ----------
const merge = {
  details: $("merge"), form: $("merge-form"), input: $("merge-input"), go: $("merge-go"),
  counter: $("merge-counter"), error: $("merge-error"), sample: $("merge-sample"),
  report: $("merge-report"), reportText: $("merge-report-text"), undo: $("merge-undo"),
};
const MAX_REPLY = 3000;
let mergeInflight = null;

function mergeError(msg) {
  merge.error.textContent = msg;
  merge.error.hidden = !msg;
}
function updateMergeCounter() {
  const n = merge.input.value.length;
  merge.counter.textContent = n > MAX_REPLY ? `${n} / ${MAX_REPLY}: ${n - MAX_REPLY} too many` : `${n} / ${MAX_REPLY}`;
  merge.counter.classList.toggle("over", n > MAX_REPLY);
}
merge.input.addEventListener("input", () => { updateMergeCounter(); mergeError(""); });
merge.input.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); merge.form.requestSubmit(); }
});
merge.sample.addEventListener("click", () => {
  merge.input.value = SAMPLE_REPLIES[state.sample] || "";
  updateMergeCounter();
  mergeError("");
  merge.input.focus();
});

function resetMergeUi() {
  merge.input.value = "";
  merge.details.open = false;
  merge.report.hidden = true;
  mergeError("");
  updateMergeCounter();
}

function renderMergePanel() {
  const open = state.items.filter((it) => it.category !== "confirmed").length;
  merge.details.hidden = !open;
  merge.sample.hidden = !(state.sample && SAMPLE_REPLIES[state.sample] && state.replies.length === 0);
  merge.undo.hidden = !state.undo.length;
}

merge.form.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (mergeInflight) return;
  const reply = merge.input.value.trim();
  const open = state.items.filter((it) => it.category !== "confirmed");
  if (!open.length) return mergeError("Every point is already confirmed. Nothing to update.");
  if (reply.length < 2) return mergeError("Paste what the client answered first.");
  if (reply.length > MAX_REPLY) return mergeError(`That's ${reply.length} characters. Trim it to under ${MAX_REPLY}.`);
  if (state.replies.some((r) => r.trim() === reply)) return mergeError("You've already added this reply. Paste their newest answer.");

  mergeInflight = new AbortController();
  const giveUp = setTimeout(() => mergeInflight?.abort("timeout"), 70_000);
  merge.go.disabled = true;
  merge.input.readOnly = true;
  const label = merge.go.textContent;
  merge.go.textContent = "Reading their reply…";
  mergeError("");
  try {
    const send = () => fetch(`${API}/merge`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        original: state.text,
        reply,
        points: open.map((it) => ({ id: String(it.id), label: it.label, question: it.question })),
      }),
      signal: mergeInflight.signal,
    });
    let res = await send();
    if (res.status === 503) {
      merge.go.textContent = "Google's AI is busy, trying again…";
      await new Promise((r) => setTimeout(r, 4000));
      res = await send();
    }
    let data = null;
    try { data = await res.json(); } catch { /* handled below */ }
    if (!res.ok || !data || data.error) throw new Error(data?.error?.message || `The server answered with an error (${res.status}). Try again.`);

    const round = state.replies.length + 1;
    const before = { items: structuredClone(state.items), replies: [...state.replies], nextId: state.nextId, reply: studio.snapshot() };
    const { items, report } = applyMerge(state.items, data, reply, round);
    report.openBefore = open.length;
    state.items = items.map((it) => (it.id ? it : { ...it, id: state.nextId++ }));
    state.replies.push(reply);
    state.undo.push(before);
    state.edited = true;
    merge.input.value = "";
    updateMergeCounter();
    merge.details.open = false;
    studio.start(guessTone(state.text)); // the follow-up reply asks only what is still open
    renderReview();
    showMergeReport(report);
    merge.reportText.focus({ preventScroll: true }); // keyboard users land on what changed
    dirty = true;
    persist();
  } catch (err) {
    const reason = mergeInflight?.signal.aborted ? mergeInflight.signal.reason : null;
    mergeError(reason === "timeout" ? "The AI is taking too long right now. Their reply is still here, so try again in a minute."
      : reason === "cancel" ? ""
      : err instanceof TypeError ? "Couldn't reach the server. Check your connection and try again."
      : err.message);
  } finally {
    clearTimeout(giveUp);
    mergeInflight = null;
    merge.go.disabled = false;
    merge.input.readOnly = false;
    merge.go.textContent = label;
  }
});

function plural(n, one, many = `${one}s`) { return `${n} ${n === 1 ? one : many}`; }
function showMergeReport(r) {
  const left = state.items.filter((it) => it.category !== "confirmed").length;
  const parts = [];
  parts.push(r.answered.length ? `${plural(r.answered.length, "point")} answered in their words (${r.answered.join(", ")}).` : "Their reply didn't settle any point in their own words.");
  if (r.vague.length) parts.push(`${r.vague.length} still vague.`);
  if (r.rejected.length) parts.push(`${r.rejected.length} the AI thought were answered, but the words aren't in the reply, so they stay open.`);
  if (r.added.length) parts.push(`New in the reply: ${r.added.join(", ")}.`);
  parts.push(!left ? "Nothing left to ask." : r.openBefore != null && left < r.openBefore ? `Your follow-up reply now asks only ${plural(left, "question")}.` : `Your follow-up reply still asks ${plural(left, "question")}.`);
  merge.reportText.textContent = parts.join(" ");
  merge.report.hidden = false;
  merge.undo.hidden = false;
  // No toast: focus moves to this summary, which says the same thing without covering the page.
  merge.report.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "nearest" });
}

merge.undo.addEventListener("click", () => {
  const prev = state.undo.pop();
  if (!prev) return;
  const undone = state.replies[state.replies.length - 1] || "";
  Object.assign(state, { items: prev.items, replies: prev.replies, nextId: prev.nextId });
  if (!studio.restore(prev.reply)) studio.start(guessTone(state.text));
  merge.report.hidden = true;
  merge.input.value = undone;
  updateMergeCounter();
  merge.details.open = true;
  renderReview();
  dirty = true;
  persist();
  toast("Update undone. Their reply is back in the box.");
});

// ---------- Improvement 2: screenshot input ----------
const shot = {
  btn: $("shot-btn"), input: $("shot-input"), note: $("shot-note"), text: $("shot-text"),
  thumb: $("shot-thumb"), include: $("shot-include"), clear: $("shot-clear"), last: null,
};
shot.btn.addEventListener("click", () => shot.input.click());
shot.input.addEventListener("change", () => {
  const f = shot.input.files?.[0];
  shot.input.value = ""; // choosing the same file again still works
  if (f) readScreenshot(f);
});
// Paste an image straight into the message box, or drop it on the composer.
els.input.addEventListener("paste", (e) => {
  const f = [...(e.clipboardData?.files || [])].find((x) => x.type.startsWith("image/"));
  if (f) { e.preventDefault(); readScreenshot(f); }
});
els.form.addEventListener("dragover", (e) => {
  if ([...(e.dataTransfer?.items || [])].some((i) => i.kind === "file")) { e.preventDefault(); els.form.classList.add("dropping"); }
});
els.form.addEventListener("dragleave", (e) => { if (!els.form.contains(e.relatedTarget)) els.form.classList.remove("dropping"); });
els.form.addEventListener("drop", (e) => {
  els.form.classList.remove("dropping");
  const f = [...(e.dataTransfer?.files || [])][0];
  if (!f) return;
  e.preventDefault();
  readScreenshot(f);
});

async function readScreenshot(file) {
  if (inflight) return;
  const problem = checkFile(file);
  if (problem) { showError(problem); return; }
  if (!API) return showError("This copy of BriefReady isn't connected to its server (config.js has no API address).");
  showError("");
  show("loading");
  $("cancel").focus();
  els.loadingText.textContent = "Reading your screenshot…";
  inflight = new AbortController();
  const giveUp = setTimeout(() => inflight?.abort("timeout"), 70_000);
  try {
    const img = await prepareImage(file);
    if (inflight.signal.aborted) throw new Error("cancelled");
    els.loadingText.textContent = "Reading the messages in your screenshot…";
    const send = () => fetch(`${API}/extract`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mimeType: img.mimeType, image: img.base64 }),
      signal: inflight.signal,
    });
    let res = await send();
    if (res.status === 503) {
      els.loadingText.textContent = "Google's AI is busy. Trying again in a few seconds…";
      await new Promise((r) => setTimeout(r, 4000));
      res = await send();
    }
    let data = null;
    try { data = await res.json(); } catch { /* handled below */ }
    if (!res.ok || !data || data.error) throw new Error(data?.error?.message || `The server answered with an error (${res.status}). Try again.`);
    const { text, mine, kept } = transcriptToText(data.messages);
    if (!kept) {
      throw new Error(data.note ? `No client messages found in that image. ${data.note}` : "No client messages found in that image. Try a screenshot that shows their messages.");
    }
    shot.last = { messages: data.messages, thumb: img.thumb, includeMine: false, note: data.note || "" };
    setShotText(text.slice(0, MAX));
    showShotNote(mine);
    show("intake");
    backBtn.hidden = !state.items.length;
    els.input.focus({ preventScroll: true });
    els.input.setSelectionRange(0, 0);
    els.input.scrollTop = 0;
    // Show the text and the "check it" note together, with Check this request in view.
    els.form.scrollIntoView({ behavior: "auto", block: "start" });
  } catch (err) {
    show("intake");
    backBtn.hidden = !state.items.length;
    const reason = inflight?.signal.aborted ? inflight.signal.reason : null;
    if (reason === "cancel") showError("");
    else if (reason === "timeout") showError("Reading the screenshot is taking too long. Try again, or paste the text instead.");
    else showError(err instanceof TypeError ? "Couldn't reach the server. Check your connection and try again." : err.message);
  } finally {
    clearTimeout(giveUp);
    inflight = null;
  }
}

function setShotText(text) {
  els.input.value = text;
  updateCounter();
  document.querySelectorAll(".chip.loaded").forEach((c) => c.classList.remove("loaded"));
  persistSoon();
}

function showShotNote(mine) {
  const s = shot.last;
  shot.thumb.hidden = !s.thumb;
  if (s.thumb) shot.thumb.src = s.thumb;
  const lines = ["Read from your screenshot. Check the words match before you press Check: every quote is checked against this text."];
  if (mine && !s.includeMine) lines.push(`Left out ${plural(mine, "message")} you sent, so only the client's words count.`);
  if (s.note) lines.push(s.note);
  shot.text.textContent = lines.join(" ");
  shot.include.hidden = !mine;
  shot.include.textContent = s.includeMine ? "Leave out my messages" : "Include my messages too";
  shot.note.hidden = false;
  els.input.classList.add("from-shot");
}
shot.include.addEventListener("click", () => {
  if (!shot.last) return;
  shot.last.includeMine = !shot.last.includeMine;
  const { text, mine } = transcriptToText(shot.last.messages, { includeMine: shot.last.includeMine });
  setShotText(text.slice(0, MAX));
  showShotNote(mine);
});
shot.clear.addEventListener("click", () => {
  shot.last = null;
  shot.note.hidden = true;
  els.input.classList.remove("from-shot");
  setShotText("");
  els.input.focus();
});
// Typing a new message (or loading a sample) means the screenshot note no longer applies once the box is empty.
els.input.addEventListener("input", () => { if (!els.input.value.trim()) { shot.note.hidden = true; els.input.classList.remove("from-shot"); } });
document.querySelectorAll("[data-sample]").forEach((b) => b.addEventListener("click", () => { shot.last = null; shot.note.hidden = true; els.input.classList.remove("from-shot"); }));

// ---------- start fresh / restore ----------
$("start-fresh").addEventListener("click", async () => {
  const ok = await confirmDialog({
    title: "Start fresh?",
    body: "This deletes the brief, the client's replies and your reply from this browser. Copy anything you still need first.",
    ok: "Delete and start fresh",
  });
  if (!ok) return;
  store.clear();
  Object.assign(state, { text: "", summary: "", items: [], filter: "all", replies: [], undo: [], sample: "", scopeMeta: null, edited: false });
  els.input.value = "";
  updateCounter();
  resetMergeUi();
  shot.note.hidden = true;
  go("intake");
  toast("Started fresh. Nothing is saved now.");
});

// Re-check saved points on the way in: a saved Confirmed must still quote the saved text.
function cleanItems(raw, sources, next) {
  const items = (Array.isArray(raw) ? raw : []).filter((it) => it && typeof it === "object" && CATEGORIES.includes(it.category)).slice(0, 80).map((it) => {
    const id = Number.isInteger(it.id) ? it.id : next++;
    const round = Number.isInteger(it.round) && it.round >= 0 && it.round < sources.length ? it.round : 0;
    const quoteOk = !it.quote || Boolean(locateQuote(it.quote, sources[round]));
    const clean = {
      id, category: it.category, priority: ["blocker", "scope_risk", "nice_to_have"].includes(it.priority) ? it.priority : "scope_risk",
      label: String(it.label ?? "").slice(0, 60), detail: String(it.detail ?? "").slice(0, 300), quote: quoteOk ? String(it.quote ?? "").slice(0, 300) : "",
      question: String(it.question ?? "").slice(0, 300), downgraded: Boolean(it.downgraded), answered: Boolean(it.answered), round,
      mergeNote: String(it.mergeNote ?? "").slice(0, 300), added: Boolean(it.added),
    };
    if (it.before && typeof it.before === "object") clean.before = it.before;
    if (clean.category === "confirmed" && !clean.answered && !quoteOk) { clean.category = "unclear"; clean.downgraded = true; }
    return clean;
  });
  return { items, next };
}

function restore() {
  const saved = store.load();
  if (!saved) return;
  if (typeof saved.draft === "string") { els.input.value = saved.draft.slice(0, 20000); updateCounter(); }
  if (typeof saved.mergeDraft === "string") { merge.input.value = saved.mergeDraft.slice(0, 3500); updateMergeCounter(); }
  if (!saved.items?.length || typeof saved.text !== "string") return;
  // Re-check every point on the way in: a saved Confirmed must still quote the saved text.
  const sources = [saved.text, ...(Array.isArray(saved.replies) ? saved.replies.filter((r) => typeof r === "string") : [])];
  state.text = saved.text;
  state.summary = typeof saved.summary === "string" ? saved.summary : "";
  state.replies = sources.slice(1);
  const cleaned = cleanItems(saved.items, sources, Number.isInteger(saved.nextId) ? saved.nextId : 1);
  state.items = cleaned.items;
  const next = cleaned.next;
  state.nextId = Math.max(next, ...state.items.map((it) => it.id + 1));
  if (!state.items.length) return;
  state.edited = Boolean(saved.edited);
  state.sample = typeof saved.sample === "string" && SAMPLES[saved.sample] ? saved.sample : "";
  state.scopeMeta = saved.scopeMeta && typeof saved.scopeMeta === "object" ? saved.scopeMeta : null;
  if (!studio.restore(saved.reply)) studio.start(guessTone(state.text));
  // Undo snapshots are checked the same way; one that doesn't fit is dropped.
  state.undo = (Array.isArray(saved.undo) ? saved.undo : []).slice(-3).flatMap((u) => {
    if (!u || typeof u !== "object" || !Array.isArray(u.replies) || !u.replies.every((r) => typeof r === "string")) return [];
    if (u.replies.length >= state.replies.length) return [];
    const c = cleanItems(u.items, [state.text, ...u.replies], Number.isInteger(u.nextId) ? u.nextId : state.nextId);
    if (!c.items.length) return [];
    return [{ items: c.items, replies: u.replies, nextId: Math.max(c.next, ...c.items.map((it) => it.id + 1)), reply: u.reply }];
  });
  if (state.undo.length && typeof saved.mergeReport === "string" && saved.mergeReport) {
    merge.reportText.textContent = saved.mergeReport.slice(0, 600);
    merge.report.hidden = false;
  }
  const view = ["review", "scope"].includes(saved.view) ? saved.view : "intake";
  go(view, { push: false, focus: false });
  history.replaceState({ view: state.view }, "", HASH[state.view] || location.pathname + location.search);
  toast("Restored your brief from this browser");
}
restore();
