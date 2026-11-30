#!/usr/bin/env python3
"""Report indexable pages, JSON-LD entity health, footer profile links and internal-link stats.

Usage: python3 scripts/seo_report.py [--list] [--json]
Exit code 1 if any schema check fails.
"""
from __future__ import annotations

import json
import sys
from collections import defaultdict

sys.path.insert(0, str(__import__("pathlib").Path(__file__).resolve().parent))
import site_inventory as si  # noqa: E402

BUSINESS_ID = "https://aissistedconsulting.com/#business"
ORG_TYPES = {"Organization", "LocalBusiness", "ProfessionalService", "Corporation"}
PROFILE_HOSTS = ("facebook.com/profile.php?id=61588316703613", "google.com/maps?cid=12243458091944376108")


def types_of(node) -> set[str]:
    t = node.get("@type")
    return set(t if isinstance(t, list) else [t]) if t else set()


def main() -> int:
    redirects = si.load_redirects()
    files = si.tracked_html()
    parsed = {f: si.parse_file(f) for f in files}
    known = {si.file_to_path(f) for f in files}
    pages = {}
    for f in files:
        ok, why = si.indexable(f, parsed[f], redirects)
        pages[f] = (si.file_to_path(f), ok, why)
    idx = {f: v[0] for f, v in pages.items() if v[1]}
    idx_paths = set(idx.values())

    schema_fail = []
    footer_missing = []
    footer_via_js = []
    third_party = {}
    footer_js = (si.ROOT / "components/footer.js").read_text()
    inbound = defaultdict(set)
    outlinks = {}
    for f, path in idx.items():
        p = parsed[f]
        # schema
        try:
            nodes = list(si.jsonld_nodes(p.jsonld_raw))
        except Exception as e:  # noqa: BLE001
            schema_fail.append((path, f"JSON-LD parse error: {e}"))
            nodes = []
        defs = [n for _, n in nodes if types_of(n) & ORG_TYPES]
        biz_defs = [n for n in defs if n.get("@id") == BUSINESS_ID and "name" in n]
        # Any other LocalBusiness/ProfessionalService, or any other node naming our business, fails.
        # Third-party organizations (e.g. USAII as a credential issuer) are allowed and counted.
        other_defs = [n for n in defs if n.get("@id") != BUSINESS_ID and (
            types_of(n) & (ORG_TYPES - {"Organization"}) or "AIssisted" in str(n.get("name", "")))]
        third_party[path] = sorted({str(n.get("name")) for n in defs if n.get("@id") != BUSINESS_ID and n not in other_defs})
        if len(biz_defs) != 1:
            schema_fail.append((path, f"#business definitions = {len(biz_defs)}"))
        if other_defs:
            schema_fail.append((path, f"other Organization/LocalBusiness defs = {len(other_defs)}"))
        # footer
        fh = " ".join(p.footer_hrefs)
        if 'id="footer-container"' in (si.ROOT / f).read_text() and all(h in footer_js for h in PROFILE_HOSTS):
            footer_via_js.append(path)
        elif not all(h in fh for h in PROFILE_HOSTS):
            footer_missing.append(path)
        # links (body links incl. nav/footer, unique targets)
        targets = {si.normalize(t, redirects, known) for t in si.internal_targets(path, p.links)}
        targets.discard(path)
        outlinks[path] = targets
        for t in targets:
            if t in idx_paths:
                inbound[t].add(path)

    zero_inbound = sorted(p for p in idx_paths if p != "/" and not inbound[p])
    avg_out = sum(len(v & idx_paths) for v in outlinks.values()) / max(len(outlinks), 1)
    avg_in = sum(len(inbound[p]) for p in idx_paths) / max(len(idx_paths), 1)

    report = {
        "html_files": len(files),
        "indexable_pages": len(idx_paths),
        "pages_with_zero_inbound": zero_inbound,
        "avg_internal_links_out_per_page": round(avg_out, 2),
        "avg_inbound_per_page": round(avg_in, 2),
        "schema_failures": schema_fail,
        "footer_profile_links_missing": sorted(footer_missing),
        "footer_profile_links_via_footer_js": sorted(footer_via_js),
        "third_party_org_nodes": sorted({n for v in third_party.values() for n in v}),
    }
    if "--list" in sys.argv:
        for f, (path, ok, why) in sorted(pages.items(), key=lambda kv: kv[1][0]):
            print(f"{'IDX ' if ok else 'skip'} {path:60} {why:28} in={len(inbound[path]) if ok else '-'} out={len(outlinks.get(path, ()))}")
    if "--json" in sys.argv:
        print(json.dumps(report, indent=2))
    else:
        print(f"HTML files: {report['html_files']}  indexable pages: {report['indexable_pages']}")
        print(f"Pages with 0 inbound internal links: {len(zero_inbound)} {zero_inbound}")
        print(f"Avg internal links out per page (to indexable pages): {report['avg_internal_links_out_per_page']}")
        print(f"Avg inbound per page: {report['avg_inbound_per_page']}")
        print(f"Schema failures: {len(schema_fail)}")
        for s in schema_fail[:60]:
            print("   ", s)
        print(f"Footer profile links missing: {len(footer_missing)} {sorted(footer_missing)}")
        print(f"Footer profile links rendered by components/footer.js: {len(footer_via_js)}")
        print(f"Third-party Organization nodes allowed: {report['third_party_org_nodes']}")
    return 1 if schema_fail else 0


if __name__ == "__main__":
    raise SystemExit(main())
