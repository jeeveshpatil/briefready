// Improvement 3, the page: the scope-of-work form, its live one-page preview,
// Download PDF (the browser's own Save as PDF, which handles every script and ₹),
// Copy for WhatsApp, and send links. Logic lives in scope.js.

import { buildScope, buildScopeText, scopeDefaults, scopeReady } from "./scope.js";
import { openBlockers } from "./brief.js";
import { sendLinks } from "./editor.js";
import { toast, copy } from "./ui.js";

const $ = (id) => document.getElementById(id);
const FIELDS = { freelancer: "sf-freelancer", client: "sf-client", price: "sf-price", delivery: "sf-delivery", revisions: "sf-revisions", notIncluded: "sf-not" };

export function createScopeView({ getState, onChange, onBack, onOpen }) {
  const el = { btn: $("make-scope"), gate: $("scope-gate"), doc: $("scope-doc"), form: $("scope-form"), wa: $("scope-wa"), mail: $("scope-mail") };
  const ready = () => scopeReady(getState().items);

  function meta() {
    const st = getState();
    if (!st.scopeMeta) st.scopeMeta = scopeDefaults(st.items);
    return st.scopeMeta;
  }

  function current() {
    const st = getState();
    return buildScope({ summary: st.summary, items: st.items, meta: meta() });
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
    if (first) document.querySelector(`.point[data-id="${first.id}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  });

  function open() {
    const m = meta();
    for (const [k, id] of Object.entries(FIELDS)) $(id).value = m[k] ?? "";
    render();
  }

  el.form.addEventListener("input", (e) => {
    const key = Object.keys(FIELDS).find((k) => FIELDS[k] === e.target.id);
    if (!key) return;
    let v = e.target.value;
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
      sc.clientProvides.forEach((d) => item(ul, d));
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
      add(frag, "p", "Not settled yet. A sensible default will be used unless the client says otherwise.", "sd-note");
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

    const links = sendLinks(buildScopeText(sc));
    el.wa.href = links.whatsapp;
    el.mail.href = links.email.replace("mailto:?", `mailto:?subject=${encodeURIComponent(`Scope of work: ${sc.project || "project"}`.slice(0, 120))}&`);
  }

  $("scope-copy").addEventListener("click", () => copy(buildScopeText(current()), "Scope copied. Paste it into WhatsApp."));
  [el.wa, el.mail].forEach((a) => a.addEventListener("click", () => { render(); toast(a === el.wa ? "Opening WhatsApp with the scope" : "Opening your mail app with the scope"); }));

  $("scope-pdf").addEventListener("click", () => {
    render();
    const sc = current();
    const title = document.title;
    // The PDF's file name comes from the page title in most browsers.
    document.title = `Scope of work - ${sc.client || sc.project || "project"}`.replace(/[\\/:*?"<>|]+/g, " ").slice(0, 80);
    document.body.classList.add("printing-scope");
    const done = () => {
      document.title = title;
      document.body.classList.remove("printing-scope");
      window.removeEventListener("afterprint", done);
    };
    window.addEventListener("afterprint", done);
    window.print();
    setTimeout(done, 1000); // browsers that don't fire afterprint
  });

  $("scope-back").addEventListener("click", onBack);

  return { ready, open, renderGate, render };
}
