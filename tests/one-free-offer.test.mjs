import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

// 2026-12-12: the site has one free offer, the "Free 15-minute workflow check", with its own page and form.
test("visitor-facing pages name one free 15-minute offer and claim no weekly limit", () => {
  for (const page of ["index.html", "book/index.html", "book/booking.js", "contact/index.html", "workflow-automation/index.html",
    "workflow-check/index.html", "services/index.html", "thank-you.html", "llms.txt", "knowledge/small-business-ai-help.md",
    "docs/mcp.html"]) {
    const text = read(page);
    assert.doesNotMatch(text, /fit call/i, `${page} still names the Fit Call`);
    assert.doesNotMatch(text, /two a week|two accepted calls per week/i, `${page} still claims a weekly limit`);
    assert.doesNotMatch(text, /#fit-call"/, `${page} still links the old form`);
  }
});

test("the workflow check is reachable from Home, Contact, Book and Workflow automation", () => {
  assert.match(read("index.html").split('id="proof"')[0], /href="\.\/workflow-check\/">Free 15-minute workflow check</, "home hero");
  assert.match(read("contact/index.html").split("<form")[0], /href="\.\.\/workflow-check\/">Free 15-minute workflow check</, "contact, above the form");
  assert.match(read("book/index.html"), /href="\.\.\/workflow-check\/">Free 15-minute workflow check</);
  assert.match(read("workflow-automation/index.html"), /href="\.\.\/workflow-check\/">Free 15-minute workflow check</);
  assert.equal((read("book/index.html").match(/<form\b/g) || []).length, 1, "the booking page keeps only the paid booking form");
});

// Four retired pages still carry the old name in their files. That is acceptable only while each one is
// redirected before it can be served, so a visitor or crawler never receives the file.
test("retired pages that still say Fit Call are redirected and never served", () => {
  const rules = read("_redirects").split("\n").map((line) => line.split("#")[0].trim().split(/\s+/)).filter((rule) => rule.length >= 3);
  for (const page of ["compare", "case-studies", "openclaw", "openclaw-florida"]) {
    assert.match(read(`${page}.html`), /fit call/i, `${page}.html no longer needs this guard; remove it from the list`);
    for (const from of [`/${page}`, `/${page}.html`]) {
      const rule = rules.find((candidate) => candidate[0] === from);
      assert.ok(rule && rule[2] === "301" && !rule[1].includes(page), `${from} must redirect away`);
    }
  }
});
