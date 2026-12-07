import assert from "node:assert/strict";
import {test} from "node:test";
import {
  CONVERSION_NAMES, aggregateEvents, buildSeoMetricsSummary, isAggregateOnly,
  isSeoEventName, normalizeSeoMetricDay,
} from "./seoMetrics";

test("conversion counters are allowlisted, aggregate-only and backward compatible", () => {
  for (const name of CONVERSION_NAMES) {
    assert.ok(isSeoEventName(name));
    assert.ok(isAggregateOnly(name));
  }
  assert.equal(isSeoEventName("report_submit:private"), false);
  assert.deepEqual(aggregateEvents("seo_detail_view"), ["seo_detail_view", "missing_detail_view"]);
  assert.deepEqual(aggregateEvents("share_started"), ["share_started", "missing_share"]);
  assert.deepEqual(aggregateEvents("report_started"), ["report_started"]);
  const rows = [
    normalizeSeoMetricDay("2026-12-01", {totals: {seo_detail_view: 13}}),
    normalizeSeoMetricDay("2026-12-02", {totals: {report_submit: 2, region_view: -1, contact: "private"}}),
    normalizeSeoMetricDay("2026-12-03", {totals: {report_submit: 1}}),
  ];
  const {totals} = buildSeoMetricsSummary(rows, 3, rows[0].date, rows[2].date);
  assert.equal(totals.conversions.report_submit, 3);
  assert.equal(totals.conversions.region_view, 0);
  assert.equal(totals.conversions.missing_detail_view, 0);
  assert.equal(totals.detailViews, 13);
  assert.equal("contact" in totals.conversions, false);
});

test("regional breakdown only exposes known provinces", () => {
  const provinces = [{slug: "seoul", name: "서울특별시"}];
  const rows = [1, 2].map((count) => normalizeSeoMetricDay("2026-12-0" + count, {
    regionViews: {seoul: count, "private-location": 42},
  }, provinces));
  assert.deepEqual(buildSeoMetricsSummary(rows, 2, rows[0].date, rows[1].date).totals.regionViews, {"서울특별시": 3});
});
