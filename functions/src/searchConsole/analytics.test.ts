import {test} from "node:test";
import assert from "node:assert/strict";
import {buildReports} from "./analytics";

const now = new Date("2026-03-13T06:00:00Z"); // Still March 12 in California.
const row = (keys: string[], clicks = 1, impressions = 10, position = 5) =>
  ({keys, clicks, impressions, position, ctr: clicks / impressions});
const site = "https://missingalert.kr";

test("final Pacific dates span DST, missing dates are empty, totals use property rows and impression weighting", async () => {
  let calls = 0;
  const reports = await buildReports(async body => {
    calls++;
    assert.equal(body.type, "web");
    assert.equal(body.dataState, "final");
    if (String(body.dimensions) !== "date") return {};
    assert.equal(body.endDate, "2026-03-12");
    assert.equal(body.dimensionFilterGroups, undefined);
    assert.equal(body.aggregationType, "byProperty");
    return {rows: [row(["2026-03-10"], 1, 20, 10), row(["2026-03-03"]), row(["2026-03-04"], 9, 80, 5)]};
  }, now);
  assert.equal(calls, 13);
  assert.deepEqual(reports[7].current, {start: "2026-03-04", end: "2026-03-10",
    totals: {clicks: 10, impressions: 100, ctr: 0.1, position: 6}});
  assert.equal(reports[7].previous.end, "2026-03-03");
  assert.equal(reports[7].previous.totals.clicks, 1);
  assert.equal(reports[7].daily[1].position, null);
  assert.equal(reports[28].daily.length, 28);
  assert.equal(reports[90].daily.length, 90);
  assert.equal(reports[90].previous.totals.position, null);
});

test("only public landing labels and generic queries survive; overlaps use joint rows and CTR respects both cutoffs", async () => {
  const secret = "비공개이름";
  const district = site + "/missing/region/seoul/" + encodeURIComponent("강남구");
  const reports = await buildReports(async body => {
    switch (String(body.dimensions)) {
    case "date": return {rows: [row(["2026-03-10"])]};
    case "page":
      assert.equal(body.aggregationType, "byPage");
      return {rows: body.endDate === "2026-03-10" ? [
        row([site + "/?q=" + secret], 1, 50), row([site + "/"], 1, 50),
        row([site + "/missing/region/seoul"], 3, 100), row([district], 2, 50),
        row([site + "/missing/region/gyeonggi/" + encodeURIComponent("수원시-영통구")], 2, 60),
        row([site + "/missing/type/child"], 1, 99), row([site + "/missing/123456789"]),
        row([site + ".example.org/map"]), row([site + "/guide/" + secret]),
      ] : [row([site + "/statistics"])]};
    case "query":
      assert.equal(body.aggregationType, "byProperty");
      return {rows: [row(["실종자 조회"]), row(["서울 실종자"]), row(["실종자 " + secret]), row(["010-1234-5678"])]};
    default:
      assert.deepEqual(body.dimensions, ["query", "page"]);
      return {rows: [
        row(["실종자 조회", site + "/"]), row(["실종자 조회", site + "/missing"]),
        row(["실종자 조회", site + "/missing/?id=" + secret]),
        row(["서울 실종자", site + "/"]), row(["서울 실종자", site + "/missing/123456789"]),
        row([secret, site + "/"]), row([secret, site + "/missing"]),
      ]};
    }
  }, now);
  const r = reports[28];
  assert.deepEqual(r.opportunities.map(p => p.path), ["/"]);
  assert.equal(r.opportunities[0].current.ctr, 0.02);
  assert.equal(r.pages.find(p => p.path === "/statistics").current.impressions, 0);
  assert.equal(r.regions.find(p => p.slug === "seoul").current.impressions, 150);
  assert.equal(r.regions.length, 17);
  assert.equal(r.regions.find(p => p.slug === "gyeonggi").current.impressions, 60);
  assert.equal(r.queries.length, 2);
  assert.equal(r.queries.find(q => q.query === "실종자 조회").clicks, 1);
  assert.equal(r.overlaps.length, 1);
  assert.equal(r.overlaps[0].query, "실종자 조회");
  assert.deepEqual(r.overlaps[0].pages.map(p => p.path), ["/missing", "/"]);
  assert.equal(r.truncated, false);
  assert.doesNotMatch(JSON.stringify(reports), /비공개이름|강남구|123456789|010-1234|example\.org|\/map"/);
});

test("bounds pagination, signals a partial breakdown and does not mix missing final data or errors with zero totals", async () => {
  const offsets: unknown[] = [];
  const reports = await buildReports(async body => {
    if (String(body.dimensions) === "date") return {rows: [row(["2026-03-10"])]};
    if (String(body.dimensions) !== "query") return {};
    offsets.push(body.startRow);
    return {rows: Array.from({length: Number(body.rowLimit)}, () => row(["비공개"]))};
  }, now);
  assert.deepEqual(offsets, [0, 2500, 5000, 0, 2500, 5000, 0, 2500, 5000]);
  assert.equal(reports[90].truncated, true);
  assert.equal(await buildReports(async () => ({}), now), null);
  await assert.rejects(buildReports(async () => ({rows: [row(["2026-02-30"])]}), now), /Invalid/);
  await assert.rejects(buildReports(async body => {
    if (String(body.dimensions) === "date") return {rows: [row(["2026-03-10"])]};
    throw new Error("quota");
  }, now), /quota/);
});
