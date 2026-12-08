// The reply editor's state. Pure logic, no DOM, so it can be tested in Node.
//
// - `original` is the reply exactly as first written from the AI's points. It is
//   a private field with a getter only, so nothing can change it after creation.
// - Every change becomes a step in `history`, so undo, redo and revert all work
//   on the same list, and a revert can itself be undone.
// - Each step remembers whether a person typed it (`hand`). While the latest
//   step is not hand-typed, the reply keeps following the brief's points.

const COALESCE_MS = 900; // keystrokes closer together than this are one undo step
const HISTORY_LIMIT = 300;

export class ReplyDraft {
  #original;
  #steps;
  #index = 0;
  #lastSource = null;
  #lastAt = 0;

  constructor(original, { now = Date.now() } = {}) {
    this.#original = String(original ?? "");
    this.#steps = [{ text: this.#original, hand: false, at: now }];
    this.createdAt = now;
  }

  get original() { return this.#original; }
  get value() { return this.#steps[this.#index].text; }
  get isModified() { return this.value !== this.#original; }
  /** True when the reply on screen contains typing by the person (so points must not overwrite it). */
  get handEdited() { return this.#steps[this.#index].hand; }
  get canUndo() { return this.#index > 0; }
  get canRedo() { return this.#index < this.#steps.length - 1; }
  get isEmpty() { return this.value.trim() === ""; }
  /** Time of the step on screen (the last change the person can see). */
  get changedAt() { return this.#steps[this.#index].at; }

  /**
   * Record a new text.
   * source "user": typed by the person. Quick typing is grouped into one undo step,
   *   but a new line always starts a new step.
   * source "points": rebuilt from the brief's points while the person hasn't typed.
   * Returns true if the text changed.
   */
  edit(text, { source = "user", now = Date.now() } = {}) {
    text = String(text ?? "");
    if (text === this.value) return false;
    const hand = source === "user";
    const atTip = this.#index === this.#steps.length - 1;
    const addedNewline = countLines(text) !== countLines(this.value);
    const group = atTip && this.#index > 0 && source === this.#lastSource
      && now - this.#lastAt < COALESCE_MS && !addedNewline;
    if (group) {
      this.#steps[this.#index] = { text, hand, at: now };
    } else {
      this.#push({ text, hand, at: now });
    }
    this.#lastSource = source;
    this.#lastAt = now;
    return true;
  }

  /** Put back the exact original. Undoable. Returns false if it was already the original. */
  // hold: keep the original on screen even when the points change afterwards
  // (used when the points no longer match the original, so it isn't silently replaced).
  revert({ now = Date.now(), hold = false } = {}) {
    if (this.value === this.#original && this.handEdited === hold) return false;
    this.#push({ text: this.#original, hand: hold, at: now });
    this.#lastSource = null;
    return true;
  }

  /** Replace the text with a fresh build from the points (one undoable step). */
  rebuild(text, { now = Date.now() } = {}) {
    text = String(text ?? "");
    if (text === this.value && !this.handEdited) return false;
    this.#push({ text, hand: false, at: now });
    this.#lastSource = null;
    return true;
  }

  undo() {
    if (!this.canUndo) return false;
    this.#index--;
    this.#lastSource = null;
    return true;
  }

  redo() {
    if (!this.canRedo) return false;
    this.#index++;
    this.#lastSource = null;
    return true;
  }

  #push(step) {
    this.#steps = this.#steps.slice(0, this.#index + 1);
    this.#steps.push(step);
    if (this.#steps.length > HISTORY_LIMIT) this.#steps.shift();
    this.#index = this.#steps.length - 1;
  }
}

function countLines(s) {
  let n = 0;
  for (const ch of s) if (ch === "\n") n++;
  return n;
}

/** Words as a person would count them: runs of non-space characters. */
export function countWords(s) {
  const m = String(s ?? "").trim().match(/\S+/g);
  return m ? m.length : 0;
}

/** Characters as a person sees them (an emoji or a Devanagari letter with its sign counts once). */
export function countChars(s) {
  s = String(s ?? "");
  if (typeof Intl !== "undefined" && Intl.Segmenter) {
    let n = 0;
    for (const _ of new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(s)) n++;
    return n;
  }
  return [...s].length;
}

/** Links that open the person's own apps with the reply filled in. Nothing goes through our server. */
export function sendLinks(text) {
  const t = String(text ?? "");
  return {
    whatsapp: `https://wa.me/?text=${encodeURIComponent(t)}`,
    email: `mailto:?body=${encodeURIComponent(t.replace(/\r?\n/g, "\r\n"))}`,
  };
}

/** "just now", "4 min ago", "2 h ago" */
export function timeAgo(then, now = Date.now()) {
  const s = Math.max(0, Math.round((now - then) / 1000));
  if (s < 45) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  return `${Math.round(m / 60)} h ago`;
}

/** Where the two texts first differ, so the caret can be put back near the change after undo. */
export function firstDifference(a, b) {
  const n = Math.min(a.length, b.length);
  let i = 0;
  while (i < n && a[i] === b[i]) i++;
  return i;
}
