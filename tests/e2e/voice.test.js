// Browser tests for voice typing, the language menu and the phone fixes.
// The browser's speech recognition is replaced by a fake that the test drives,
// and Gemini by the fixtures in tests/fixtures/samples.js.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { start } from "./server.js";
import { ANALYSIS } from "../fixtures/samples.js";

const require = createRequire(import.meta.url);
const { chromium, devices } = require("playwright");

const bodies = [];
const fixture = { current: (body) => { bodies.push(body); return ANALYSIS.poster; } };
let server, browser, base;
before(async () => {
  server = await start(fixture);
  base = `http://localhost:${server.address().port}/`;
  browser = await chromium.launch();
});
after(async () => { await browser?.close(); server?.close(); });

// A stand-in for SpeechRecognition. The test calls window.__speak(...) to
// "say" words and window.__fail(code) to raise an error, like a real browser.
const FAKE_SPEECH = `
  window.__recs = [];
  class FakeRecognition {
    constructor() { window.__recs.push(this); this.lang = ""; }
    start() { this.started = true; setTimeout(() => this.onstart && this.onstart(), 0); }
    stop() { setTimeout(() => this.onend && this.onend(), 0); }
  }
  window.webkitSpeechRecognition = FakeRecognition;
  window.SpeechRecognition = FakeRecognition;
  window.__speak = (parts) => {
    const r = window.__recs.at(-1);
    const results = parts.map(([t, fin]) => Object.assign([{ transcript: t }], { isFinal: fin }));
    r.onresult({ resultIndex: 0, results });
  };
  window.__fail = (code) => { const r = window.__recs.at(-1); r.onerror({ error: code }); r.onend(); };
  window.__end = () => window.__recs.at(-1).onend();
`;

async function newPage(opts, withSpeech = true) {
  const ctx = await browser.newContext(opts);
  if (withSpeech) await ctx.addInitScript(FAKE_SPEECH);
  else await ctx.addInitScript("delete window.webkitSpeechRecognition; delete window.SpeechRecognition;");
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.errors = errors;
  return page;
}

test("voice: dictation adds to typed text, shows live words, follows the language menu", async () => {
  const page = await newPage({ viewport: { width: 1280, height: 860 } });
  await page.goto(base);
  await page.selectOption("#lang", "hi-IN");
  await page.fill("#input", "Typed first.");
  await page.click("#voice-btn");
  await page.waitForSelector("#voice-btn.listening");
  assert.equal(await page.getAttribute("#voice-btn", "aria-pressed"), "true");
  assert.match(await page.textContent("#voice-status"), /Listening in Hindi \(hi-IN\)…/);
  assert.equal(await page.evaluate(() => window.__recs.at(-1).lang), "hi-IN");
  assert.equal(await page.evaluate(() => window.__recs.at(-1).interimResults), true);

  // live (interim) words appear, then settle
  await page.evaluate(() => window.__speak([["poster chahiye", false]]));
  assert.equal(await page.inputValue("#input"), "Typed first. poster chahiye");
  await page.evaluate(() => window.__speak([["poster chahiye fest ke liye", true]]));
  await page.click("#voice-btn"); // Stop
  await page.waitForSelector("#voice-btn:not(.listening)");
  assert.equal(await page.inputValue("#input"), "Typed first. poster chahiye fest ke liye");
  assert.match(await page.textContent("#voice-status"), /Check the words/);
  assert.match(await page.textContent("#counter"), /^40 \/ 6000$/);

  // the chosen language goes to the server, and is remembered
  await page.click("#analyze");
  await page.waitForSelector("#review:not([hidden])");
  assert.equal(bodies.at(-1).lang, "hi-IN");
  await page.reload();
  assert.equal(await page.inputValue("#lang"), "hi-IN");
  assert.deepEqual(page.errors, []);
});

test("voice: Auto-detect listens in the device's language and says so", async () => {
  const page = await newPage({ viewport: { width: 1280, height: 860 }, locale: "hi-IN" });
  await page.goto(base);
  assert.equal(await page.inputValue("#lang"), "auto");
  await page.click("#voice-btn");
  await page.waitForSelector("#voice-btn.listening");
  assert.equal(await page.evaluate(() => window.__recs.at(-1).lang), "hi-IN");
  assert.match(await page.textContent("#voice-status"), /Listening in Hindi \(hi-IN\), your device's language/);
  await page.click("#voice-btn");
  await page.waitForSelector("#voice-btn:not(.listening)");
  assert.deepEqual(page.errors, []);
});

test("voice: Auto-detect on an English device listens in English and sends no language; errors are plain", async () => {
  const page = await newPage({ viewport: { width: 1280, height: 860 }, locale: "en-US" });
  await page.goto(base);
  assert.equal(await page.inputValue("#lang"), "auto");
  assert.equal(await page.locator("#lang option").count(), 13);
  await page.click("#voice-btn");
  await page.waitForSelector("#voice-btn.listening");
  assert.equal(await page.evaluate(() => window.__recs.at(-1).lang), "en-US");
  await page.evaluate(() => window.__fail("not-allowed"));
  await page.waitForSelector("#voice-btn:not(.listening)");
  assert.match(await page.textContent("#voice-status"), /Allow the microphone/);

  // a phone that stops after a pause with nothing heard
  await page.click("#voice-btn");
  await page.waitForSelector("#voice-btn.listening");
  await page.evaluate(() => window.__end());
  await page.waitForSelector("#voice-btn:not(.listening)");
  assert.match(await page.textContent("#voice-status"), /No speech heard/);

  await page.fill("#input", "Make a presentation in 10 slides on the topic computers");
  await page.click("#analyze");
  await page.waitForSelector("#review:not([hidden])");
  assert.equal("lang" in bodies.at(-1), false);
  assert.deepEqual(page.errors, []);
});

test("voice: browsers without speech recognition say so instead of breaking", async () => {
  const page = await newPage({ viewport: { width: 1280, height: 860 } }, false);
  await page.goto(base);
  assert.equal(await page.isHidden("#voice-btn"), true);
  assert.match(await page.textContent("#voice-status"), /isn't available in this browser/);
  assert.deepEqual(page.errors, []);
});

test("phone: fields are at least 16px and buttons at least 44px tall", async () => {
  const page = await newPage({ ...devices["iPhone 13"], hasTouch: true, isMobile: true });
  await page.goto(base);
  const sizes = await page.evaluate(() =>
    ["#input", "#lang"].map((s) => parseFloat(getComputedStyle(document.querySelector(s)).fontSize)));
  for (const px of sizes) assert.ok(px >= 16, `font ${px}px`);
  const heights = await page.evaluate(() =>
    ["#voice-btn", "#shot-btn", "#analyze", ".chip", "#theme-toggle", "#lang"].map((s) => [s, document.querySelector(s).getBoundingClientRect().height]));
  for (const [s, h] of heights) assert.ok(h >= 44, `${s} is ${h}px`);
  const wide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  assert.equal(wide, false, "no sideways scrolling");
  assert.deepEqual(page.errors, []);
});
