import test from "node:test";
import assert from "node:assert/strict";

import { checkRateLimit, RATE_LIMITS } from "../functions/api/_lib/mcp-rate-limit.js";

// Minimal stand-in for the two D1 statements the limiter runs: the upsert and the read-back.
function fakeDb() {
  const rows = new Map();
  return {
    rows,
    prepare(sql) {
      return {
        bind(...args) {
          return {
            async run() {
              assert.match(sql, /INSERT INTO mcp_rate_counters/);
              const [key, windowStart, updatedAt] = args;
              const row = rows.get(key);
              if (row) {
                row.count += 1;
                row.updatedAt = updatedAt;
              } else {
                rows.set(key, { windowStart, count: 1, updatedAt });
              }
            },
            async first() {
              assert.match(sql, /SELECT count FROM mcp_rate_counters/);
              const row = rows.get(args[0]);
              return row ? { count: row.count } : null;
            }
          };
        }
      };
    }
  };
}

function freezeTime(isoString) {
  const original = Date.now;
  const fixed = new Date(isoString).getTime();
  Date.now = () => fixed;
  return () => {
    Date.now = original;
  };
}

test("on the hour, the minute and hour windows keep separate counters", async () => {
  const restore = freezeTime("2026-12-12T15:00:00Z");
  try {
    const db = fakeDb();
    const env = { BOOKING_DB: db };
    const [minuteRule, hourRule] = RATE_LIMITS.write;

    for (let request = 1; request <= minuteRule.max; request += 1) {
      const result = await checkRateLimit(env, { bucket: "write", ip: "198.51.100.7" });
      assert.equal(result.ok, true, `request ${request} of ${minuteRule.max} is inside the limit`);
    }

    assert.equal(db.rows.size, 2, "one counter per window");
    const counts = [...db.rows.values()].map((row) => row.count);
    assert.deepEqual(counts, [minuteRule.max, minuteRule.max], "each request is counted once per window");

    const denied = await checkRateLimit(env, { bucket: "write", ip: "198.51.100.7" });
    assert.equal(denied.ok, false);
    assert.equal(denied.windowSec, minuteRule.windowSec);
    assert.equal(denied.limit, minuteRule.max);
    assert.equal(denied.retryAfterSec, minuteRule.windowSec);
    assert.ok(hourRule.max > minuteRule.max);
  } finally {
    restore();
  }
});

test("away from the hour boundary the limits behave as before", async () => {
  const restore = freezeTime("2026-12-12T15:17:30Z");
  try {
    const db = fakeDb();
    const env = { BOOKING_DB: db };
    const [minuteRule] = RATE_LIMITS.read;

    for (let request = 1; request <= minuteRule.max; request += 1) {
      assert.equal((await checkRateLimit(env, { bucket: "read", ip: "198.51.100.8" })).ok, true);
    }
    const denied = await checkRateLimit(env, { bucket: "read", ip: "198.51.100.8" });
    assert.equal(denied.ok, false);
    assert.equal(denied.retryAfterSec, 30);

    const other = await checkRateLimit(env, { bucket: "read", ip: "198.51.100.9" });
    assert.equal(other.ok, true, "another address has its own counters");
  } finally {
    restore();
  }
});

test("no database or unknown bucket still allows the call", async () => {
  assert.deepEqual(await checkRateLimit({}, { bucket: "write", ip: "198.51.100.7" }), { ok: true });
  assert.deepEqual(await checkRateLimit({ BOOKING_DB: fakeDb() }, { bucket: "nope", ip: "198.51.100.7" }), { ok: true });
});
