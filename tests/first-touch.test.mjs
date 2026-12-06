import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { buildCrmAttribution, normalizeFirstTouch, normalizeCrmSourcePage } from "../functions/api/_lib/crm-attribution.js";
import { businessCommandInput, privateCrmIntake } from "../functions/api/_lib/measurement-privacy.js";
import { createContactInquiryWithCrmDelivery } from "../functions/api/_lib/contact-crm-delivery.js";

const code = readFileSync(new URL("../assets/aic-first-touch.js", import.meta.url), "utf8");
const key = "aic_first_touch_v1";
function run(url = "/", store = new Map(), options = {}) {
  const context = vm.createContext({ URLSearchParams, location: new URL(url, "https://aissistedconsulting.com"),
    navigator: { globalPrivacyControl: options.gpc }, AIC_MEASUREMENT_OPT_OUT: options.optOut,
    localStorage: { getItem: k => store.get(k) ?? null, setItem: (k,v) => store.set(k,v), removeItem: k => store.delete(k) } });
  vm.runInContext(code, context);
  return context.AicFirstTouch;
}
const touch = (overrides = {}) => ({ utm_source: "chatgpt", utm_medium: "cpc",
  landing_page: "/?utm_source=chatgpt&utm_medium=cpc", first_seen_at: new Date().toISOString(), ...overrides });

