#!/usr/bin/env python3
"""Link the site together: one business entity, profile links in footers, related links.

Idempotent. Run from anywhere:  python3 scripts/seo_linkup.py
  1. Injects config/seo/business-entity.json as one JSON-LD block (id="aic-business-entity")
     into every indexable HTML page, and replaces inline copies of the business
     (WebPage.publisher, Service.provider, Article.author, ...) with {"@id": ".../#business"}.
  2. Adds the official profile links (Google Business Profile, Facebook Page) to each footer variant.
  3. Adds a short "Related" link list (between <!-- aic:related --> markers) to service pages,
     guides and the home page.
Re-run it after any generator (e.g. scripts/build-industry-pages.mjs) rewrites pages.
"""
from __future__ import annotations

import json
from urllib.parse import urlparse
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import site_inventory as si  # noqa: E402

ROOT = si.ROOT
ENTITY = json.loads((ROOT / "config/seo/business-entity.json").read_text())
BUSINESS_ID = ENTITY["@id"]
ORG_TYPES = {"Organization", "LocalBusiness", "ProfessionalService", "Corporation"}

GBP_URL = ENTITY["hasMap"]
def _host(u):
    return (urlparse(u).hostname or "").lower()


FACEBOOK_URL = next(u for u in ENTITY["sameAs"] if _host(u) in ("facebook.com", "www.facebook.com"))
LINKEDIN_URL = next((u for u in ENTITY["sameAs"] if _host(u) in ("linkedin.com", "www.linkedin.com")), None)
PROFILE_LINKS = [(GBP_URL, "Google Business Profile"), (FACEBOOK_URL, "Facebook Page")]
if LINKEDIN_URL:
    PROFILE_LINKS.append((LINKEDIN_URL, "LinkedIn"))

LABELS = {
    "/": "Home",
    "/about/": "About",
    "/contact/": "Contact",
    "/services/": "Services",
    "/small-business-ai-help/": "AI help for small businesses",
    "/workflow-automation/": "Workflow automation",
    "/private-ai-setup-ocala/": "Private AI setup in Ocala",
    "/mac-mini-ai-agent-setup/": "Mac mini AI agent setup",
    "/privacy-and-control/": "Privacy and control",
    "/industries/": "Industry examples",
    "/industries/hvac/": "HVAC",
    "/industries/plumbing/": "Plumbing",
    "/industries/pest-control/": "Pest control",
    "/family-ai-help/": "Family AI help",
    "/for-parents/": "A family AI helper for parents",
    "/workflow-check/": "Free 15-minute workflow check",
    "/guides/ai-ownership-and-local-operator-control/": "Guide: AI ownership and local operator control",
    "/guides/ai-tools-for-household-admin/": "Guide: AI tools for household admin",
    "/guides/ai-workflow-checklist/": "Guide: AI workflow checklist",
    "/guides/business-system-integration/": "Guide: Business system integration",
    "/guides/crm-and-intake-systems/": "Guide: CRM and intake systems",
    "/guides/family-ai-safety-basics/": "Guide: Family AI safety basics",
    "/guides/first-workflow-map/": "Guide: First workflow map",
    "/guides/local-and-on-prem-ai/": "Guide: Local, private and on-prem AI",
    "/guides/local-service-proof/": "Guide: Local service proof",
    "/guides/missed-calls-follow-up/": "Guide: Missed calls and follow-up",
    "/guides/plain-english-ai-help/": "Guide: Plain-English AI help",
    "/guides/security-privacy-and-guardrails/": "Guide: AI security, privacy and guardrails",
    "/guides/small-business-control/": "Guide: Small business control",
    "/guides/training-and-support/": "Guide: Training and support",
    "/guides/what-not-to-share-with-ai/": "Guide: What not to share with AI",
}

ALL_SERVICES = ["/services/", "/small-business-ai-help/", "/workflow-automation/", "/private-ai-setup-ocala/",
                "/mac-mini-ai-agent-setup/", "/privacy-and-control/", "/industries/", "/family-ai-help/",
                "/for-parents/", "/workflow-check/"]
AC = ["/about/", "/contact/"]

