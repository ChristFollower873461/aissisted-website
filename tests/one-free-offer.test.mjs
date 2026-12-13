import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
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
    assert.doesNotMatch(text, /#fit-call(?![\w-])/, `${page} still links the old form`);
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
  for (const page of ["compare", "case-studies", "openclaw", "openclaw-florida"]) { // the same four as RETIRED below
    assert.match(read(`${page}.html`), /fit call/i, `${page}.html no longer needs this guard; remove it from the list`);
    for (const from of [`/${page}`, `/${page}.html`]) {
      const rule = rules.find((candidate) => candidate[0] === from);
      assert.ok(rule && rule[2] === "301" && !rule[1].includes(page), `${from} must redirect away`);
    }
  }
});

// The list above is the pages the change touched. This one walks every page file, so a page nobody
// thought of cannot keep the old name. Machine-readable files (JSON, the MCP tool list) are not pages
// and carry the old name until the registry is re-approved. Folders the site never serves, and any
// folder a tool leaves behind (reports, caches), are not entered.
const RETIRED = ["compare", "case-studies", "openclaw", "openclaw-florida"];
const NOT_SERVED = new Set(["node_modules", "backups", "tests", "scripts", "tools", "config", "db", "migrations", "functions",
  "coverage", "qa-output", "playwright-report", "test-results"]);

function pageFiles(dir = "") {
  const found = [];
  for (const entry of readdirSync(new URL(`../${dir}`, import.meta.url), { withFileTypes: true })) {
    const path = `${dir}${entry.name}`;
    if (entry.name.startsWith(".") || NOT_SERVED.has(entry.name)) continue;
    if (entry.isDirectory()) {
      // Only /docs/mcp is served from docs/ (functions/_middleware.js blocks the rest).
      if (path !== "docs") found.push(...pageFiles(`${path}/`));
    } else if (entry.name.endsWith(".html")) found.push(path);
  }
  return found;
}

test("no served page file names the Fit Call or links the old form", () => {
  const retired = new Set(RETIRED.map((page) => `${page}.html`));
  const pages = [...pageFiles(), "docs/mcp.html"].filter((file) => !retired.has(file));
  assert.ok(pages.length > 60, `expected the whole site, found ${pages.length} page files`);
  for (const page of pages) {
    const text = read(page);
    assert.doesNotMatch(text, /fit call/i, `${page} still names the Fit Call`);
    assert.doesNotMatch(text, /two a week|two accepted calls per week/i, `${page} still claims a weekly limit`);
    assert.doesNotMatch(text, /#fit-call(?![\w-])/, `${page} still links the old form`);
  }
});
