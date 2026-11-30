#!/usr/bin/env python3
"""Regenerate sitemap.xml from the repo: every live, indexable page, lastmod from git history.

Usage: python3 scripts/generate_sitemap.py [--check]
  --check  exit 1 if sitemap.xml is out of date (writes nothing)

A page is listed when Cloudflare Pages serves it with 200 and it is indexable:
not noindex, not redirected by _redirects, not 410/404 in functions/_middleware.js,
canonical points at itself, not a confirmation/account page, not under /play/.
lastmod = date of the last commit touching the file (today if it has uncommitted edits).
"""
from __future__ import annotations

import datetime as dt
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import site_inventory as si  # noqa: E402


def lastmod(rel: str) -> str:
    dirty = subprocess.run(["git", "status", "--porcelain", "--", rel], cwd=si.ROOT,
                           capture_output=True, text=True).stdout.strip()
    if dirty:
        return dt.date.today().isoformat()
    return si.git_lastmod(rel) or dt.date.today().isoformat()


def build() -> str:
    redirects = si.load_redirects()
    rows = []
    for rel in si.tracked_html():
        ok, _why = si.indexable(rel, si.parse_file(rel), redirects)
        if ok:
            rows.append((si.file_to_path(rel), lastmod(rel)))
    rows.sort(key=lambda r: (r[0] != "/", r[0]))
    lines = ['<?xml version="1.0" encoding="UTF-8"?>',
             '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
    for path, mod in rows:
        lines += ["  <url>", f"    <loc>{si.ORIGIN}{path}</loc>", f"    <lastmod>{mod}</lastmod>", "  </url>"]
    lines.append("</urlset>")
    return "\n".join(lines) + "\n"


def main() -> int:
    xml = build()
    target = si.ROOT / "sitemap.xml"
    if "--check" in sys.argv:
        current = target.read_text() if target.exists() else ""
        if current != xml:
            print("sitemap.xml is out of date; run python3 scripts/generate_sitemap.py")
            return 1
        print("sitemap.xml is current")
        return 0
    target.write_text(xml)
    print(f"wrote sitemap.xml with {xml.count('<loc>')} URLs")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