RELATED: dict[str, list[str]] = {
    # Home links to every service page.
    "/": ALL_SERVICES + AC,
    # Service pages: related services, a guide or two, About and Contact.
    "/services/": ["/small-business-ai-help/", "/workflow-automation/", "/private-ai-setup-ocala/",
                   "/mac-mini-ai-agent-setup/", "/privacy-and-control/", "/industries/", "/family-ai-help/",
                   "/workflow-check/", "/guides/training-and-support/"] + AC,
    "/small-business-ai-help/": ["/services/", "/workflow-automation/", "/private-ai-setup-ocala/", "/industries/",
                                 "/workflow-check/", "/guides/local-service-proof/",
                                 "/guides/plain-english-ai-help/"] + AC,
    "/workflow-automation/": ["/services/", "/small-business-ai-help/", "/mac-mini-ai-agent-setup/",
                              "/private-ai-setup-ocala/", "/industries/", "/workflow-check/",
                              "/guides/business-system-integration/", "/guides/first-workflow-map/"] + AC,
    "/private-ai-setup-ocala/": ["/services/", "/mac-mini-ai-agent-setup/", "/privacy-and-control/",
                                 "/small-business-ai-help/", "/workflow-automation/",
                                 "/guides/ai-ownership-and-local-operator-control/"] + AC,
    "/mac-mini-ai-agent-setup/": ["/services/", "/private-ai-setup-ocala/", "/privacy-and-control/",
                                  "/workflow-automation/", "/small-business-ai-help/",
                                  "/guides/local-and-on-prem-ai/"] + AC,
    "/privacy-and-control/": ["/services/", "/private-ai-setup-ocala/", "/mac-mini-ai-agent-setup/",
                              "/family-ai-help/", "/guides/security-privacy-and-guardrails/"] + AC,
    "/industries/": ["/services/", "/small-business-ai-help/", "/workflow-automation/", "/workflow-check/",
                     "/guides/missed-calls-follow-up/"] + AC,
    "/industries/hvac/": ["/industries/", "/industries/plumbing/", "/industries/pest-control/",
                          "/workflow-automation/", "/small-business-ai-help/", "/guides/missed-calls-follow-up/"] + AC,
    "/industries/plumbing/": ["/industries/", "/industries/hvac/", "/industries/pest-control/",
                              "/workflow-automation/", "/small-business-ai-help/",
                              "/guides/missed-calls-follow-up/"] + AC,
    "/industries/pest-control/": ["/industries/", "/industries/hvac/", "/industries/plumbing/",
                                  "/workflow-automation/", "/small-business-ai-help/",
                                  "/guides/crm-and-intake-systems/"] + AC,
    "/family-ai-help/": ["/for-parents/", "/privacy-and-control/", "/services/",
                         "/guides/family-ai-safety-basics/"] + AC,
    "/for-parents/": ["/family-ai-help/", "/privacy-and-control/", "/services/",
                      "/guides/what-not-to-share-with-ai/"] + AC,
    "/workflow-check/": ["/services/", "/small-business-ai-help/", "/workflow-automation/",
                         "/guides/first-workflow-map/"] + AC,
    # Guides: the service the guide is about + one related guide.
    "/guides/ai-ownership-and-local-operator-control/": ["/private-ai-setup-ocala/", "/guides/local-and-on-prem-ai/"],
    "/guides/ai-tools-for-household-admin/": ["/family-ai-help/", "/guides/what-not-to-share-with-ai/"],
    "/guides/ai-workflow-checklist/": ["/workflow-automation/", "/guides/first-workflow-map/"],
    "/guides/business-system-integration/": ["/workflow-automation/", "/guides/crm-and-intake-systems/"],
    "/guides/crm-and-intake-systems/": ["/workflow-automation/", "/guides/business-system-integration/"],
    "/guides/family-ai-safety-basics/": ["/family-ai-help/", "/guides/what-not-to-share-with-ai/"],
    "/guides/first-workflow-map/": ["/workflow-check/", "/guides/ai-workflow-checklist/"],
    "/guides/local-and-on-prem-ai/": ["/private-ai-setup-ocala/", "/guides/security-privacy-and-guardrails/"],
    "/guides/local-service-proof/": ["/small-business-ai-help/", "/guides/small-business-control/"],
    "/guides/missed-calls-follow-up/": ["/workflow-automation/", "/guides/crm-and-intake-systems/"],
    "/guides/plain-english-ai-help/": ["/small-business-ai-help/", "/guides/training-and-support/"],
    "/guides/security-privacy-and-guardrails/": ["/privacy-and-control/",
                                                 "/guides/ai-ownership-and-local-operator-control/"],
    "/guides/small-business-control/": ["/small-business-ai-help/", "/guides/plain-english-ai-help/"],
    "/guides/training-and-support/": ["/services/", "/guides/local-service-proof/"],
    "/guides/what-not-to-share-with-ai/": ["/family-ai-help/", "/guides/family-ai-safety-basics/"],
}

