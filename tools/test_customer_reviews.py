"""Static review contract. Run: python3 tools/test_customer_reviews.py.
Optional GBP source verification: set CUSTOMER_REVIEWS_SOURCE to reviews.json.
"""
from pathlib import Path
import html
import json
import os
import re
import unittest

ROOT = Path(__file__).resolve().parents[1]
PAGES = ("index.html", "about/index.html")
EXPECTED = (
    ("Jason B.", "2026-11", "November 2026", "… He’s punctual, very responsive, and extremely helpful. …"),
    ("Maria W.", "2026-11", "November 2026", "… From marketing to ops we have a system in place to make my life easier and handle more business with confidence."),
    ("Andrew F.", "2026-05", "May 2026", "AIssisted Consulting has completely changed the way I operate. …"),
    ("David L.", "2026-04", "April 2026", "Great service! PJ designed a tool that has greatly improved the office and bookkeeping side of my business, saving me a ton of time weekly and monthly. …"),
)


def block(page):
    return re.search(r'<section class="section customer-reviews".*?</section>', page, re.S).group()


class CustomerReviewsTests(unittest.TestCase):
    def test_identical_static_sections(self):
        pages = [(ROOT / path).read_text() for path in PAGES]
        self.assertEqual(block(pages[0]), block(pages[1]))
        for page in pages:
            section = block(page)
            self.assertIn('aria-labelledby="customer-reviews-title"', section)
            self.assertIn('id="customer-reviews-title">What customers say</h2>', section)
            self.assertNotIn('reveal', section)
            self.assertNotIn('<script', section)
            self.assertIn('/assets/site/reviews.css?v=20261202', page)
            self.assertEqual(section.count('<blockquote>'), 4)
            for name, date, label, quote in EXPECTED:
                self.assertIn(f'<blockquote><p>{html.escape(quote)}</p></blockquote>', section)
                self.assertIn(f'{name} <span>· <time datetime="{date}">{label}</time>', section)

    def test_rating_links_and_no_self_serving_schema(self):
        for path in PAGES:
            page = (ROOT / path).read_text()
            section = block(page)
            self.assertIn('href="https://maps.google.com/maps?cid=12243458091944376108" rel="noopener">5.0 on Google from 9 reviews</a>', section)
            self.assertIn('href="https://search.google.com/local/writereview?placeid=ChIJRVXI56PgwmkRLPe5GESA6ak" rel="noopener">Leave a review</a>', section)
            self.assertIn("As of December 2, 2026.", section)
            for script in re.findall(r'<script type="application/ld\+json"[^>]*>(.*?)</script>', page, re.S):
                data = json.loads(script)
                self.assertNotRegex(json.dumps(data), r'"(?:Review|AggregateRating|aggregateRating|reviewRating|review)"')

    @unittest.skipUnless(os.environ.get("CUSTOMER_REVIEWS_SOURCE"), "set CUSTOMER_REVIEWS_SOURCE for private GBP audit")
    def test_quotes_match_google_source(self):
        source = json.loads(Path(os.environ["CUSTOMER_REVIEWS_SOURCE"]).read_text())
        self.assertEqual(source["averageRating"], 5)
        self.assertEqual(source["totalReviewCount"], 9)
        for name, date, _, excerpt in EXPECTED:
            matches = [r for r in source["reviews"]
                       if r["reviewer"]["displayName"].split()[0] == name.split()[0]
                       and r["reviewer"]["displayName"].split()[-1].startswith(name.split()[-1][0])]
            self.assertEqual(len(matches), 1)
            review = matches[0]
            quote = excerpt.removeprefix("… ").removesuffix(" …")
            self.assertIn(quote, review["comment"])
            self.assertTrue(review["createTime"].startswith(date))
            self.assertEqual(review["starRating"], "FIVE")


if __name__ == "__main__":
    unittest.main(verbosity=2)
