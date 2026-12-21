# MESH-1221 A3: Website Legal-Adequacy Audit (`/privacy/` and `/terms/`)

Date: 2026-12-21  
Scope: Root `/privacy/` (`privacy/index.html`) and root `/terms/` (`terms/index.html`), plus the website-level sections they directly link to (`/privacy-and-control/#website-measurement` and `/book/#booking-terms` / `functions/api/_lib/booking-terms.js`), compared against what the live site code actually does. Per-app legal pages (`/privacy/grail/`, `/terms/wanderlux`, etc.) are out of scope.

> **Disclaimer:** This note is an engineering and documentation gap check, **not legal advice**. Items marked **[Needs lawyer]** should be reviewed or drafted by a licensed attorney (ideally a Florida business/technology/privacy lawyer). No edits were made to `/privacy/` or `/terms/` legal copy in this PR.

## Structural Finding

Neither root page is a standalone website policy:
- **`/privacy/`** (`privacy/index.html`) is a **directory page** (*"Find the privacy information you need. Choose website information or the policy for the product you use."*) linking to `/privacy-and-control/` for website measurement and to six per-app privacy policies. It contains no website privacy policy text, effective date, retention schedule, subprocessor list, or data-subject rights procedure.
- **`/terms/`** (`terms/index.html`) is a **directory page** (*"Terms by product and service. Open the terms for the product or booking you use."*) linking to `/book/#booking-terms` for the $225 booking offer and to five per-app terms pages. It contains no general website Terms of Use, acceptable-use terms, IP notice, warranty disclaimer, limitation of liability, or governing-law/venue clause.

---

## Site Activity vs. Disclosure Matrix

### 1. Contact & Booking Forms (`/contact/`, `/workflow-check/`, `/book/`)
- **What the site actually does:**
  - `/contact/` and `/workflow-check/` submit name, email, optional phone, company, topic/audience, help timing, free-text message, `sourcePage` (including UTM/click-ID query parameters unless GPC is set), and first-touch attribution to `/api/contact/submit`. The backend writes records to **Cloudflare D1** (`BOOKING_DB`), relays intake payloads to an external **AIC CRM** (`AIC_CRM_INTAKE_URL`), sends owner alert emails via **Resend** (`api.resend.com`), and optionally posts to an internal webhook.
  - `/book/` collects name, email, phone, company, company website URL, industry, primary goal, service lane, notes, chosen time slot, and terms-checkbox acceptance; stores booking holds and audit records in **Cloudflare D1**, starts **Stripe Checkout**, creates a **Google Calendar** event with `GOOGLE_CALENDAR_SEND_UPDATES = "all"`, and sends emails via **Resend**. It also saves checkout-recovery and funnel state in browser `sessionStorage` and conversion dedupe flags in `localStorage`.
- **Disclosed?**
  - **Privacy (`/privacy/` -> `/privacy-and-control/#website-measurement`): Partly.**
    - Quote (`/privacy/`): *"Privacy & control — Private-workflow approach and website measurement"* (link only; no policy text on `/privacy/`).
    - Quote (`/privacy-and-control/#website-measurement`, collapsed `<details>`): *"We keep your inquiry in our CRM for follow-up, plus a separate lead log containing its source, time, identifier and follow-up status. This happens even when GPC is enabled."*
    - **Not disclosed:** Cloudflare D1 storage, Resend transactional email processing, Google Calendar event/invite sharing, `/book/` intake fields and payment/reconciliation logs, data retention periods, or how visitors can request access/deletion of submitted inquiry or booking records.
  - **Terms (`/terms/` -> `/book/#booking-terms`): Partly.**
    - Quote (`/terms/`): *"Workflow Map & First-Build Plan — Purchase, cancellation, delivery, and plan-use terms"* (links to `/book/#booking-terms`).
    - Quote (`functions/api/_lib/booking-terms.js`, hydrated into `#booking-terms`): *"The $225 fee purchases one 60-minute working session with AIssisted Consulting and one company-reviewed, one-page Workflow Map & First-Build Plan... The customer may reschedule once with at least 24 hours' notice."* (Note: static HTML in `book/index.html` only contains a 2-sentence fallback until `booking.js` loads the full v2 terms.)
    - **Not disclosed:** No terms cover `/contact/`, `/workflow-check/`, `/powered-buildings/` free worksheets, or general website use.

