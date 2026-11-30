import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(new URL("../assets/aic-google-ads-tracking.js", import.meta.url), "utf8");

export function deniedAttribution(mode) {
  const key = "aic_last_touch";
  const stores = [new Map([[key, "saved"]]), new Map([[key, "saved"]])];
  const window = {
    navigator: { globalPrivacyControl: mode === "gpc" },
    AIC_REQUIRE_MEASUREMENT_CONSENT: mode === "denied",
    location: { pathname: "/", search: "?oppref=x&utm_source=x&utm_custom=x&gclid=x&fbclid=x&gbraid=x&wbraid=x&msclkid=x" }
  };
  for (const [index, name] of ["localStorage", "sessionStorage"].entries()) {
    window[name] = { removeItem: item => stores[index].delete(item) };
  }
  vm.runInNewContext(source, { window, document: { readyState: "loading", addEventListener() {} }, URLSearchParams });
  return { tracking: window.AicAdsTracking, assertCleared() {
    for (const store of stores) assert.equal(store.has(key), false);
  } };
}
