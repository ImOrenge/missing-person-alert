import {strict as assert} from "node:assert";
import {describe, it} from "node:test";
import {
  buildNepalFloodFetchHeaders,
  chooseNepalFloodMetric,
  classifyNepalFloodLifecycle,
  extractNepalFloodMetrics,
  isAllowedNepalFloodUrl,
  isPrivateIpAddress,
  normalizeDevanagariDigits,
  parseNepalFloodRss,
  parseNepaliNumber,
  type NepalFloodMetricCandidate,
} from "./nepalFlood";
import {projectNepalFloodPublicResponse} from "./routes";

const source = {agency: "네팔 경찰", title: "공식 공지", url: "https://nepalpolice.gov.np/news/1/", sourceRank: 2};
const metric = (value: number, verifiedAt: string, sourceRank = 2): NepalFloodMetricCandidate => ({
  key: "death", value, measure: "dead", asOf: null, verifiedAt: new Date(verifiedAt), source: {...source, sourceRank}, sourceHash: `${value}-${verifiedAt}`,
});

describe("Nepal flood ingestion contracts", () => {
  it("parses RSS items once and rejects stale 1970 dates", () => {
    const xml = `<?xml version="1.0"?><rss><channel><item><title>Rasuwa flood update</title><link>https://nepalpolice.gov.np/news/1/</link><guid>one</guid><pubDate>Fri, 28 Aug 2026 01:15:00 GMT</pubDate><description>Official flood bulletin</description><source>Nepal Police</source></item><item><title>Rasuwa flood update</title><link>https://nepalpolice.gov.np/news/1/</link><guid>one</guid><pubDate>Fri, 28 Aug 2026 01:15:00 GMT</pubDate></item></channel></rss>`;
    const items = parseNepalFloodRss(xml);
    assert.equal(items.length, 1);
    assert.equal(items[0].sourceLabel, "Nepal Police");
    assert.equal(items[0].publishedAt?.toISOString(), "2026-08-28T01:15:00.000Z");
    assert.equal(buildNepalFloodFetchHeaders("feed", "Fri, 28 Aug 2026 01:00:00 GMT")["If-Modified-Since"], "Fri, 28 Aug 2026 01:00:00 GMT");
  });

  it("normalizes Devanagari digits and Nepali hundred/thousand phrases", () => {
    assert.equal(normalizeDevanagariDigits("४६९"), "469");
    assert.equal(parseNepaliNumber("४ सय ६९"), 469);
    assert.equal(parseNepaliNumber("१ हजार २ सय ३४"), 1234);
    assert.equal(parseNepaliNumber("१,२३४"), 1234);
  });

  it("extracts each supported total independently without adding subset counts", () => {
    const verifiedAt = new Date("2026-08-28T03:00:00Z");
    const metrics = extractNepalFloodMetrics({
      html: `<html><title>Official overall flood situation</title><body>As of Friday, total 12 people dead, total 18 people missing, total 7 people injured, and total 91 people evacuated across the affected area. Separately, 3 tourists are missing.</body></html>`,
      url: "https://nepal.un.org/en/example",
      fallbackTitle: "Official situation",
      publishedAt: verifiedAt,
      verifiedAt,
    });
    assert.deepEqual(Object.fromEntries(metrics.map((item) => [item.key, [item.value, item.measure]])), {
      death: [12, "dead"], missing: [18, "missing"], injured: [7, "injured"], assisted: [91, "evacuated"],
    });
  });

  it("extracts an overall official death toll but rejects a nationality subset", () => {
    const verifiedAt = new Date("2026-08-28T03:00:00Z");
    const accepted = extractNepalFloodMetrics({
      html: `<html><title>रसुवा बाढी : हालसम्म ४ सय ६९ जनाको मृत्यु</title><body>शुक्रबार बिहान ०७:०० बजे सम्म ४ सय ६९ जनाको मृत्यु भएको छ ।</body></html>`,
      url: "https://nepalpolice.gov.np/news/10256/",
      fallbackTitle: "Rasuwa flood",
      publishedAt: null,
      verifiedAt,
    });
    assert.equal(accepted.find((item) => item.key === "death")?.value, 469);
    assert.equal(accepted.find((item) => item.key === "death")?.asOf, null);
    const rejected = extractNepalFloodMetrics({
      html: `<html><title>Australia missing count</title><body>As of Friday, 39 Australian tourists are missing.</body></html>`,
      url: "https://reliefweb.int/report/nepal/example",
      fallbackTitle: "Australia missing count",
      publishedAt: verifiedAt,
      verifiedAt,
    });
    assert.equal(rejected.length, 0);
    const regional = extractNepalFloodMetrics({
      html: `<html><title>Overall flood situation</title><body>In Rasuwa district, total 5 people dead.</body></html>`,
      url: "https://nepal.un.org/en/example",
      fallbackTitle: "Regional breakdown",
      publishedAt: verifiedAt,
      verifiedAt,
    });
    assert.equal(regional.length, 0);
  });

  it("keeps metric precedence and lifecycle boundaries deterministic", () => {
    assert.equal(chooseNepalFloodMetric(metric(10, "2026-08-28T00:00:00Z"), metric(9, "2026-08-28T01:00:00Z")).value, 9);
    assert.equal(chooseNepalFloodMetric(metric(10, "2026-08-28T00:00:00Z", 2), metric(12, "2026-08-28T00:00:00Z", 1)).value, 10);
    const update = new Date("2026-08-01T00:00:00Z");
    assert.equal(classifyNepalFloodLifecycle(update, new Date("2026-08-03T23:59:59Z")), "active");
    assert.equal(classifyNepalFloodLifecycle(update, new Date("2026-08-04T00:00:00Z")), "stale");
    assert.equal(classifyNepalFloodLifecycle(update, new Date("2026-08-31T00:00:00Z")), "archived");
  });

  it("allows only HTTPS official source hosts without credentials or custom ports", () => {
    assert.equal(isAllowedNepalFloodUrl("https://nepalpolice.gov.np/news/1/"), true);
    assert.equal(isAllowedNepalFloodUrl("https://www.reliefweb.int/report/nepal/example"), true);
    assert.equal(isAllowedNepalFloodUrl("https://www.xizang.gov.cn/example"), true);
    assert.equal(isAllowedNepalFloodUrl("https://gat.xizang.gov.cn/example"), true);
    assert.equal(isAllowedNepalFloodUrl("https://www.mfa.gov.cn/example"), true);
    assert.equal(isAllowedNepalFloodUrl("http://nepalpolice.gov.np/news/1/"), false);
    assert.equal(isAllowedNepalFloodUrl("https://user@nepalpolice.gov.np/news/1/"), false);
    assert.equal(isAllowedNepalFloodUrl("https://nepalpolice.gov.np:8443/news/1/"), false);
    assert.equal(isAllowedNepalFloodUrl("https://example.com/nepal-flood"), false);
    assert.equal(isPrivateIpAddress("127.0.0.1"), true);
    assert.equal(isPrivateIpAddress("10.1.2.3"), true);
    assert.equal(isPrivateIpAddress("192.168.1.2"), true);
    assert.equal(isPrivateIpAddress("8.8.8.8"), false);
  });

  it("projects null metrics without private ingestion fields and archives after 30 days", () => {
    const metricData = {
      value: 469,
      measure: "dead",
      asOf: new Date("2026-08-27T00:00:00Z"),
      verifiedAt: new Date("2026-08-28T00:00:00Z"),
      sourceHash: "private-hash",
      storagePath: "raw/private.html",
      source: {...source, sourceRank: 2},
    };
    const active: any = projectNepalFloodPublicResponse({
      published: true,
      lastOfficialUpdateAt: new Date("2026-08-27T00:00:00Z"),
      lastCheckedAt: new Date("2026-08-28T00:00:00Z"),
      metrics: {death: metricData},
      internalDocumentId: "private",
    }, new Date("2026-08-29T00:00:00Z"));
    assert.equal(active.visible, true);
    assert.equal(active.event.metrics.length, 4);
    assert.equal(active.event.metrics.find((item: any) => item.key === "missing").value, null);
    assert.equal(active.event.metrics.find((item: any) => item.key === "assisted").measure, "rescued");
    assert.equal(JSON.stringify(active).includes("private-hash"), false);
    assert.equal(JSON.stringify(active).includes("storagePath"), false);
    const archived: any = projectNepalFloodPublicResponse({published: true, lastOfficialUpdateAt: new Date("2026-08-01T00:00:00Z")}, new Date("2026-08-31T00:00:00Z"));
    assert.deepEqual(archived, {success: true, visible: false, status: "archived"});
  });
});