### 2. Payments (`pay.html`, Stripe for `/book/` and `/sell-them-a-hammer/`)
- **What the site actually does:**
  - **`pay.html`:** Present in the repository as a legacy "Pay with Bitcoin" page referencing Coinbase Commerce (`pay.aissistedconsulting.com/api/create-charge`), Square (`https://square.link/u/PLACEHOLDER`), and a *"NIST Compliant"* trust badge. However, `_redirects` permanently redirects `/pay` and `/pay.html` to `/book/` (`301`) and `/pay-success(.html)` to `/book/success/` (`301`), so `pay.html` is **not live** on Cloudflare Pages.
  - **Stripe on `/book/`:** Active live Stripe Checkout (`BOOKING_CHECKOUT_ENABLED = "true"`, `$225.00`, webhook `/api/book/webhook`, refund reconciliation stored in D1).
  - **Stripe on `/sell-them-a-hammer/`:** Active live Stripe Checkout (`BOOK_SALE_ENABLED = "true"`, `$29.00` one-time payment for PDF, EPUB, and 10-template toolkit ZIP served from private Cloudflare R2 bucket `aic-store-private` via `/api/store/session` and `/api/store/download`). `functions/api/_lib/store.js` revokes download access on full or partial Stripe refund.
  - **Stripe on `/grail/`:** Active checkout-status/activation flow (covered separately under `/grail/terms/` and `/privacy/grail/`).
- **Disclosed?**
  - **Privacy (`/privacy/` and `/privacy-and-control/`): No.** Neither page discloses Stripe as a payment processor, billing/transaction record handling, or digital-book purchase verification.
    - Quote (`/privacy-and-control/#website-measurement`, the only payment reference): *"Browser events do not include an inquiry message, email address, phone number, or payment details."*
  - **Terms (`/terms/`): Partly (booking only); No (book store).**
    - Quote (`functions/api/_lib/booking-terms.js`, linked via `/terms/` -> `/book/#booking-terms`): *"Release 1 accepts synchronous card payments, including card-wallet presentation supported by Stripe. A booking is confirmed only after Stripe reports the payment as paid."*
    - **Not disclosed:** `/terms/` does **not** cover `/sell-them-a-hammer/` at all — there are no Terms of Sale, refund/revocation policy, or digital-content/template license terms on `/terms/` or on `/sell-them-a-hammer/` (even though the backend terminates download access on refund). `pay.html` is redirected rather than live, but the dormant file still carries placeholder Square links and an unsubstantiated *"NIST Compliant"* badge.

### 3. Analytics, Advertising Pixels & UTM / Click-ID Capture
- **What the site actually does:**
  - **`axon-pixel.js`** (injected across site pages by `main.js`): On production origins (unless `navigator.globalPrivacyControl === true` or `AIC_MEASUREMENT_OPT_OUT === true`), loads `https://s.axon.ai/pixel.js` and `https://res4.applovin.com/p/l/loader.iife.js`, sends `page_view` on load, and sends `generate_lead` (`$25 USD`) on lead receipt. **No EEA/UK/CH regional gate.**
  - **Google Analytics 4 & Google Ads** (`assets/aic-google-ads-tracking.js`): On production origins (unless GPC/opt-out or `data-lead-consent` prior to submission), loads `googletagmanager.com/gtag/js?id=AW-17956049177`, configures `AW-17956049177` and `G-4PD9VYERRY`, sets Consent Mode defaults to `denied` for 30 EEA/UK/CH regions (`RESTRICTED_CONSENT_REGIONS`), and fires page views, CTA clicks, phone-link clicks (`aic_phone_click`), contact conversions, and booking conversions. On inquiry pages, submitting the form sets `AIC_REQUIRE_MEASUREMENT_CONSENT` consent update to `ad_storage: "granted", analytics_storage: "granted"` even if the visitor is in a restricted region (absent GPC).
  - **OpenAI Pixel** (`assets/aic-lead-tracking.js` + `aic-lead-tracking-config.js`): Active (`openaiPixelId: "9EJG5cTw52d5ZtFUAkRz7J"`) on `/contact/` and `/workflow-check/` after successful form receipt (unless GPC); verifies `automatic_advanced_matching_enabled === false`, loads `bzrcdn.openai.com/sdk/oaiq.min.js`, and fires `lead_created`.
  - **Meta Pixel:** Wired in `aic-lead-tracking.js`, currently disabled (`metaPixelId: ""`).
  - **UTM & Ad Click-ID Capture** (`assets/aic-first-touch.js` + `assets/aic-google-ads-tracking.js`): Loaded on virtually every HTML page (including `/privacy/` and `/terms/`). Unless GPC is enabled, captures `utm_source`, `utm_medium`, `utm_campaign`, `utm_content`, `utm_term`, `gclid`, `fbclid`, `gbraid`, `wbraid`, `msclkid`, and `oppref` plus landing page and timestamp into `localStorage` (`aic_first_touch_v1`, 30-day TTL; `aic_last_touch`, no expiry) and `sessionStorage`, and attaches those parameters to CRM inquiry payloads.
