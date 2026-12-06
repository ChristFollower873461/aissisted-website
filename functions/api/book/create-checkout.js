import { normalizeFirstTouch } from "../_lib/crm-attribution.js";
import { measurementDenied, privateSourcePage, fingerprintVersion, businessCommandInput, withoutMeasurementResponse } from "../_lib/measurement-privacy.js";
import { createCheckoutRecoveryStore, resumePreparedCheckout } from "../_lib/booking-checkout-recovery.js";
import { bookingPaymentEnabled, verifyCheckoutPaymentScope } from "../_lib/booking-payment-reconciliation.js";
import { listAvailableSlots } from "../_lib/availability.js";
import { relayWebsiteIntakeToAicCrm } from "../_lib/aic-crm.js";
import { buildCrmAttribution } from "../_lib/crm-attribution.js";
import { getBookingConfig, isStripeConfigured } from "../_lib/config.js";
import {
  forbidden,
  json,
  methodNotAllowed,
  unavailable,
  unsupportedMediaType,
  readJson
} from "../_lib/http.js";
import {
  createStripeCustomer,
  createCheckoutSession,
  buildCheckoutSessionCommand,
  expireCheckoutSession
} from "../_lib/stripe.js";
import { addMinutes } from "../_lib/time.js";
import { getBookingStore, SlotUnavailableError } from "../_lib/storage.js";
import {
  TransactionSafetyError,
  createIdempotencyExpiry,
  createRequestFingerprint,
  createSafeJsonBody,
  createStripeIdempotencyKey,
  getIdempotencyDecision,
  getIdempotencyKey,
  hashIdempotencyKey,
  normalizeEmail,
  normalizeRelativePath,
  normalizeWhitespace
} from "../_lib/transaction-safety.js";

const COMMAND_ID = "create_booking_checkout";
const RISK = "financial";
const FUNNEL_ID = /^funnel_[A-Za-z0-9_-]{8,80}$/;
const FUNNEL_RETENTION_DAYS = 180;
const MEASUREMENT_CONTRACT_ID = "aissisted_paid_plan_pilot_v1";
const MEASUREMENT_NORMALIZATION_VERSION = 3;
const ENTRY_ROUTE_BY_CTA = new Map([
  ["book_direct", "book"], ["other", "other"],
  ["home_nav_paid_plan", "home"], ["home_hero_paid_plan", "home"],
  ["home_catalog_paid_plan", "home"], ["home_footer_paid_plan", "home"],
  ["services_nav_paid_plan", "services"], ["services_hero_paid_plan", "services"],
  ["services_plan_paid_plan", "services"], ["services_footer_paid_plan", "services"],
  ["primary_nav_book", "navigation"],
  ["contact_nav_paid_plan", "contact"], ["contact_aside_paid_plan", "contact"],
  ["workflow_automation_nav_paid_plan", "workflow_automation"], ["workflow_automation_footer_paid_plan", "workflow_automation"],
  ["industries_nav_paid_plan", "industries"], ["industries_footer_paid_plan", "industries"],
  ["industries_plumbing_nav_paid_plan", "industries"], ["industries_plumbing_footer_paid_plan", "industries"],
  ["industries_hvac_nav_paid_plan", "industries"], ["industries_hvac_footer_paid_plan", "industries"],
  ["industries_pest_control_nav_paid_plan", "industries"], ["industries_pest_control_footer_paid_plan", "industries"],
  ["privacy_nav_paid_plan", "privacy"], ["privacy_footer_paid_plan", "privacy"],
  ["family_nav_paid_plan", "family"], ["guide_nav_paid_plan", "guide"],
  ["about_nav_paid_plan", "about"], ["about_footer_paid_plan", "about"],
  ["404_nav_paid_plan", "404"],
  ["small_business_nav_paid_plan", "small_business"], ["small_business_footer_paid_plan", "small_business"],
  ["blog_nav_paid_plan", "blog"]
]);
// Only unversioned, previously accepted requests may use these old rules.
const LEGACY_ENTRY_ROUTES = new Set(["book", "home", "services", "navigation", "other"]);
const LEGACY_CTA_IDS = new Set([
  "book_direct",
  "home_hero_paid_plan",
  "home_catalog_paid_plan",
  "home_footer_paid_plan",
  "services_hero_paid_plan",
  "primary_nav_book",
  "other"
]);

