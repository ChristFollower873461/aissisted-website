# MESH-1228-A1 Build Report — Regenerate `sitemap.xml` `<lastmod>` from Git History

- **Date:** 2026-12-28
- **Repo:** `/Users/standley/projects/aissisted-website-mesh-20261228-a1`
- **Branch:** `ark/mesh-1228-a1-sitemap-lastmod`
- **Base commit:** `e6b8fca` (`Touch-up: close /.github/, add favicon, harden form handling, patch CI (#110)`)
- **Result:** PASS — `sitemap.xml` regenerated with `scripts/generate_sitemap.py` only; `--check` exits 0; `<loc>` set identical (58 URLs); Node SEO test passes (8/8); XML validation passes; local mesh check (`--checks ab`) passes (58 URLs).

---

## 1. Preflight

### Command
```bash
pwd && ls && git status -sb && git log --oneline -1
```

### Output
```text
/Users/standley/projects/aissisted-website-mesh-20261228-a1
040e96c403f222cd2b4f744bf23121f7.txt	main.js
404.html				mesh1228-a1-build.log
DEPLOY-READY.md				migrations
README.md				openclaw-florida.html
STATUS.md				openclaw.html
_headers				package-lock.json
_redirects				package.json
about					pay-success.html
about.html				pay.html
agent.json				pj-photo.jpg
api					play
assets					powered-buildings
axon-pixel.js				privacy
backups					privacy-and-control
book					private-ai-setup-ocala
brightway				realtors.html
caic-badge.png				reserve.html
cais-badge.png				robots.txt
case-studies.html			scripts
compare.html				sell-them-a-hammer
components				services
contact					services.html
contact.html				sitemap.xml
db					small-business-ai-help
docs					styles.css
family-ai-help				support
favicon.ico				terms
for-parents				tests
functions				thank-you.html
grail					tools
guides					tools.html
img					unrealtor
index.html				unrealtor.html
index.html.bak-certs			workflow-automation
industries				workflow-check
knowledge				wrangler.booking.example.toml
llms.txt				wrangler.preview.toml
mac-mini-ai-agent-setup			wrangler.toml
## ark/mesh-1228-a1-sitemap-lastmod...origin/main
?? mesh1228-a1-build.log
e6b8fca (HEAD -> ark/mesh-1228-a1-sitemap-lastmod, origin/main, origin/HEAD) Touch-up: close /.github/, add favicon, harden form handling, patch CI (#110)
```

### Untracked runner log check
```bash
ls -la mesh1228-a1-build.log && git status --ignored -s
```
```text
-rw-------@ 1 standley  staff  0 Dec 28 07:33 mesh1228-a1-build.log
?? mesh1228-a1-build.log
```
Zero tracked files were modified or staged. `mesh1228-a1-build.log` is the build runner's own redirected stdout/stderr file created by `/Users/standley/.openclaw/workspace/tools/agy_job.py` (`<workdir>/<name>.log`, mode `0600`) at job launch (`07:33`). It was left untouched and excluded from the commit.

---

## 2. Regenerate & Diff Verification

### Commands
```bash
python3 scripts/generate_sitemap.py
python3 scripts/generate_sitemap.py --check
git diff --stat
```

### Output
```text
wrote sitemap.xml with 58 URLs
sitemap.xml is current
 sitemap.xml | 121 ++++++++++++++++++++++++++++++------------------------------
 1 file changed, 61 insertions(+), 60 deletions(-)
```
- `python3 scripts/generate_sitemap.py` exit code: `0`
- `python3 scripts/generate_sitemap.py --check` exit code: `0`
- Diff touches **only** `sitemap.xml` (61 insertions, 60 deletions: 57 `<lastmod>` lines updated from `2026-11-30` to `2026-12-21`, plus the 3-line `<url>` block for `/unrealtor/` moved to alphabetical order and gaining `<lastmod>2026-12-21</lastmod>`).

---

## 3. `<loc>`-Set Proof & Order Check

### Sorted `<loc>` set proof
```bash
diff <(git show HEAD:sitemap.xml | grep -o '<loc>[^<]*' | sort) <(grep -o '<loc>[^<]*' sitemap.xml | sort)
```
- **Output:** *(empty — nothing printed)*
- **Exit code:** `0`
- **Conclusion:** Exact same set of 58 `<loc>` URLs.

