// Browser tests of the Round 3 journeys: client reply merge, screenshot input,
// scope of work, refresh, Back button, double clicks and bad input. Gemini is
// replaced by the fixtures in tests/fixtures/samples.js.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { start } from "./server.js";
import { ANALYSIS, EXTRACT, mergeFor, sampleKey } from "../fixtures/samples.js";
import { SAMPLE_REPLIES } from "../../public/js/samples.js";

const require = createRequire(import.meta.url);
const { chromium, devices } = require("playwright");
const SHOTS = process.env.SHOTS_DIR;

const fixture = {
  current: (body) => ANALYSIS[sampleKey(body.text)] || ANALYSIS.slides,
  merge: mergeFor,
  extract: () => EXTRACT,
};
let server, browser, base;
before(async () => {
  server = await start(fixture);
  base = `http://localhost:${server.address().port}/`;
  browser = await chromium.launch();
});
after(async () => { await browser?.close(); server?.close(); });

async function newPage(opts = { viewport: { width: 1280, height: 860 } }) {
  const ctx = await browser.newContext({ ...opts, permissions: ["clipboard-read", "clipboard-write"] });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.errors = errors;
  return page;
}

async function checkSample(page, key) {
  await page.goto(base);
  await page.click(`[data-sample="${key}"]`);
  await page.click("#analyze");
  await page.waitForSelector("#review:not([hidden])");
}

async function mergeSample(page) {
  await page.click("#merge summary");
  await page.click("#merge-sample");
  await page.click("#merge-go");
  await page.waitForSelector("#merge-report:not([hidden])");
}

