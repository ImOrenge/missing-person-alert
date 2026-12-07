import {strict as assert} from "node:assert";
import {describe, it} from "node:test";
import {
  extractChinaSourcePublishedAt,
  extractChinaXizangFloodMetrics,
  parseChineseDisasterNumber,
} from "./chinaXizangFlood";
import {chooseNepalFloodMetric} from "./nepalFlood";
import {projectNepalFloodPublicResponse} from "./routes";

const verifiedAt = new Date("2026-08-28T04:30:00Z");

describe("China Xizang flood source contracts", () => {
  it("normalizes simplified, traditional and full-width Chinese numbers", () => {
    assert.equal(parseChineseDisasterNumber("五百五十八"), 558);
    assert.equal(parseChineseDisasterNumber("一千零五十四"), 1054);
    assert.equal(parseChineseDisasterNumber("兩百六十"), 260);
    assert.equal(parseChineseDisasterNumber("４９９"), 499);
  });

  it("uses the official page publication time ahead of crawler observation time", () => {
    const publishedAt = extractChinaSourcePublishedAt('<meta name="PubDate" content="2026-08-27 11:15">', null);
    assert.equal(publishedAt?.toISOString(), "2026-08-27T03:15:00.000Z");
    const current: any = {key: "missing", value: 265, measure: "missing", asOf: new Date("2026-08-27T01:24:29Z"), verifiedAt, source: {agency: "신화통신", title: "초기 발표", url: "https://www.news.cn/old", sourceRank: 2}, sourceHash: "old"};
    const candidate: any = {...current, value: 558, asOf: publishedAt, source: {...current.source, agency: "티베트 자치구 인민정부", url: "https://www.xizang.gov.cn/new", sourceRank: 3}, sourceHash: "new"};
    assert.equal(chooseNepalFloodMetric(current, candidate).value, 558);
  });

  it("extracts the latest government death, missing and rescue totals", () => {
    const metrics = extractChinaXizangFloodMetrics({
      html: `<html><title>西藏吉隆泥石流灾害成功搜救2人，已造成3人遇难、558人失联</title><body>截至8月27日上午，经新闻发布会核实，此次灾害成功搜救2人，已造成3人遇难、558人失联。</body></html>`,
      url: "https://www.xizang.gov.cn/example.html",
      agency: "중국 티베트 자치구 인민정부",
      sourceRank: 3,
      fallbackTitle: "西藏吉隆灾害",
      verifiedAt,
    });
    assert.deepEqual(metrics.map((metric) => [metric.key, metric.measure, metric.value]), [
      ["death", "dead", 3], ["missing", "missing", 558], ["assisted", "rescued", 2],
    ]);
  });

  it("keeps the total evacuation count and rejects staff subtotals", () => {
    const evacuation = extractChinaXizangFloodMetrics({
      html: `<html><title>西藏吉隆泥石流救援</title><body>村落群众陆续撤离，42名村民转移至吉隆镇，其他村落群众共计327人转移安置。截至目前，附近区域村民均已撤离完毕。</body></html>`,
      url: "https://www.news.cn/example.html",
      agency: "중국 신화통신",
      sourceRank: 2,
      fallbackTitle: "救援",
      verifiedAt,
    });
    assert.equal(evacuation.find((metric) => metric.measure === "evacuated")?.value, 327);
    const staff = extractChinaXizangFloodMetrics({
      html: `<html><title>截至目前项目情况</title><body>截至目前，共计10名施工人员失联。</body></html>`,
      url: "https://www.xizang.gov.cn/example.html",
      agency: "중국 티베트 자치구 인민정부",
      sourceRank: 3,
      fallbackTitle: "项目情况",
      verifiedAt,
    });
    assert.equal(staff.length, 0);
  });

  it("accepts the latest affected-population total but keeps tourist subtotals out", () => {
    const metrics = extractChinaXizangFloodMetrics({
      html: `<html><head><meta name="PubDate" content="2026-08-27 21:52:21"><title>西藏吉隆泥石流受灾群众安置</title></head><body>截至目前，受泥石流灾害影响的四百九十九名群众完成安置，滞留的五百五十五名游客完成转移。目前，受影响的499名人员已全部得到妥善安置。</body></html>`,
      url: "https://www.news.cn/example-latest.html",
      agency: "중국 신화통신",
      sourceRank: 2,
      fallbackTitle: "安置",
      verifiedAt,
    });
    const evacuated = metrics.filter((metric) => metric.measure === "evacuated");
    assert.deepEqual(evacuated.map((metric) => metric.value), [499]);
    assert.equal(evacuated[0].asOf?.toISOString(), "2026-08-27T13:52:21.000Z");
  });

  it("parses English official releases while rejecting nationality subsets", () => {
    const metrics = extractChinaXizangFloodMetrics({
      html: `<html><title>Overall Xizang Gyirong mudslide update</title><body>As of August 28, 4 people were killed, while a total of 260 foreign nationals remain unaccounted for.</body></html>`,
      url: "https://www.mfa.gov.cn/example.html",
      agency: "중국 외교부",
      sourceRank: 3,
      fallbackTitle: "Update",
      verifiedAt,
    });
    assert.deepEqual(metrics.map((metric) => [metric.key, metric.value]), [["death", 4]]);
  });

  it("publishes a derived cross-border sum with known-minimum semantics", () => {
    const source = (agency: string, url: string) => ({agency, title: "공식 발표", url, sourceRank: 3});
    const metric = (key: string, value: number, measure: string, agency: string, url: string) => ({key, value, measure, asOf: null, verifiedAt, source: source(agency, url), sourceHash: `${key}-${value}`, asOfBasis: "official_source"});
    const response: any = projectNepalFloodPublicResponse({
      published: true,
      titleKo: "네팔 라수와·보테코시 홍수",
      lastOfficialUpdateAt: verifiedAt,
      lastCheckedAt: verifiedAt,
      metrics: {death: metric("death", 489, "dead", "네팔 경찰", "https://nepalpolice.gov.np/news/10264/")},
      jurisdictions: {"CN-XZ": {
        labelKo: "중국 티베트 자치구 측 별도 집계",
        lastOfficialUpdateAt: verifiedAt,
        lastCheckedAt: verifiedAt,
        metrics: {death: metric("death", 3, "dead", "중국 티베트 자치구 인민정부", "https://www.xizang.gov.cn/example.html"), missing: metric("missing", 558, "missing", "중국 티베트 자치구 인민정부", "https://www.xizang.gov.cn/example.html")},
        assistanceMetrics: {rescued: metric("assisted", 2, "rescued", "중국 티베트 자치구 인민정부", "https://www.xizang.gov.cn/example.html"), evacuated: metric("assisted", 499, "evacuated", "중국 신화통신", "https://www.news.cn/example.html")},
      }},
    }, verifiedAt);
    const combined = Object.fromEntries(response.event.combinedSummary.metrics.map((item: any) => [item.key, item]));
    assert.equal(combined.death.value, 492);
    assert.equal(combined.death.completeness, "all_published_jurisdictions");
    assert.equal(combined.missing.value, 558);
    assert.equal(combined.missing.completeness, "known_minimum");
    assert.equal(combined.rescued.value, 2);
    assert.equal(combined.evacuated.value, 499);
    assert.equal(response.event.combinedSummary.derived, true);
    assert.equal(JSON.stringify(response).includes("sourceRank"), false);
  });
});
