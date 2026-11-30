#!/usr/bin/env python3
"""Shared site inventory helpers for the SEO tools (sitemap + link/schema checks).

Maps each tracked HTML file to the URL Cloudflare Pages serves it at, reads
_redirects, and extracts canonical, robots, JSON-LD and internal links.
Standard library only.
"""
from __future__ import annotations

import json
import re
import subprocess
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin, urlparse

ORIGIN = "https://aissistedconsulting.com"
ROOT = Path(__file__).resolve().parent.parent

# Never listed in the sitemap and never counted as indexable content pages.
EXCLUDED_PREFIXES = ("play/", "backups/", "node_modules/", "tests/", "docs/", ".review/")
NON_INDEXABLE_PATH_PARTS = ("delete-account", "thank-you", "success", "cancel", "thanks", "pay-success", "activation")


def tracked_html() -> list[str]:
    out = subprocess.run(["git", "ls-files", "*.html"], cwd=ROOT, check=True, capture_output=True, text=True).stdout
    files = [f for f in out.splitlines() if f and not f.startswith(EXCLUDED_PREFIXES)]
    return sorted(files)


def file_to_path(rel: str) -> str:
    """URL path Cloudflare Pages serves for a file (pretty URLs)."""
    if rel == "index.html":
        return "/"
    if rel.endswith("/index.html"):
        return "/" + rel[: -len("index.html")]
    if rel.endswith(".html"):
        return "/" + rel[: -len(".html")]
    return "/" + rel


def load_redirects() -> dict[str, str]:
    redirects: dict[str, str] = {}
    path = ROOT / "_redirects"
    if not path.exists():
        return redirects
    for line in path.read_text().splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        parts = line.split()
        if len(parts) >= 2 and parts[0].startswith("/"):
            redirects[parts[0]] = parts[1]
    return redirects


def redirected(path: str, redirects: dict[str, str]) -> str | None:
    """Return the target if a request for `path` is redirected (exact or splat)."""
    def differs(dst: str) -> bool:
        dpath = urlparse(urljoin(ORIGIN + "/", dst)).path
        return dpath != path

    if path in redirects and differs(redirects[path]):
        return redirects[path]
    for src, dst in redirects.items():
        if src.endswith("*") and path.startswith(src[:-1]) and differs(dst):
            return dst
    return None


class PageParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.links: list[str] = []
        self.canonical: str | None = None
        self.robots: str = ""
        self.title = ""
        self.description = ""
        self.jsonld_raw: list[str] = []
        self._in_jsonld = False
        self._in_title = False
        self._buf: list[str] = []
        self.footer_hrefs: list[str] = []
        self._footer_depth = 0
        self.ids: set[str] = set()

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if a.get("id"):
            self.ids.add(a["id"])
        if tag == "footer":
            self._footer_depth += 1
        if tag == "a" and a.get("href"):
            self.links.append(a["href"])
            if self._footer_depth:
                self.footer_hrefs.append(a["href"])
        elif tag == "link" and (a.get("rel") or "").lower() == "canonical":
            self.canonical = a.get("href")
        elif tag == "meta" and (a.get("name") or "").lower() == "robots":
            self.robots = (a.get("content") or "").lower()
        elif tag == "meta" and (a.get("name") or "").lower() == "description":
            self.description = a.get("content") or ""
        elif tag == "script" and (a.get("type") or "").lower() == "application/ld+json":
            self._in_jsonld = True
            self._buf = []
        elif tag == "title":
            self._in_title = True
            self._buf = []

    def handle_endtag(self, tag):
        if tag == "footer" and self._footer_depth:
            self._footer_depth -= 1
        if tag == "script" and self._in_jsonld:
            self.jsonld_raw.append("".join(self._buf))
            self._in_jsonld = False
        if tag == "title" and self._in_title:
            self.title = "".join(self._buf).strip()
            self._in_title = False

    def handle_data(self, data):
        if self._in_jsonld or self._in_title:
            self._buf.append(data)


def parse_file(rel: str) -> PageParser:
    p = PageParser()
    p.feed((ROOT / rel).read_text(encoding="utf-8", errors="replace"))
    return p


def internal_targets(page_path: str, hrefs: list[str]) -> list[str]:
    """Resolve hrefs to normalized internal URL paths (no query/fragment)."""
    out = []
    base = ORIGIN + page_path
    for h in hrefs:
        h = h.strip()
        if not h or h.startswith(("mailto:", "tel:", "javascript:", "#", "data:", "sms:")):
            continue
        u = urlparse(urljoin(base, h))
        if u.scheme not in ("http", "https"):
            continue
        if u.netloc not in ("aissistedconsulting.com", "www.aissistedconsulting.com"):
            continue
        out.append(u.path or "/")
    return out


def normalize(path: str, redirects: dict[str, str], known: set[str]) -> str:
    """Follow _redirects (up to 3 hops) and the Pages .html/slash rules."""
    for _ in range(3):
        tgt = redirected(path, redirects)
        if not tgt:
            break
        path = urlparse(urljoin(ORIGIN + "/", tgt)).path
    if path in known:
        return path
    if path.endswith(".html"):
        stripped = path[: -len(".html")]
        if stripped.endswith("/index"):
            stripped = stripped[: -len("index")]
        if stripped in known:
            return stripped
    if not path.endswith("/") and path + "/" in known:
        return path + "/"
    return path


def jsonld_nodes(raw_blocks: list[str]):
    """Yield (block_index, node) for each JSON-LD node incl. @graph items and nested."""
    for i, raw in enumerate(raw_blocks):
        data = json.loads(raw)
        stack = [data]
        while stack:
            cur = stack.pop()
            if isinstance(cur, list):
                stack.extend(cur)
            elif isinstance(cur, dict):
                yield i, cur
                stack.extend(v for v in cur.values() if isinstance(v, (dict, list)))


def git_lastmod(rel: str) -> str | None:
    out = subprocess.run(["git", "log", "-1", "--format=%cs", "--", rel], cwd=ROOT, capture_output=True, text=True).stdout.strip()
    return out or None


def middleware_sets() -> tuple[set[str], tuple[str, ...]]:
    """GONE_PATHS and BLOCKED_PREFIXES from functions/_middleware.js (served as 410/404)."""
    src = (ROOT / "functions" / "_middleware.js").read_text()

    def grab(name: str) -> list[str]:
        m = re.search(name + r"\s*=\s*(?:new Set\()?\[(.*?)\]", src, re.S)
        return re.findall(r'"([^"]+)"', m.group(1)) if m else []

    return set(grab("GONE_PATHS")), tuple(grab("BLOCKED_PREFIXES"))


_GONE, _BLOCKED = middleware_sets()


def indexable(rel: str, parsed: PageParser, redirects: dict[str, str]) -> tuple[bool, str]:
    path = file_to_path(rel)
    if rel == "404.html":
        return False, "404 page"
    if path in _GONE:
        return False, "410 gone (middleware)"
    if path.startswith(_BLOCKED):
        return False, "404 blocked (middleware)"
    if "noindex" in parsed.robots:
        return False, "noindex"
    if redirected(path, redirects) or redirected("/" + rel, redirects):
        return False, "redirected"
    if any(part in path for part in NON_INDEXABLE_PATH_PARTS):
        return False, "confirmation/account page"
    if parsed.canonical:
        cpath = urlparse(parsed.canonical).path
        if cpath != path:
            return False, f"canonical -> {cpath}"
    return True, "ok"
