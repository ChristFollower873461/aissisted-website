(function (window, document) {
  "use strict";

  if (window.__aissistedAxonPixelInitialized) return;
  window.__aissistedAxonPixelInitialized = true;

  // This wrapper loads independently of Google tracking; enforce the same
  // production origins before creating an SDK queue or calling an existing SDK.
  var origin = String(window.location.origin || "").toLowerCase();
  if (window.navigator?.globalPrivacyControl === true || window.AIC_MEASUREMENT_OPT_OUT === true ||
      (origin !== "https://aissistedconsulting.com" &&
       origin !== "https://www.aissistedconsulting.com")) {
    window.__aissistedAxonTrackingSuppressed = window.navigator?.globalPrivacyControl === true
      ? "global_privacy_control" : window.AIC_MEASUREMENT_OPT_OUT === true ? "measurement_opt_out" : "nonproduction_preview";
    window.aissistedAxon = Object.freeze({
      trackGenerateLead: function () { return false; }
    });
    return;
  }

  var AXON_EVENT_KEY = "9b5458fd-2266-46fe-ad11-76bfcf5ce6ee";

  (function (targetWindow, targetDocument) {
    var sources = [
      "https://s.axon.ai/pixel.js",
      "https://res4.applovin.com/p/l/loader.iife.js"
    ];

    if (targetWindow.axon) return;

    var axon = targetWindow.axon = function () {
      if (axon.performOperation) {
        axon.performOperation.apply(axon, arguments);
        return;
      }
      axon.operationQueue.push(arguments);
    };

    axon.operationQueue = [];
    axon.ts = Date.now();
    axon.eventKey = AXON_EVENT_KEY;

    var firstScript = targetDocument.getElementsByTagName("script")[0];
    sources.forEach(function (source) {
      var script = targetDocument.createElement("script");
      script.async = true;
      script.src = source;
      firstScript.parentNode.insertBefore(script, firstScript);
    });
  }(window, document));

  window.axon("init");

  function trackPageView() {
    window.axon("track", "page_view");
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", trackPageView, { once: true });
  } else {
    trackPageView();
  }

  window.aissistedAxon = Object.freeze({
    trackGenerateLead: function (options) {
      var settings = options || {};
      var currency = String(settings.currency || "USD").toUpperCase();
      var value = Number(settings.value);

      if (!/^[A-Z]{3}$/.test(currency)) currency = "USD";
      if (!Number.isFinite(value) || value < 0) value = 25;

      window.axon("track", "generate_lead", {
        currency: currency,
        value: value
      });
    }
  });
}(window, document));