JSONLD_RE = re.compile(r'(?P<open>[ \t]*<script type="application/ld\+json"(?P<attrs>[^>]*)>)(?P<body>.*?)(?P<close></script>)', re.S)
ENTITY_RE = re.compile(r'\n?[ \t]*<script type="application/ld\+json" id="aic-business-entity">.*?</script>', re.S)
RELATED_RE = re.compile(r"\n?[ \t]*<!-- aic:related -->.*?<!-- /aic:related -->", re.S)


def is_our_business(node: dict) -> bool:
    t = node.get("@type")
    types = set(t if isinstance(t, list) else [t])
    return bool(types & ORG_TYPES) and (node.get("@id") == BUSINESS_ID or "AIssisted" in str(node.get("name", "")))


def replace_business(node):
    """Return (new_node, changed). Inline business copies become an @id reference."""
    if isinstance(node, list):
        out, changed = [], False
        for v in node:
            nv, c = replace_business(v)
            out.append(nv)
            changed |= c
        return out, changed
    if isinstance(node, dict):
        if is_our_business(node):
            return {"@id": BUSINESS_ID}, True
        out, changed = {}, False
        for k, v in node.items():
            nv, c = replace_business(v)
            out[k] = nv
            changed |= c
        return out, changed
    return node, False


def indent_json(data, base: str) -> str:
    text = json.dumps(data, indent=2, ensure_ascii=False)
    return "\n".join(base + line for line in text.splitlines())


def fix_jsonld(html: str) -> tuple[str, int]:
    fixes = 0

    def sub(m: re.Match) -> str:
        nonlocal fixes
        if 'id="aic-business-entity"' in m.group("attrs"):
            return m.group(0)
        data = json.loads(m.group("body"))
        if isinstance(data, dict) and is_our_business(data):
            fixes += 1
            return ""  # whole block was a duplicate business definition
        new, changed = replace_business(data)
        if isinstance(new, dict) and "@graph" in new:
            graph = [n for n in new["@graph"] if n != {"@id": BUSINESS_ID}]
            changed |= len(graph) != len(new["@graph"])
            new["@graph"] = graph
        if not changed:
            return m.group(0)
        fixes += 1
        base = re.match(r"[ \t]*", m.group("open")).group(0)
        return f'{m.group("open")}\n{indent_json(new, base)}\n{base}{m.group("close")}'

    return JSONLD_RE.sub(sub, html), fixes


def add_entity(html: str) -> str:
    html = ENTITY_RE.sub("", html)
    m = re.search(r"\n([ \t]*)</head>", html)
    if not m:
        raise ValueError("no </head>")
    base = m.group(1) + "  " if m.group(1) else ""
    block = f'\n{base}<script type="application/ld+json" id="aic-business-entity">\n{indent_json(ENTITY, base)}\n{base}</script>'
    return html[: m.start()] + block + html[m.start():]


def profile_anchors(sep: str = "\n", indent: str = "", cls: str = "") -> str:
    c = f' class="{cls}"' if cls else ""
    return sep.join(f'{indent}<a{c} href="{u}" rel="noopener">{label}</a>' for u, label in PROFILE_LINKS)


