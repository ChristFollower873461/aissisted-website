(function () {
  "use strict";

  var STORAGE_KEY = "aic_last_touch";
  var GOOGLE_ADS_TAG_ID = "AW-17956049177";
  var GOOGLE_ANALYTICS_TAG_ID = "G-4PD9VYERRY";
  var RESTRICTED_CONSENT_REGIONS = [
    "AT", "BE", "BG", "CH", "CY", "CZ", "DE", "DK", "EE", "ES", "FI", "FR",
    "GB", "GR", "HR", "HU", "IE", "IS", "IT", "LI", "LT", "LU", "LV", "MT",
    "NL", "NO", "PL", "PT", "RO", "SE", "SI", "SK"
  ];
  var DEFAULT_GOOGLE_ADS_CONVERSIONS = {
    aic_ad_landing_page_view: "",
    aic_contact_click: "",
    aic_contact_submit: {
      label: "AW-17956049177/BxPjCKTg9swcEJmijvJC",
      value: 1,
      currency: "USD"
    },
    aic_booking_checkout_start: "",
    aic_booking_confirmed: {
      label: "AW-17956049177/k5PuCKfg9swcEJmijvJC",
      value: 1,
      currency: "USD"
    },
    aic_phone_click: ""
  };
  var UTM_KEYS = [
    "utm_source",
    "utm_medium",
    "utm_campaign",
    "utm_content",
    "utm_term",
    "gclid",
    "gbraid",
    "wbraid",
    "msclkid",
    "fbclid",
    "oppref"
  ];
  var ATTRIBUTION_QUERY_KEYS = [
    "gclid",
    "gbraid",
    "wbraid",
    "utm_source",
    "utm_medium",
    "utm_campaign",
    "utm_content",
    "utm_term",
    "msclkid",
    "fbclid",
    "oppref"
  ];
  var MAX_ATTRIBUTION_SOURCE_LENGTH = 500;

  function isTrackingSuppressed() {
    // New preview projects and branch hosts must stay silent by default.
    var origin = String(window.location.origin || "").toLowerCase();
    return origin !== "https://aissistedconsulting.com" &&
      origin !== "https://www.aissistedconsulting.com";
  }

  function safeJsonParse(value) {
    try {
      return value ? JSON.parse(value) : {};
    } catch (_error) {
      return {};
    }
  }

  function readStoredTouch() {
    try {
      return safeJsonParse(window.localStorage.getItem(STORAGE_KEY));
    } catch (_error) {
      return {};
    }
  }

  function writeStoredTouch(touch) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(touch));
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(touch));
    } catch (_error) {
      // Tracking is best-effort and must never block forms or checkout.
    }
  }

  function measurementDenied() {
    return window.navigator?.globalPrivacyControl === true || window.AIC_MEASUREMENT_OPT_OUT === true;
  }

  function vendorMeasurementBlocked() {
    return measurementDenied() ||
      (window.AIC_REQUIRE_MEASUREMENT_CONSENT === true ||
      document.body?.hasAttribute?.("data-lead-consent") === true) &&
      window.AicLeadTracking?.hasConsent?.() !== true;
  }

  function ensureGoogleTag() {
    if (vendorMeasurementBlocked()) return false;
    if (isTrackingSuppressed()) {
      window.__aicTrackingSuppressed = "nonproduction_preview";
      return false;
    }

    window.dataLayer = window.dataLayer || [];
    if (typeof window.gtag !== "function") {
      window.gtag = function () {
        window.dataLayer.push(arguments);
      };
      window.gtag("js", new Date());
    }

    if (!window.__aicGoogleConsentConfigured) {
      window.gtag("consent", "default", {
        ad_storage: "denied",
        analytics_storage: "denied",
        ad_user_data: "denied",
        ad_personalization: "denied",
        region: RESTRICTED_CONSENT_REGIONS,
        wait_for_update: 500
      });
      if (window.AIC_REQUIRE_MEASUREMENT_CONSENT === true) {
        window.gtag("consent", "update", {
          ad_storage: "granted", analytics_storage: "granted",
          ad_user_data: "denied", ad_personalization: "denied"
        });
      }
      window.__aicGoogleConsentConfigured = true;
    }

    var existingGoogleAdsLoader = document.querySelector(
      'script[src*="googletagmanager.com/gtag/js?id=' + GOOGLE_ADS_TAG_ID + '"]'
    );
    if (!window.__aicGoogleAdsConfigured && !existingGoogleAdsLoader) {
      window.gtag("config", GOOGLE_ADS_TAG_ID);
      window.__aicGoogleAdsConfigured = true;
    }

    if (!window.__aicGoogleAnalyticsConfigured) {
      window.gtag("config", GOOGLE_ANALYTICS_TAG_ID, {
        send_page_view: true
      });
      window.__aicGoogleAnalyticsConfigured = true;
    }

    if (!existingGoogleAdsLoader) {
      var script = document.createElement("script");
      script.async = true;
      script.src = "https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(GOOGLE_ADS_TAG_ID);
      document.head.appendChild(script);
    }

    return true;
  }

  function currentTouch() {
    if (measurementDenied()) {
      ["localStorage", "sessionStorage"].forEach(function (storage) {
        try {
          window[storage].removeItem(STORAGE_KEY);
        } catch (_error) {
          // Storage may be unavailable; never return attribution on denial.
        }
      });
      return {};
    }
    var params = new URLSearchParams(window.location.search);
    var touch = {};

    UTM_KEYS.forEach(function (key) {
      var value = params.get(key);
      if (value) {
        touch[key] = value.slice(0, 160);
      }
    });

    if (Object.keys(touch).length) {
      touch.captured_at = new Date().toISOString();
      touch.landing_path = window.location.pathname;
      writeStoredTouch(touch);
      return touch;
    }

    return readStoredTouch();
  }

  function safeRelativePath(value, fallbackPath) {
    var path = String(value || "").trim();
    if (!path || path.indexOf("/") !== 0 || path.indexOf("//") === 0) {
      return fallbackPath;
    }
    return path.split("?")[0].slice(0, 200);
  }

  function attributionSourcePage(fallbackPath) {
    var fallback = safeRelativePath(fallbackPath, "/contact/") || "/contact/";
    var touch = currentTouch();
    var landingPath = fallback === "/workflow-check/" ? fallback : safeRelativePath(touch.landing_path, fallback);
    var params = new URLSearchParams();

    ATTRIBUTION_QUERY_KEYS.forEach(function (key) {
      var value = String(touch[key] || "").trim();
      if (!value) return;

      var candidate = new URLSearchParams(params.toString());
      candidate.set(key, value);
      var sourcePage = landingPath + "?" + candidate.toString();
      if (sourcePage.length <= MAX_ATTRIBUTION_SOURCE_LENGTH) {
        params = candidate;
      }
    });

    var query = params.toString();
    return query ? landingPath + "?" + query : fallback;
  }

  function pageVariant() {
    if (window.location.pathname.indexOf("/small-business-ai-help") === 0) {
      return "small_business_ai_help";
    }

    if (window.location.pathname.indexOf("/family-ai-help") === 0) {
      return "family_ai_help";
    }

    if (window.location.pathname.indexOf("/book") === 0) {
      return "booking";
    }

    if (window.location.pathname.indexOf("/contact") === 0) {
      return "contact";
    }

    if (window.location.pathname === "/") {
      return "home";
    }

    return "aic_site";
  }

  function conversionLabels() {
    return Object.assign(
      {},
      DEFAULT_GOOGLE_ADS_CONVERSIONS,
      window.AIC_GOOGLE_ADS_CONVERSIONS || {}
    );
  }

  function normalizedConversionLabel(label) {
    var value = String(label || "").trim();
    if (!value) return "";
    if (value.indexOf("/") >= 0) return value;
    return GOOGLE_ADS_TAG_ID + "/" + value;
  }

  function normalizedConversionConfig(eventName, explicitLabel, payload) {
    var configured = explicitLabel || (payload || {}).google_ads_conversion_label || conversionLabels()[eventName];
    if (!configured) return {};

    if (typeof configured === "string") {
      if (configured.indexOf("ads_conversion_") === 0) {
        return { eventName: configured };
      }
      return { sendTo: normalizedConversionLabel(configured) };
    }

    if (typeof configured === "object") {
      return {
        eventName: String(configured.eventName || configured.event_name || "").trim(),
        sendTo: normalizedConversionLabel(configured.sendTo || configured.send_to || configured.label || ""),
        value: configured.value,
        currency: configured.currency
      };
    }

    return {};
  }

  function recordGoogleAdsConversion(eventName, payload, explicitLabel) {
    if (isTrackingSuppressed() || vendorMeasurementBlocked()) return false;
    if (typeof window.gtag !== "function") return false;

    var conversion = normalizedConversionConfig(eventName, explicitLabel, payload);
    if (!conversion.eventName && !conversion.sendTo) return false;

    var conversionPayload = Object.assign({}, payload || {}, {
      event_category: "aic_google_ads",
      event_label: eventName
    });
    if (conversion.sendTo) {
      conversionPayload.send_to = conversion.sendTo;
    }
    if (conversion.value !== undefined && conversion.value !== null && conversion.value !== "") {
      conversionPayload.value = Number(conversion.value);
    }
    if (conversion.currency) {
      conversionPayload.currency = conversion.currency;
    }

    window.gtag("event", conversion.eventName || "conversion", conversionPayload);
    return true;
  }

  function emit(eventName, detail) {
    var touch = currentTouch();
    var payload = Object.assign(
      {
        event: eventName,
        event_name: eventName,
        product: "aissisted_consulting",
        landing_variant: pageVariant(),
        page_path: window.location.pathname,
        page_title: document.title,
        timestamp: new Date().toISOString(),
        utm_source: touch.utm_source || "direct",
        utm_medium: touch.utm_medium || "none",
        utm_campaign: touch.utm_campaign || "aic_google_ads_202607"
      },
      touch,
      detail || {}
    );

    // Keep attribution and the return value available to forms, but do not
    // publish preview events to an existing SDK, data layer or tracking listener.
    if (isTrackingSuppressed() || vendorMeasurementBlocked()) return payload;

    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push(payload);

    if (typeof window.gtag === "function") {
      window.gtag("event", eventName, payload);
    }

    recordGoogleAdsConversion(eventName, payload);
    window.dispatchEvent(new CustomEvent("aic:tracking", { detail: payload }));

    if (new URLSearchParams(window.location.search).get("aic_debug") === "1") {
      console.info("[aic tracking]", payload);
    }

    return payload;
  }

  function bindClicks() {
    document.addEventListener(
      "click",
      function (event) {
        var tracked = event.target.closest("[data-aic-event]");
        if (tracked) {
          emit(tracked.getAttribute("data-aic-event"), {
            cta: tracked.getAttribute("data-aic-cta") || tracked.textContent.trim().slice(0, 80),
            href_domain: tracked.hostname || "",
            href_path: tracked.pathname || "",
            channel: tracked.getAttribute("data-aic-channel") || "website",
            creative_angle: tracked.getAttribute("data-aic-angle") || "site_cta",
            google_ads_conversion_label: tracked.getAttribute("data-google-ads-conversion-label") || ""
          });
          return;
        }

        var phoneLink = event.target.closest('a[href^="tel:"]');
        if (phoneLink) {
          emit("aic_phone_click", {
            cta: phoneLink.textContent.trim().slice(0, 80) || "phone",
            href_path: phoneLink.getAttribute("href"),
            channel: "phone",
            creative_angle: "direct_contact"
          });
        }
      },
      true
    );
  }

  function initialize() {
    ensureGoogleTag();

    var variant = pageVariant();
    if (["home", "small_business_ai_help", "family_ai_help"].indexOf(variant) >= 0) {
      emit("aic_ad_landing_page_view", {
        channel: "google_search",
        creative_angle:
          variant === "family_ai_help" ? "family_ai_help" : "local_ai_implementation"
      });
    }

    bindClicks();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initialize, { once: true });
  } else {
    initialize();
  }

  window.AicAdsTracking = {
    measurementDenied: measurementDenied,
    attributionSourcePage: attributionSourcePage,
    emit: emit,
    recordGoogleAdsConversion: recordGoogleAdsConversion,
    ensureGoogleTag: ensureGoogleTag,
    isTrackingSuppressed: isTrackingSuppressed
  };
})();
