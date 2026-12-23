import assert from "node:assert/strict";
import test from "node:test";

import { RequestBodyError, readJson } from "../functions/api/_lib/http.js";
import { onRequest as fitCall } from "../functions/api/book/fit-call.js";
import { onRequest as contactSubmit } from "../functions/api/contact/submit.js";

// The JSON reader used by contact, booking and management handlers must stop
// reading at its byte limit instead of buffering whatever arrives, and the Fit
// Call handler must not hand internal error text to a visitor. Everything here
// runs against in-memory fakes. No request leaves the process.

const LIMIT = 16 * 1024;
const TOO_LARGE = "Request body is too large.";
const NOT_JSON = "Request body must be valid JSON.";
const encoder = new TextEncoder();

// A body delivered in the given chunks, which records how much of it was
// actually pulled and whether the reader cancelled it.
function streamed(chunks) {
  const state = { pulled: 0, cancelled: false };
  const queue = chunks.map((chunk) => (typeof chunk === "string" ? encoder.encode(chunk) : chunk));
  const body = new ReadableStream({
    pull(controller) {
      const next = queue.shift();
      if (!next) return controller.close();
      state.pulled += 1;
      controller.enqueue(next);
    },
    cancel() { state.cancelled = true; }
  }, { highWaterMark: 0 });
  return { body, state };
}

function post(url, body, headers = {}) {
  return new Request(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body,
    ...(body instanceof ReadableStream ? { duplex: "half" } : {})
  });
}

const jsonRequest = (body, headers) => post("https://aissistedconsulting.com/api/test", body, headers);

async function rejection(request, limit) {
  try {
    await readJson(request, limit);
  } catch (error) {
    return error;
  }
  return assert.fail("readJson should have refused this body");
}

function assertTooLarge(error) {
  assert.ok(error instanceof RequestBodyError);
  assert.ok(error instanceof Error, "callers that only read error.message keep working");
  assert.equal(error.message, TOO_LARGE);
  assert.equal(error.code, "body_too_large");
}

test("a normal body with an honest Content-Length is parsed", async () => {
  const text = JSON.stringify({ name: "Pat Owner", note: "ordinary request" });
  const request = jsonRequest(text, { "content-length": String(encoder.encode(text).length) });
  assert.deepEqual(await readJson(request), { name: "Pat Owner", note: "ordinary request" });
});

test("a streamed body with no Content-Length is parsed when it fits", async () => {
  const { body } = streamed(['{"a":', "1,", '"b":"two"}']);
  const request = jsonRequest(body);
  assert.equal(request.headers.get("content-length"), null);
  assert.deepEqual(await readJson(request), { a: 1, b: "two" });
});

test("an honest oversized Content-Length is refused before anything is read", async () => {
  const { body, state } = streamed(["x".repeat(LIMIT + 1)]);
  assertTooLarge(await rejection(jsonRequest(body, { "content-length": String(LIMIT + 1) })));
  assert.equal(state.pulled, 0, "the declared size alone is enough to refuse");
});

test("an oversized stream with no Content-Length is cut off at the limit", async () => {
  const chunk = "x".repeat(4096);
  const { body, state } = streamed(Array.from({ length: 200 }, () => chunk)); // about 800 KiB on offer
  assertTooLarge(await rejection(jsonRequest(body)));
  assert.ok(state.cancelled, "the stream is cancelled, not drained");
  assert.ok(state.pulled <= 6, `read ${state.pulled} chunks of 200; it must stop just past 16 KiB`);
});

test("a Content-Length that understates the body does not get the rest read", async () => {
  const chunk = "y".repeat(2048);
  const { body, state } = streamed(Array.from({ length: 100 }, () => chunk));
  assertTooLarge(await rejection(jsonRequest(body, { "content-length": "20" })));
  assert.ok(state.cancelled);
  assert.ok(state.pulled <= 10, `read ${state.pulled} chunks of 100`);
});

test("a Content-Length that overstates a small body is still refused, as before", async () => {
  const { body, state } = streamed(['{"ok":true}']);
  assertTooLarge(await rejection(jsonRequest(body, { "content-length": String(LIMIT * 4) })));
  assert.equal(state.pulled, 0);
});

