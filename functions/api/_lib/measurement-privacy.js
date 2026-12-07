import { buildCrmAttribution } from "./crm-attribution.js";

// Privacy preferences are not part of the business command's identity.
export function measurementDenied(request, payload) {
  return request.headers.get("sec-gpc") === "1" || payload.measurement === null;
}

export function privateSourcePage(value, fallback = "/") {
  try {
    const url = new URL(value || fallback, "https://aissistedconsulting.com");
    return url.origin === "https://aissistedconsulting.com" ? url.pathname + (url.hash === "#fit-call" ? "#fit-call" : "") : fallback;
  } catch {
    return fallback;
  }
}

export function fingerprintVersion(record, field, fallback) {
  if (!record) return fallback;
  try { return JSON.parse(record.requestSummaryJson || "{}")?.[field]; } catch { return undefined; }
}

export function businessCommandInput(input) {
  const { measurement, sourcePage, firstTouch, ...business } = input;
  return business;
}

export async function bookingMeasurementWithdrawn(db, bookingId) {
  return !!await db.prepare("SELECT id FROM booking_events WHERE booking_id=? AND event_type='measurement.withdrawn' LIMIT 1")
    .bind(bookingId).first();
}

export function privateCrmIntake(intake, fallbackPath) {
  return { ...intake, ...buildCrmAttribution({
    sourcePage: privateSourcePage(intake.sourcePage, fallbackPath), fallbackPath,
    sourceChannel: intake.sourceChannel, formName: intake.formName,
    qualifiedSourceEventId: intake.qualifiedSourceEventId
  }), qualificationStatus: intake.qualificationStatus };
}

export async function withoutMeasurementResponse(response) {
  const body = await response.json();
  delete body.funnelId;
  return new Response(JSON.stringify(body), { status: response.status, headers: response.headers });
}
