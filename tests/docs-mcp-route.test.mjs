import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

import { onRequest } from "../functions/_middleware.js";

const root = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");

function redirectRules() {
  return read("_redirects")
    .split("\n")
    .map((line) => line.split("#")[0].trim().split(/\s+/))
    .filter((parts) => parts.length >= 2 && parts[0].startsWith("/"))
    .map(([from, to, status = "302"]) => ({ from, to, status }));
}

async function throughMiddleware(pathname) {
  let reachedStaticFiles = false;
  const response = await onRequest({
    request: new Request(`https://aissistedconsulting.com${pathname}`),
    env: {},
    next: async () => {
      reachedStaticFiles = true;
      return new Response("static file", { status: 200 });
    }
  });
  return { status: response.status, reachedStaticFiles };
}

test("no rewrite points a clean address at its own .html file", () => {
  // Pages answers /x.html with a 308 to /x. A "200" rewrite from /x (or /x/) to /x.html therefore
  // loops forever, which is what kept /docs/mcp from loading. Pages serves x.html at /x by itself.
  for (const rule of redirectRules()) {
    if (rule.status !== "200" || !rule.to.endsWith(".html")) continue;
    const clean = rule.to.slice(0, -".html".length);
    assert.notEqual(rule.from.replace(/\/$/, ""), clean, `${rule.from} -> ${rule.to} would loop`);
  }
  assert.ok(!redirectRules().some((rule) => rule.from.startsWith("/docs/mcp")), "no rule is needed for /docs/mcp");
});

test("the MCP docs page is a real file at the address the manifest gives out", () => {
  assert.ok(existsSync(new URL("docs/mcp.html", root)));
  assert.ok(!existsSync(new URL("docs/mcp/index.html", root)), "one file, one address");
  assert.match(read("docs/mcp.html"), /<link rel="canonical" href="https:\/\/aissistedconsulting\.com\/docs\/mcp">/);
  assert.match(read("functions/.well-known/mcp.json.js"), /documentation: "https:\/\/aissistedconsulting\.com\/docs\/mcp"/);
});

test("the middleware lets the MCP docs page through and keeps the rest of /docs/ closed", async () => {
  for (const pathname of ["/docs/mcp", "/docs/mcp/", "/docs/mcp.html"]) {
    const result = await throughMiddleware(pathname);
    assert.deepEqual(result, { status: 200, reachedStaticFiles: true }, pathname);
  }
  for (const pathname of ["/docs/", "/docs/booking/booking-setup.md", "/docs/project/README.md", "/docs/mcp.html.bak", "/docs/mcp/extra"]) {
    const result = await throughMiddleware(pathname);
    assert.deepEqual(result, { status: 404, reachedStaticFiles: false }, pathname);
  }
});
