#!/usr/bin/env python3
"""Prerender the components/footer.js footer into the legacy pages that still inject it.

Crawlers read static HTML, so a JS-injected footer hides the Google Business
Profile, Facebook and LinkedIn links. For each listed page this:
  1. renders the exact footerHTML template from components/footer.js, resolving
     `base` the same way footer.js does (../ when the page links ../styles.css);
  2. replaces the empty <div id="footer-container"></div> with that markup;
  3. removes the <script src=".../components/footer.js"> tag so it never renders twice.

Idempotent: a page with no container and no footer.js script is left alone.

Usage: python3 scripts/prerender_legacy_footers.py [--check]
  --check  exit 1 if any listed page still needs prerendering; write nothing.
"""
from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FOOTER_JS = ROOT / "components" / "footer.js"

PAGES = [
    "privacy/numlock.html",
    "privacy/pestfriend.html",
    "privacy/wanderlux.html",
    "support/wellspring.html",
    "terms/numlock.html",
    "terms/pestfriend.html",
    "terms/wanderlux.html",
    "tools.html",
]

CONTAINER = '<div id="footer-container"></div>'
SCRIPT_RE = re.compile(r'[ \t]*<script\s+src="[^"]*components/footer\.js[^"]*"[^>]*>\s*</script>[ \t]*\r?\n?')


def load_template(js: str) -> tuple[dict[str, str], str]:
    """Return (routes as base-relative suffixes, raw footer template) parsed from footer.js."""
    routes_block = re.search(r"const routes=\{(.*?)\};", js, re.S)
    tpl = re.search(r"const footerHTML=`(.*?)`;", js, re.S)
    if not routes_block or not tpl:
        sys.exit("footer.js layout changed: could not find routes or footerHTML")
    routes: dict[str, str] = {}
    for line in routes_block.group(1).splitlines():
        line = line.strip().rstrip(",")
        if not line:
            continue
        m = re.fullmatch(r"(\w+):(?:base|`\$\{base\}([^`]*)`)", line)
        if not m:
            sys.exit(f"footer.js route not understood: {line!r}")
        routes[m.group(1)] = m.group(2) or ""
    return routes, tpl.group(1)


def render(template: str, routes: dict[str, str], base: str) -> str:
    def sub(m: re.Match) -> str:
        expr = m.group(1)
        if expr == "base":
            return base
        if expr.startswith("routes.") and expr[7:] in routes:
            return base + routes[expr[7:]]
        sys.exit(f"footer.js template expression not understood: ${{{expr}}}")

    out = re.sub(r"\$\{([^}]+)\}", sub, template)
    if "${" in out or "`" in out:
        sys.exit("unresolved template expression left in footer markup")
    return out


def page_base(html: str) -> str:
    # Same rule as footer.js: isSubdir = a <link href*="../styles.css"> exists.
    return "../" if re.search(r'<link[^>]+href="[^"]*\.\./styles\.css', html) else "./"


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true")
    args = ap.parse_args()

    routes, template = load_template(FOOTER_JS.read_text(encoding="utf-8"))
    pending = []
    for rel in PAGES:
        path = ROOT / rel
        html = path.read_text(encoding="utf-8")
        n_container = html.count(CONTAINER)
        n_script = len(SCRIPT_RE.findall(html))
        if n_container == 0 and n_script == 0:
            print(f"ok      {rel}")
            continue
        if n_container != 1 or n_script != 1:
            sys.exit(f"{rel}: expected 1 container and 1 footer.js script, found {n_container}/{n_script}")
        pending.append(rel)
        if args.check:
            print(f"pending {rel}")
            continue
        footer = render(template, routes, page_base(html))
        html = SCRIPT_RE.sub("", html, count=1).replace(CONTAINER, footer, 1)
        path.write_text(html, encoding="utf-8")
        print(f"wrote   {rel}  (base {page_base(html)})")
    return 1 if (args.check and pending) else 0


if __name__ == "__main__":
    raise SystemExit(main())