- **Disclosed?**
  - **In `/privacy/` directly: No** (directory only).
  - **Via `/privacy-and-control/#website-measurement`: Partly.**
    - Quote: *"The site uses Google Analytics 4, Google Ads, and AppLovin Axon to measure page visits and successful inquiry or booking actions."*
    - Quote: *"When you successfully send our contact or free workflow-check form, we use Google and any configured Meta and OpenAI pixels for ad measurement by default. We honor Global Privacy Control (GPC): if your browser sends this signal, we do not load these measurement SDKs or send measurement events."*
    - Quote: *"Outside our inquiry forms, Google analytics and advertising storage defaults to denied for visitors in the EEA, United Kingdom, and Switzerland."*
    - **Not disclosed / inconsistent with code:**
      1. Client-side `localStorage` / `sessionStorage` capture of UTM parameters and ad click IDs (`aic_first_touch_v1`, `aic_last_touch`) and their transmission to the CRM are not described.
      2. No privacy-policy link is provided for AppLovin/Axon (links exist for Google, Meta, and OpenAI only).
      3. AppLovin Axon (`axon-pixel.js`) loads on page view with **no EEA/UK/CH consent gate** (only GPC/opt-out), and `assets/aic-google-ads-tracking.js:123-128` calls `gtag("consent", "update", ...)` to grant Google ad/analytics storage when the page setting `window.AIC_REQUIRE_MEASUREMENT_CONSENT === true` is present (a page-level setting, not a per-visitor opt-in UI) for EEA/UK/CH visitors.
      4. The entire measurement disclosure is hidden inside a collapsed `<details>` element on `/privacy-and-control/` rather than in a root Privacy Policy.

### 4. Cookies & Browser Storage
- **What the site actually does:**
  - **First-party server-set Axon mirror cookie (`axwrt`):** On every HTTP response, `functions/_middleware.js` reads the `_axwrt` cookie and, if present and valid, writes `Set-Cookie: axwrt=<value>; Expires=<365 days>; Domain=.aissistedconsulting.com; Path=/; SameSite=Lax; Secure`. This runs server-side **without checking `Sec-GPC` or visitor region**.
  - **Third-party / vendor cookies:** Google Analytics / Google Ads cookies, AppLovin Axon (`_axwrt`), and OpenAI attribution/browser-reference cookies (30-day and 365-day).
  - **Browser storage (`localStorage` / `sessionStorage`):** `aic_first_touch_v1` (30 days), `aic_last_touch` (indefinite), `aic_lead_receipts_v1`, booking checkout recovery/funnel state (`book/booking.js`), and conversion-sent dedupe flags (`book/status.js`, `grail/assets/grail-activation.js`).
  - **Preview cookie:** `__Host-aic_preview` (preview environments only, 12 hours, `HttpOnly; Secure`).
- **Disclosed?**
  - **In `/privacy/` directly: No.**
  - **Via `/privacy-and-control/#website-measurement`: Partly.**
    - Quote: *"OpenAI uses first-party attribution cookies that can last 30 days and a browser-reference cookie that can last 365 days; browser settings may shorten those periods."*
    - **Not disclosed:** The server-set 365-day `axwrt` first-party cookie (`functions/_middleware.js`), Google/AppLovin cookies, and `localStorage`/`sessionStorage` persistence are not disclosed.

### 5. Email List / Marketing Email & Transactional Email
- **What the site actually does:**
  - **Marketing email list / newsletter:** **None currently exists on the live site.** No newsletter signup form or mailing-list provider (Mailchimp, ConvertKit, Beehiiv, etc.) is active in the codebase (`scripts/migrate-legacy-shell.mjs` explicitly notes removing the old blog "newsletter coming soon" block).
  - **Transactional email:** **Active.** `wrangler.toml` configures `AIC_EMAIL_PROVIDER = "resend"` (`alerts@notify.aissistedconsulting.com`), and `functions/api/_lib/notifications.js` sends contact/booking emails via `https://api.resend.com/emails`; Google Calendar also emails booking invites.
