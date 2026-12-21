# MESH-1221 Verification Log

Date: 2026-12-21  
Branch: `ark/mesh-1221-cep-orphans` (from `origin/main` `79946ad`)

## 1. `npm test`

```text
> aissisted-consulting-site-candidate@0.1.0 test
> node --test tests/*.test.mjs

...
1..586
# tests 674
# suites 0
# pass 674
# fail 0
# cancelled 0
# skipped 0
# todo 0
# duration_ms 10275.330459
```

Result: **674/674 tests pass (0 fail, 0 skipped).**

Also checked `npm run check:public-projection-v2`:

```text
> aissisted-consulting-site-candidate@0.1.0 check:public-projection-v2
> node scripts/validate-public-projection-v2.mjs

public-projection-v2:pass projection_files=21 public_html_files=91 registry=2026-09-02.1
```

## 2. `python3 scripts/seo_report.py`

```text
HTML files: 89  indexable pages: 58
Pages with 0 inbound internal links: 0 []
Avg internal links out per page (to indexable pages): 12.74
Avg inbound per page: 12.74
Schema failures: 0
Footer profile links missing: 0 []
Footer profile links rendered by components/footer.js: 0
Third-party Organization nodes allowed: ['United States Artificial Intelligence Institute (USAII)']
```

Result: **0 schema failures, 0 unexplained orphan pages** (down from 5; 2 book pages linked contextually from `/about/`, 3 standalone App Store support pages intentionally excluded via `noindex, follow` + removed from `sitemap.xml`).

## 3. `python3 scripts/seo_crawl.py`

```text
indexable pages crawled: 58
internal links checked: 1370 (70 unique targets)
sitemap URLs checked: 58
failures: 0
```

Result: **0 failures across 58 indexable pages, 1,370 internal links, and 58 sitemap URLs.**

## 4. Dead Ocala CEP Directory Link Grep & JSON-LD Validation

Ran the required recursive grep across the repository (excluding `node_modules`, `.git`, and `backups`):

```text
(no output — exit code 1, empty match set)
```

Python `json.loads` validation of all JSON-LD blocks and entity config:

```text
All 133 JSON-LD blocks across 106 tracked HTML files + config/seo/business-entity.json parsed cleanly.
```

## 5. `git diff --stat` (tracked files modified)

```text
 about/index.html                                          |  3 +--
 book/index.html                                           |  1 -
 brightway/index.html                                      |  1 -
 brightway/support/index.html                              |  1 -
 brightway/terms/index.html                                |  1 -
 config/seo/business-entity.json                           |  1 -
 contact/index.html                                        |  1 -
 family-ai-help/index.html                                 |  1 -
 for-parents/index.html                                    |  1 -
 grail/index.html                                          |  1 -
 grail/support/index.html                                  |  1 -
 grail/terms/index.html                                    |  1 -
 guides/ai-ownership-and-local-operator-control/index.html |  1 -
 guides/ai-tools-for-household-admin/index.html            |  1 -
 guides/ai-workflow-checklist/index.html                   |  1 -
 guides/business-system-integration/index.html             |  1 -
 guides/crm-and-intake-systems/index.html                  |  1 -
 guides/family-ai-safety-basics/index.html                 |  1 -
 guides/first-workflow-map/index.html                      |  1 -
 guides/local-and-on-prem-ai/index.html                    |  1 -
 guides/local-service-proof/index.html                     |  1 -
 guides/missed-calls-follow-up/index.html                  |  1 -
 guides/plain-english-ai-help/index.html                   |  1 -
 guides/security-privacy-and-guardrails/index.html         |  1 -
 guides/small-business-control/index.html                  |  1 -
 guides/training-and-support/index.html                    |  1 -
 guides/what-not-to-share-with-ai/index.html               |  1 -
 index.html                                                |  1 -
 industries/hvac/index.html                                |  1 -
 industries/index.html                                     |  1 -
 industries/pest-control/index.html                        |  1 -
 industries/plumbing/index.html                            |  1 -
 mac-mini-ai-agent-setup/index.html                        |  1 -
 powered-buildings/index.html                              |  1 -
 privacy-and-control/index.html                            |  1 -
 privacy/brightway/index.html                              |  1 -
 privacy/grail/index.html                                  |  1 -
 privacy/index.html                                        |  1 -
 privacy/numlock.html                                      |  1 -
 privacy/pestfriend.html                                   |  1 -
 privacy/unrealtor/index.html                              |  1 -
 privacy/wanderlux.html                                    |  1 -
 private-ai-setup-ocala/index.html                         |  1 -
 sell-them-a-hammer/index.html                             |  1 -
 services/index.html                                       |  1 -
 sitemap.xml                                               | 12 ------------
 small-business-ai-help/index.html                         |  1 -
 support/index.html                                        |  1 -
 support/kindnessquest.html                                |  2 +-
 support/mutemerit.html                                    |  2 +-
 support/numlock.html                                      |  1 -
 support/pestfriend.html                                   |  1 -
 support/subscriptions.html                                |  1 -
 support/wanderlux.html                                    |  1 -
 support/wellspring.html                                   |  2 +-
 terms/index.html                                          |  1 -
 terms/numlock.html                                        |  1 -
 terms/pestfriend.html                                     |  1 -
 terms/wanderlux.html                                      |  1 -
 tools.html                                                |  1 -
 unrealtor.html                                            |  1 -
 unrealtor/index.html                                      |  1 -
 workflow-automation/index.html                            |  1 -
 workflow-check/index.html                                 |  1 -
 64 files changed, 4 insertions(+), 76 deletions(-)
```

New documentation & screenshot files added in this commit:
- `docs/mesh-1221-orphans.md`
- `docs/mesh-1221-legal-note.md`
- `docs/mesh-1221-verification.md`
- `docs/mesh-1221-shots/footer-1280-before.png`
- `docs/mesh-1221-shots/footer-1280-after.png`
- `docs/mesh-1221-shots/footer-390-before.png`
- `docs/mesh-1221-shots/footer-390-after.png`

## 6. Homepage Footer Screenshots (Before / After)

Served locally via `python3 -m http.server 4181 --bind 127.0.0.1` and captured with headless Chrome (2x DPR) at 1280px and 390px viewport widths:

- `docs/mesh-1221-shots/footer-1280-before.png` (161,496 bytes)
- `docs/mesh-1221-shots/footer-1280-after.png` (161,496 bytes)
- `docs/mesh-1221-shots/footer-390-before.png` (163,307 bytes)
- `docs/mesh-1221-shots/footer-390-after.png` (163,307 bytes)

Visual inspection confirmed identical layout and zero visual/layout shift at both 1280px and 390px widths.


Note: the before/after homepage footer screenshots are byte-identical by design. The CEP link was only in structured data (JSON-LD sameAs), never in visible footer markup.
