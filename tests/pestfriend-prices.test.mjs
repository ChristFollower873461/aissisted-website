import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const NOTE = "The price shown in the App Store or Google Play at purchase applies.";

// App Store listing read on 2026-12-12: PestFriend Pro $4.99 a month, $39.99 a year.
test("every page that states a PestFriend Pro price states the same one", () => {
  const terms = read("terms/pestfriend.html");
  assert.match(terms, /Monthly Plan:<\/strong> \$4\.99 per month/);
  assert.match(terms, /Annual Plan:<\/strong> \$39\.99 per year \(save 33%\)/);
  assert.ok(terms.includes(NOTE));

  const support = read("support/pestfriend.html");
  assert.match(support, /Monthly:<\/strong> \$4\.99\/month/);
  assert.match(support, /Yearly:<\/strong> \$39\.99\/year \(save 33%\)/);
  assert.ok(support.includes(NOTE));

  const card = read("support/subscriptions.html").match(/PestFriend<\/div>[\s\S]*?<\/div>\s*<\/div>/)[0];
  assert.match(card, /\$4\.99\/mo/);
  assert.match(card, /or \$39\.99\/year/);
  assert.ok(card.includes(NOTE));

  for (const page of ["terms/pestfriend.html", "privacy/pestfriend.html", "support/pestfriend.html"]) {
    assert.doesNotMatch(read(page), /\$5\.99|\$29\.99|\$49\.99|50% savings|save 30%/, page);
  }
  assert.doesNotMatch(card, /\$5\.99|\$49\.99/);
});
