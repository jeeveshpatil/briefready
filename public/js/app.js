import {
  verifyItems, locateQuote, buildBriefText, buildClientReply, countByCategory,
  CATEGORIES, CATEGORY_LABEL,
} from "./brief.js";
import { SAMPLES } from "./samples.js";

const MAX = 6000;
const API = String(window.BRIEFREADY_API || "").replace(/\/+$/, "");

const $ = (id) => document.getElementById(id);
const els = {
  form: $("form"), input: $("input"), counter: $("counter"), analyze: $("analyze"),
  formError: $("form-error"), intake: $("intake"), loading: $("loading"), review: $("review"),
  summary: $("summary"), counts: $("counts"), original: $("original"), groups: $("groups"),
  tpl: $("card-tpl"), replyText: $("reply-text"), toast: $("toast"),
};

const state = { text: "", summary: "", items: [] };

// ---------- intake ----------
function updateCounter() {
  const n = els.input.value.length;
  els.counter.textContent = `${n} / ${MAX}`;
  els.counter.classList.toggle("over", n > MAX);
}
els.input.addEventListener("input", () => { updateCounter(); showError(""); });
updateCounter();

document.querySelectorAll("[data-sample]").forEach((b) =>
  b.addEventListener("click", () => {
    els.input.value = SAMPLES[b.dataset.sample];
    updateCounter();
    els.input.focus();
  })
);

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

els.form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const text = els.input.value.trim();
  if (text.length < 10) return showError("Please paste the client's full message first.");
  if (text.length > MAX) return showError(`That's ${text.length} characters. Please keep it under ${MAX}.`);
  if (!API) return showError("This copy of BriefReady isn't connected to its AI server yet (config.js has no API address).");

  els.analyze.disabled = true;
  show("loading");
  try {
    const res = await fetch(`${API}/analyze`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    });
    let data = null;
    try { data = await res.json(); } catch { /* handled below */ }
    if (!res.ok || !data || data.error) {
      throw new Error(data?.error?.message || `The server answered with an error (${res.status}). Please try again.`);
    }
    state.text = text;
    state.summary = typeof data.summary === "string" ? data.summary : "";
    state.items = verifyItems(data.items, text);
    if (!state.items.length) throw new Error("No points came back for this message. Please try again.");
    renderReview();
    show("review");
    $("review-title").focus?.();
    window.scrollTo({ top: 0 });
  } catch (err) {
    show("intake");
    showError(err instanceof TypeError
      ? "Couldn't reach the server. Check your internet connection and try again."
      : err.message);
  } finally {
    els.analyze.disabled = false;
  }
});

$("start-over").addEventListener("click", () => {
  show("intake");
  els.input.focus();
});

// ---------- review ----------
function renderOriginal() {
  // Highlight verified quotes using text nodes only. Model output never becomes HTML.
  const ranges = [];
  for (const it of state.items) {
    if (!it.quote || it.category === "missing") continue;
    const r = locateQuote(it.quote, state.text);
    if (r) ranges.push({ start: r[0], end: r[1], cat: it.category });
  }
  ranges.sort((a, b) => a.start - b.start || b.end - a.end);
  const frag = document.createDocumentFragment();
  let pos = 0;
  for (const r of ranges) {
    if (r.start < pos) continue; // skip overlaps
    frag.append(document.createTextNode(state.text.slice(pos, r.start)));
    const m = document.createElement("mark");
    m.className = `hl-${r.cat}`;
    m.title = CATEGORY_LABEL[r.cat];
    m.textContent = state.text.slice(r.start, r.end);
    frag.append(m);
    pos = r.end;
  }
  frag.append(document.createTextNode(state.text.slice(pos)));
  els.original.replaceChildren(frag);
}

function renderCounts() {
  const c = countByCategory(state.items);
  els.counts.replaceChildren(
    ...CATEGORIES.map((cat) => {
      const s = document.createElement("span");
      s.className = `tag tag-${cat}`;
      s.textContent = `${c[cat]} ${CATEGORY_LABEL[cat]}`;
      return s;
    })
  );
}

const GROUP_NOTE = {
  confirmed: "the client said this, in these words",
  unclear: "mentioned, but open to more than one reading",
  missing: "never mentioned: to be confirmed",
};

function makeCard(it) {
  const node = els.tpl.content.firstElementChild.cloneNode(true);
  node.classList.add(it.category);
  const tag = node.querySelector(".tag-cat");
  tag.classList.add(`tag-${it.category}`);
  tag.textContent = CATEGORY_LABEL[it.category];

  const sel = node.querySelector(".prio-select");
  sel.value = it.priority;
  sel.className = `prio-select p-${it.priority}`;
  sel.addEventListener("change", () => {
    it.priority = sel.value;
    sel.className = `prio-select p-${it.priority}`;
    refreshReply();
  });

  const label = node.querySelector(".label-input");
  label.value = it.label;
  label.addEventListener("input", () => { it.label = label.value; refreshReply(); });

  const detail = node.querySelector(".detail-input");
  detail.value = it.category === "missing" && !it.detail ? "To be confirmed" : it.detail;
  detail.addEventListener("input", () => { it.detail = detail.value; });

  const quote = node.querySelector(".quote");
  if (it.quote) { quote.hidden = false; quote.append(document.createTextNode(`“${it.quote}”`)); }

  node.querySelector(".downgrade").hidden = !it.downgraded;

  const q = node.querySelector(".question-input");
  q.value = it.question;
  q.addEventListener("input", () => { it.question = q.value; refreshReply(); });

  node.querySelector(".remove").addEventListener("click", () => {
    state.items.splice(state.items.indexOf(it), 1);
    renderReview();
    toast("Point removed");
  });
  return node;
}

function renderGroups() {
  const out = [];
  for (const cat of CATEGORIES) {
    const group = state.items.filter((it) => it.category === cat);
    if (!group.length) continue;
    const sec = document.createElement("section");
    sec.className = "group";
    const h = document.createElement("h3");
    h.className = "group-title";
    const t = document.createElement("span");
    t.className = `tag tag-${cat}`;
    t.textContent = CATEGORY_LABEL[cat];
    const small = document.createElement("small");
    small.textContent = GROUP_NOTE[cat];
    h.append(t, small);
    sec.append(h, ...group.map(makeCard));
    out.push(sec);
  }
  els.groups.replaceChildren(...out);
}

function refreshReply() {
  els.replyText.textContent = buildClientReply(state.items);
}

function renderReview() {
  els.summary.textContent = state.summary;
  renderOriginal();
  renderCounts();
  renderGroups();
  refreshReply();
}

$("add-point").addEventListener("click", () => {
  state.items.push({ category: "missing", priority: "scope_risk", label: "New point", detail: "To be confirmed", quote: "", question: "", downgraded: false });
  renderReview();
  const cards = els.groups.querySelectorAll(".card.missing .label-input");
  cards[cards.length - 1]?.select();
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
    if (!ok) return toast("Copy failed. Select the text and copy it manually.");
  }
  toast(okMsg);
}

$("copy-brief").addEventListener("click", () => copy(buildBriefText(state.items, { title: state.summary ? `Project brief: ${state.summary}` : "Project brief" }), "Brief copied"));
$("copy-reply").addEventListener("click", () => copy(buildClientReply(state.items), "Reply copied. Paste it into your chat."));

let toastTimer;
function toast(msg) {
  els.toast.textContent = msg;
  els.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (els.toast.hidden = true), 2200);
}
