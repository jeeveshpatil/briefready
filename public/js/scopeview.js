// Improvement 3, the page: the scope-of-work form, its live one-page preview,
// Download PDF (the browser's own Save as PDF, which handles every script and ₹),
// Copy for WhatsApp, and send links. Logic lives in scope.js.

import { buildScope, buildScopeText, scopeDefaults, scopeReady, budgetHint } from "./scope.js";
import { openBlockers } from "./brief.js";
import { sendLinks } from "./editor.js";
import { toast, copy, confirmDialog } from "./ui.js";

const $ = (id) => document.getElementById(id);
const FIELDS = { project: "sf-project", freelancer: "sf-freelancer", client: "sf-client", price: "sf-price", delivery: "sf-delivery", revisions: "sf-revisions", notIncluded: "sf-not" };

export function createScopeView({ getState, onChange, onBack, onOpen }) {
  const el = { btn: $("make-scope"), gate: $("scope-gate"), doc: $("scope-doc"), form: $("scope-form"), wa: $("scope-wa"), mail: $("scope-mail") };
  const ready = () => scopeReady(getState().items);

  // Fields the person has typed in are theirs; the rest follow the brief, so a
  // merge, an undo or a point marked as answered never leaves a stale value here.
  const FOLLOW = ["project", "delivery", "revisions"];
  const defaults = () => { const st = getState(); return { ...scopeDefaults(st.items), project: st.summary || "" }; };
  function meta() {
    const st = getState();
    if (!st.scopeMeta) st.scopeMeta = { ...defaults(), touched: [] };
    if (!Array.isArray(st.scopeMeta.touched)) st.scopeMeta.touched = [];
    return st.scopeMeta;
  }
  function refreshFromBrief() {
    const m = meta(), d = defaults();
    for (const k of FOLLOW) if (!m.touched.includes(k)) m[k] = d[k];
  }

  function current() {
    const st = getState();
    const m = meta();
    return buildScope({ summary: m.project ?? st.summary, items: st.items, meta: m });
  }

  function renderGate() {
    const items = getState().items;
    const blockers = openBlockers(items).length;
    const confirmed = items.some((it) => it.category === "confirmed");
    const ok = blockers === 0 && confirmed;
    el.btn.setAttribute("aria-disabled", String(!ok));
    el.btn.classList.toggle("locked", !ok);
    el.gate.textContent = ok
      ? "Turn the brief into a one-page agreement to send."
      : !confirmed ? "Unlocks once at least one point is confirmed."
      : `Unlocks when no blockers are left (${blockers} to go). Paste the client's reply, or mark points as answered.`;
  }

  el.btn.addEventListener("click", () => {
    // pushState through the page's router, not location.hash: a hash that matches
    // <section id="scope"> made the browser jump past the Back button.
    if (ready()) { onOpen(); return; }
    const first = openBlockers(getState().items)[0];
    toast(first ? `Answer the blockers first, starting with “${first.label}”` : "Confirm at least one point first");
    if (first) {
      const card = document.querySelector(`.point[data-id="${first.id}"]`);
      card?.scrollIntoView({ behavior: "smooth", block: "center" });
      // Focus goes with the scroll, to that blocker's question (or its card).
      (card?.querySelector(".question-input:not([hidden])") || card?.querySelector("button.answer"))?.focus({ preventScroll: true });
    }
  });

  function open() {
    refreshFromBrief();
    const m = meta();
    for (const [k, id] of Object.entries(FIELDS)) $(id).value = m[k] ?? "";
    const hint = budgetHint(getState().items);
    $("sf-price-hint").textContent = hint ? `The client's budget: ${hint}. Type your own price.` : "";
    $("sf-price-hint").hidden = !hint;
    render();
  }

  // Before the scope leaves the page, say what is still blank (a scope with
  // "Your name" or no price is not ready to send). The person can still go ahead.
  const REQUIRED = [["freelancer", "your name"], ["client", "the client's name"], ["price", "the price"], ["delivery", "the delivery date"]];
  async function readyToSend(action) {
    const m = meta();
    const blank = REQUIRED.filter(([k]) => !String(m[k] ?? "").trim());
    if (!blank.length) return true;
    const list = blank.map(([, name]) => name).join(", ").replace(/, ([^,]*)$/, " and $1");
    const ok = await confirmDialog({
      title: "Some parts are still blank",
      body: `You haven't filled in ${list}. They will show as blank lines to fill in by hand. ${action} anyway?`,
      ok: `${action} anyway`,
    });
    if (!ok) $(FIELDS[blank[0][0]])?.focus();
    return ok;
  }

  el.form.addEventListener("input", (e) => {
    const key = Object.keys(FIELDS).find((k) => FIELDS[k] === e.target.id);
    if (!key) return;
    let v = e.target.value;
    if (!meta().touched.includes(key)) meta().touched.push(key);
    if (key === "revisions" && v !== "") {
      v = String(Math.max(0, Math.min(20, Math.round(Number(v) || 0))));
      if (e.target.value !== v) e.target.value = v; // the field always shows what the sheet says
    }
    meta()[key] = v;
    render();
    onChange();
  });

  const add = (parent, tag, text, cls) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    parent.append(n);
    return n;
  };

  function render() {
    const sc = current();
    const frag = document.createDocumentFragment();
    const head = add(frag, "header", null, "sd-head");
    add(head, "p", "Scope of work", "sd-kicker");
    add(head, "h1", sc.project || "Project", "sd-title");
    const who = add(head, "dl", null, "sd-who");
    [["Prepared by", sc.freelancer || "Your name"], ["For", sc.client || "Client"], ["Date", sc.date]].forEach(([k, v]) => {
      const d = add(who, "div");
      add(d, "dt", k);
      add(d, "dd", v, v === "Your name" || v === "Client" ? "blank" : "");
    });

    if (sc.context.length) {
      const det = add(frag, "dl", null, "sd-context");
      sc.context.forEach((c) => {
        const d = add(det, "div");
        add(d, "dt", c.label);
        add(d, "dd", c.detail || c.quote);
      });
    }

    add(frag, "h2", "What will be delivered");
    const ol = add(frag, "ol", null, "sd-list");
    const item = (list, d) => {
      const li = add(list, "li");
      add(li, "b", d.label);
      if (d.detail) add(li, "span", `: ${d.detail}`);
      if (d.quote) {
        const q = add(li, "span", null, "sd-quote");
        add(q, "span", `In the ${d.source}: `);
        add(q, "q", d.quote);
      } else if (d.source === "confirmed by you") add(li, "span", "Confirmed by the freelancer in chat", "sd-quote");
    };
    sc.deliverables.forEach((d) => item(ol, d));

    if (sc.clientProvides.length) {
      add(frag, "h2", "The client will provide");
      const ul = add(frag, "ul", null, "sd-list");
      // Their own words are the reference; the AI's "Client sends ... today" would go stale on paper.
      sc.clientProvides.forEach((d) => item(ul, d.quote ? { ...d, detail: "" } : d));
    }

    add(frag, "h2", "Terms");
    const terms = add(frag, "dl", null, "sd-terms");
    [["Delivery", sc.delivery, "delivery"], ["Revisions", sc.revisionsText, "revisions"], ["Price", sc.price, "price"]].forEach(([k, v, kind]) => {
      const d = add(terms, "div");
      add(d, "dt", k);
      const dd = add(d, "dd", v || "To be agreed", v ? "" : "blank");
      const said = sc.termQuotes[kind];
      if (v && said) {
        const q = add(dd, "span", null, "sd-quote");
        add(q, "span", "Client said: ");
        add(q, "q", said);
      }
    });

    if (sc.assumptions.length) {
      add(frag, "h2", "Still to agree");
      add(frag, "p", "Not settled yet. To be agreed before work starts; anything not agreed is left out of this scope.", "sd-note");
      const ul = add(frag, "ul", null, "sd-list");
      sc.assumptions.forEach((a) => {
        const li = add(ul, "li");
        add(li, "b", a.label);
        if (a.question) add(li, "span", `: ${a.question}`);
      });
    }
    if (sc.notIncluded.length) {
      add(frag, "h2", "Not included");
      const ul = add(frag, "ul", null, "sd-list");
      sc.notIncluded.forEach((n) => add(ul, "li", n));
    }
    const sign = add(frag, "div", null, "sd-sign");
    ["Freelancer", "Client"].forEach((who) => {
      const d = add(sign, "div");
      add(d, "span", null, "line");
      add(d, "small", `${who}: signature and date`);
    });
    add(frag, "p", "Made with BriefReady. Quoted words are the client's own, checked against their messages.", "sd-foot");
    el.doc.replaceChildren(frag);

    const text = buildScopeText(sc);
    el.wa.href = sendLinks(text).whatsapp;
    // Email gets plain text (no WhatsApp *bold* stars) and a short subject.
    const plain = text.replace(/\*([^*\n]+)\*/g, "$1");
    const subject = `Scope of work${sc.client ? ` – ${sc.client}` : ""}`.slice(0, 100);
    el.mail.href = sendLinks(plain).email.replace("mailto:?", `mailto:?subject=${encodeURIComponent(subject)}&`);
  }

  $("scope-copy").addEventListener("click", async () => {
    if (!(await readyToSend("Copy"))) return;
    copy(buildScopeText(current()), "Scope copied. Paste it into WhatsApp.");
  });
  [el.wa, el.mail].forEach((a) => a.addEventListener("click", async (e) => {
    render();
    const m = meta();
    if (REQUIRED.some(([k]) => !String(m[k] ?? "").trim())) {
      e.preventDefault(); // ask first, then open the link ourselves
      if (!(await readyToSend("Send"))) return;
      if (a === el.wa) window.open(a.href, "_blank", "noopener"); else location.href = a.href;
    }
    toast(a === el.wa ? "Opening WhatsApp with the scope" : "Opening your mail app with the scope");
  }));

  $("scope-pdf").addEventListener("click", async () => {
    if (!(await readyToSend("Download"))) return;
    render();
    const sc = current();
    const title = document.title;
    // The PDF's file name comes from the page title in most browsers.
    document.title = `Scope of work - ${sc.client || sc.project || "project"}`.replace(/[\\/:*?"<>|]+/g, " ").slice(0, 80);
    document.body.classList.add("printing-scope");
    const printMq = window.matchMedia?.("print");
    const done = () => {
      document.title = title;
      document.body.classList.remove("printing-scope");
      window.removeEventListener("afterprint", done);
      printMq?.removeEventListener?.("change", onMq);
    };
    const onMq = (e) => { if (!e.matches) done(); };
    // Only undo after printing has really finished: Android's print preview is
    // not blocking, so a timer could restore the page while the PDF is built.
    window.addEventListener("afterprint", done);
    printMq?.addEventListener?.("change", onMq);
    window.print();
  });

  $("scope-back").addEventListener("click", onBack);

  return { ready, open, renderGate, render };
}
