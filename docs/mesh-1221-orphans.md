# MESH-1221 A2: Orphan Page Decisions

Date: 2026-12-21  
Baseline: `python3 scripts/seo_report.py` reported 5 indexable pages with 0 inbound internal links (`/powered-buildings/`, `/sell-them-a-hammer/`, `/support/kindnessquest`, `/support/mutemerit`, `/support/wellspring`).

## Summary

| Page | Decision | Action Taken |
| --- | --- | --- |
| `/powered-buildings/` | **(a) Keep indexed + contextual link** | Linked from PJ Standley's founder bio on `/about/` (`about/index.html`). |
| `/sell-them-a-hammer/` | **(a) Keep indexed + contextual link** | Linked from PJ Standley's founder bio on `/about/` (`about/index.html`). |
| `/support/kindnessquest` | **(b) Intentionally exclude** | Added `<meta name="robots" content="noindex, follow">` to `support/kindnessquest.html` and removed from `sitemap.xml`. |
| `/support/mutemerit` | **(b) Intentionally exclude** | Added `<meta name="robots" content="noindex, follow">` to `support/mutemerit.html` and removed from `sitemap.xml`. |
| `/support/wellspring` | **(b) Intentionally exclude** | Added `<meta name="robots" content="noindex, follow">` to `support/wellspring.html` and removed from `sitemap.xml`. |

## Per-Page Rationale

### 1. `/powered-buildings/`
- **What it is:** Book page and free 7-part printable worksheet pack for *Powered Buildings: How Real Estate Pros Find, Qualify and Broker Small AI Data Center Deals* by PJ Standley. Active public resource referenced in `llms.txt`, with `Book` JSON-LD whose `author` points to `https://aissistedconsulting.com/#pj-standley` (`url: https://aissistedconsulting.com/about/`).
- **Decision:** **(a) Link contextually from `/about/`.**
- **Why:** It is an active, substantive public page for commercial/industrial real estate readers rather than Ocala small-business consulting buyers, so placing it on `/services/` or `/small-business-ai-help/` would be off-topic, and `/unrealtor/` targets residential buyers without agents. Linking it inside PJ Standley's founder bio on `/about/` matches the JSON-LD author relationship directly without footer bloat or SEO filler.

### 2. `/sell-them-a-hammer/`
- **What it is:** Direct-sale page for *Sell Them a Hammer: How to Become the AI Guy in Your Town* by PJ Standley ($29 Stripe Checkout digital book + 10-template toolkit, plus Amazon Kindle/paperback links), with `Book` JSON-LD whose `author` points to `https://aissistedconsulting.com/#pj-standley` (`url: https://aissistedconsulting.com/about/`).
- **Decision:** **(a) Link contextually from `/about/`.**
- **Why:** It is an active commercial product with live Stripe checkout and automated tests (`tests/book-store.test.mjs`). Its audience is aspiring local AI consultants in other towns rather than Ocala business owners hiring AIssisted Consulting, so `/about/` (PJ Standley's founder bio) is the single most relevant existing page on the site.

### 3. `/support/kindnessquest`
- **What it is:** App Store support FAQ for KindnessQuest (`com.aissisted.kindnessquest`).
- **Sibling check:** Checked `privacy/`, `terms/`, `support/index.html`, `support/subscriptions.html`, `tools.html`, `index.html`, `about/index.html`, and `llms.txt`. There is **no** app landing page, **no** sibling `/privacy/kindnessquest` page, and **no** sibling `/terms/kindnessquest` page. It is not listed on `/support/` (which covers Wanderlux, NumLock, and PestFriend) or among the five featured App Store apps on `/tools` (UnRealtor, PestFriend, Wanderlux, Gather Plenty, Grail Marketing).
- **Decision:** **(b) Intentionally exclude (`noindex, follow` + remove from `sitemap.xml`).**
- **Why:** Exists solely to serve direct App Store listing support links. Keeping it live at HTTP 200 preserves App Store functionality while excluding it from search indexing and `sitemap.xml` eliminates an unlinked orphan that has no on-site product or legal sibling pages.

### 4. `/support/mutemerit`
- **What it is:** App Store support FAQ for MuteMerit (`com.aissisted.mutemerit`).
- **Sibling check:** Checked `privacy/`, `terms/`, `support/index.html`, `support/subscriptions.html`, `tools.html`, `index.html`, `about/index.html`, and `llms.txt`. There is **no** app landing page, **no** sibling `/privacy/mutemerit` page, and **no** sibling `/terms/mutemerit` page. It is not listed on `/support/` or `/tools`.
- **Decision:** **(b) Intentionally exclude (`noindex, follow` + remove from `sitemap.xml`).**
- **Why:** Same as KindnessQuest: standalone App Store support URL with no on-site product, privacy, or terms siblings. Remains reachable directly at HTTP 200 for App Store users, excluded from search index and `sitemap.xml`.

### 5. `/support/wellspring`
- **What it is:** App Store support FAQ for Wellspring (Christian dating app).
- **Sibling check:** Checked `privacy/`, `terms/`, `support/index.html`, `support/subscriptions.html`, `tools.html`, `index.html`, `about/index.html`, and `llms.txt`. There is **no** app landing page, **no** sibling `/privacy/wellspring` page, and **no** sibling `/terms/wellspring` page. It is not listed on `/support/` or `/tools`.
- **Decision:** **(b) Intentionally exclude (`noindex, follow` + remove from `sitemap.xml`).**
- **Why:** Same as KindnessQuest and MuteMerit: standalone App Store support URL with no on-site product, privacy, or terms siblings. Remains reachable directly at HTTP 200 for App Store users, excluded from search index and `sitemap.xml`.