test("a Content-Length that is not a number is ignored and the stream is counted", async () => {
  for (const header of ["", "abc", "-5", "NaN"]) {
    const small = streamed(['{"n":1}']);
    assert.deepEqual(await readJson(jsonRequest(small.body, { "content-length": header })), { n: 1 }, `header ${JSON.stringify(header)}`);
  }
  const big = streamed(Array.from({ length: 40 }, () => "z".repeat(1024)));
  assertTooLarge(await rejection(jsonRequest(big.body, { "content-length": "abc" })));
});

test("the limit is counted in bytes: exactly 16 KiB passes, one byte more does not", async () => {
  const wrap = (length) => `{"v":"${"a".repeat(length - 8)}"}`;
  const atLimit = wrap(LIMIT);
  assert.equal(encoder.encode(atLimit).length, LIMIT);
  assert.equal((await readJson(jsonRequest(streamed([atLimit.slice(0, 5000), atLimit.slice(5000)]).body))).v.length, LIMIT - 8);
  assertTooLarge(await rejection(jsonRequest(streamed([wrap(LIMIT + 1)]).body)));

  // Fewer than 16,384 characters, more than 16,384 bytes.
  const wide = `{"v":"${"é".repeat(9000)}"}`;
  assert.ok(wide.length < LIMIT && encoder.encode(wide).length > LIMIT);
  assertTooLarge(await rejection(jsonRequest(streamed([wide]).body)));
});

test("a caller's own limit is honoured", async () => {
  assert.deepEqual(await readJson(jsonRequest(streamed(['{"a":1}']).body), 7), { a: 1 });
  assertTooLarge(await rejection(jsonRequest(streamed(['{"a":12}']).body), 7));
});

test("characters split across chunks arrive whole", async () => {
  const value = { name: "Zoë Müller", city: "São Paulo", note: "日本語 ok 👍🏽 — fin" };
  const bytes = encoder.encode(JSON.stringify(value));
  // One byte per chunk splits every multi-byte character, including the four-byte emoji.
  const single = streamed(Array.from(bytes, (byte) => Uint8Array.of(byte)));
  assert.deepEqual(await readJson(jsonRequest(single.body)), value);
  for (const size of [2, 3, 5, 7]) {
    const chunks = [];
    for (let at = 0; at < bytes.length; at += size) chunks.push(bytes.slice(at, at + size));
    assert.deepEqual(await readJson(jsonRequest(streamed(chunks).body)), value, `chunks of ${size} bytes`);
  }
});

test("invalid JSON is named as such, whatever shape it arrives in", async () => {
  for (const chunks of [["{broken"], ['{"a":', "}"], ["not json at all"], ['{"a":1}', "trailing"], [Uint8Array.of(0xff, 0xfe, 0x7b)]]) {
    const error = await rejection(jsonRequest(streamed(chunks).body));
    assert.ok(error instanceof RequestBodyError);
    assert.equal(error.message, NOT_JSON);
    assert.equal(error.code, "invalid_json");
  }
});

test("an empty or absent body reads as an empty object, as before", async () => {
  assert.deepEqual(await readJson(jsonRequest(undefined)), {});
  assert.deepEqual(await readJson(jsonRequest("")), {});
  assert.deepEqual(await readJson(jsonRequest(streamed([]).body)), {});
  assert.deepEqual(await readJson(jsonRequest(streamed([new Uint8Array(0), new Uint8Array(0)]).body)), {});
  assert.deepEqual(await readJson(jsonRequest("", { "content-length": "0" })), {});
});

test("a leading byte-order mark is dropped, as Request.text() does", async () => {
  const bytes = new Uint8Array([0xef, 0xbb, 0xbf, ...encoder.encode('{"a":1}')]);
  assert.deepEqual(await readJson(jsonRequest(streamed([bytes.slice(0, 2), bytes.slice(2)]).body)), { a: 1 });
});

test("JSON values that are not objects are returned unchanged, as before", async () => {
  assert.deepEqual(await readJson(jsonRequest("[1,2]")), [1, 2]);
  assert.equal(await readJson(jsonRequest("null")), null);
  assert.equal(await readJson(jsonRequest('"text"')), "text");
});

test("the Stripe webhook still reads its own raw body and does not use this reader", async () => {
  const { readFile } = await import("node:fs/promises");
  const webhook = await readFile(new URL("../functions/api/book/webhook.js", import.meta.url), "utf8");
  assert.match(webhook, /const payload = await context\.request\.text\(\);/);
  assert.doesNotMatch(webhook, /readJson/);
});

// ---- the handlers, with fakes ---------------------------------------------

function resetMemoryStore() {
  delete globalThis.__aissistedBookingStore;
}

