# Customer review section — December 2, 2026

## Scope

Static “What customers say” sections on the home page and canonical `/about/`.
The old `about.html` redirects to `/about/` in `_redirects`; it is intentionally unchanged.
Both pages share the same HTML block and a small scoped stylesheet.

The supplied December 2 Google Business Profile API snapshot reports an average
rating of 5 and 9 reviews. The visible summary is dated so it is not presented
as a live feed. Four excerpts preserve the reviewers’ words, using ellipses
where material was omitted, first name + last initial, and original month/year.
No reviewer photos, full surnames, raw API payload, or private reply metadata
are published.

The summary links to Google Maps; “Leave a review” links directly to Google.
Both links use `rel="noopener"`. No Review or AggregateRating JSON-LD is added.

## Validation

- Existing Site CI commands: source syntax, booking functions, public truth,
  booking migrations and Pages preview isolation all passed.
- `npm test`: 631 passed, zero failed.
- Lead watcher tests: 7 passed; website watcher: 4 passed, 1 optional browser
  fixture test skipped (not requested).
- `python3 tools/test_customer_reviews.py`: static contract checks.
  Set `CUSTOMER_REVIEWS_SOURCE=/absolute/path/to/reviews.json` to also check
  every excerpt, date and rating against the private GBP audit. All 3 passed
  with the supplied source.
- Neo Chromium: both pages at 1440, 390 and 320 px widths, JavaScript disabled,
  four visible cards, correct links and cards inside viewport. Six section
  screenshots captured. Fixed site header hidden only during section capture
  to avoid screenshot overlay artifacts; site HTML/CSS is not altered for this.
- `git diff --check`: passed.
- No general production-verify script exists in this checkout. The sandbox
  Stripe verification script needs a paid sandbox session and was not invoked;
  no payment, production form, or other external transaction was performed.

## Maintenance

Update the rating, count and snapshot date together after checking Google.
Keep the two blocks identical; rerun the Python contract check and compare
quotes to the source snapshot. Do not add self-serving review schema.
This change improves visible source information; it does not guarantee when
Google indexes it or what an AI summary will say.