def add_footer_links(html: str) -> tuple[str, str]:
    """Return (html, variant) with the profile links added to whatever footer the page has."""
    if GBP_URL in html and FACEBOOK_URL in html and "aic:profiles" in html:
        return html, "already"
    # Main site shell: Company column.
    m = re.search(r'(<footer class="site-footer">.*?<h3>Company</h3>.*?)(\n([ \t]*)</div>)', html, re.S)
    if m and "footer-grid" in m.group(1):
        col_indent = m.group(3) + "  "
        ins = f"\n{col_indent}<!-- aic:profiles -->\n" + profile_anchors(indent=col_indent)
        return html[: m.end(1)] + ins + html[m.end(1):], "site-footer"
    # BrightWay product shell: footer nav.
    m = re.search(r'(<nav class="footer-links"[^>]*>.*?)(\n([ \t]*)</nav>)', html, re.S)
    if m:
        ind = m.group(3) + "  "
        ins = f"\n{ind}<!-- aic:profiles -->\n" + profile_anchors(indent=ind)
        return html[: m.end(1)] + ins + html[m.end(1):], "brightway"
    # App support pages.
    m = re.search(r'(<div class="support-footer-content">.*?<p><a href="mailto:[^"]+">[^<]+</a></p>)', html, re.S)
    if m:
        ins = "\n<!-- aic:profiles --><p>" + profile_anchors(sep=" &middot; ") + "</p>"
        return html[: m.end(1)] + ins + html[m.end(1):], "support-footer"
    # Grail legal/support pages: one-line footer.
    m = re.search(r'(<footer class="(?:legal-footer|support-footer)">)([^<]*)(</footer>)', html)
    if m:
        new = f'{m.group(1)}{m.group(2)} <!-- aic:profiles -->{profile_anchors(sep=" &middot; ")}{m.group(3)}'
        return html[: m.start()] + new + html[m.end():], "one-line-footer"
    # Grail product page.
    m = re.search(r'(<footer class="footer">\s*<div class="section-inner footer-inner">.*?)(\n([ \t]*)</div>\s*</footer>)', html, re.S)
    if m:
        ind = m.group(3) + "  "
        ins = f"\n{ind}<!-- aic:profiles --><span>{profile_anchors(sep=' &middot; ')}</span>"
        return html[: m.end(1)] + ins + html[m.end(1):], "grail-footer"
    # Legacy pages rendered by components/footer.js.
    if 'id="footer-container"' in html:
        return html, "footer.js"
    if "<site-footer></site-footer>" in html and "components/footer.js" in html:
        return html.replace("<site-footer></site-footer>", '<div id="footer-container"></div>'), "footer.js (fixed tag)"
    return html, "none"


def related_block(page: str, indent: str) -> str:
    links = " &middot;\n".join(f'{indent}    <a class="link" href="{p}">{LABELS[p]}</a>' for p in RELATED[page])
    return (
        f"\n{indent}<!-- aic:related -->\n"
        f'{indent}<nav class="container" aria-label="Related pages" style="padding: 40px 0 8px;">\n'
        f'{indent}  <p class="kicker">Related</p>\n'
        f'{indent}  <p style="line-height: 2.2;">\n{links}\n{indent}  </p>\n'
        f"{indent}</nav>\n"
        f"{indent}<!-- /aic:related -->"
    )


def add_related(html: str, page: str) -> str:
    html = RELATED_RE.sub("", html)
    if page not in RELATED:
        return html
    m = re.search(r"\n([ \t]*)</main>", html)
    if not m:
        raise ValueError(f"{page}: no </main>")
    indent = m.group(1) + "  "
    return html[: m.start()] + related_block(page, indent) + html[m.start():]


def update_footer_js() -> bool:
    path = ROOT / "components/footer.js"
    src = path.read_text()
    if GBP_URL in src:
        return False
    anchor = '<a href="${routes.pay}">₿ Pay with Bitcoin</a>'
    if anchor not in src:
        raise ValueError("footer.js layout changed")
    extra = "\n" + "\n".join(f'<a href="{u}" rel="noopener">{label}</a>' for u, label in PROFILE_LINKS)
    path.write_text(src.replace(anchor, anchor + extra))
    return True


def served_pages() -> list[tuple[str, str, bool]]:
    redirects = si.load_redirects()
    out = []
    for f in si.tracked_html():
        parsed = si.parse_file(f)
        ok, why = si.indexable(f, parsed, redirects)
        # Indexable pages only: noindex confirmation and account pages are left untouched.
        if ok:
            out.append((f, si.file_to_path(f), ok))
    return out


def main() -> int:
    for page in RELATED:
        for target in RELATED[page]:
            assert target in LABELS, target
    summary: dict[str, list[str]] = {}
    jsonld_fixes = 0
    for f, page, ok in served_pages():
        path = ROOT / f
        html = path.read_text(encoding="utf-8")
        orig = html
        html, n = fix_jsonld(html)
        jsonld_fixes += n
        html = add_entity(html)
        html, variant = add_footer_links(html)
        summary.setdefault(variant, []).append(page)
        html = add_related(html, page)
        if html != orig:
            path.write_text(html, encoding="utf-8")
    js = update_footer_js()
    print(f"inline business copies replaced/removed: {jsonld_fixes}")
    for k, v in summary.items():
        print(f"footer {k}: {len(v)}")
    print(f"footer.js updated: {js}")
    print(f"related blocks: {len(RELATED)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
