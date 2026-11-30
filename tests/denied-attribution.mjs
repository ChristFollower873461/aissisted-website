import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(new URL("../assets/aic-google-ads-tracking.js", import.meta.url), "utf8");

export function deniedAttribution(mode, current = true) {
  const key = "aic_last_touch";
  const saved = JSON.stringify({ oppref: "saved", utm_source: "saved" });
  const stores = [new Map([[key, saved]]), new Map([[key, saved]])];
  const window = {
    navigator: { globalPrivacyControl: mode === "gpc" },
    AIC_MEASUREMENT_OPT_OUT: mode === "denied",
    location: { pathname: "/", search: current ? "?oppref=x&utm_source=x&utm_custom=x&gclid=x&fbclid=x&gbraid=x&wbraid=x&msclkid=x" : "" }
  };
  for (const [index, name] of ["localStorage", "sessionStorage"].entries()) {
    window[name] = {
      getItem: item => stores[index].get(item) ?? null,
      setItem: (item, value) => stores[index].set(item, value),
      removeItem: item => stores[index].delete(item)
    };
  }
  vm.runInNewContext(source, { window, document: { readyState: "loading", addEventListener() {} }, URLSearchParams });
  return { tracking: window.AicAdsTracking, assertCleared() {
    for (const store of stores) assert.equal(store.has(key), false);
  } };
}