function quiet(t) {
  const logged = { error: [], warn: [] };
  t.mock.method(console, "error", (...args) => logged.error.push(args));
  t.mock.method(console, "warn", (...args) => logged.warn.push(args));
  t.mock.method(console, "log", () => {});
  t.mock.method(globalThis, "fetch", async (url) => {
    throw new Error(`a test must not make a network request: ${url}`);
  });
  return logged;
}

const FIT_ENV = { FIT_CALL_REQUESTS_ENABLED: "true" };
const fitBody = (overrides = {}) => ({
  name: "Pat Owner", email: "pat@example.com", routeId: "workflow_improvement",
  reason: "Synthetic request about an intake workflow", sourcePage: "/book/", consentToSubmit: true, ...overrides
});
const fitRequest = (body, headers) => post("https://aissistedconsulting.com/api/book/fit-call",
  typeof body === "string" || body instanceof ReadableStream ? body : JSON.stringify(body),
  { origin: "https://aissistedconsulting.com", ...headers });

test("a normal Fit Call request is accepted", async (t) => {
  resetMemoryStore();
  const logged = quiet(t);
  const response = await fitCall({ env: FIT_ENV, request: fitRequest(fitBody()) });
  const payload = await response.json();
  assert.equal(response.status, 200);
  assert.equal(payload.ok, true);
  assert.equal(payload.status, "pending_manual_review");
  assert.equal(payload.scheduled, false);
  assert.equal(payload.paymentRequired, false);
  assert.match(payload.inquiryId, /\S/);
  assert.deepEqual(logged.error, []);
});

test("a Fit Call request sent as a chunked stream is accepted the same way", async (t) => {
  resetMemoryStore();
  quiet(t);
  const text = JSON.stringify(fitBody({ name: "Zoë Müller", email: "zoe@example.com" }));
  const bytes = encoder.encode(text);
  const chunks = [];
  for (let at = 0; at < bytes.length; at += 3) chunks.push(bytes.slice(at, at + 3));
  const response = await fitCall({ env: FIT_ENV, request: fitRequest(streamed(chunks).body) });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).ok, true);
});

test("Fit Call keeps its clear messages for bad input", async (t) => {
  resetMemoryStore();
  const logged = quiet(t);
  const cases = [
    [fitBody({ email: "not-an-email" }), 400, "Name, valid email, project route, and a short reason are required."],
    [fitBody({ reason: "" }), 400, "Name, valid email, project route, and a short reason are required."],
    [fitBody({ routeId: "something_else" }), 400, "Name, valid email, project route, and a short reason are required."],
    [fitBody({ consentToSubmit: false }), 400, "Consent is required before submission."],
    ["{broken", 400, NOT_JSON],
    [JSON.stringify(fitBody({ reason: "r".repeat(LIMIT) })), 400, TOO_LARGE],
    [streamed(Array.from({ length: 64 }, () => "q".repeat(1024))).body, 400, TOO_LARGE]
  ];
  for (const [body, status, message] of cases) {
    const response = await fitCall({ env: FIT_ENV, request: fitRequest(body) });
    assert.equal(response.status, status, message);
    assert.deepEqual(await response.json(), { ok: false, error: message });
    assert.match(response.headers.get("content-type"), /^application\/json/);
  }
  assert.deepEqual(logged.error, [], "bad input is the sender's problem and is not logged as a server error");
});

test("Fit Call's other refusals are unchanged", async (t) => {
  resetMemoryStore();
  quiet(t);
  const get = await fitCall({ env: FIT_ENV, request: new Request("https://aissistedconsulting.com/api/book/fit-call") });
  assert.equal(get.status, 405);
  const closed = await fitCall({ env: { FIT_CALL_REQUESTS_ENABLED: "false" }, request: fitRequest(fitBody()) });
  assert.equal(closed.status, 503);
  const crossOrigin = await fitCall({ env: FIT_ENV, request: fitRequest(fitBody(), { origin: "https://elsewhere.example" }) });
  assert.equal(crossOrigin.status, 403);
  const wrongType = await fitCall({ env: FIT_ENV, request: fitRequest(fitBody(), { "content-type": "text/plain" }) });
  assert.equal(wrongType.status, 415);

  assert.equal((await fitCall({ env: FIT_ENV, request: fitRequest(fitBody()) })).status, 200);
  const duplicate = await fitCall({ env: FIT_ENV, request: fitRequest(fitBody()) });
  assert.equal(duplicate.status, 409);
  assert.equal((await duplicate.json()).error, "A matching Fit Call request was already received recently.");
});

