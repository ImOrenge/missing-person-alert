import type * as admin from "firebase-admin";
import type {Express, Request, Response} from "express";
import {loadUiFeatureFlags} from "../runtimeConfig";
import {
  classifyNepalFloodLifecycle,
  NEPAL_FLOOD_EVENT_ID,
  type NepalFloodMetricKey,
} from "./nepalFlood";

const METRIC_ORDER: NepalFloodMetricKey[] = ["death", "missing", "injured", "assisted"];
const DEFAULT_MEASURE: Record<NepalFloodMetricKey, string> = {death: "dead", missing: "missing", injured: "injured", assisted: "rescued"};
const CHINA_XIZANG_CODE = "CN-XZ";

const toDate = (value: any): Date | null => {
  if (value?.toDate) return value.toDate();
  if (value instanceof Date) return value;
  return null;
};

const iso = (value: any): string | null => toDate(value)?.toISOString() || null;

const publicMetric = (key: string, metric: any, defaultMeasure: string): Record<string, unknown> => ({
  key,
  value: typeof metric?.value === "number" ? metric.value : null,
  measure: typeof metric?.measure === "string" ? metric.measure : defaultMeasure,
  asOf: iso(metric?.asOf),
  verifiedAt: iso(metric?.verifiedAt),
  source: metric?.source && typeof metric.source === "object" ? {
    agency: String(metric.source.agency || "공식 기관"),
    title: String(metric.source.title || "공식 원문"),
    url: String(metric.source.url || ""),
  } : null,
});

const metricComponent = (jurisdiction: string, metric: any): Record<string, unknown> | null => {
  if (typeof metric?.value !== "number") return null;
  return {
    jurisdiction,
    value: metric.value,
    asOf: metric.asOf,
    verifiedAt: metric.verifiedAt,
    source: metric.source,
  };
};

export const projectNepalFloodPublicResponse = (data: any, now = new Date()): Record<string, unknown> => {
  if (!data?.published) return {success: true, visible: false};
  const nepalLastOfficialUpdateAt = toDate(data.lastOfficialUpdateAt);
  const xizangData = data.jurisdictions?.[CHINA_XIZANG_CODE];
  const xizangLastOfficialUpdateAt = toDate(xizangData?.lastOfficialUpdateAt);
  const officialDates = [nepalLastOfficialUpdateAt, xizangLastOfficialUpdateAt].filter((value): value is Date => value instanceof Date);
  const lastOfficialUpdateAt = officialDates.length ? new Date(Math.max(...officialDates.map((value) => value.getTime()))) : null;
  const status = classifyNepalFloodLifecycle(lastOfficialUpdateAt, now);
  if (status === "archived") return {success: true, visible: false, status};
  const metrics = METRIC_ORDER.map((key) => {
    const metric = data.metrics?.[key];
    return publicMetric(key, metric, DEFAULT_MEASURE[key]);
  });
  const xizangMetrics = xizangData ? [
    publicMetric("death", xizangData.metrics?.death, "dead"),
    publicMetric("missing", xizangData.metrics?.missing, "missing"),
    publicMetric("injured", xizangData.metrics?.injured, "injured"),
    publicMetric("rescued", xizangData.assistanceMetrics?.rescued, "rescued"),
    publicMetric("evacuated", xizangData.assistanceMetrics?.evacuated, "evacuated"),
  ] : [];
  const jurisdictions = xizangData ? [{
    code: CHINA_XIZANG_CODE,
    label: String(xizangData.labelKo || "중국 티베트 자치구 측 별도 집계"),
    provisional: true,
    status: classifyNepalFloodLifecycle(xizangLastOfficialUpdateAt, now),
    lastOfficialUpdateAt: xizangLastOfficialUpdateAt?.toISOString() || null,
    lastCheckedAt: iso(xizangData.lastCheckedAt),
    metrics: xizangMetrics,
  }] : [];
  const combinedSummary = xizangData ? (() => {
    const nepalByKey = new Map(metrics.map((metric: any) => [metric.key, metric]));
    const xizangByKey = new Map(xizangMetrics.map((metric: any) => [metric.key, metric]));
    const combine = (key: "death" | "missing" | "injured", measure: string) => {
      const components = [metricComponent("NP", nepalByKey.get(key)), metricComponent(CHINA_XIZANG_CODE, xizangByKey.get(key))].filter(Boolean);
      return {
        key,
        measure,
        value: components.length ? components.reduce((total: number, component: any) => total + component.value, 0) : null,
        completeness: components.length === 2 ? "all_published_jurisdictions" : components.length ? "known_minimum" : "unavailable",
        derived: true,
        components,
      };
    };
    return {
      title: "중·네팔 국경권 최신 공식 발표 종합",
      derived: true,
      method: "non_overlapping_jurisdiction_sum_without_partial_subtotals",
      metrics: [
        combine("death", "dead"),
        combine("missing", "missing"),
        combine("injured", "injured"),
        {...publicMetric("rescued", xizangData.assistanceMetrics?.rescued, "rescued"), derived: false, jurisdiction: CHINA_XIZANG_CODE},
        {...publicMetric("evacuated", xizangData.assistanceMetrics?.evacuated, "evacuated"), derived: false, jurisdiction: CHINA_XIZANG_CODE},
      ],
    };
  })() : null;
  const checkedDates = [toDate(data.lastCheckedAt), toDate(xizangData?.lastCheckedAt)].filter((value): value is Date => value instanceof Date);
  const lastCheckedAt = checkedDates.length ? new Date(Math.max(...checkedDates.map((value) => value.getTime()))) : null;
  return {
    success: true,
    visible: true,
    event: {
      id: NEPAL_FLOOD_EVENT_ID,
      title: String(data.titleKo || "네팔 라수와·보테코시 홍수"),
      countryCode: "NP",
      hazard: "flood",
      provisional: true,
      status,
      lastOfficialUpdateAt: lastOfficialUpdateAt?.toISOString() || null,
      lastCheckedAt: lastCheckedAt?.toISOString() || null,
      metrics,
      combinedSummary,
      jurisdictions,
      sourceFeed: {title: "Nepal Disaster Update Live", url: "https://nepaldisasterupdatelive.nxtimaginelabs.com/feed.xml", role: "discovery_only"},
    },
  };
};

export const registerPublicDisasterRoutes = (app: Express, db: admin.firestore.Firestore): void => {
  app.get(`/api/public/disasters/${NEPAL_FLOOD_EVENT_ID}`, async (_req: Request, res: Response) => {
    try {
      const flags = await loadUiFeatureFlags(db);
      if (!flags.nepal_flood_statistics_enabled) {
        return res.status(200).set("Cache-Control", "public, max-age=30, s-maxage=60").json({success: true, visible: false});
      }
      const snapshot = await db.collection("disaster_events").doc(NEPAL_FLOOD_EVENT_ID).get();
      const data = snapshot.data();
      if (!snapshot.exists || !data?.published) {
        return res.status(200).set("Cache-Control", "public, max-age=15, s-maxage=30").json({success: true, visible: false});
      }
      const projection = projectNepalFloodPublicResponse(data);
      const archived = projection.status === "archived";
      return res.status(200).set("Cache-Control", archived ? "public, max-age=30, s-maxage=60" : "public, max-age=30, s-maxage=60, stale-while-revalidate=120").json(projection);
    } catch (_error) {
      return res.status(503).set({"Cache-Control": "no-store", "Retry-After": "300"}).json({success: false, visible: true, error: "DISASTER_STATISTICS_UNAVAILABLE"});
    }
  });
};
