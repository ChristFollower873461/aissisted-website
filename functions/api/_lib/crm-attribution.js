const SITE_ORIGIN = "https://aissistedconsulting.com";
const MAX_CRM_URL_LENGTH = 500;

function cleanString(value) {
  return String(value || "").trim();
}

function safeLimit(value, maxLength) {
  return cleanString(value).slice(0, maxLength);
}

const TRACKING_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term",
  "gclid", "fbclid", "gbraid", "wbraid", "msclkid", "oppref"];

export function normalizeCrmSourcePage(value, fallbackPath = "/") {
  function sanitize(raw) {
    const text = cleanString(raw);
    if (!text || text.startsWith("//") || text.includes("\\")) return null;
    const parsed = new URL(text, SITE_ORIGIN);
    if (parsed.origin !== SITE_ORIGIN) return null;
    // Preserve complete encoded allowlisted pairs, never raw arbitrary search/hash.
    if (parsed.pathname.length > MAX_CRM_URL_LENGTH) return null;
    let page = parsed.pathname;
    for (const pair of parsed.search.slice(1).split("&")) {
      if (!pair) continue;
      const key = [...new URLSearchParams(pair).keys()][0];
      if (!TRACKING_KEYS.includes(key)) continue;
      const next = page + (page.includes("?") ? "&" : "?") + pair;
      if (next.length <= MAX_CRM_URL_LENGTH) page = next;
    }
    // Only this fixed, public form label is supported; arbitrary fragments are private.
    if (parsed.hash === "#fit-call" && page.length + 9 <= MAX_CRM_URL_LENGTH) page += "#fit-call";
    return page;
  }
  try { const page = sanitize(value); if (page) return page; } catch (_) {}
  try { return sanitize(fallbackPath) || "/"; } catch (_) { return "/"; }
}

function boundedSourceUrl(url) {
  if (url.href.length <= MAX_CRM_URL_LENGTH) return url.href;

  const bounded = new URL(url);
  bounded.search = "";
  bounded.hash = "";
  // Optional URL fields stay empty when even the original path cannot fit.
  if (bounded.href.length > MAX_CRM_URL_LENGTH) return "";

  // The receiver limits the absolute URL, including its origin. Keep only
  // complete pairs here; the original source page and structured fields survive.
  for (const [key, value] of url.searchParams) {
    const candidate = new URL(bounded);
    candidate.searchParams.append(key, value);
    if (candidate.href.length <= MAX_CRM_URL_LENGTH) bounded.search = candidate.search;
  }
  if ((bounded.href + url.hash).length <= MAX_CRM_URL_LENGTH) bounded.hash = url.hash;
  return bounded.href;
}

// Accept only bounded, recent first-touch data; client attribution is untrusted metadata.
export function normalizeFirstTouch(value, now = Date.now()) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const at = typeof value.first_seen_at === "string" ? Date.parse(value.first_seen_at) : NaN;
  if (!Number.isFinite(at) || at > now || now - at >= 30 * 86400000) return undefined;
  const result = {};
  for (const [key, limit] of Object.entries({ utm_source: 120, utm_medium: 120,
    utm_campaign: 160, utm_content: 160, utm_term: 160, gclid: 300, fbclid: 300,
    gbraid: 160, wbraid: 160, msclkid: 160, oppref: 160 })) {
    result[key] = typeof value[key] === "string" ? safeLimit(value[key], limit) : "";
  }
  if (!Object.values(result).some(Boolean)) return undefined;
  const landing = typeof value.landing_page === "string" ? value.landing_page.trim() : "";
  if (!landing.startsWith("/") || landing.startsWith("//") || landing.includes("\\")) return undefined;
  const parsed = new URL(landing, SITE_ORIGIN);
  if (parsed.origin !== SITE_ORIGIN) return undefined;
  const kept = new URLSearchParams();
  for (const key of Object.keys(result)) {
    const value = parsed.searchParams.get(key);
    if (!value) continue;
    const candidate = new URLSearchParams(kept);
    candidate.set(key, safeLimit(value, key === "gclid" || key === "fbclid" ? 300 : key === "utm_source" || key === "utm_medium" ? 120 : 160));
    if ((parsed.pathname + "?" + candidate).length <= 500) kept.set(key, candidate.get(key));
  }
  result.landing_page = safeLimit(parsed.pathname, 500) + (kept.size ? "?" + kept : "");
  result.first_seen_at = new Date(at).toISOString();
  return result;
}

export function buildCrmAttribution({
  sourcePage,
  firstTouch,
  fallbackPath,
  sourceChannel,
  formName,
  qualifiedSourceEventId
} = {}) {
  let normalizedSourcePage = normalizeCrmSourcePage(sourcePage, fallbackPath);
  const sourceUrl = new URL(normalizedSourcePage, SITE_ORIGIN);
  const params = sourceUrl.searchParams;
  const stored = normalizeFirstTouch(firstTouch);
  // Use one coherent touch, never mix current campaign fields with an older one.
  const current = TRACKING_KEYS
    .some(key => cleanString(params.get(key)));
  const value = key => current ? params.get(key) : stored?.[key];
  const landingPage = normalizedSourcePage.split("#")[0];

  return {
    sourceUrl: boundedSourceUrl(sourceUrl),
    sourcePage: normalizedSourcePage,
    sourceChannel: safeLimit(sourceChannel, 120),
    formName: safeLimit(formName, 120),
    utmSource: safeLimit(value("utm_source"), 120),
    utmMedium: safeLimit(value("utm_medium"), 120),
    utmCampaign: safeLimit(value("utm_campaign"), 160),
    utmContent: safeLimit(value("utm_content"), 160),
    utmTerm: safeLimit(value("utm_term"), 160),
    gclid: safeLimit(value("gclid"), 300),
    fbclid: safeLimit(value("fbclid"), 300),
    landingPage: stored ? stored.landing_page : landingPage.length <= MAX_CRM_URL_LENGTH ? landingPage : "",
    firstSeenAt: stored?.first_seen_at || "",
    qualificationStatus: "marketing_qualified",
    qualifiedSourceEventId: safeLimit(qualifiedSourceEventId, 160)
  };
}
