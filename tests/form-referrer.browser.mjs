// Offline real-browser regression: only a loopback server receives requests.
// Run: PLAYWRIGHT_MODULE=/absolute/playwright/index.mjs node tests/form-referrer.browser.mjs
import assert from "node:assert/strict";
import http from "node:http";
import path from "node:path";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const root = fileURLToPath(new URL("../", import.meta.url));
const output = process.env.QA_OUTPUT || "/tmp/aic-form-referrer";
await mkdir(output, { recursive: true });
const config = await readFile(path.join(root, "_headers"), "utf8");
const globalBlock = config.split(/\r?\n(?=\/)/).find(block => block.startsWith("/*\n") || block.startsWith("/*\r\n"));
const policy = globalBlock?.match(/^\s+Referrer-Policy:\s*(.+)$/mi)?.[1].trim();
const requests = [], cases = [], blockedExternal = [];
let activePolicy = policy;
const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".woff2": "font/woff2" };
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const body = Buffer.concat(chunks).toString();
  requests.push({ path: url.pathname, method: req.method, referer: req.headers.referer || null, body });
  if (activePolicy) res.setHeader("Referrer-Policy", activePolicy);
  if (url.pathname.startsWith("/api/") || url.pathname === "/referrer-probe") {
    res.setHeader("Content-Type", "application/json");
    let payload = { ok: true };
    if (url.pathname === "/api/book/availability") payload = {
      ok: true, timezone: "America/New_York", reservationAmountCents: 22500, currency: "usd",
      policyVersion: "synthetic", policySha256: "a".repeat(64), releaseId: "synthetic",
      offerId: "synthetic", offerVersion: 1, slots: [{
        slotId: "synthetic-slot", startsAt: "2027-01-05T15:00:00Z", endsAt: "2027-01-05T16:00:00Z",
        timezone: "America/New_York", label: "Synthetic appointment", status: "available"
      }]
    };
    if (url.pathname === "/api/contact/submit") payload = { ok: true, inquiry: { id: "synthetic-inquiry" } };
    if (url.pathname === "/api/book/fit-call") payload = {
      ok: true, inquiryId: "synthetic-fit", status: "pending_manual_review", scheduled: false, paymentRequired: false
    };
    // Never provide a Stripe destination or create a real checkout.
    if (url.pathname === "/api/book/create-checkout") {
      res.statusCode = 503;
      payload = { ok: false, code: "checkout_recovery_pending" };
    }
    return res.end(JSON.stringify(payload));
  }
  const relative = decodeURIComponent(url.pathname).replace(/^\//, "");
  let filename = path.resolve(root, relative || ".");
  if (url.pathname.endsWith("/")) filename = path.join(filename, "index.html");
  if (!filename.startsWith(root)) { res.statusCode = 403; return res.end(); }
  try {
    const data = await readFile(filename);
    res.setHeader("Content-Type", mime[path.extname(filename)] || "application/octet-stream");
    res.end(data);
  } catch { res.statusCode = 404; res.end(); }
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const origin = "http://127.0.0.1:" + server.address().port;
let browser;
try {
  browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_EXECUTABLE || undefined,
    args: ["--disable-background-networking", "--disable-component-update", "--no-first-run"] });
  for (const mode of ["sitewide", "explicit-fetch-isolation", "first-touch"]) {
    for (const gpc of [false, true]) {
      for (const kind of ["contact", "workflow", "fit", "checkout"]) {
        const result = { mode, gpc, kind, status: "failed" };
        const start = requests.length;
        activePolicy = mode !== "explicit-fetch-isolation" ? policy : "unsafe-url";
        const context = await browser.newContext({ serviceWorkers: "block", reducedMotion: "reduce" });
        try {
          await context.route("**/*", route => {
            if (new URL(route.request().url()).origin === origin) return route.continue();
            blockedExternal.push(route.request().url());
            return route.abort("blockedbyclient");
          });
          await context.addInitScript(({ gpc }) => {
            Object.defineProperty(navigator, "globalPrivacyControl", { get: () => gpc });
            window.__fetchCalls = [];
            const nativeFetch = window.fetch.bind(window);
            window.fetch = (input, init) => {
              window.__fetchCalls.push({ url: String(input), policy: init?.referrerPolicy || null });
              return nativeFetch(input, init);
            };
          }, { gpc });
          const page = await context.newPage();
          page.setDefaultTimeout(8000);
          const routePath = kind === "contact" ? "/contact/" : kind === "workflow" ? "/workflow-check/" : "/book/";
          if (mode === "first-touch") {
            const landing = await page.goto(origin + "/?utm_source=chatgpt&utm_medium=cpc");
            assert.equal(landing.status(), 200, "campaign landing must load the real homepage");
            if (!gpc) assert.equal(await page.evaluate(() => AicFirstTouch.read()?.utm_source), "chatgpt");
            await page.goto(origin + routePath);
          } else await page.goto(origin + routePath + "?gclid=SYNTHETIC_CLICK&utm_source=SYNTHETIC_SOURCE&private=SYNTHETIC_PRIVATE&email=SYNTHETIC_EMAIL&token=SYNTHETIC_TOKEN#SYNTHETIC_FRAGMENT");
          if (mode === "sitewide") assert.equal(policy, "no-referrer", "global _headers must specify no-referrer");
          await page.evaluate(() => fetch("/referrer-probe"));
          const probe = requests.slice(start).find(r => r.path === "/referrer-probe");
          if (mode !== "explicit-fetch-isolation") assert.equal(probe.referer, null, "sitewide native fetch leaked a referrer");
          else assert.match(probe.referer || "", /SYNTHETIC_PRIVATE/, "unsafe-url control must demonstrate a real referrer");
          const selector = kind === "fit" ? "[data-fit-call-form]" : kind === "checkout" ? "#booking-form" : "[data-contact-form]";
          const form = page.locator(selector);
          await form.locator('[name="name"]').fill("Synthetic Test");
          await form.locator('[name="email"]').fill("synthetic@example.test");
          await form.locator('[name="company"]').fill("Synthetic test company");
          if (kind === "contact" || kind === "workflow") {
            await form.locator('[name="message"]').fill("Synthetic offline referrer regression.");
            if (kind === "workflow") await form.locator('[name="helpTiming"]').selectOption("yes");
          }
          if (kind === "fit") await form.locator('[name="summary"]').fill("Synthetic offline fit request.");
          if (kind === "checkout") {
            await page.locator('[data-slot-id="synthetic-slot"]').click();
            await form.locator('[name="routeId"]').selectOption("workflow_improvement");
            await form.locator('[name="policyAccepted"]').check();
          } else await form.locator('[name="consentToSubmit"]').check();
          const endpoint = kind === "fit" ? "/api/book/fit-call" : kind === "checkout" ? "/api/book/create-checkout" : "/api/contact/submit";
          const response = page.waitForResponse(r => new URL(r.url()).pathname === endpoint);
          await form.locator('button[type="submit"]').click();
          await response;
          if (kind === "checkout") await page.locator("#booking-submit-status").filter({ hasText: "Checkout has not been confirmed" }).waitFor();
          else if (kind === "fit") await page.locator("[data-fit-call-status]").filter({ hasText: "Request received." }).waitFor();
          else await page.locator("#contact-submit-status").filter({ hasText: "Inquiry received." }).waitFor();
          const apiRequests = requests.slice(start).filter(r => r.path.startsWith("/api/"));
          const expected = kind === "fit" || kind === "checkout" ? ["/api/book/availability", endpoint] : [endpoint];
          assert.deepEqual(apiRequests.map(r => r.path), expected);
          const calls = await page.evaluate(() => window.__fetchCalls);
          for (const request of apiRequests) {
            assert.equal(request.referer, null, request.path + " leaked an HTTP Referer");
            const call = calls.find(c => new URL(c.url, origin).pathname === request.path);
            assert.equal(call?.policy, "no-referrer", request.path + " needs explicit fetch referrerPolicy");
          }
          if (mode === "first-touch") {
            const payload = JSON.parse(apiRequests.find(r => r.path === endpoint).body);
            if (gpc) {
              assert.equal(payload.firstTouch, undefined);
              assert.equal(await page.evaluate(() => localStorage.getItem("aic_first_touch_v1")), null);
            } else {
              assert.equal(payload.firstTouch.utm_source, "chatgpt");
              assert.equal(payload.firstTouch.utm_medium, "cpc");
              assert.equal(payload.firstTouch.landing_page, "/?utm_source=chatgpt&utm_medium=cpc");
              assert.ok(Number.isFinite(Date.parse(payload.firstTouch.first_seen_at)));
              assert.equal(payload.sourcePage, kind === "fit" ? "/book/#fit-call" : routePath);
            }
          }
          for (const request of apiRequests) {
            for (const marker of ["SYNTHETIC_PRIVATE", "SYNTHETIC_EMAIL", "SYNTHETIC_TOKEN", "SYNTHETIC_FRAGMENT"])
              assert.ok(!request.body.includes(marker), marker + " leaked into request");
          }
          assert.ok(!(await page.evaluate(() => localStorage.getItem("aic_first_touch_v1") || "")).includes("SYNTHETIC_PRIVATE"));
          result.status = "passed";
          result.checkedRequests = apiRequests.map(({ path, method, referer }) => ({ path, method, referer }));
        } catch (error) { result.error = error.stack; }
        finally { cases.push(result); await context.close(); }
      }
    }
  }
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
  const receipt = { status: cases.length === 24 && cases.every(c => c.status === "passed") ? "passed" : "failed",
    total: cases.length, passed: cases.filter(c => c.status === "passed").length,
    failed: cases.filter(c => c.status !== "passed").length, sitewidePolicy: policy,
    apiRequestCount: requests.filter(r => r.path.startsWith("/api/")).length,
    externalForwarded: 0, blockedExternal, cases,
    boundary: "Real Chromium and HTTP loopback server; synthetic API responses only; no vendor SDK downloads, real leads, checkout, or external requests forwarded." };
  await writeFile(path.join(output, "form-referrer-results.json"), JSON.stringify(receipt, null, 2));
  console.log(JSON.stringify(receipt, null, 2));
  if (receipt.status !== "passed") process.exitCode = 1;
}
