import test from "node:test";
import assert from "node:assert/strict";
import { onRequest as checkout } from "../functions/api/book/create-checkout.js";
import { deliverContactInquiryToCrm } from "../functions/api/_lib/contact-crm-delivery.js";
import { onRequest as contact } from "../functions/api/contact/submit.js";
import { listAvailableSlots } from "../functions/api/_lib/availability.js";
import { getBookingStore } from "../functions/api/_lib/storage.js";

const origin = "https://aissistedconsulting.com";
function request(path, body, key, gpc = false) {
  return new Request(origin + path, { method: "POST", headers: {
    origin, "content-type": "application/json", "idempotency-key": key,
    ...(gpc ? { "sec-gpc": "1" } : {})
  }, body: JSON.stringify(body) });
}
const env = { STRIPE_SECRET_KEY: "sk_test_synthetic", BOOKING_CHECKOUT_ENABLED: "true",
  ACTIVE_BOOKING_RELEASE: "legacy_v1_2026_04_06", STRIPE_BOOKING_PRICE_ID: "price_synthetic",
  PUBLIC_SITE_ORIGIN: origin };
async function fixture(t) {
  delete globalThis.__aissistedBookingStore;
  const calls = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    calls.push({ url: String(url), body: String(options.body || "") });
    if (String(url).endsWith("/customers")) return Response.json({ id: "cus_synthetic" });
    if (String(url).endsWith("/checkout/sessions")) return Response.json({
      id: "cs_test_synthetic", url: "https://checkout.stripe.com/c/pay/cs_test_synthetic",
      customer: "cus_synthetic", expires_at: Math.floor(Date.now()/1000) + 1800
    });
    throw new Error("Unexpected outbound request");
  };
  t.after(() => { globalThis.fetch = original; });
  const slots = await listAvailableSlots({ env, origin, store: getBookingStore(env), days: 7 });
  const body = { slotId: slots[0].slotId, policyAccepted: true, checkoutConsent: true,
    confirmedReservationAmountCents: 22500, confirmedCurrency: "usd", confirmedPolicyVersion: "2026-04-06",
    contact: { name: "Synthetic Owner", email: "synthetic@example.test" },
    intake: { notes: "Synthetic only" },
    sourcePage: "/book/?utm_source=synthetic&gclid=synthetic-click#fragment",
    measurement: { funnelId: "funnel_synthetic_1234", entryRoute: "home", ctaId: "home_hero_paid_plan" } };
  const send = async (input = body, gpc = false) => {
    const response = await checkout({ env, request: request("/api/book/create-checkout", input, "synthetic-review-checkout-001", gpc) });
    return { status: response.status, body: await response.json() };
  };
  return { body, send, calls };
}

for (const signal of ["null", "gpc"]) test("checkout suppresses measurement with " + signal, async (t) => {
  const h = await fixture(t);
  const result = await h.send({ ...h.body, ...(signal === "null" ? { measurement: null } : {}) }, signal === "gpc");
  assert.equal(result.status, 200, JSON.stringify(result));
  assert.equal(Object.hasOwn(result.body, "funnelId"), false);
  assert.equal(globalThis.__aissistedBookingStore.events.some(e => e.eventType === "paid_plan_start"), false);
  assert.equal(h.calls.some(c => /gclid|utm_source|funnel_|home_hero/.test(c.body)), false);
});

test("checkout consent withdrawal replays the same transaction, not another Stripe Session", async (t) => {
  const h = await fixture(t);
  const first = await h.send();
  assert.equal(first.status, 200);
  const second = await h.send({ ...h.body, measurement: null, sourcePage: "/book/" }, true);
  assert.equal(second.status, 200, JSON.stringify(second));
  assert.equal(second.body.replayed, true);
  assert.equal(second.body.bookingId, first.body.bookingId);
  assert.equal(Object.hasOwn(second.body, "funnelId"), false);
  assert.equal(h.calls.filter(c => c.url.endsWith("/checkout/sessions")).length, 1);
  assert.equal(globalThis.__aissistedBookingStore.bookings.size, 1);
  const changed = await h.send({ ...h.body, measurement: null, contact: { ...h.body.contact, name: "Changed" } }, true);
  assert.equal(changed.status, 409);
  assert.equal(changed.body.code, "idempotency_conflict");
});