const FIELD_LIMITS = {
  slotId: 160,
  name: 100,
  email: 200,
  phone: 40,
  company: 120,
  companyWebsite: 200,
  industry: 80,
  primaryGoal: 120,
  routeId: 80,
  notes: 2000,
  sourcePage: 500,
  honeypot: 120
};

class ValidationError extends Error {}

function hasLegacyMeasurementSummary(record) {
  try {
    const summary = JSON.parse(record.requestSummaryJson);
    return summary && typeof summary === "object" && !Array.isArray(summary)
      && !Object.hasOwn(summary, "measurementNormalizationVersion")
      && ["slotId", "email", "currency", "policyVersion", "releaseId", "offerId", "termsSha256"]
        .every((field) => typeof summary[field] === "string" && summary[field].length > 0)
      && Number.isSafeInteger(summary.amountCents) && summary.amountCents > 0
      && Number.isSafeInteger(summary.offerVersion) && summary.offerVersion > 0;
  } catch (_) {
    return false;
  }
}

function cleanString(value) {
  return String(value || "").trim();
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function limitString(value, fieldName, maximumLength) {
  const trimmed = cleanString(value);
  if (trimmed.length > maximumLength) {
    throw new ValidationError(`${fieldName} must be ${maximumLength} characters or fewer.`);
  }

  return trimmed;
}

function normalizeWebsiteUrl(value) {
  const trimmed = cleanString(value);
  if (!trimmed) {
    return "";
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch (error) {
    throw new ValidationError("Website must be a valid URL including http:// or https://.");
  }

  if (!/^https?:$/.test(parsed.protocol)) {
    throw new ValidationError("Website must use http:// or https://.");
  }

  return parsed.toString();
}

function isAllowedOrigin(request, url, config) {
  const originHeader = request.headers.get("origin");
  if (!originHeader) {
    return true;
  }

  try {
    const requestOrigin = new URL(originHeader).origin;
    const allowedOrigins = new Set(
      [url.origin, config.siteOrigin].filter(Boolean).map((value) => new URL(value).origin)
    );
    return allowedOrigins.has(requestOrigin);
  } catch (error) {
    return false;
  }
}

function summarizeIntake(intake) {
  const parts = [
    intake.routeId ? `Route: ${intake.routeId}` : "",
    intake.industry ? `Industry: ${intake.industry}` : "",
    intake.companyWebsite ? `Website: ${intake.companyWebsite}` : "",
    intake.primaryGoal ? `Goal: ${intake.primaryGoal}` : "",
    intake.notes ? `Notes: ${intake.notes}` : ""
  ].filter(Boolean);

  return parts.join(" | ");
}

function errorResponse(status, code, message, extra = {}) {
  return json({ ok: false, error: message, code, ...extra }, status);
}

function replayResponse(record) {
  if (!record.responseBodyJson) {
    return errorResponse(409, "in_progress", "Idempotent checkout response is unavailable.");
  }

  const body = JSON.parse(record.responseBodyJson);
  body.replayed = true;
  return json(body, record.responseStatus || 200);
}

async function writeAudit(store, input) {
  try {
    return await store.logAgentTransactionAudit(input);
  } catch (error) {
    console.warn("[booking] Agent transaction audit failed.", error);
    return null;
  }
}

export function normalizeCheckoutPayload(payload, config) {
  const contact = payload.contact || {};
  const intake = payload.intake || {};
  const honeypot = limitString(
    payload.websiteLeaveBlank || payload.botField,
    "Bot field",
    FIELD_LIMITS.honeypot
  );
  if (honeypot) {
    throw new ValidationError("Unable to create checkout.");
  }

  const slotId = limitString(payload.slotId, "Appointment window", FIELD_LIMITS.slotId);
  const name = normalizeWhitespace(limitString(contact.name, "Name", FIELD_LIMITS.name));
  const email = normalizeEmail(limitString(contact.email, "Email", FIELD_LIMITS.email));
  const phone = normalizeWhitespace(limitString(contact.phone, "Phone", FIELD_LIMITS.phone));
  const company = normalizeWhitespace(limitString(contact.company, "Company", FIELD_LIMITS.company));
  const companyWebsite = normalizeWebsiteUrl(
    limitString(intake.companyWebsite, "Website", FIELD_LIMITS.companyWebsite)
  );
  const industry = normalizeWhitespace(limitString(intake.industry, "Industry", FIELD_LIMITS.industry));
  const primaryGoal = normalizeWhitespace(
    limitString(intake.primaryGoal, "Primary goal", FIELD_LIMITS.primaryGoal)
  );
  const routeId = normalizeWhitespace(limitString(intake.routeId, "Project route", FIELD_LIMITS.routeId));
  const notes = normalizeWhitespace(limitString(intake.notes, "Notes", FIELD_LIMITS.notes));
  const sourcePage = normalizeRelativePath(
    limitString(payload.sourcePage, "Source page", FIELD_LIMITS.sourcePage),
    FIELD_LIMITS.sourcePage
  ) || "/book/";
  const submittedMeasurement = payload.measurement || {};
  const submittedFunnelId = limitString(
    submittedMeasurement.funnelId,
    "Funnel ID",
    96
  );
  const entryRouteCandidate = limitString(
    submittedMeasurement.entryRoute,
    "Entry route",
    40
  );
  const ctaIdCandidate = limitString(submittedMeasurement.ctaId, "CTA ID", 80);
  const validMeasurementPair = ENTRY_ROUTE_BY_CTA.has(ctaIdCandidate) && ENTRY_ROUTE_BY_CTA.get(ctaIdCandidate) === entryRouteCandidate;

  if (!slotId || !name || !email) {
    throw new ValidationError("Name, email, and an appointment window are required.");
  }

  if (!isValidEmail(email)) {
    throw new ValidationError("Please provide a valid email address.");
  }

  if (payload.policyAccepted !== true) {
    throw new ValidationError("The booking terms must be accepted before checkout.");
  }

  if (payload.checkoutConsent !== true) {
    throw new ValidationError("Confirm the Stripe payment before checkout.");
  }

  const release = config.activeRelease;
  if (!config.checkoutEnabled || !release) {
    throw new ValidationError("Online checkout is temporarily unavailable.");
  }

  const confirmedReservationAmountCents = Number(
    payload.confirmedAmountCents ?? payload.confirmedReservationAmountCents
  );
  if (
    !Number.isInteger(confirmedReservationAmountCents) ||
    confirmedReservationAmountCents !== config.reservationAmountCents
  ) {
    throw new ValidationError("Confirm the current booking amount before checkout.");
  }

  const confirmedCurrency = cleanString(payload.confirmedCurrency).toLowerCase();
  if (confirmedCurrency !== config.currency) {
    throw new ValidationError("Confirm the current booking currency before checkout.");
  }

  const confirmedPolicyVersion = cleanString(
    payload.confirmedTermsVersion || payload.confirmedPolicyVersion
  );
  if (confirmedPolicyVersion !== config.policyVersion) {
    throw new ValidationError("Confirm the current booking terms before checkout.");
  }

  if (release.offerVersion >= 2) {
    if (
      cleanString(payload.confirmedReleaseId) !== release.releaseId ||
      cleanString(payload.confirmedOfferId) !== release.offerId ||
      Number(payload.confirmedOfferVersion) !== release.offerVersion ||
      cleanString(payload.confirmedTermsSha256) !== release.termsSha256
    ) {
      throw new ValidationError("The booking offer changed. Refresh and accept the current terms.");
    }
    if (!release.intakeRouteIds.includes(routeId)) {
      throw new ValidationError("Choose whether you want to improve a workflow or build something new.");
    }
  }

  return {
    slotId,
    policyAccepted: true,
    checkoutConsent: true,
    confirmedReservationAmountCents,
    confirmedCurrency,
    confirmedPolicyVersion,
    confirmedReleaseId: release.releaseId,
    confirmedOfferId: release.offerId,
    confirmedOfferVersion: release.offerVersion,
    confirmedTermsSha256: release.termsSha256,
    contact: {
      name,
      email,
      phone,
      company
    },
    intake: {
      companyWebsite,
      industry,
      primaryGoal,
      routeId,
      notes
    },
    measurement: payload.measurement === null ? null : {
      funnelId: FUNNEL_ID.test(submittedFunnelId) ? submittedFunnelId : "",
      entryRoute: validMeasurementPair ? entryRouteCandidate : "book",
      ctaId: validMeasurementPair ? ctaIdCandidate : "book_direct",
      laneId: routeId
    },
    sourcePage,
    ...(normalizeFirstTouch(payload.firstTouch) && { firstTouch: normalizeFirstTouch(payload.firstTouch) })
  };
}

function buildOriginalCrmIntake(normalized, slot, booking) {
  const crmAttribution = buildCrmAttribution({
      sourcePage: normalized.sourcePage,
      firstTouch: normalized.firstTouch,
      fallbackPath: "/book/",
      sourceChannel: "booking",
      formName: "booking-page",
      qualifiedSourceEventId: `website-booking-${booking.id}`
    });
  return {
      name: normalized.contact.name,
      email: normalized.contact.email,
      phone: normalized.contact.phone,
      companyName: normalized.contact.company,
      inquiryType: "booking_request",
      message: [
        `Booking checkout started for ${slot.startsAt} to ${slot.endsAt} ${slot.timezone}.`,
        normalized.intake.primaryGoal ? `Primary goal: ${normalized.intake.primaryGoal}` : "",
        normalized.intake.industry ? `Industry: ${normalized.intake.industry}` : "",
        normalized.intake.companyWebsite ? `Website: ${normalized.intake.companyWebsite}` : "",
        normalized.intake.notes ? `Notes: ${normalized.intake.notes}` : "",
        `Booking ID: ${booking.id}`
      ].filter(Boolean).join("\n"),
      ...crmAttribution,
      // Checkout creation is not a purchase or reviewed qualification. Server-owned; ignore any submitted status.
      qualificationStatus: "unknown",
      consent: true,
      websiteLeaveBlank: ""
    };
}

export async function onRequest(context) {
  if (context.request.method !== "POST") {
    return methodNotAllowed(["POST"]);
  }

  const requestUrl = new URL(context.request.url);
  const config = getBookingConfig(context.env, requestUrl.origin);
  let bookingId = "";
  let createdSessionId = "";
  let store = null;
  let idempotencyKeyHash = "";
  let requestFingerprint = "";
  let idempotencyRecord = null;
  let normalized = null;
  let paymentScope = null;
  let recoveryPreparationAttempted = false;

  try {
    const contentType = context.request.headers.get("content-type") || "";
    if (!contentType.includes("application/json")) {
      return unsupportedMediaType("Booking checkout requests must use application/json.");
    }

    if (!isAllowedOrigin(context.request, requestUrl, config)) {
      return forbidden("Cross-origin booking requests are not allowed.");
    }

    const idempotencyKey = getIdempotencyKey(context.request);
    idempotencyKeyHash = await hashIdempotencyKey(idempotencyKey);

    const payload = await readJson(context.request);
    const denied = measurementDenied(context.request, payload);
    if (denied) {
      payload.measurement = null;
      delete payload.firstTouch;
      payload.sourcePage = privateSourcePage(payload.sourcePage, "/book/");
    }
    store = getBookingStore(context.env);
    await store.deleteExpiredMeasurementEvents(new Date().toISOString());
    const existing = await store.getIdempotencyRecord({ commandId: COMMAND_ID, idempotencyKeyHash });
    const originalCommand = existing && context.env.BOOKING_DB && bookingPaymentEnabled(context.env)
      ? await createCheckoutRecoveryStore(context.env.BOOKING_DB).get(existing.id) : null;
    const originalContext = originalCommand && JSON.parse(originalCommand.context_json);
    // Original-key comparison uses the previously accepted contract; current
    // offer changes apply only to new admission, never to a stored command.
    if (!originalContext?.normalization) {
      if (!config.checkoutEnabled || !config.activeRelease) return unavailable("Online checkout is temporarily unavailable. Please use the contact page.");
      if (!isStripeConfigured(config)) return unavailable("Stripe checkout is not configured yet. Add the Stripe environment values and try again.");
    }
    const normalizationConfig = originalContext?.normalization
      ? { ...config, ...originalContext.normalization, checkoutEnabled: true } : config;
    normalized = normalizeCheckoutPayload(payload, normalizationConfig);
    if (normalized.measurement && !normalized.measurement.funnelId) normalized.measurement.funnelId = `funnel_${idempotencyKeyHash.slice(0, 24)}`;
    // Legacy records retain exact-input comparison; never admit a new command
    // merely because its optional attribution was withdrawn.
    const version = fingerprintVersion(existing, "measurementNormalizationVersion", 3);
    requestFingerprint = await createRequestFingerprint({ commandId: COMMAND_ID, risk: RISK,
      input: version >= 3 ? businessCommandInput(normalized) : normalized });
    if (existing && existing.requestFingerprint !== requestFingerprint && hasLegacyMeasurementSummary(existing)) {
      const submitted = payload.measurement || {};
      const entryRoute = limitString(submitted.entryRoute, "Entry route", 40);
      const ctaId = limitString(submitted.ctaId, "CTA ID", 80);
      const legacyNormalized = { ...normalized, measurement: {
        ...normalized.measurement,
        entryRoute: LEGACY_ENTRY_ROUTES.has(entryRoute) ? entryRoute : "book",
        ctaId: LEGACY_CTA_IDS.has(ctaId) ? ctaId : "book_direct"
      } };
      const legacyFingerprint = await createRequestFingerprint({ commandId: COMMAND_ID, risk: RISK, input: legacyNormalized });
      // Match every original field before reusing an old response or command.
      // New records are versioned below and can never enter this compatibility path.
      if (legacyFingerprint === existing.requestFingerprint) {
        normalized = legacyNormalized;
        requestFingerprint = legacyFingerprint;
      }
    }
    const decision = getIdempotencyDecision(existing, requestFingerprint);
    if (decision.action === "replay") {
      if (denied && context.env.BOOKING_DB) {
        await createCheckoutRecoveryStore(context.env.BOOKING_DB).withdrawMeasurement(existing.id);
      }
      await writeAudit(store, {
        commandId: COMMAND_ID,
        risk: RISK,
        actorType: "agent_assisted",
        idempotencyRecordId: existing.id,
        idempotencyKeyHash,
        requestFingerprint,
        targetType: existing.targetType,
        targetId: existing.targetId,
        result: "replayed",
        responseStatus: decision.status,
        safeSummaryJson: existing.requestSummaryJson
      });
      const response = replayResponse(existing);
      return denied ? withoutMeasurementResponse(response) : response;
    }
    if (decision.action === "in_progress" && bookingPaymentEnabled(context.env)) {
      const response = await resumePreparedCheckout({ env: context.env, config, store, record: existing, measurementDenied: denied });
      return denied ? withoutMeasurementResponse(response) : response;
    }
    if (decision.action !== "start") {
      const response = errorResponse(
        decision.status,
        decision.code,
        decision.code === "in_progress"
          ? "The original checkout request is still being processed."
          : "This idempotency key was already used for a different checkout request."
      );
      await writeAudit(store, {
        commandId: COMMAND_ID,
        risk: RISK,
        actorType: "agent_assisted",
        idempotencyRecordId: existing?.id || null,
        idempotencyKeyHash,
        requestFingerprint,
        result: decision.action === "conflict" ? "conflict" : "rejected",
        responseStatus: response.status,
        errorCode: decision.code,
        safeSummaryJson: createSafeJsonBody({
          slotId: normalized.slotId,
          email: normalized.contact.email
        })
      });
      return response;
    }

    if (bookingPaymentEnabled(context.env)) {
      paymentScope = await verifyCheckoutPaymentScope({ env: context.env, config });
    }

    idempotencyRecord = await store.startIdempotencyRecord({
      commandId: COMMAND_ID,
      risk: RISK,
      idempotencyKeyHash,
      requestFingerprint,
      requestSummaryJson: createSafeJsonBody({
        measurementNormalizationVersion: MEASUREMENT_NORMALIZATION_VERSION,
        slotId: normalized.slotId,
        email: normalized.contact.email,
        amountCents: normalized.confirmedReservationAmountCents,
        currency: normalized.confirmedCurrency,
        policyVersion: normalized.confirmedPolicyVersion,
        releaseId: normalized.confirmedReleaseId,
        offerId: normalized.confirmedOfferId,
        offerVersion: normalized.confirmedOfferVersion,
        termsSha256: normalized.confirmedTermsSha256
      }),
      expiresAt: createIdempotencyExpiry({ retentionHours: 7 * 24 })
    });

    await store.cleanupExpiredHolds();

    const availableSlots = await listAvailableSlots({
      env: context.env,
      origin: requestUrl.origin,
      store,
      days: config.lookaheadDays
    });
    const slot = availableSlots.find((candidate) => candidate.slotId === normalized.slotId);

    if (!slot) {
      throw new SlotUnavailableError(
        "That appointment window is no longer available. Please choose another slot."
      );
    }

    const createdAt = new Date().toISOString();
    const holdExpiresAt = addMinutes(createdAt, config.holdMinutes);
    const stripeCheckoutIdempotencyKey = createStripeIdempotencyKey(
      "aic-checkout",
      idempotencyKeyHash,
      config.activeRelease.releaseId
    );
    const intakeJson = JSON.stringify({
      industry: normalized.intake.industry,
      companyWebsite: normalized.intake.companyWebsite,
      primaryGoal: normalized.intake.primaryGoal,
      routeId: normalized.intake.routeId,
      notes: normalized.intake.notes
    });
    const prospect = await store.upsertProspect({
      name: normalized.contact.name,
      email: normalized.contact.email,
      phone: normalized.contact.phone,
      company: normalized.contact.company,
      intakeJson
    });
    const booking = await store.createBookingHold({
      prospectId: prospect.id,
      slotId: slot.slotId,
      selectedTimeWindowStart: slot.startsAt,
      selectedTimeWindowEnd: slot.endsAt,
      selectedTimeZone: slot.timezone,
      reservationAmount: config.reservationAmountCents,
      currency: config.currency,
      temporaryHoldExpiresAt: holdExpiresAt,
      createdAt,
      policyVersion: config.policyVersion,
      policyAcceptedAt: createdAt,
      checkoutIdempotencyRecordId: idempotencyRecord.id,
      intakeSummary: summarizeIntake(JSON.parse(intakeJson)),
      contractInput: {
        release: config.activeRelease,
        acceptedAt: createdAt,
        termsSnapshot: config.termsSnapshot
      },
      stripeCheckoutIdempotencyKey
    });
    bookingId = booking.id;

    await store.logEvent({
      bookingId,
      eventType: "booking.hold_created",
      payload: {
        slotId: slot.slotId,
        holdExpiresAt
      }
    });
    if (normalized.measurement) await store.logEvent({
      bookingId,
      eventType: "paid_plan_start",
      payload: {
        funnelId: normalized.measurement.funnelId,
        entryRoute: normalized.measurement.entryRoute,
        ctaId: normalized.measurement.ctaId,
        laneId: normalized.measurement.laneId,
        releaseId: config.activeRelease.releaseId,
        measurementContractId: MEASUREMENT_CONTRACT_ID,
        retentionDeleteAfter: new Date(
          new Date(createdAt).getTime() + FUNNEL_RETENTION_DAYS * 24 * 60 * 60 * 1000
        ).toISOString()
      }
    });

    let stripeCustomerId = prospect.stripeCustomerId || "";
    if (!stripeCustomerId) {
      try {
        const customer = await createStripeCustomer(config, {
          name: normalized.contact.name,
          email: normalized.contact.email,
          phone: normalized.contact.phone,
          company: normalized.contact.company
        }, {
          idempotencyKey: createStripeIdempotencyKey(
            "aic-customer",
            idempotencyKeyHash,
            normalized.contact.email
          )
        });
        stripeCustomerId = customer.id;
      } catch (error) {
        console.warn("[booking] Stripe customer creation failed; continuing without saved customer.");
      }
    }

    if (paymentScope) {
      const contract = await store.getBookingContract(booking.id);
      const command = buildCheckoutSessionCommand(config, booking, { ...prospect, stripeCustomerId }, { idempotencyKey: stripeCheckoutIdempotencyKey });
      const contextData = {
        booking, contract, stripeCustomerId,
        normalization: { reservationAmountCents: config.reservationAmountCents, currency: config.currency, policyVersion: config.policyVersion,
          activeRelease: { releaseId: config.activeRelease.releaseId, offerId: config.activeRelease.offerId, offerVersion: config.activeRelease.offerVersion,
            termsSha256: config.activeRelease.termsSha256, intakeRouteIds: [...config.activeRelease.intakeRouteIds] } },
        intake: buildOriginalCrmIntake(normalized, slot, booking),
        response: { ok: true, bookingId: booking.id, holdExpiresAt, ...(normalized.measurement ? { funnelId: normalized.measurement.funnelId } : {}) }
      };
      // No Session call is allowed until the original command is durable.
      recoveryPreparationAttempted = true;
      await createCheckoutRecoveryStore(context.env.BOOKING_DB).prepare({ record: idempotencyRecord, booking, command, scope: paymentScope, context: contextData });
      const response = await resumePreparedCheckout({ env: context.env, config, store, record: idempotencyRecord });
      if (response.status === 200) await writeAudit(store, { commandId: COMMAND_ID, risk: RISK, actorType: "agent_assisted",
        idempotencyRecordId: idempotencyRecord.id, idempotencyKeyHash, requestFingerprint, targetType: "booking", targetId: booking.id,
        result: "accepted", responseStatus: 200, safeSummaryJson: idempotencyRecord.requestSummaryJson });
      return response;
    }

    const session = await createCheckoutSession(config, booking, {
      ...prospect,
      stripeCustomerId
    }, {
      idempotencyKey: stripeCheckoutIdempotencyKey
    });
    createdSessionId = session.id;

    const body = {
      ok: true,
      bookingId: booking.id,
      checkoutUrl: session.url,
      holdExpiresAt,
      sessionId: session.id,
      ...(normalized.measurement ? { funnelId: normalized.measurement.funnelId } : {})
    };
    const crmIntake = buildOriginalCrmIntake(normalized, slot, booking);
    crmIntake.message += `\nStripe checkout session: ${session.id}`;
      await store.attachCheckoutSession(booking.id, {
        sessionId: session.id,
        stripeCustomerId: typeof session.customer === "string" ? session.customer : stripeCustomerId,
        checkoutIdempotencyRecordId: idempotencyRecord.id
      });
      const crmRelay = await relayWebsiteIntakeToAicCrm(context.env, crmIntake);
      if (!crmRelay.ok && !crmRelay.skipped) console.warn("[booking] CRM relay failed.");
      await store.markIdempotencySucceeded(idempotencyRecord.id, {
        targetType: "booking", targetId: booking.id, responseStatus: 200, responseBodyJson: JSON.stringify(body)
      });
    await store.logEvent({ bookingId, eventType: "stripe.checkout.created", payload: {
      sessionId: session.id, expiresAt: session.expires_at ? new Date(session.expires_at * 1000).toISOString() : holdExpiresAt
    } });
    await writeAudit(store, {
      commandId: COMMAND_ID,
      risk: RISK,
      actorType: "agent_assisted",
      idempotencyRecordId: idempotencyRecord.id,
      idempotencyKeyHash,
      requestFingerprint,
      targetType: "booking",
      targetId: booking.id,
      result: "accepted",
      responseStatus: 200,
      safeSummaryJson: idempotencyRecord.requestSummaryJson
    });

    return json(body);
  } catch (error) {
    if (recoveryPreparationAttempted) {
      return json({ ok: false, code: "checkout_recovery_pending", error: "Checkout preparation is unresolved. Retry the original request with its original idempotency key." }, 503, { "retry-after": "3" });
    }
    if (createdSessionId && isStripeConfigured(config)) {
      try {
        await expireCheckoutSession(config, createdSessionId);
      } catch (expireError) {
        console.error("[booking] Failed to expire orphaned checkout session.", expireError);
      }
    }

    if (bookingId) {
      store = store || getBookingStore(context.env);
      await store.markCheckoutFailure(bookingId);
      await store.logEvent({
        bookingId,
        eventType: "stripe.checkout.failed",
        payload: {
          message: error instanceof Error ? error.message : "Unknown checkout error"
        }
      });
    }

    if (error instanceof TransactionSafetyError) {
      return errorResponse(error.status, error.code, error.message);
    }

    let responseStatus = 500;
    let responseBody = {
      ok: false,
      error: "Unexpected server error.",
      code: "internal_error"
    };

    if (error instanceof SlotUnavailableError) {
      responseStatus = 409;
      responseBody = {
        ok: false,
        error: error.message,
        code: "slot_unavailable"
      };
    } else if (error instanceof ValidationError) {
      responseStatus = 400;
      responseBody = {
        ok: false,
        error: error.message,
        code: "validation_failed"
      };
    } else {
      console.error("[booking] Checkout creation failed.", error);
    }

    if (idempotencyRecord && store) {
      await store.markIdempotencyFailed(idempotencyRecord.id, {
        responseStatus,
        responseBodyJson: JSON.stringify(responseBody),
        errorCode: responseBody.code
      });
      await writeAudit(store, {
        commandId: COMMAND_ID,
        risk: RISK,
        actorType: "agent_assisted",
        idempotencyRecordId: idempotencyRecord.id,
        idempotencyKeyHash,
        requestFingerprint,
        targetType: bookingId ? "booking" : null,
        targetId: bookingId || null,
        result: "failed",
        responseStatus,
        errorCode: responseBody.code,
        safeSummaryJson: idempotencyRecord.requestSummaryJson
      });
    }

    return json(responseBody, responseStatus);
  }
}