### Unsorted `<loc>` order check
```bash
diff <(git show HEAD:sitemap.xml | grep -o '<loc>[^<]*') <(grep -o '<loc>[^<]*' sitemap.xml)
```
```text
40d39
< <loc>https://aissistedconsulting.com/unrealtor/
56a56
> <loc>https://aissistedconsulting.com/unrealtor/
```
- **Documented order change:** `https://aissistedconsulting.com/unrealtor/` was previously out of alphabetical order at entry 40 (between `/privacy/pestfriend` and `/privacy/unrealtor/`) and had no `<lastmod>` element. `scripts/generate_sitemap.py` sorts paths with `rows.sort(key=lambda r: (r[0] != "/", r[0]))`, moving `/unrealtor/` to entry 56 (between `/tools` and `/workflow-automation/`) and adding `<lastmod>2026-12-21</lastmod>`. All other 57 URLs remain in identical relative order.

---

## 4. `<lastmod>` Validation & Top-10 Most Recent `<lastmod>` Values

### Command
```bash
python3 -c '
import xml.etree.ElementTree as ET
from collections import Counter
ns = {"s": "http://www.sitemaps.org/schemas/sitemap/0.9"}
tree = ET.parse("sitemap.xml")
root = tree.getroot()
rows = []
for u in root.findall("s:url", ns):
    loc = u.findtext("s:loc", namespaces=ns)
    lm = u.findtext("s:lastmod", namespaces=ns)
    rows.append((lm or "", loc))
print("Total URLs:", len(rows), "with lastmod:", sum(1 for lm, _ in rows if lm))
print("Any > 2026-12-28:", [r for r in rows if r[0] > "2026-12-28"])
print("Any == 2026-12-28:", [r for r in rows if r[0] == "2026-12-28"])
print("Min lastmod:", min(r[0] for r in rows), "Max lastmod:", max(r[0] for r in rows))
print("\nDistinct lastmod counts:")
for lm, c in sorted(Counter(r[0] for r in rows).items(), reverse=True):
    print(f"  {lm}: {c}")
print("\nTop 10 most recent lastmods:")
for i, (lm, loc) in enumerate(sorted(rows, key=lambda r: (r[0], r[1]), reverse=True)[:10], 1):
    print(f"{i:2d}. {lm}  {loc}")
'
```

### Output
```text
Total URLs: 58 with lastmod: 58
Any > 2026-12-28: []
Any == 2026-12-28: []
Min lastmod: 2026-12-21 Max lastmod: 2026-12-21

Distinct lastmod counts:
  2026-12-21: 58

Top 10 most recent lastmods:
 1. 2026-12-21  https://aissistedconsulting.com/workflow-check/
 2. 2026-12-21  https://aissistedconsulting.com/workflow-automation/
 3. 2026-12-21  https://aissistedconsulting.com/unrealtor/
 4. 2026-12-21  https://aissistedconsulting.com/tools
 5. 2026-12-21  https://aissistedconsulting.com/terms/wanderlux
 6. 2026-12-21  https://aissistedconsulting.com/terms/pestfriend
 7. 2026-12-21  https://aissistedconsulting.com/terms/numlock
 8. 2026-12-21  https://aissistedconsulting.com/terms/
 9. 2026-12-21  https://aissistedconsulting.com/support/wanderlux
10. 2026-12-21  https://aissistedconsulting.com/support/subscriptions
```
*(All 58 URLs tie at `2026-12-21`; the 10 above are sorted descending by `(lastmod, loc)`.)*

### Per-file last touching commit verification
```bash
python3 -c '
import subprocess, sys
from collections import Counter
sys.path.insert(0, "scripts")
import site_inventory as si
redirects = si.load_redirects()
commits = Counter()
for rel in si.tracked_html():
    ok, _ = si.indexable(rel, si.parse_file(rel), redirects)
    if ok:
        h = subprocess.run(["git", "log", "-1", "--format=%h %cs %s", "--", rel], capture_output=True, text=True).stdout.strip()
        commits[h] += 1
for k, v in commits.most_common():
    print(f"{v:2d}  {k}")
'
```
```text
58  d2393b3 2026-12-21 mesh-1221: drop dead CEP link; resolve 5 orphans; legal-adequacy note
```
No `<lastmod>` is later than `2026-12-28`, and none equals `2026-12-28`.

---

## 5. Checks