test("contact GPC strips query/hash before durable CRM delivery and replays stripped source", async () => {
  delete globalThis.__aissistedBookingStore;
  const body = { name: "Synthetic Owner", email: "synthetic@example.test", message: "Synthetic inquiry",
    consentToSubmit: true, sourcePage: "/contact/?utm_source=synthetic&gclid=synthetic-click#fragment" };
  const send = async (input, gpc) => {
    const tasks = [];
    const response = await contact({ env: {}, request: request("/api/contact/submit", input, "synthetic-review-contact-001", gpc),
      waitUntil(task) { tasks.push(task); } });
    await Promise.all(tasks);
    return { status: response.status, body: await response.json() };
  };
  const first = await send(body, true);
  assert.equal(first.status, 200);
  const state = globalThis.__aissistedBookingStore;
  const inquiry = await getBookingStore({}).getContactInquiryById(first.body.inquiry.id);
  assert.equal(inquiry.sourcePage, "/contact/");
  assert.equal(/synthetic-click|utm_source|#fragment/.test(JSON.stringify([...state.contactCrmDeliveries.values()])), false);
  const retry = await send({ ...body, sourcePage: "/contact/", measurement: null }, true);
  assert.equal(retry.status, 200);
  assert.equal(retry.body.replayed, true);
  assert.equal(retry.body.inquiry.id, first.body.inquiry.id);
  assert.equal(state.contactInquiries.size, 1);
  assert.equal((await send({ ...body, message: "Changed business request" }, true)).status, 409);
});

test("contact permitted attribution can be withdrawn on same-key retry", async () => {
  delete globalThis.__aissistedBookingStore;
  const body = { name: "Synthetic Owner", email: "synthetic@example.test", message: "Synthetic inquiry",
    consentToSubmit: true, sourcePage: "/contact/?utm_source=synthetic&gclid=synthetic-click" };
  const send = async input => {
    const response = await contact({ env: {}, request: request("/api/contact/submit", input, "synthetic-review-contact-002"), waitUntil() {} });
    return { status: response.status, body: await response.json() };
  };
  const first = await send(body);
  const retry = await send({ ...body, sourcePage: "/contact/", measurement: null });
  assert.equal(first.status, 200);
  assert.equal(retry.status, 200);
  assert.equal(retry.body.replayed, true);
  assert.equal(retry.body.inquiry.id, first.body.inquiry.id);
  assert.equal(globalThis.__aissistedBookingStore.contactInquiries.size, 1);
  const store = getBookingStore({});
  const inquiry = await store.getContactInquiryById(first.body.inquiry.id);
  for (const delivery of globalThis.__aissistedBookingStore.contactCrmDeliveries.values()) delivery.nextAttemptAt = "2000-01-01T00:00:00.000Z";
  const originalFetch = globalThis.fetch;
  let delivered;
  globalThis.fetch = async (_url, options) => {
    delivered = JSON.parse(options.body);
    return Response.json({ ok: true, submission: { id: "synthetic-withdrawn" } });
  };
  try {
    await deliverContactInquiryToCrm({ store, inquiry, env: {
      AIC_CRM_INTAKE_URL: "https://aiccrm.aissistedconsulting.com/intake/website",
      AIC_CRM_INTAKE_TOKEN: "synthetic-only"
    } });
    assert.ok(delivered);
    assert.equal(delivered.sourcePage, "/contact/");
    assert.equal(delivered.gclid, "");
    assert.equal(delivered.utmSource, "");
  } finally { globalThis.fetch = originalFetch; }
});
