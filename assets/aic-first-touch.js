// First-party intake attribution only. No cookies, network calls, or vendor SDKs.
(function () {
  "use strict";
  const KEY = "aic_first_touch_v1";
  const TTL = 30 * 24 * 60 * 60 * 1000;
  const limits = { utm_source: 120, utm_medium: 120, utm_campaign: 160,
    utm_content: 160, utm_term: 160, gclid: 300, fbclid: 300, gbraid: 160, wbraid: 160, msclkid: 160, oppref: 160 };
  const clean = (value, length) => typeof value === "string" ? value.trim().slice(0, length) : "";
  function denied() {
    return globalThis.navigator?.globalPrivacyControl === true || globalThis.AIC_MEASUREMENT_OPT_OUT === true;
  }
  function safePage(path, search, max = 500) {
    const params = new URLSearchParams(search);
    const kept = new URLSearchParams();
    for (const [key, limit] of Object.entries(limits)) {
      const value = clean(params.get(key), limit);
      if (!value) continue;
      const candidate = new URLSearchParams(kept);
      candidate.set(key, value);
      if ((path + "?" + candidate).length <= max) kept.set(key, value);
    }
    return clean(path, max) + (kept.size ? "?" + kept : "");
  }
  function clearDenied() {
    clear();
    for (const name of ["localStorage", "sessionStorage"]) {
      try { globalThis[name]?.removeItem("aic_last_touch"); } catch (_) { /* Optional storage. */ }
    }
  }
  function clear() {
    try { localStorage.removeItem(KEY); } catch (_) { /* Storage may be disabled. */ }
  }
  function read() {
    if (denied()) { clearDenied(); return null; }
    try {
      const saved = JSON.parse(localStorage.getItem(KEY));
      if (!saved) return null;
      const at = Date.parse(saved.first_seen_at);
      if (!Number.isFinite(at) || at > Date.now() || Date.now() - at >= TTL) { clear(); return null; }
      const result = {};
      for (const [key, limit] of Object.entries(limits)) result[key] = clean(saved[key], limit);
      const landing = clean(saved.landing_page, 500);
      if (!landing.startsWith("/") || landing.startsWith("//") || !Object.values(result).some(Boolean)) {
        clear(); return null;
      }
      return { ...result, landing_page: safePage(landing.split("?")[0], landing.split("?").slice(1).join("?")), first_seen_at: new Date(at).toISOString() };
    } catch (_) { clear(); return null; }
  }
  function capture() {
    if (denied()) { clearDenied(); return; }
    if (read()) return;
    try {
      const params = new URLSearchParams(location.search);
      const fields = {};
      for (const [key, limit] of Object.entries(limits)) fields[key] = clean(params.get(key), limit);
      if (!Object.values(fields).some(Boolean)) return;
      localStorage.setItem(KEY, JSON.stringify({ ...fields,
        landing_page: safePage(location.pathname, location.search),
        first_seen_at: new Date().toISOString() }));
    } catch (_) { /* Optional attribution must never block a form. */ }
  }
  function sourcePage(fallback) {
    try {
      // Preserve the legacy tracker\'s privacy-cleanup side effect.
      globalThis.AicAdsTracking?.attributionSourcePage?.(fallback);
      if (denied()) { clearDenied(); return fallback || location.pathname || "/"; }
      const path = fallback === "/workflow-check/" ? fallback : location.pathname;
      const label = fallback === "/book/#fit-call" ? "#fit-call" : "";
      const current = safePage(path, location.search, 500 - label.length);
      // Submission identity must not change when stored attribution expires.
      return current ? current + label : fallback;
    } catch (_) { return fallback; }
  }
  globalThis.AicFirstTouch = { read, sourcePage, clearDenied };
  capture();
})();
