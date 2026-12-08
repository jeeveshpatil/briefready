import {
  verifyItems, locateQuote, buildBriefText, buildClientReply, countByCategory,
  CATEGORIES, CATEGORY_LABEL,
} from "./brief.js";
import { SAMPLES } from "./samples.js";
import { ReplyDraft, countWords, countChars, sendLinks, timeAgo, firstDifference } from "./editor.js";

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

const state = { text: "", summary: "", items: [], filter: "all", nextId: 1, draft: null, pointsChanged: false, mode: "edit" };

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
    // The reply as first written from the AI's points. This copy never changes.
    state.draft = new ReplyDraft(buildClientReply(state.items));
    state.pointsChanged = false;
    setMode("edit", { animate: false });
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

$("start-over").addEventListener("click", async () => {
  if (state.draft?.handEdited) {
    const ok = await confirmDialog({
      title: "Check another request?",
      body: "Your edited reply will be replaced by a new one when you check another request. Copy or send it first if you still need it.",
      ok: "Check another request",
    });
    if (!ok) return;
  }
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
  const d = state.draft;
  if (!d) return;
  const built = buildClientReply(state.items);
  if (d.handEdited) {
    // Never overwrite the person's own wording. Offer to rewrite instead.
    if (built !== d.value) state.pointsChanged = true;
  } else {
    d.edit(built, { source: "points" });
  }
  renderEditor();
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

window.addEventListener("resize", () => {
  els.groups.querySelectorAll("textarea").forEach(autosize);
  if (state.mode === "edit" && state.draft) sizeEditor();
});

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
// ---------- reply editor ----------
const ed = {
  studio: $("studio"), editor: $("reply-editor"), preview: $("reply-preview"), status: $("reply-status"),
  meta: $("reply-meta"), words: $("word-count"), chars: $("char-count"), state: $("edit-state"),
  rebuild: $("rebuild-note"), menu: $("send-menu"), wa: $("send-whatsapp"), mail: $("send-email"), share: $("send-share"),
};
const actions = (name) => document.querySelectorAll(`[data-action="${name}"]`);
const on = (name, fn) => actions(name).forEach((b) => b.addEventListener("click", fn));

function sizeEditor() {
  ed.editor.style.height = "auto";
  ed.editor.style.height = `${ed.editor.scrollHeight + 2}px`;
}

function renderEditor({ caret } = {}) {
  const d = state.draft;
  if (!d) return;
  const text = d.value;
  if (ed.editor.value !== text) {
    const at = caret ?? firstDifference(ed.editor.value, text);
    ed.editor.value = text;
    if (document.activeElement === ed.editor) ed.editor.setSelectionRange(at, at);
  }
  els.replyText.textContent = text || "Nothing to send yet.";
  els.replyText.classList.toggle("empty", !text.trim());
  sizeEditor();

  const modified = d.isModified;
  ed.status.dataset.state = modified ? "edited" : "original";
  ed.status.textContent = modified ? "Edited" : "Original";
  ed.studio.classList.toggle("is-modified", modified);
  updateMeta();

  const w = countWords(text), c = countChars(text);
  ed.words.textContent = `${w} word${w === 1 ? "" : "s"}`;
  ed.chars.textContent = `${c} character${c === 1 ? "" : "s"}`;

  ed.state.classList.toggle("warn", d.isEmpty);
  ed.state.textContent = d.isEmpty
    ? "The reply is empty. Write something, or revert to the original."
    : state.mode === "preview" ? "Previewing. This is what will be sent."
    : d.handEdited ? "Your edits are kept. Send or copy uses this version." : "Follows your points until you type in it.";

  actions("undo").forEach((b) => (b.disabled = !d.canUndo));
  actions("redo").forEach((b) => (b.disabled = !d.canRedo));
  actions("revert").forEach((b) => (b.disabled = !modified && !d.handEdited));
  ["copy", "send"].forEach((a) => actions(a).forEach((b) => (b.disabled = d.isEmpty)));
  ed.rebuild.hidden = !(d.handEdited && state.pointsChanged);

  const links = sendLinks(text);
  ed.wa.href = links.whatsapp;
  ed.mail.href = links.email;
}

function updateMeta() {
  const d = state.draft;
  if (!d) return;
  ed.meta.textContent = d.isModified
    ? `Edited ${timeAgo(d.changedAt)}. The original is kept, so you can go back to it at any time.`
    : "Written from your points. Click the text to change anything.";
}
setInterval(updateMeta, 30_000);

ed.editor.addEventListener("input", () => {
  if (!state.draft) return;
  state.draft.edit(ed.editor.value, { source: "user" });
  renderEditor();
});

function undo() { if (state.draft?.undo()) afterHistoryMove(); }
function redo() { if (state.draft?.redo()) afterHistoryMove(); }
function afterHistoryMove() {
  if (!state.draft.handEdited) state.pointsChanged = false;
  renderEditor();
}
on("undo", undo);
on("redo", redo);

on("rebuild", () => {
  state.draft.rebuild(buildClientReply(state.items));
  state.pointsChanged = false;
  renderEditor();
  toast("Reply rewritten from your points. Undo brings your version back.");
});

on("revert", async () => {
  const d = state.draft;
  if (!d) return;
  if (d.isModified) {
    const ok = await confirmDialog({
      title: "Revert to the original reply?",
      body: "Your edits will be replaced by the reply exactly as the AI first wrote it. You can still get them back with Undo.",
      ok: "Revert to original",
    });
    if (!ok) return;
  }
  d.revert();
  state.pointsChanged = false;
  renderEditor({ caret: 0 });
  toast("Back to the original reply");
});

function setMode(mode, { animate = true } = {}) {
  state.mode = mode;
  const preview = mode === "preview";
  ed.studio.dataset.mode = mode;
  ed.editor.hidden = preview;
  ed.preview.hidden = !preview;
  actions("mode-edit").forEach((b) => b.setAttribute("aria-pressed", String(!preview)));
  actions("mode-preview").forEach((b) => b.setAttribute("aria-pressed", String(preview)));
  actions("mode-toggle").forEach((b) => {
    b.setAttribute("aria-pressed", String(preview));
    b.setAttribute("aria-label", preview ? "Back to editing" : "Preview");
  });
  const shown = preview ? ed.preview : ed.editor;
  if (animate && !reduceMotion) {
    shown.classList.remove("swap-in");
    void shown.offsetWidth;
    shown.classList.add("swap-in");
  }
  if (!preview) sizeEditor();
  if (state.draft) renderEditor();
}
on("mode-edit", () => { setMode("edit"); ed.editor.focus(); });
on("mode-preview", () => setMode("preview"));
on("mode-toggle", () => setMode(state.mode === "preview" ? "edit" : "preview"));

// Keyboard: our own undo history (it also covers revert and rewrite), and Ctrl+E for preview.
ed.studio.addEventListener("keydown", (e) => {
  const mod = e.ctrlKey || e.metaKey;
  if (!mod || e.altKey) return;
  const k = e.key.toLowerCase();
  if (k === "z" && !e.shiftKey) { e.preventDefault(); undo(); }
  else if ((k === "z" && e.shiftKey) || k === "y") { e.preventDefault(); redo(); }
  else if (k === "e") {
    e.preventDefault();
    setMode(state.mode === "preview" ? "edit" : "preview");
    if (state.mode === "edit") ed.editor.focus();
    else ed.studio.querySelector('[data-action="mode-preview"]').focus();
  }
});

on("copy", () => {
  const d = state.draft;
  if (!d || d.isEmpty) return;
  copy(d.value, "Reply copied. Paste it into your chat.");
});

// Send menu. Every link is rebuilt from the latest text on each change (renderEditor),
// and again at the moment it is opened.
let menuOpener = null;
function openMenu(btn) {
  renderEditor();
  menuOpener = btn;
  ed.menu.hidden = false;
  ed.menu.classList.toggle("from-dock", btn.classList.contains("dock-send"));
  // Desktop: sit just above the button that opened it. (Phones use a fixed sheet in CSS.)
  const gap = ed.studio.getBoundingClientRect().bottom - btn.getBoundingClientRect().top + 8;
  ed.menu.style.setProperty("--menu-bottom", `${Math.round(gap)}px`);
  actions("send").forEach((b) => b.setAttribute("aria-expanded", String(b === btn)));
  ed.menu.querySelector('[role="menuitem"]:not([hidden])').focus();
}
function closeMenu({ refocus = false } = {}) {
  if (ed.menu.hidden) return;
  ed.menu.hidden = true;
  actions("send").forEach((b) => b.setAttribute("aria-expanded", "false"));
  if (refocus) menuOpener?.focus();
}
on("send", (e) => {
  e.stopPropagation();
  if (!state.draft || state.draft.isEmpty) return;
  if (ed.menu.hidden) openMenu(e.currentTarget); else closeMenu();
});
document.addEventListener("click", (e) => { if (!ed.menu.contains(e.target)) closeMenu(); });
ed.menu.addEventListener("keydown", (e) => {
  const items = [...ed.menu.querySelectorAll('[role="menuitem"]:not([hidden])')];
  const i = items.indexOf(document.activeElement);
  if (e.key === "Escape") { e.preventDefault(); closeMenu({ refocus: true }); }
  else if (e.key === "ArrowDown") { e.preventDefault(); items[(i + 1) % items.length].focus(); }
  else if (e.key === "ArrowUp") { e.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
});
[ed.wa, ed.mail].forEach((a) => a.addEventListener("click", () => {
  const links = sendLinks(state.draft.value); // latest text, whatever happened since the menu opened
  a.href = a === ed.wa ? links.whatsapp : links.email;
  closeMenu();
  toast(`Opening ${a.dataset.send} with your reply`);
}));
if (navigator.share) {
  ed.share.hidden = false;
  ed.share.addEventListener("click", async () => {
    closeMenu();
    try { await navigator.share({ text: state.draft.value }); } catch { /* the person closed the share sheet */ }
  });
}

// Don't lose a hand-edited reply by closing or reloading the tab by mistake.
window.addEventListener("beforeunload", (e) => {
  if (state.draft?.handEdited && !els.review.hidden) { e.preventDefault(); e.returnValue = ""; }
});

// ---------- confirm dialog ----------
const dlg = $("confirm");
function confirmDialog({ title, body, ok }) {
  $("confirm-title").textContent = title;
  $("confirm-body").textContent = body;
  $("confirm-ok").textContent = ok;
  const back = document.activeElement;
  return new Promise((resolve) => {
    const done = (v) => {
      $("confirm-ok").removeEventListener("click", yes);
      $("confirm-cancel").removeEventListener("click", no);
      dlg.removeEventListener("cancel", no);
      if (dlg.open) dlg.close();
      back?.focus?.();
      resolve(v);
    };
    const yes = () => done(true);
    const no = (e) => { e?.preventDefault?.(); done(false); };
    $("confirm-ok").addEventListener("click", yes);
    $("confirm-cancel").addEventListener("click", no);
    dlg.addEventListener("cancel", no);
    dlg.showModal();
  });
}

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