### 5a. Node SEO Agent-Readiness Test
```bash
node --test tests/seo-agent-readiness.test.mjs
```
```text
✔ every sitemap page resolves locally with core SEO metadata (6.982959ms)
✔ search and AI training crawlers reach public pages while private routes stay closed (PJ 2026-11-30) (1.064667ms)
✔ agent-facing references resolve to public files (0.3375ms)
✔ ownership guide is connected across human and agent discovery paths (0.206417ms)
✔ local and private AI signals connect service, privacy, and discovery paths (0.152208ms)
✔ workflow automation is a connected commercial service path (0.278291ms)
✔ workflow automation is a connected commercial service path (0.242458ms)
✔ Grail exposes truthful software and offer schema (0.318458ms)
ℹ tests 8
ℹ suites 0
ℹ pass 8
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 44.340459
NODE_TEST_EXIT=0
```

### 5b. XML Validation (`xmllint` + Python `xml.etree.ElementTree`)
```bash
xmllint --noout sitemap.xml
python3 -c 'import xml.etree.ElementTree as ET; t = ET.parse("sitemap.xml"); print("ET_PARSE_OK root=", t.getroot().tag, "urls=", len(list(t.getroot())))'
```
```text
XMLLINT_EXIT=0
ET_PARSE_OK root= {http://www.sitemaps.org/schemas/sitemap/0.9}urlset urls= 58
PY_XML_EXIT=0
```

### 5c. Local Mesh Check (`serve_local.py` + `mesh_check.py`)
```bash
/opt/homebrew/bin/python3.11 /Users/standley/.openclaw/workspace/projects/seo-mesh/serve_local.py /Users/standley/projects/aissisted-website-mesh-20261228-a1 8793 &
SERVER_PID=$!
# wait for 127.0.0.1:8793 to accept connections
/opt/homebrew/bin/python3.11 /Users/standley/.openclaw/workspace/tools/mesh_check.py --base http://127.0.0.1:8793 --checks ab --state-dir /tmp/mesh1228-a1-state
MESH_EXIT=$?
kill $SERVER_PID 2>/dev/null || true
wait $SERVER_PID 2>/dev/null || true
```
```text
serving /Users/standley/projects/aissisted-website-mesh-20261228-a1 on http://127.0.0.1:8793
Footprint Mesh check 2026-12-28 against http://127.0.0.1:8793: ALL PASS
a) robots.txt: PASS - open to search + AI bots, /api/ and confirmations closed, Sitemap listed
b) sitemap: PASS - 58 URLs, no previous run to compare
c) pages (entity, JSON-LD, footer, words): SKIPPED
d) home title: SKIPPED
e) spokes: SKIPPED
f) Cloudflare bot settings: SKIPPED
Needs a fix: nothing
Warnings: none
Browser checks due: 0 (none); state: /tmp/mesh1228-a1-state/2026-12-28-local.json
MESH_EXIT=0
```
Server teardown verification:
```bash
lsof -iTCP:8793 -sTCP:LISTEN || echo "PORT_8793_FREE"
```
```text
PORT_8793_FREE
```

---

## 6. Anything Odd / Reviewer Notes

1. **All 58 `<lastmod>` values are `2026-12-21` (not varied per page):**
   - Verified via `git log -1 --format=%cs -- <file>`: every single one of the 58 indexable HTML files was genuinely last modified on `2026-12-21` in commit `d2393b3` (`mesh-1221: drop dead CEP link; resolve 5 orphans; legal-adequacy note`), which deleted the dead `https://members.ocalacep.com/directory/Details/aissisted-consulting-llc-4687011` entry from the JSON-LD `sameAs` block across all 58 pages.
   - Commit `d2393b3` also edited `sitemap.xml` directly without running `scripts/generate_sitemap.py`, leaving 57 entries at `2026-11-30` and 1 entry (`/unrealtor/`) without a `<lastmod>`.
   - Therefore `2026-12-21` is the true git last-change date for all 58 files (not a synthetic blanket date), though a reviewer should note that it is uniform across all 58 URLs because of that site-wide JSON-LD cleanup commit.
2. **Position change + missing `<lastmod>` fix for `/unrealtor/`:**
   - In `e6b8fca`, `https://aissistedconsulting.com/unrealtor/` was out of alphabetical order (position 40, between `/privacy/pestfriend` and `/privacy/unrealtor/`) and lacked `<lastmod>`. Regenerating placed it at position 56 (between `/tools` and `/workflow-automation/`) with `<lastmod>2026-12-21</lastmod>`.
3. **Untracked `mesh1228-a1-build.log` in working tree:**
   - Present from job launch (`Dec 28 07:33`, 0 bytes, mode `0600`) because `tools/agy_job.py` writes `<workdir>/<name>.log` in the worktree. Tracked working tree was clean prior to regenerating `sitemap.xml`. The log file was NOT staged or committed.