test("an unexpected Fit Call failure is logged on the server and tells the visitor nothing", async (t) => {
  resetMemoryStore();
  const logged = quiet(t);
  const secretText = "D1_ERROR: no such table: contact_inquiries (db aic-booking-prod, host d1.internal.example, key sk_live_synthetic)";
  // A database binding that fails the way a real outage would.
  const brokenDatabase = new Proxy({}, { get() { return () => { throw new Error(secretText); }; } });
  const response = await fitCall({ env: { ...FIT_ENV, BOOKING_DB: brokenDatabase }, request: fitRequest(fitBody()) });
  const text = await response.text();

  assert.equal(response.status, 400, "same status as before, so the form page behaves the same");
  assert.deepEqual(JSON.parse(text), { ok: false, error: "Fit Call request failed. Please try again." });
  for (const leak of ["D1_ERROR", "contact_inquiries", "aic-booking-prod", "d1.internal.example", "sk_live", "no such table", "stack", "Error:"]) {
    assert.ok(!text.includes(leak), `the response must not contain ${leak}`);
  }
  assert.equal(logged.error.length, 1, "logged once for the operator");
  assert.equal(logged.error[0][0], "[fit-call] Unexpected error.");
  assert.equal(logged.error[0][1].message, secretText, "the full error is kept on the server side");
});

test("non-Error throwables are handled the same way", async (t) => {
  resetMemoryStore();
  const logged = quiet(t);
  const brokenDatabase = new Proxy({}, { get() { return () => { throw "raw string from a driver: token=abc123"; }; } });
  const response = await fitCall({ env: { ...FIT_ENV, BOOKING_DB: brokenDatabase }, request: fitRequest(fitBody()) });
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { ok: false, error: "Fit Call request failed. Please try again." });
  assert.equal(logged.error.length, 1);
});

const contactRequest = (body, key) => post("https://aissistedconsulting.com/api/contact/submit",
  typeof body === "string" || body instanceof ReadableStream ? body : JSON.stringify(body),
  { origin: "https://aissistedconsulting.com", "idempotency-key": key });
const contactBody = (overrides = {}) => ({
  name: "Pat Owner", email: "pat@example.com", audience: "small_business",
  message: "Synthetic question about a repeating intake task.", sourcePage: "/contact/", consentToSubmit: true, ...overrides
});

async function submitContact(body, key) {
  const tasks = [];
  const response = await contactSubmit({ request: contactRequest(body, key), env: {}, waitUntil: (task) => tasks.push(Promise.resolve(task)) });
  const payload = await response.json();
  await Promise.all(tasks);
  return { response, payload };
}

test("a normal contact request is accepted, whole or streamed", async (t) => {
  resetMemoryStore();
  quiet(t);
  const whole = await submitContact(contactBody(), "body-limit-contact-0001");
  assert.equal(whole.response.status, 200);
  assert.equal(whole.payload.ok, true);

  const bytes = encoder.encode(JSON.stringify(contactBody({ name: "Zoë Müller", email: "zoe@example.com", message: "Second synthetic question, sent in pieces." })));
  const chunks = [];
  for (let at = 0; at < bytes.length; at += 5) chunks.push(bytes.slice(at, at + 5));
  const pieces = await submitContact(streamed(chunks).body, "body-limit-contact-0002");
  assert.equal(pieces.response.status, 200);
  assert.equal(pieces.payload.ok, true);
});

test("contact answers an oversized or malformed body exactly as it did before", async (t) => {
  resetMemoryStore();
  quiet(t);
  // Recorded by running these same requests against main (2dcd8c4) before this change:
  // contact does not pass the reader's message on; it answers with its generic 500.
  const expected = { status: 500, body: { ok: false, error: "Unexpected server error." } };
  const bodies = [
    JSON.stringify(contactBody({ message: "m".repeat(LIMIT) })),
    streamed(Array.from({ length: 64 }, () => "q".repeat(1024))).body,
    "{broken"
  ];
  for (const [index, body] of bodies.entries()) {
    const { response, payload } = await submitContact(body, `body-limit-contact-bad-${index}000`);
    assert.equal(response.status, expected.status);
    assert.deepEqual(payload, expected.body);
    assert.ok(!JSON.stringify(payload).includes("too large") && !JSON.stringify(payload).includes("valid JSON"));
  }
});