test("desktop: poster request -> client's reply merged -> scope of work, with Back and refresh", async () => {
  const page = await newPage();
  await checkSample(page, "poster");
  assert.match(await page.textContent("#scope-gate"), /3 to go/);
  assert.equal(await page.getAttribute("#make-scope", "aria-disabled"), "true");
  await page.click("#make-scope", { force: true }); // aria-disabled: it explains instead of opening
  assert.ok(await page.isHidden("#scope"));
  assert.match(await page.textContent("#toast"), /Answer the blockers first/);

  await mergeSample(page);
  const report = await page.textContent("#merge-report-text");
  assert.match(report, /4 points answered in their words/);
  assert.match(report, /words aren't in the reply/);
  assert.match(report, /New in the reply: Logo and events/);
  // Reply quotes are highlighted in a second client bubble, linked to their points.
  assert.deepEqual(await page.locator(".reply-round mark").allTextContents(), [
    "Size A3 for printing, plus one square version for Instagram", "Need the final by 5 Feb", "Budget is 1500 rupees",
    "I'll send the logo and the list of events today", "2 revisions ok",
  ]);
  await page.click(".reply-round mark >> nth=1");
  assert.ok(await page.locator('.point.flash .label-input').evaluate((el) => el.value === "Deadline"));
  // The AI's slip stays open with its reading labelled as a guess.
  assert.match(await page.locator(".point.unclear .downgrade:not([hidden])").textContent(), /“black and green”, but those words aren't in the reply/);
  assert.equal(await page.locator("#gap-list .gap-pin").allTextContents().then((t) => t.filter((x) => x === "Colours").length), 0, "no 'Not mentioned at all' pin for a point the reply talked about");
  // The reply to the client is now a short follow-up with only what is open.
  const reply = await page.inputValue("#reply-editor");
  assert.match(reply, /Just 2 more things/);
  assert.doesNotMatch(reply, /budget/i);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/r3-merged-desktop.png`, fullPage: true });

  // Scope of work
  assert.equal(await page.getAttribute("#make-scope", "aria-disabled"), "false");
  await page.click("#make-scope");
  await page.waitForSelector("#scope:not([hidden])");
  assert.equal(new URL(page.url()).hash, "#scope");
  assert.equal(await page.inputValue("#sf-delivery"), "Final poster by 5 Feb");
  assert.equal(await page.inputValue("#sf-revisions"), "2");
  // Opening the scope keeps "Back to the brief" in view (no jump to the #scope anchor).
  assert.equal(await page.evaluate(() => window.scrollY), 0);
  assert.ok(await page.locator("#scope-back").evaluate((el) => el.getBoundingClientRect().top >= 60), "Back is below the sticky bar");
  // The client's budget is shown as a hint, not typed in as the price; terms and
  // the client's own tasks are not deliverables; the event dates are project details.
  assert.equal(await page.inputValue("#sf-price"), "");
  assert.match(await page.textContent("#sf-price-hint"), /client's budget: .*1500/);
  assert.match(await page.locator("#scope-doc .sd-context").textContent(), /Event dates/);
  const delivered = await page.locator("#scope-doc ol.sd-list").textContent();
  assert.doesNotMatch(delivered, /Budget|Deadline|logo and the list of events|Event dates/);
  assert.match(await page.textContent("#scope-doc"), /The client will provide/);
  // A negative revisions count is corrected in the field too, not only on the sheet.
  await page.fill("#sf-revisions", "-3");
  assert.equal(await page.inputValue("#sf-revisions"), "0");
  assert.match(await page.textContent("#scope-doc"), /No revisions included/);
  await page.fill("#sf-revisions", "2");
  await page.fill("#sf-freelancer", "Riya Sharma");
  await page.fill("#sf-client", "Technova team");
  await page.fill("#sf-price", "₹1,500");
  const doc = await page.textContent("#scope-doc");
  assert.match(doc, /Riya Sharma/);
  assert.match(doc, /Price₹1,500Still to agree/, "the price is the freelancer's, with no client quote under it");
  assert.match(doc, /Still to agree/);
  assert.match(doc, /Colours/);
  await page.click("#scope-copy");
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  assert.match(copied, /^\*Scope of work\*/);
  assert.match(copied, /Price: ₹1,500/);
  assert.match(await page.getAttribute("#scope-wa", "href"), /^https:\/\/wa\.me\/\?text=.*Riya%20Sharma/);
  assert.match(await page.getAttribute("#scope-mail", "href"), /^mailto:\?subject=Scope%20of%20work/);
  // Download PDF opens the print window with a sensible file name.
  await page.evaluate(() => { window.print = () => { window.__printed = document.title; }; });
  await page.click("#scope-pdf");
  assert.equal(await page.evaluate(() => window.__printed), "Scope of work - Technova team");
  await page.emulateMedia({ media: "print" });
  assert.ok(await page.isHidden(".scope-form"));
  assert.ok(await page.isHidden(".bar"));
  assert.ok(await page.isVisible("#scope-doc"));
  // The scope of work really is one A4 page.
  const pdf = (await page.pdf({ format: "A4" })).toString("latin1");
  assert.equal((pdf.match(/\/Type\s*\/Page[^s]/g) || []).length, 1, "scope PDF is one page");
  await page.emulateMedia({ media: "screen" });
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/r3-scope-desktop.png`, fullPage: true });

  // Refresh: everything comes back, including the scope form.
  await page.reload();
  await page.waitForSelector("#scope:not([hidden])");
  assert.equal(await page.inputValue("#sf-freelancer"), "Riya Sharma");
  // Browser Back returns to the brief, still merged.
  await page.goBack();
  await page.waitForSelector("#review:not([hidden])");
  assert.equal(await page.locator(".reply-round").count(), 1);
  assert.match(await page.inputValue("#reply-editor"), /Just 2 more things/);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("undo a merge puts the brief and their reply back; the same reply can't be added twice", async () => {
  const page = await newPage();
  await checkSample(page, "slides");
  await mergeSample(page);
  assert.equal(await page.locator(".point.confirmed").count(), 8);
  assert.match(await page.inputValue("#reply-editor"), /That covers everything/);
  // Undo survives a refresh, with the summary of what changed.
  await page.reload();
  await page.waitForSelector("#review:not([hidden])");
  assert.ok(await page.isVisible("#merge-report"));
  assert.ok(await page.isVisible("#merge-undo"));
  await page.click("#merge-undo");
  assert.equal(await page.locator(".point.confirmed").count(), 2);
  assert.equal(await page.locator(".reply-round").count(), 0);
  assert.equal(await page.inputValue("#merge-input"), SAMPLE_REPLIES.slides);
  assert.match(await page.inputValue("#reply-editor"), /Before I start/);
  await page.click("#merge-go");
  await page.waitForSelector("#merge-report:not([hidden])");
  // Second time with the same text is refused politely.
  await page.click("#merge summary").catch(() => {});
  assert.ok(await page.isHidden("#merge"), "nothing left open, so the reply box hides");
  await page.context().close();
});

test("Hinglish website: a vague deadline stays a blocker for a second round; mark as answered unlocks the scope", async () => {
  const page = await newPage();
  await checkSample(page, "website");
  await mergeSample(page);
  assert.match(await page.textContent("#merge-report-text"), /1 still vague/);
  const reply = await page.inputValue("#reply-editor");
  assert.match(reply, /Answers ke liye thanks! Bas 2 cheezein/);
  assert.match(await page.textContent("#scope-gate"), /1 to go/);
  const deadline = page.locator(".point.unclear").filter({ has: page.locator(".quote.from-reply") });
  assert.match(await deadline.locator(".quote").textContent(), /2 weeks mein ho jaye toh best/);
  await deadline.locator(".answer").click();
  await page.locator(".point.flash .detail-input, .point .detail-input:focus").first().fill("Launch by 28 Dec");
  assert.equal(await page.getAttribute("#make-scope", "aria-disabled"), "false");
  // The scope uses the freelancer's answer, not the client's vague words.
  await page.click("#make-scope");
  await page.waitForSelector("#scope:not([hidden])");
  assert.equal(await page.inputValue("#sf-delivery"), "Launch by 28 Dec");
  assert.doesNotMatch(await page.textContent("#scope-doc"), /2 weeks mein/);
  // Only one "pages" deliverable: the reply's "3 pages" replaces the request's list.
  assert.equal(await page.locator("#scope-doc ol.sd-list li").filter({ hasText: /^Page/ }).count(), 1);
  assert.match(await page.locator("#scope-doc .sd-context").textContent(), /Business/);
  // Blank name, client and price: Download asks first and, on Cancel, focuses the first blank field.
  await page.evaluate(() => { window.print = () => { window.__printed = true; }; });
  await page.click("#scope-pdf");
  await page.waitForSelector("#confirm[open]");
  assert.match(await page.textContent("#confirm-body"), /your name, the client's name and the price/);
  await page.click("#confirm-cancel");
  assert.equal(await page.evaluate(() => document.activeElement.id), "sf-freelancer");
  assert.equal(await page.evaluate(() => window.__printed), undefined);
  await page.click("#scope-pdf");
  await page.click("#confirm-ok");
  assert.equal(await page.evaluate(() => window.__printed), true);
  // Email is plain text with a short subject.
  const mail = decodeURIComponent(await page.getAttribute("#scope-mail", "href"));
  assert.match(mail, /^mailto:\?subject=Scope of work&/);
  assert.doesNotMatch(mail, /\*/);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("scope fields follow the brief until you type in them: undo a merge, then mark the deadline answered", async () => {
  const page = await newPage();
  await checkSample(page, "poster");
  await mergeSample(page);
  await page.click("#make-scope");
  await page.waitForSelector("#scope:not([hidden])");
  assert.equal(await page.inputValue("#sf-delivery"), "Final poster by 5 Feb");
  assert.match(await page.inputValue("#sf-project"), /poster/i);
  await page.fill("#sf-project", "Technova 2026 fest poster (A3 + Instagram)");
  await page.click("#scope-back");
  await page.waitForSelector("#review:not([hidden])");
  await page.click("#merge-undo");
  const deadline = page.locator(".point").filter({ has: page.locator('.label-input[aria-label="Name of point “Deadline”"]') });
  await deadline.locator(".answer").click();
  await page.locator(".point .detail-input:focus").fill("Final by 10 Feb");
  // Other open blockers are answered by hand too, so the scope unlocks.
  while (await page.getAttribute("#make-scope", "aria-disabled") === "true") {
    await page.locator(".point.unclear .answer, .point.missing .answer").filter({ visible: true }).first().click();
    await page.locator(".point .detail-input:focus").fill("Agreed in chat");
  }
  await page.click("#make-scope");
  await page.waitForSelector("#scope:not([hidden])");
  assert.equal(await page.inputValue("#sf-delivery"), "Final by 10 Feb", "no stale date from the undone reply");
  assert.equal(await page.inputValue("#sf-project"), "Technova 2026 fest poster (A3 + Instagram)", "what you typed is kept");
  assert.match(await page.textContent("#scope-doc .sd-title"), /Technova 2026 fest poster/);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("keyboard focus follows the work: after a merge, and from the locked scope button; dark devices open dark", async () => {
  const page = await newPage({ viewport: { width: 1280, height: 860 }, colorScheme: "dark" });
  await page.goto(base);
  assert.equal(await page.getAttribute("html", "data-theme"), "dark");
  await checkSample(page, "poster");
  await page.click("#make-scope", { force: true });
  assert.ok(await page.evaluate(() => Boolean(document.activeElement.closest(".point.blocker, .point"))), "focus moved to the first blocker");
  await page.click("#merge summary");
  await page.click("#merge-sample");
  await page.focus("#merge-input");
  await page.keyboard.press("Control+Enter");
  await page.waitForSelector("#merge-report:not([hidden])");
  assert.equal(await page.evaluate(() => document.activeElement.id), "merge-report-text");
  // A toast about the brief does not follow you onto the scope page.
  await page.click("#make-scope");
  await page.waitForSelector("#scope:not([hidden])");
  assert.ok(await page.isHidden("#toast"));
  await page.context().close();
});

test("merge errors keep the reply: empty box, busy AI, and a double click sends once", async () => {
  const page = await newPage();
  await checkSample(page, "slides");
  await page.click("#merge summary");
  await page.click("#merge-go");
  assert.match(await page.textContent("#merge-error"), /Paste what the client answered/);

  fixture.status = 503;
  await page.fill("#merge-input", "Friday is fine");
  await page.click("#merge-go");
  await page.waitForFunction(() => !document.getElementById("merge-error").hidden, null, { timeout: 15000 });
  assert.match(await page.textContent("#merge-error"), /busy/);
  assert.equal(await page.inputValue("#merge-input"), "Friday is fine");
  delete fixture.status;

  let calls = 0;
  page.on("request", (r) => { if (r.url().endsWith("/api/merge")) calls++; });
  fixture.delayMs = 400;
  await page.fill("#merge-input", SAMPLE_REPLIES.slides);
  await page.click("#merge-go");
  await page.click("#merge-go", { force: true }).catch(() => {});
  await page.keyboard.press("Control+Enter");
  await page.waitForSelector("#merge-report:not([hidden])");
  delete fixture.delayMs;
  assert.equal(calls, 1);
  await page.context().close();
});

test("screenshot: read a chat image, leave out my messages, check the text, then analyse it", async () => {
  const page = await newPage();
  await page.goto(base);
  // A real PNG: a screenshot of a small page that looks like a chat.
  const shot = await page.screenshot({ clip: { x: 0, y: 0, width: 300, height: 500 } });
  await page.setInputFiles("#shot-input", { name: "chat.png", mimeType: "image/png", buffer: shot });
  await page.waitForSelector("#shot-note:not([hidden])");
  assert.equal(await page.inputValue("#input"), "Hi, I saw your designs on Instagram 😊\nNeed a logo for my bakery, Sweet Crumbs\nsomething modern and clean. can you do it by next week? budget around 2000");
  assert.match(await page.textContent("#shot-text"), /Left out 1 message you sent/);
  assert.ok(await page.getAttribute("#shot-thumb", "src").then((s) => s.startsWith("data:image/jpeg")));
  await page.click("#shot-include");
  assert.match(await page.inputValue("#input"), /Me: Hi! Sure/);
  await page.click("#shot-include");
  assert.doesNotMatch(await page.inputValue("#input"), /Me:/);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/r3-screenshot-desktop.png` });
  // The person can correct the text before checking it.
  await page.fill("#input", (await page.inputValue("#input")) + "\nlogo in PNG please");
  await page.click("#analyze");
  await page.waitForSelector("#review:not([hidden])");
  assert.match(await page.textContent("#original"), /logo in PNG please/);
  await page.context().close();
});

test("screenshot: wrong file type and a failing read leave the page usable", async () => {
  const page = await newPage();
  await page.goto(base);
  await page.setInputFiles("#shot-input", { name: "brief.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4") });
  assert.match(await page.textContent("#form-error"), /PNG, JPEG or WebP/);
  await page.setInputFiles("#shot-input", { name: "broken.png", mimeType: "image/png", buffer: Buffer.from("not really a png") });
  await page.waitForFunction(() => !document.getElementById("form-error").hidden && /couldn't be opened/.test(document.getElementById("form-error").textContent));
  assert.ok(await page.isVisible("#intake"));
  const saved = fixture.extract;
  fixture.extract = () => ({ messages: [], note: "This looks like a photo, not a chat." });
  const shot = await page.screenshot({ clip: { x: 0, y: 0, width: 200, height: 200 } });
  await page.setInputFiles("#shot-input", { name: "cat.png", mimeType: "image/png", buffer: shot });
  await page.waitForFunction(() => /No client messages found/.test(document.getElementById("form-error").textContent));
  assert.match(await page.textContent("#form-error"), /not a chat/);
  fixture.extract = saved;
  await page.context().close();
});

test("double click on Check sends one request; refresh mid-typing keeps the text; Start fresh deletes it", async () => {
  const page = await newPage();
  await page.goto(base);
  await page.fill("#input", "half typed message for a logo");
  await page.waitForTimeout(400);
  await page.reload();
  assert.equal(await page.inputValue("#input"), "half typed message for a logo");

  let calls = 0;
  page.on("request", (r) => { if (r.url().endsWith("/api/analyze")) calls++; });
  await page.click('[data-sample="slides"]');
  fixture.delayMs = 300;
  await page.dblclick("#analyze");
  await page.waitForSelector("#review:not([hidden])");
  delete fixture.delayMs;
  assert.equal(calls, 1);

  await page.locator(".point.missing .question-input").first().fill("When is the class?");
  await page.waitForTimeout(400);
  await page.reload();
  await page.waitForSelector("#review:not([hidden])");
  assert.equal(await page.locator(".point.missing .question-input").first().inputValue(), "When is the class?");
  assert.match(await page.inputValue("#reply-editor"), /When is the class\?/);

  await page.click("#start-fresh");
  await page.click("#confirm-ok");
  await page.waitForSelector("#intake:not([hidden])");
  assert.equal(await page.inputValue("#input"), "");
  assert.ok(await page.isHidden("#back-to-brief"));
  await page.reload();
  assert.ok(await page.isVisible("#intake"));
  assert.equal(await page.evaluate(() => localStorage.length), 0);
  await page.context().close();
});

test("tampered saved data is re-checked: a fake Confirmed point is not trusted", async () => {
  const page = await newPage();
  await page.goto(base);
  await page.evaluate(() => localStorage.setItem("briefready:v1", JSON.stringify({
    v: 1, at: Date.now(), view: "review", text: "Need a logo for my bakery", summary: "<img src=x onerror=alert(1)>",
    items: [{ id: 1, category: "confirmed", label: "Budget", detail: "₹50,000", quote: "budget is 50000", priority: "nice_to_have" }, { id: 2, category: "bogus" }, "junk"],
  })));
  await page.reload();
  await page.waitForSelector("#review:not([hidden])");
  assert.equal(await page.locator(".point").count(), 1);
  assert.equal(await page.locator(".point.unclear").count(), 1);
  assert.equal(await page.locator("#summary img").count(), 0);
  await page.evaluate(() => localStorage.setItem("briefready:v1", "{broken"));
  await page.reload();
  assert.ok(await page.isVisible("#intake"));
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("phone: the whole journey works on a Pixel 7 without sideways scrolling", async () => {
  const page = await newPage({ ...devices["Pixel 7"] });
  await checkSample(page, "slides");
  await mergeSample(page);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/r3-merged-phone.png`, fullPage: true });
  await page.click("#make-scope");
  await page.waitForSelector("#scope:not([hidden])");
  await page.fill("#sf-freelancer", "Riya");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(overflow <= 1, `page is ${overflow}px wider than the screen`);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/r3-scope-phone.png`, fullPage: true });
  await page.click("#scope-back");
  await page.waitForSelector("#review:not([hidden])");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});