test("capture survives page navigation and subsequent campaigns without overwriting first touch", () => {
  const store = new Map();
  const first = run("/?utm_source=chatgpt&utm_medium=cpc#ignored", store).read();
  assert.equal(first.utm_source, "chatgpt");
  assert.equal(first.landing_page, "/?utm_source=chatgpt&utm_medium=cpc");
  assert.ok(Number.isFinite(Date.parse(first.first_seen_at)));
  assert.equal(run("/contact/", store).read().first_seen_at, first.first_seen_at);
  assert.equal(run("/?utm_source=other", store).read().utm_source, "chatgpt");
});
test("direct visits do not create attribution; click IDs trigger capture", () => {
  const store = new Map(); assert.equal(run("/", store).read(), null);
  assert.equal(run("/?gclid=click", store).read().gclid, "click");
  assert.equal(run("/?fbclid=fb").read().fbclid, "fb");
});
test("expired and future records are discarded, allowing a new first touch", () => {
  for (const offset of [-30 * 86400000, 86400000]) {
    const store = new Map([[key, JSON.stringify(touch({ first_seen_at: new Date(Date.now()+offset).toISOString() }))]]);
    assert.equal(run("/contact/", store).read(), null);
    assert.equal(store.has(key), false);
    assert.equal(run("/?utm_source=new", store).read().utm_source, "new");
  }
});
test("malformed storage and storage denial do not block forms", () => {
  assert.equal(run("/", new Map([[key, "{bad"]])).read(), null);
  const context = vm.createContext({ navigator: {}, URLSearchParams, location: new URL("https://example.test/?utm_source=x"),
    get localStorage() { throw new Error("blocked"); } });
  assert.doesNotThrow(() => vm.runInContext(code, context));
  assert.equal(context.AicFirstTouch.read(), null);
});
test("GPC and explicit opt-out clear stored first touch and suppress capture", () => {
  for (const options of [{gpc:true}, {optOut:true}]) {
    const store = new Map([[key, JSON.stringify(touch())]]);
    const api = run("/?utm_source=new", store, options);
    assert.equal(api.read(), null); assert.equal(store.has(key), false);
    assert.equal(api.sourcePage("/"), "/");
  }
});
test("browser capture bounds fields and landing path", () => {
  const value = run("/?utm_source=" + "x".repeat(1000) + "&utm_campaign=" + "y".repeat(1000)).read();
  assert.equal(value.utm_source.length, 120); assert.equal(value.utm_campaign.length, 160);
  assert.ok(value.landing_page.length <= 500);
});
test("server falls back to first touch on a different page", () => {
  const firstTouch = touch();
  const result = buildCrmAttribution({ sourcePage: "/contact/", firstTouch });
  assert.equal(result.utmSource, "chatgpt"); assert.equal(result.utmMedium, "cpc");
  assert.equal(result.landingPage, firstTouch.landing_page); assert.equal(result.firstSeenAt, firstTouch.first_seen_at);
  assert.equal(result.sourcePage, "/contact/");
});
test("current campaign wins as one coherent touch, not merged with older campaign", () => {
  const result = buildCrmAttribution({ sourcePage: "/book/?utm_source=current", firstTouch: touch() });
  assert.equal(result.utmSource, "current"); assert.equal(result.utmMedium, "");
});
test("server bounds all fields and rejects invalid timestamps, paths and types", () => {
  const clean = normalizeFirstTouch(touch({utm_source:" x ".repeat(200), utm_campaign:"y".repeat(500), gclid:"g".repeat(500)}));
  assert.equal(clean.utm_source.length,120); assert.equal(clean.utm_campaign.length,160); assert.equal(clean.gclid.length,300);
  assert.equal(normalizeFirstTouch(touch({utm_source:{evil:true}})).utm_source, "");
  for (const patch of [{first_seen_at:"bad"}, {first_seen_at:new Date(Date.now()-31*86400000).toISOString()},
    {first_seen_at:new Date(Date.now()+86400000).toISOString()}, {landing_page:"//evil.test"}, {landing_page:"https://evil.test"}]) {
    assert.equal(normalizeFirstTouch(touch(patch)), undefined);
  }
});
test("privacy withdrawal clears first-seen metadata and business identity excludes first touch", () => {
  const result = privateCrmIntake(buildCrmAttribution({sourcePage:"/book/",firstTouch:touch()}), "/book/");
  assert.equal(result.utmSource,""); assert.equal(result.firstSeenAt,"");
  assert.deepEqual(businessCommandInput({name:"Example",firstTouch:touch()}), {name:"Example"});
});
test("contact and fit-call durable CRM payloads retain first touch", async () => {
  for (const kind of ["contact","fit_call"]) {
    const result = await createContactInquiryWithCrmDelivery({kind, store:{createContactInquiry: async input => input},
      input:{id:"synthetic",name:"Test",email:"test@example.test",sourcePage:"/contact/",firstTouch:touch()}});
    const payload = JSON.parse(result.crmDelivery.payloadJson);
    assert.equal(payload.utmSource,"chatgpt"); assert.equal(payload.utmMedium,"cpc");
    assert.ok(payload.firstSeenAt); assert.equal(payload.qualificationStatus,"unknown");
  }
});
test("every non-archived HTML page loads the first-party script exactly once", () => {
  const files = execFileSync("git", ["ls-files", "*.html"], {cwd:new URL("../",import.meta.url), encoding:"utf8"}).trim().split("\n");
  for (const file of files.filter(f => !f.startsWith("backups/"))) {
    const html = readFileSync(new URL("../"+file,import.meta.url),"utf8");
    if (!html.includes("</head>")) continue;
    assert.equal((html.match(/src="\/assets\/aic-first-touch.js\?v=20261206"/g)||[]).length,1,file);
  }
});

test("only allowlisted marketing query values are stored and relayed", () => {
  const api = run("/?utm_source=chatgpt&email=private@example.test&token=SECRET");
  assert.equal(api.read().landing_page, "/?utm_source=chatgpt");
  assert.equal(api.sourcePage("/"), "/?utm_source=chatgpt");
  assert.equal(normalizeFirstTouch(touch({landing_page:"/?utm_source=chatgpt&token=SECRET"})).landing_page, "/?utm_source=chatgpt");
});
test("enabling GPC after capture erases new and legacy attribution stores", () => {
  const store = new Map([["aic_last_touch","legacy"]]);
  const context = vm.createContext({ URLSearchParams, location: new URL("https://aissistedconsulting.com/?utm_source=x"),
    navigator: {globalPrivacyControl:false}, localStorage:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},
    sessionStorage:{removeItem:k=>store.delete("session:"+k)} });
  store.set("session:aic_last_touch","legacy");
  vm.runInContext(code,context);
  context.navigator.globalPrivacyControl=true;
  assert.equal(context.AicFirstTouch.read(),null);
  assert.equal(store.size,0);
});
test("server source URL independently drops arbitrary non-marketing query fields", () => {
  const result = buildCrmAttribution({sourcePage:"/contact/?token=SECRET&utm_source=test"});
  assert.equal(result.sourcePage,"/contact/?utm_source=test");
  assert.equal(result.sourceUrl,"https://aissistedconsulting.com/contact/?utm_source=test");
});
test("real source-page helper is stable when first touch expires and legacy touch remains", () => {
  const store = new Map([[key,JSON.stringify(touch())]]);
  const api = run("/book/",store);
  const before = api.sourcePage("/book/");
  store.set(key,JSON.stringify(touch({first_seen_at:new Date(Date.now()-31*86400000).toISOString()})));
  assert.equal(api.read(),null);
  assert.equal(api.sourcePage("/book/"),before);
});


