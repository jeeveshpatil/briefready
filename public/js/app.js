import {
  verifyItems, locateQuote, buildBriefText, buildClientReply, countByCategory,
  CATEGORIES, CATEGORY_LABEL,
} from "./brief.js";
import { SAMPLES } from "./samples.js";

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

// ---------- intake ----------
function updateCounter() {
  const n = els.input.value.length;
  els.counter.textContent = `${n} / ${MAX}`;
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
  if (text.length < 10) return showError("Paste the client's full message first. It needs at least a few words.");
  if (text.length > MAX) return showError(`That's ${text.length} characters. Trim it to under ${MAX}.`);
  if (!API) return showError("This copy of BriefReady isn't connected to its server (config.js has no API address).");

  els.analyze.disabled = true;
  show("loading");
  startLoadingText();
  try {
    const send = () => fetch(`${API}/analyze`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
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
    show("review");
    renderReview({ reveal: true });
    window.scrollTo({ top: 0 });
    $("review-title").focus({ preventScroll: true });
  } catch (err) {
    show("intake");
    showError(err instanceof TypeError
      ? "Couldn't reach the server. Check your connection and try again."
      : err.message);
  } finally {
    clearInterval(loadingTimer);
    els.analyze.disabled = false;
  }
});

$("start-over").addEventListener("click", () => {
  show("intake");
  window.scrollTo({ top: 0 });
  els.input.focus();
});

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
  el.querySelector(".question-input:not([hidden])")?.focus({ preventScroll: true });
}

function wireLink(node, id) {
  node.dataset.for = id;
  node.addEventListener("mouseenter", () => setActive(id, true));
  node.addEventListener("mouseleave", () => setActive(id, false));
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
    m.className = `m m-${r.it.category}`;
    m.style.setProperty("--i", n++);
    m.tabIndex = 0;
    m.title = `${CATEGORY_LABEL[r.it.category]}: ${r.it.label}`;
    m.textContent = state.text.slice(r.start, r.end);
    wireLink(m, r.it.id);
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
    wireLink(b, it.id);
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
    m.className = `m m-${it.category}`;
    m.textContent = `“${it.quote}”`;
    quote.append(m);
  }

  node.querySelector(".downgrade").hidden = !it.downgraded;

  const q = node.querySelector(".question-input");
  q.value = it.question;
  q.hidden = it.category === "confirmed";
  q.addEventListener("input", () => { it.question = q.value; autosize(q); refreshReply(); });

  node.querySelector(".remove").addEventListener("click", () => {
    node.classList.add("leaving");
    setTimeout(() => {
      state.items.splice(state.items.indexOf(it), 1);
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
  els.replyText.textContent = buildClientReply(state.items);
}

function renderReview({ reveal = false } = {}) {
  els.summary.textContent = state.summary;
  els.review.classList.toggle("reveal", reveal && !reduceMotion);
  renderOriginal();
  renderGaps();
  renderReadiness();
  renderGroups();
  refreshReply();
}

// tabs
function setFilter(f) {
  state.filter = f;
  document.querySelectorAll(".tab").forEach((t) => t.setAttribute("aria-selected", String(t.dataset.filter === f)));
  els.review.classList.remove("reveal");
  renderGroups();
}
document.querySelectorAll(".tab").forEach((t) => t.addEventListener("click", () => setFilter(t.dataset.filter)));

$("add-point").addEventListener("click", () => {
  const it = { id: state.nextId++, category: "missing", priority: "scope_risk", label: "New point", detail: "To be confirmed", quote: "", question: "", downgraded: false };
  state.items.push(it);
  if (state.filter === "confirmed") setFilter("all");
  els.review.classList.remove("reveal");
  renderReview();
  const el = pointEl(it.id);
  el?.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "center" });
  el?.querySelector(".label-input").select();
});

window.addEventListener("resize", () => els.groups.querySelectorAll("textarea").forEach(autosize));

// ---------- copy ----------
async function copy(text, okMsg) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.append(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    if (!ok) return toast("Copy didn't work. Select the text and copy it by hand.");
  }
  toast(okMsg);
}

$("copy-brief").addEventListener("click", () =>
  copy(buildBriefText(state.items, { title: state.summary ? `Project brief: ${state.summary}` : "Project brief" }), "Brief copied"));
$("copy-reply").addEventListener("click", () =>
  copy(buildClientReply(state.items), "Reply copied. Paste it into your chat."));

let toastTimer;
function toast(msg) {
  els.toast.textContent = msg;
  els.toast.hidden = false;
  els.toast.style.animation = "none";
  void els.toast.offsetWidth;
  els.toast.style.animation = "";
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (els.toast.hidden = true), 2400);
}