- **Disclosed?**
  - **Marketing email list:** **N/A (not present).** Neither `/privacy/` nor `/terms/` mentions an email list; if one is added later, disclose it and include CAN-SPAM / unsubscribe terms before launch.
  - **Transactional email (Resend / Google Calendar):** **No.** Neither `/privacy/` nor `/privacy-and-control/` mentions Resend or Google Calendar as processors/recipients of contact or booking email addresses.

### 6. Florida LLC Operator Name (`AIssisted Consulting LLC`)
- **What the site actually does:**
  - The legal operator is **AIssisted Consulting LLC**, a Florida limited liability company based in Ocala, Florida (`config/seo/business-entity.json` declares `"legalName": "AIssisted Consulting LLC"`, and per-app legal pages/legacy footers name `AIssisted Consulting LLC`).
- **Disclosed?**
  - **Partly (hidden JSON-LD only; missing from visible legal text and footer).**
    - Quote (`/privacy/` and `/terms/` hidden `<script type="application/ld+json" id="aic-business-entity">`): `"legalName": "AIssisted Consulting LLC"`
    - Quote (`/privacy/` and `/terms/` visible footer): *"© 2026 AIssisted Consulting. Ocala, FL."*
    - Quote (`functions/api/_lib/booking-terms.js`): *"AIssisted Consulting — Workflow Map & First-Build Plan Terms"* (never says `LLC`, never states Florida LLC status, and includes no physical/mailing address or Florida governing-law/venue clause).

---

## Gaps That Matter (Prioritized)

1. **No standalone website Privacy Policy on `/privacy/` or general Terms of Use on `/terms/` [Needs lawyer].**
   - Visitors clicking "Privacy policy" or "Terms" in the footer land on link directories rather than operative website policies. Website data collection (forms, booking intake, Stripe payments, Resend email, Cloudflare D1/R2, Google Calendar, CRM relay, `localStorage` UTM/click-ID capture, retention periods, and user privacy rights) is either scattered in a collapsed `<details>` accordion on `/privacy-and-control/` or omitted entirely. General site Terms of Use (IP, disclaimers, limitation of liability, governing law/venue) do not exist.
2. **Undisclosed 365-day `axwrt` first-party cookie and tracking/consent inconsistencies (`Sec-GPC` & EEA/UK/CH) [Needs lawyer].**
   - `functions/_middleware.js` renews the AppLovin `_axwrt` value as a 365-day `.aissistedconsulting.com` first-party cookie (`axwrt`) only when the Axon pixel has already set `_axwrt`. The pixel does not load when the browser sends Global Privacy Control or the site opt-out is set. The renewal itself does not check `Sec-GPC` or region, and the cookie is not disclosed. `axon-pixel.js` has no EEA/UK/CH consent gate (unlike Google Consent Mode), and post-form-submit `aic-lead-tracking.js` updates Google consent to `granted` without an explicit tracking consent banner. If visitors come from the EEA/UK/CH or US states with opt-out/GPC requirements, an attorney should review both the disclosures and the technical gating.
3. **Missing legal entity name (`AIssisted Consulting LLC`, a Florida LLC), governing law, and digital-store terms for `/sell-them-a-hammer/` [Needs lawyer].**
   - Visible text on `/privacy/`, `/terms/`, `/book/#booking-terms`, and the main site footer omits *"LLC"* and Florida formation details (appearing only in hidden JSON-LD). In addition, `/sell-them-a-hammer/` takes live `$29` Stripe payments for a digital book and editable `.docx`/Markdown toolkit with zero Terms of Sale, refund policy, or template license terms published on `/terms/` or the checkout page (even though backend code revokes downloads on refund).
4. **Dormant legacy `pay.html` in the repository (low live risk, worth cleaning up later).**
   - `_redirects` sends `/pay` and `/pay.html` to `/book/` (`301`), so it is not live, but the committed file still contains placeholder Square URLs, Coinbase Commerce code, and a *"NIST Compliant"* badge that should not be accidentally re-exposed.
5. **Booking terms fallback vs. JS-hydrated terms.**
   - `book/index.html`'s static `#booking-terms` text is a 2-sentence summary while the full 8-section v2 contract lives in `functions/api/_lib/booking-terms.js` and is injected via JS. If JS fails or a crawler/archiver inspects `/book/#booking-terms`, the full terms are absent; placing the canonical terms (or static fallback) in accessible HTML and referencing them cleanly from `/terms/` will reduce dispute risk **[Needs lawyer]**.