test("all source normalizer entry points reject arbitrary query fields and fragments", async () => {
  for (const path of ["/", "/contact/", "/workflow-check/", "/book/"]) {
    const raw = path + "?private=PRIVATE_VALUE&email=EMAIL_VALUE&token=TOKEN_VALUE&utm_source=test#SECRET_FRAGMENT";
    assert.equal(normalizeCrmSourcePage(raw), path + "?utm_source=test");
    assert.equal(normalizeCrmSourcePage("", raw), path + "?utm_source=test");
    const browser = run(raw);
    const firstTouch = browser.read();
    const sourcePage = browser.sourcePage(path);
    const crm = buildCrmAttribution({sourcePage:raw, firstTouch});
    const durable = await createContactInquiryWithCrmDelivery({store:{createContactInquiry:async x=>x},
      input:{sourcePage:raw,firstTouch}, kind:path === "/book/" ? "fit_call" : "contact"});
    for (const output of [JSON.stringify({sourcePage,firstTouch}), JSON.stringify(crm), durable.crmDelivery.payloadJson]) {
      for (const secret of ["PRIVATE_VALUE","EMAIL_VALUE","TOKEN_VALUE","SECRET_FRAGMENT"]) assert.ok(!output.includes(secret));
    }
    for (const value of [sourcePage, crm.sourcePage, crm.sourceUrl, crm.landingPage]) assert.ok(value.length <= 500);
  }
});
test("all legacy click identifiers capture and current click-only campaigns win coherently", () => {
  for (const key of ["gbraid","wbraid","msclkid","oppref"]) {
    const api = run("/?"+key+"=click");
    assert.equal(api.read()[key],"click");
    assert.equal(new URL(buildCrmAttribution({sourcePage:"/book/",firstTouch:api.read()}).landingPage, "https://aissistedconsulting.com").searchParams.get(key),"click");
    const current = buildCrmAttribution({sourcePage:"/book/?"+key+"=new",firstTouch:touch()});
    assert.equal(new URL(current.sourceUrl).searchParams.get(key),"new");
    assert.equal(current.utmSource,"");
  }
});
test("workflow path and fixed fit-call label survive without exposing arbitrary hashes", () => {
  assert.equal(run("/?utm_source=test#SECRET").sourcePage("/workflow-check/"),"/workflow-check/?utm_source=test");
  assert.equal(run("/book/#SECRET").sourcePage("/book/#fit-call"),"/book/#fit-call");
  assert.equal(buildCrmAttribution({sourcePage:"/book/#fit-call"}).sourcePage,"/book/#fit-call");
});
test("source-page calls erase both legacy stores under GPC and opt-out on all forms", () => {
  for (const flag of ["gpc","optOut"]) for (const path of ["/contact/","/workflow-check/","/book/","/book/#fit-call"]) {
    const local = new Map(), session = new Map();
    const storage = map => ({getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)});
    const context = vm.createContext({URLSearchParams, location:new URL(path,"https://aissistedconsulting.com"),
      navigator:{},localStorage:storage(local),sessionStorage:storage(session)});
    vm.runInContext(code,context);
    local.set("aic_last_touch","legacy"); session.set("aic_last_touch","legacy");
    local.set(key,JSON.stringify(touch()));
    if (flag === "gpc") context.navigator.globalPrivacyControl = true;
    else context.AIC_MEASUREMENT_OPT_OUT = true;
    assert.equal(context.AicFirstTouch.sourcePage(path),path);
    assert.equal(local.size,0); assert.equal(session.size,0);
  }
});
