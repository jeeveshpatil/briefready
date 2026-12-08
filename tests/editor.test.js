import { test } from "node:test";
import assert from "node:assert/strict";
import { ReplyDraft, countWords, countChars, sendLinks, timeAgo, firstDifference } from "../public/js/editor.js";

const ORIGINAL = "Hi,\n\nThanks for reaching out.\n\n1. When do you need it?\n";

test("the original is kept exactly and cannot be changed", () => {
  const d = new ReplyDraft(ORIGINAL, { now: 0 });
  assert.equal(d.original, ORIGINAL);
  assert.equal(d.value, ORIGINAL);
  assert.equal(d.isModified, false);
  assert.throws(() => { d.original = "changed"; }, TypeError);
  d.edit("something else", { now: 10 });
  assert.equal(d.original, ORIGINAL);
});

test("typing changes the value and marks it as hand-edited", () => {
  const d = new ReplyDraft(ORIGINAL, { now: 0 });
  assert.equal(d.edit(ORIGINAL + "Thanks!", { now: 100 }), true);
  assert.equal(d.value, ORIGINAL + "Thanks!");
  assert.equal(d.isModified, true);
  assert.equal(d.handEdited, true);
  assert.equal(d.edit(ORIGINAL + "Thanks!", { now: 200 }), false, "same text is not a change");
});

test("quick typing is one undo step; a pause or a new line starts another", () => {
  const d = new ReplyDraft("Hi", { now: 0 });
  d.edit("Hi t", { now: 1000 });
  d.edit("Hi th", { now: 1200 });
  d.edit("Hi there", { now: 1500 });
  d.edit("Hi there!", { now: 5000 }); // after a pause
  d.edit("Hi there!\n", { now: 5100 }); // new line
  d.undo();
  assert.equal(d.value, "Hi there!");
  d.undo();
  assert.equal(d.value, "Hi there");
  d.undo();
  assert.equal(d.value, "Hi");
  assert.equal(d.canUndo, false);
});

test("the first edit never overwrites the original step", () => {
  const d = new ReplyDraft("Hi", { now: 0 });
  d.edit("Hi!", { now: 1 });
  d.undo();
  assert.equal(d.value, "Hi");
  assert.equal(d.isModified, false);
  assert.equal(d.handEdited, false);
});

test("undo and redo walk the history, and a new edit drops the redo branch", () => {
  const d = new ReplyDraft("a", { now: 0 });
  d.edit("ab", { now: 1000 });
  d.edit("abc", { now: 3000 });
  assert.ok(d.undo());
  assert.equal(d.value, "ab");
  assert.ok(d.canRedo);
  assert.ok(d.redo());
  assert.equal(d.value, "abc");
  assert.equal(d.redo(), false);
  d.undo();
  d.edit("abX", { now: 9000 });
  assert.equal(d.canRedo, false);
  assert.equal(d.value, "abX");
});

test("revert restores the exact original, and can itself be undone", () => {
  const d = new ReplyDraft(ORIGINAL, { now: 0 });
  d.edit("Totally new text 🙂", { now: 1000 });
  assert.ok(d.revert({ now: 2000 }));
  assert.equal(d.value, ORIGINAL);
  assert.equal(d.isModified, false);
  assert.equal(d.handEdited, false);
  assert.equal(d.revert(), false, "nothing to revert");
  d.undo();
  assert.equal(d.value, "Totally new text 🙂");
});

test("changes from the points are not hand edits and rebuild is undoable", () => {
  const d = new ReplyDraft("Q1", { now: 0 });
  d.edit("Q1 Q2", { source: "points", now: 1000 });
  assert.equal(d.handEdited, false);
  assert.equal(d.isModified, true);
  d.edit("My own words", { now: 5000 });
  assert.equal(d.handEdited, true);
  assert.ok(d.rebuild("Q1 Q2 Q3", { now: 6000 }));
  assert.equal(d.value, "Q1 Q2 Q3");
  assert.equal(d.handEdited, false);
  d.undo();
  assert.equal(d.value, "My own words");
  assert.equal(d.handEdited, true);
});

test("empty replies are detected", () => {
  const d = new ReplyDraft("Hi", { now: 0 });
  d.edit("   \n ", { now: 1 });
  assert.equal(d.isEmpty, true);
});

test("long messages and special characters survive edits and undo", () => {
  const long = "Namaste 🙏 café “quotes” — ₹50,000 <b>&amp;</b>\n".repeat(400);
  const d = new ReplyDraft("x", { now: 0 });
  d.edit(long, { now: 1000 });
  d.edit(long + "end", { now: 4000 });
  d.undo();
  assert.equal(d.value, long);
});

test("word and character counts", () => {
  assert.equal(countWords(""), 0);
  assert.equal(countWords("  Hi,\n\nthanks   for this "), 4);
  assert.equal(countChars("abc"), 3);
  assert.equal(countChars("👍🏽"), 1, "an emoji with a skin tone counts as one");
  assert.equal(countChars("नमस्ते"), 3, "Devanagari letters with their signs");
});

test("send links carry the exact text", () => {
  const text = "Hi,\n1. Budget ₹5,000? & more #tags 🙂";
  const { whatsapp, email } = sendLinks(text);
  assert.ok(whatsapp.startsWith("https://wa.me/?text="));
  assert.equal(decodeURIComponent(whatsapp.split("?text=")[1]), text);
  assert.ok(email.startsWith("mailto:?body="));
  assert.equal(decodeURIComponent(email.split("?body=")[1]), text.replace(/\n/g, "\r\n"));
});

test("time ago and first difference", () => {
  assert.equal(timeAgo(0, 10_000), "just now");
  assert.equal(timeAgo(0, 4 * 60_000), "4 min ago");
  assert.equal(timeAgo(0, 2 * 3600_000), "2 h ago");
  assert.equal(firstDifference("abcdef", "abXdef"), 2);
  assert.equal(firstDifference("abc", "abc"), 3);
});

test("revert can hold the original so later point changes don't replace it", () => {
  const d = new ReplyDraft("first");
  d.edit("first, edited", { source: "user", now: 1000 });
  assert.ok(d.revert({ now: 5000, hold: true }));
  assert.equal(d.value, "first");
  assert.equal(d.isModified, false);
  assert.equal(d.handEdited, true, "held: points must not overwrite it");
  assert.equal(d.revert({ hold: true }), false, "already held on the original");
});
