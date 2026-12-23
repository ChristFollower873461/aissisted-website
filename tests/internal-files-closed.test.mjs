import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

import { onRequest } from "../functions/_middleware.js";

const root = new URL("../", import.meta.url);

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

// The whole repository is the Pages output directory, so anything the
// middleware does not close is served. /.github/ was open until 2026-12-23:
// https://aissistedconsulting.com/.github/workflows/site-ci.yml returned 200.
test("repository housekeeping folders are not served", async () => {
  for (const pathname of [
    "/.github/workflows/site-ci.yml",
    "/.github/",
    "/backups/easy-search-prelaunch-20260319-063212/pricing.html",
    "/docs/booking/booking-setup.md",
    "/tests/mcp.test.mjs",
    "/db/booking-schema.sql",
    "/config/booking/migration-manifest.json",
    "/scripts/public-truth.mjs",
    "/migrations/",
    "/node_modules/parse5/package.json",
    "/package.json",
    "/wrangler.toml",
    "/STATUS.md",
    "/DEPLOY-READY.md",
    "/README.md",
    "/.dev.vars"
  ]) {
    assert.deepEqual(await throughMiddleware(pathname), { status: 404, reachedStaticFiles: false }, pathname);
  }
});

test("every tracked top-level folder is either public on purpose or closed", async () => {
  // A new top-level folder must be added to one of these two lists on purpose.
  const publicFolders = new Set([
    ".well-known", "about", "api", "assets", "book", "brightway", "components", "contact", "family-ai-help",
    "for-parents", "grail", "guides", "img", "industries", "knowledge", "mac-mini-ai-agent-setup", "play",
    "powered-buildings", "privacy", "privacy-and-control", "private-ai-setup-ocala", "sell-them-a-hammer",
    "services", "small-business-ai-help", "support", "terms", "unrealtor", "workflow-automation", "workflow-check"
  ]);
  // functions/ is compiled by Cloudflare Pages and never uploaded as a static file.
  const closedByPlatform = new Set(["functions"]);
  const tracked = execFileSync("git", ["ls-files"], { cwd: root, encoding: "utf8" }).split("\n").filter((line) => line.includes("/"));
  const folders = [...new Set(tracked.map((line) => line.split("/")[0]))].sort();
  for (const folder of folders) {
    if (publicFolders.has(folder) || closedByPlatform.has(folder)) continue;
    // /tools/ is a redirect to the public /tools page; files under it are closed.
    const probe = folder === "tools" ? "/tools/test_lead_watchers.py" : `/${folder}/anything`;
    const result = await throughMiddleware(probe);
    assert.deepEqual(result, { status: 404, reachedStaticFiles: false }, `/${folder}/ is tracked, not listed as public, and not closed`);
  }
});

test("public well-known and knowledge files still pass through", async () => {
  for (const pathname of ["/.well-known/agent.json", "/knowledge/small-business-ai-help.md", "/favicon.ico", "/llms.txt", "/"]) {
    assert.deepEqual(await throughMiddleware(pathname), { status: 200, reachedStaticFiles: true }, pathname);
  }
});

test("the site has a favicon at the address browsers ask for by default", () => {
  // Most pages declare no icon, so browsers request /favicon.ico. It used to 404 on every page view.
  assert.ok(existsSync(new URL("favicon.ico", root)));
  const bytes = readFileSync(new URL("favicon.ico", root));
  assert.deepEqual([...bytes.subarray(0, 4)], [0, 0, 1, 0], "ICO header");
  assert.ok(bytes.length < 20_000, "a favicon should stay small");
});

test("CI actions are pinned to full commit hashes", () => {
  const workflow = readFileSync(new URL(".github/workflows/site-ci.yml", root), "utf8");
  const uses = [...workflow.matchAll(/uses:\s*(\S+)/g)].map((match) => match[1]);
  assert.ok(uses.length >= 2);
  for (const reference of uses) assert.match(reference, /@[0-9a-f]{40}$/, `${reference} must be pinned to a commit`);
});
