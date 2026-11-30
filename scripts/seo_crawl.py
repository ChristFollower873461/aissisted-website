#!/usr/bin/env python3
"""Local crawl check: serve the repo like Cloudflare Pages and crawl every internal link.

Usage: python3 scripts/seo_crawl.py [--port 4180]
The local server emulates what matters for links: pretty URLs (/x -> x.html, /x/ -> x/index.html),
_redirects (exact + splat), and the 404/410 paths in functions/_middleware.js.
It does not run Functions (/api/*), so /api/ links are reported separately, not as broken.
Checks:
  * every internal <a href> on every indexable page resolves to 200 (after redirects)
  * every sitemap.xml URL returns 200 directly (no redirect)
  * every indexable page has the Google Business Profile + Facebook links in its footer
Exit 1 on any failure.
"""
from __future__ import annotations

import re
import sys
import threading
import urllib.error
import os
import urllib.request
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urljoin, urlparse

sys.path.insert(0, str(Path(__file__).resolve().parent))
import site_inventory as si  # noqa: E402

ROOT = si.ROOT
REDIRECTS = si.load_redirects()
GONE, BLOCKED = si.middleware_sets()


def safe_path(rel: str) -> Path | None:
    """Map a URL path to a file under ROOT, refusing anything that escapes ROOT (local test server only)."""
    base = os.path.normpath(str(ROOT))
    full = os.path.normpath(os.path.join(base, rel.lstrip("/")))
    if full != base and not full.startswith(base + os.sep):
        return None
    return Path(full)


def resolve_file(path: str) -> Path | None:
    p = safe_path(path)
    if p is None:
        return None
    if path.endswith("/"):
        f = safe_path(path + "index.html")
        return f if f is not None and f.is_file() else None
    if p.is_file():
        return p
    h = safe_path(path + ".html")
    if h is not None and h.is_file():
        return h
    return None


def clean_header(value: str) -> str:
    return value.replace("\r", "").replace("\n", "")


class PagesHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):  # quiet
        pass

    def _send(self, code: int, location: str | None = None, body: bytes = b"") -> None:
        self.send_response(code)
        if location:
            self.send_header("Location", clean_header(location))
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def handle_any(self) -> None:
        path = urlparse(self.path).path
        if path.startswith(BLOCKED):
            return self._send(404)
        if path in GONE:
            return self._send(410)
        tgt = si.redirected(path, REDIRECTS)
        if tgt:
            # _redirects "200" rewrites are rare here; treat every rule as a redirect.
            return self._send(301, tgt)
        f = resolve_file(path)
        if f is None:
            # Pages: /x/ with only x.html serves it; /x with only x/index.html redirects to /x/.
            idx = safe_path(path.rstrip("/") + "/index.html")
            if not path.endswith("/") and idx is not None and idx.is_file():
                return self._send(308, path + "/")
            htm = safe_path(path.strip("/") + ".html")
            if path.endswith("/") and htm is not None and htm.is_file():
                return self._send(308, path.rstrip("/"))
            return self._send(404)
        if f.suffix == ".html" and path.endswith(".html"):
            pretty = path[: -len(".html")]
            if pretty.endswith("/index"):
                pretty = pretty[: -len("index")]
            return self._send(308, pretty)
        body = f.read_bytes()
        self.send_response(200)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    do_GET = handle_any
    do_HEAD = handle_any


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


OPENER = urllib.request.build_opener(NoRedirect)


def status(base: str, path: str, follow: bool = True) -> tuple[int, str]:
    url = base + path
    for _ in range(6):
        try:
            with OPENER.open(urllib.request.Request(url, method="GET")) as r:
                return r.status, urlparse(url).path
        except urllib.error.HTTPError as e:
            if e.code in (301, 302, 307, 308) and follow:
                url = urljoin(url, e.headers["Location"])
                if urlparse(url).netloc not in ("", urlparse(base).netloc, "aissistedconsulting.com"):
                    return 200, url  # left the site
                if urlparse(url).netloc == "aissistedconsulting.com":
                    url = base + urlparse(url).path
                continue
            return e.code, urlparse(url).path
    return 999, url


def main() -> int:
    port = int(sys.argv[sys.argv.index("--port") + 1]) if "--port" in sys.argv else 4180
    server = ThreadingHTTPServer(("127.0.0.1", port), PagesHandler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{port}"
    failures = []
    try:
        files = si.tracked_html()
        idx = [f for f in files if si.indexable(f, si.parse_file(f), REDIRECTS)[0]]
        checked: dict[str, tuple[int, str]] = {}
        api_links = set()
        link_count = 0
        for f in idx:
            page = si.file_to_path(f)
            parsed = si.parse_file(f)
            for target in si.internal_targets(page, parsed.links):
                link_count += 1
                if target.startswith("/api/"):
                    api_links.add(target)
                    continue
                if target not in checked:
                    checked[target] = status(base, target)
                code, final = checked[target]
                if code != 200:
                    failures.append(f"broken link on {page}: {target} -> {code} ({final})")
            fh = " ".join(parsed.footer_hrefs)
            js = 'id="footer-container"' in (ROOT / f).read_text()
            footer_js = (ROOT / "components/footer.js").read_text()
            src = footer_js if js else fh
            for need in ("google.com/maps?cid=", "facebook.com/profile.php?id=61588316703613"):
                if need not in src:
                    failures.append(f"footer link missing on {page}: {need}")
        sitemap = re.findall(r"<loc>([^<]+)</loc>", (ROOT / "sitemap.xml").read_text())
        for loc in sitemap:
            code, _ = status(base, urlparse(loc).path, follow=False)
            if code != 200:
                failures.append(f"sitemap URL not 200: {loc} -> {code}")
        print(f"indexable pages crawled: {len(idx)}")
        print(f"internal links checked: {link_count} ({len(checked)} unique targets)")
        print(f"sitemap URLs checked: {len(sitemap)}")
        if api_links:
            print(f"/api/ links not checked locally (Functions): {sorted(api_links)}")
        print(f"failures: {len(failures)}")
        for x in failures:
            print("  ", x)
    finally:
        server.shutdown()
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
