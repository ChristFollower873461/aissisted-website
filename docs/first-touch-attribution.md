# First-touch intake attribution

The first-party `assets/aic-first-touch.js` loads on every non-archived HTML entry point.
An arrival with a nonempty supported UTM or gclid, gbraid, wbraid, msclkid, fbclid, or oppref saves the first touch in
`localStorage.aic_first_touch_v1` for 30 days from `first_seen_at`. Direct visits do
not start a touch; later campaigns do not overwrite an unexpired touch. Expired,
future-dated, or malformed records are discarded. Storage failure never blocks forms.

Contact (including Workflow Check), fit-call, and paid-booking requests include
the optional `firstTouch` object. The actual submission-page URL supplies current
UTMs when present; otherwise the server uses the sanitized stored campaign.
A current campaign is not mixed field-by-field with an older campaign.
The original landing path plus allowlisted marketing query (no fragment, maximum 500 characters) and
ISO first-seen time accompany the CRM relay as `landingPage` and `firstSeenAt`.
Existing AICCRM relay field names map to the table's snake_case columns.
The four legacy referral IDs remain in allowlisted source/landing URLs and browser first-touch storage; they do not add fields to the immutable CRM booking-event protocol.

UTM source/medium are capped at 120 characters, campaign/content/term at 160,
gclid/fbclid at 300 and the other click/referral IDs at 160. The server independently validates lengths, types, timestamp
age and a relative landing path. These are untrusted attribution hints, not
identity, consent, qualification, or authorization. No schema, Stripe/payment
logic, secrets, or AIC_CRM_* configuration changes.

## Privacy

GPC (`navigator.globalPrivacyControl`) or `AIC_MEASUREMENT_OPT_OUT === true`
prevents capture, deletes this localStorage record when the script/read runs,
and prevents sending first touch. Legacy ads-attribution storage is also erased on denial. Server-side `Sec-GPC: 1` or
`measurement: null` also drops submitted first touch. Existing withdrawal and
retry paths clear CRM attribution, including `firstSeenAt`. Attribution is
excluded from both browser retry fingerprints and the server's business-command identity (firstTouch, sourcePage, and measurement). The submission source remains stable across attribution expiry. Workflow Check retains its fixed path; fit-call retains only the fixed #fit-call label. Arbitrary URL fragments are discarded.
No cookies, third-party scripts, pixels, identifiers, or network calls are added.
Non-marketing query values are excluded in browser and server; storage is
first-party, bounded, and expires logically after 30 days; physical cleanup
occurs on the next site visit/read. Existing third-party measurement is unchanged.

## Verification / rollback

`npm test` includes capture, expiry, sanitizing, privacy, durable CRM payload,
URL precedence and HTML coverage tests.
`node tests/form-referrer.browser.mjs` runs 24 isolated Chromium cases, including
home campaign → contact/Workflow Check/fit-call/checkout navigation with and
without GPC. API endpoints are mocked and outbound network is blocked.
Use PLAYWRIGHT_MODULE / CHROME_EXECUTABLE to select the Neo browser installation.
A pending browser checkout saved before the retry-fingerprint change fails closed after deployment (contact-us recovery message), rather than creating a second checkout. New retries keep the original command across attribution expiry and privacy changes.
Production rollout is not authorized by this draft. Rollback: revert the PR.
