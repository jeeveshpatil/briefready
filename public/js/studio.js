// The reply studio: the editable message to the client, its toolbar, preview and send menu.
// State lives in a ReplyDraft (editor.js); this module only renders it and handles input.

import { ReplyDraft, countWords, countChars, sendLinks, timeAgo, firstDifference } from "./editor.js";
import { TONES } from "./brief.js";
import { toast, hideToast, copy, confirmDialog } from "./ui.js";

const $ = (id) => document.getElementById(id);
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * buildReply(tone) returns the reply written from the current points.
 * hasUnsavedPoints() tells whether the person changed the points (for the leave warning).
 */
export function createStudio({ buildReply, hasUnsavedPoints = () => false, onChange = () => {} }) {
  const ed = {
    studio: $("studio"), editor: $("reply-editor"), preview: $("reply-preview"), text: $("reply-text"),
    status: $("reply-status"), meta: $("reply-meta"), words: $("word-count"), chars: $("char-count"),
    state: $("edit-state"), rebuild: $("rebuild-note"), tone: $("reply-tone"),
    menu: $("send-menu"), wa: $("send-whatsapp"), mail: $("send-email"), share: $("send-share"),
  };
  const s = { draft: null, pointsChanged: false, mode: "edit", tone: "friendly" };
  const actions = (name) => ed.studio.querySelectorAll(`[data-action="${name}"]`);
  const on = (name, fn) => actions(name).forEach((b) => b.addEventListener("click", fn));

  for (const [value, t] of Object.entries(TONES)) ed.tone.append(new Option(t.label, value));

  function sizeEditor() {
    ed.editor.style.height = "auto";
    ed.editor.style.height = `${ed.editor.scrollHeight + 2}px`;
  }

  function render({ caret } = {}) {
    const d = s.draft;
    if (!d) return;
    const text = d.value;
    if (ed.editor.value !== text) {
      const at = caret ?? firstDifference(ed.editor.value, text);
      ed.editor.value = text;
      if (document.activeElement === ed.editor) ed.editor.setSelectionRange(at, at);
    }
    ed.text.textContent = text || "Nothing to send yet.";
    ed.text.classList.toggle("empty", !text.trim());
    if (s.mode === "edit") sizeEditor();

    // "Edited" means the person typed; changes that only follow the points are "Updated".
    const modified = d.isModified;
    const typed = d.handEdited && modified;
    ed.status.dataset.state = typed ? "edited" : modified ? "updated" : "original";
    const stale = !modified && d.handEdited && s.pointsChanged; // original held after Revert, points moved on
    ed.status.textContent = typed ? "Edited" : modified ? "Updated from points" : stale ? "Original (points changed)" : "Original";
    updateMeta();

    const w = countWords(text), c = countChars(text);
    ed.words.textContent = `${w} word${w === 1 ? "" : "s"}`;
    ed.chars.textContent = `${c} character${c === 1 ? "" : "s"}`;

    ed.state.classList.toggle("warn", d.isEmpty);
    ed.state.textContent = d.isEmpty
      ? "The reply is empty. Write something, or revert to the original."
      : s.mode === "preview" ? "Previewing. This is what will be sent."
      : typed ? "Your edits are kept. Send or copy uses this version."
      : d.handEdited ? "The first draft is kept as it was. Send or copy uses this version."
      : "Follows your points until you type in it.";

    actions("undo").forEach((b) => (b.disabled = !d.canUndo));
    actions("redo").forEach((b) => (b.disabled = !d.canRedo));
    actions("revert").forEach((b) => (b.disabled = !typed));
    ["copy", "send"].forEach((a) => actions(a).forEach((b) => (b.disabled = d.isEmpty)));
    ed.rebuild.hidden = !(d.handEdited && s.pointsChanged);
    ed.tone.value = s.tone;

    const links = sendLinks(text);
    ed.wa.href = links.whatsapp;
    ed.mail.href = links.email;
  }

  function updateMeta() {
    const d = s.draft;
    if (!d) return;
    ed.meta.textContent = d.handEdited && d.isModified
      ? `Edited ${timeAgo(d.changedAt)}. The original is kept, so you can go back to it at any time.`
      : d.isModified ? "Updated to match your points. Click the text to change anything."
      : "Written from your points. Click the text to change anything.";
  }
  setInterval(updateMeta, 30_000);

  /** Points changed: follow them, unless the person has typed in the reply. */
  function refresh() {
    const d = s.draft;
    if (!d) return;
    const built = buildReply(s.tone);
    if (d.handEdited) {
      if (built !== d.value) s.pointsChanged = true; // never overwrite their wording
    } else {
      d.edit(built, { source: "points" });
    }
    render();
  }

  /** A new analysis: the reply as first written becomes the original, which never changes. */
  function start(tone) {
    s.tone = TONES[tone] ? tone : "friendly";
    s.draft = new ReplyDraft(buildReply(s.tone));
    s.pointsChanged = false;
    closeMenu();
    setMode("edit", { animate: false });
  }

  ed.editor.addEventListener("input", () => {
    if (!s.draft) return;
    s.draft.edit(ed.editor.value, { source: "user" });
    render();
  });

  // The menu always shows the tone of the text on screen. Switching over typed text asks first.
  ed.tone.addEventListener("change", async () => {
    const next = ed.tone.value;
    if (!s.draft) { s.tone = next; return; }
    if (s.draft.handEdited) {
      ed.tone.value = s.tone;
      const ok = await confirmDialog({
        title: `Rewrite the reply in ${TONES[next].label} tone?`,
        body: "The reply will be written again from your points. Your typing is replaced, and Undo brings it back.",
        ok: `Rewrite in ${TONES[next].label}`,
      });
      if (!ok) return;
      s.tone = next;
      s.draft.rebuild(buildReply(s.tone));
      s.pointsChanged = false;
      render();
      toast(`Reply rewritten in ${TONES[next].label} tone. Undo brings your version back.`);
    } else { s.tone = next; refresh(); }
  });

  function undo() { if (s.draft?.undo()) afterHistoryMove(); }
  function redo() { if (s.draft?.redo()) afterHistoryMove(); }
  function afterHistoryMove() {
    if (!s.draft.handEdited) s.pointsChanged = false;
    render();
  }
  on("undo", undo);
  on("redo", redo);

  on("rebuild", () => {
    s.draft.rebuild(buildReply(s.tone));
    s.pointsChanged = false;
    render();
    toast("Reply rewritten from your points. Undo brings your version back.");
  });

  on("revert", async () => {
    const d = s.draft;
    if (!d) return;
    if (d.isModified) {
      const ok = await confirmDialog({
        title: "Revert to the original reply?",
        body: "Your edits will be replaced by the reply exactly as it was first written. You can still get them back with Undo.",
        ok: "Revert to original",
      });
      if (!ok) return;
    }
    // If the points changed since the first draft, keep the original on screen and offer a rewrite.
    const built = buildReply(s.tone);
    const stale = built !== d.original;
    d.revert({ hold: stale });
    s.pointsChanged = stale;
    render({ caret: 0 });
    toast("Back to the original reply");
  });

  function setMode(mode, { animate = true } = {}) {
    s.mode = mode;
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
    render();
  }
  on("mode-edit", () => { setMode("edit"); ed.editor.focus(); });
  on("mode-preview", () => setMode("preview"));
  on("mode-toggle", () => setMode(s.mode === "preview" ? "edit" : "preview"));
  // Phones: the dock is always on screen, so it can bring the reply back into view from the points.
  on("jump", () => ed.studio.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" }));

  // Keyboard: our own undo history (it also covers revert and rewrite), and Ctrl+E for preview.
  ed.studio.addEventListener("keydown", (e) => {
    const mod = e.ctrlKey || e.metaKey;
    if (!mod || e.altKey || e.target === ed.tone) return;
    const k = e.key.toLowerCase();
    if (k === "z" && !e.shiftKey) { e.preventDefault(); undo(); }
    else if ((k === "z" && e.shiftKey) || k === "y") { e.preventDefault(); redo(); }
    else if (k === "e") {
      e.preventDefault();
      setMode(s.mode === "preview" ? "edit" : "preview");
      if (s.mode === "edit") ed.editor.focus();
      else ed.studio.querySelector('[data-action="mode-preview"]').focus();
    }
  });

  on("copy", () => {
    const d = s.draft;
    if (!d || d.isEmpty) return;
    copy(d.value, "Reply copied. Paste it into your chat.");
  });

  // Send menu. Links are rebuilt from the latest text on every change, when the
  // menu opens, and again at the moment one is clicked.
  let menuOpener = null;
  function openMenu(btn) {
    render();
    hideToast(); // never cover the menu
    menuOpener = btn;
    ed.menu.hidden = false;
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
    if (!s.draft || s.draft.isEmpty) return;
    if (ed.menu.hidden) openMenu(e.currentTarget); else closeMenu();
  });
  document.addEventListener("click", (e) => { if (!ed.menu.contains(e.target)) closeMenu(); });
  ed.menu.addEventListener("focusout", (e) => {
    if (!e.relatedTarget || (!ed.menu.contains(e.relatedTarget) && e.relatedTarget !== menuOpener)) {
      // Focus left the menu by keyboard: close it. (Pointer clicks are handled above.)
      if (e.relatedTarget) closeMenu();
    }
  });
  ed.menu.addEventListener("keydown", (e) => {
    const items = [...ed.menu.querySelectorAll('[role="menuitem"]:not([hidden])')];
    const i = items.indexOf(document.activeElement);
    if (e.key === "Escape") { e.preventDefault(); closeMenu({ refocus: true }); }
    else if (e.key === "ArrowDown") { e.preventDefault(); items[(i + 1) % items.length].focus(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
    else if (e.key === "Tab") { closeMenu(); }
  });
  [ed.wa, ed.mail].forEach((a) => a.addEventListener("click", () => {
    const links = sendLinks(s.draft.value);
    a.href = a === ed.wa ? links.whatsapp : links.email;
    closeMenu();
    toast(`Opening ${a.dataset.send} with your reply`);
  }));
  if (navigator.share) {
    ed.share.hidden = false;
    ed.share.addEventListener("click", async () => {
      closeMenu();
      try { await navigator.share({ text: s.draft.value }); } catch { /* share sheet closed */ }
    });
  }

  // The work is normally saved in this browser (store.js). If saving failed, warn before leaving.
  window.addEventListener("beforeunload", (e) => {
    if (hasUnsavedPoints()) { e.preventDefault(); e.returnValue = ""; } // only when the work could not be saved in this browser
  });
  window.addEventListener("resize", () => { if (s.mode === "edit" && s.draft) sizeEditor(); });

  /** What to keep across a reload: the original stays the original, typing stays typing. */
  function snapshot() {
    const d = s.draft;
    return d ? { tone: s.tone, original: d.original, value: d.value, handEdited: d.handEdited, pointsChanged: s.pointsChanged } : null;
  }
  function restore(snap) {
    if (!snap || typeof snap.original !== "string") return false;
    s.tone = TONES[snap.tone] ? snap.tone : "friendly";
    s.draft = new ReplyDraft(snap.original);
    if (typeof snap.value === "string" && snap.value !== snap.original) {
      s.draft.edit(snap.value, { source: snap.handEdited ? "user" : "points" });
    }
    s.pointsChanged = Boolean(snap.pointsChanged);
    closeMenu();
    setMode("edit", { animate: false });
    return true;
  }
  ed.editor.addEventListener("input", () => onChange());
  ed.tone.addEventListener("change", () => setTimeout(onChange, 0));

  return {
    start,
    snapshot,
    restore,
    refresh,
    get handEdited() { return Boolean(s.draft?.handEdited); },
  };
}
