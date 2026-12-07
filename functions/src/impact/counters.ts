import {FieldValue, Firestore} from "firebase-admin/firestore";
import {Express} from "express";
import {IMPACT_EVENT_FIELD_MAP, ImpactEvents} from "./types";
import {emptyImpactEvents} from "./model";

const actions = new Set([
  ...Object.keys(IMPACT_EVENT_FIELD_MAP), "region_filter", "search_result_view", "seo_app_landing",
  "statistics_filter", "statistics_to_cases_click", "affiliate_ad_impression", "affiliate_ad_click", "login", "logout",
]);

export function readAction(body: unknown): string | null {
  if (!body || typeof body !== "object" || Object.keys(body).length !== 1) return null;
  const event = (body as {event?: unknown}).event;
  return typeof event === "string" && actions.has(event) ? event : null;
}

export const dailyCounters = "anonymousActionDaily";
export const aggregateTimeZone = () => process.env.IMPACT_TIME_ZONE || "Asia/Seoul";

export function registerAnonymousCounters(app: Express, db: Firestore) {
  app.post("/api/public/metrics/count", async (req, res) => {
    res.set("Cache-Control", "no-store");
    const event = readAction(req.body);
    if (!event || !req.is("application/json") || Object.keys(req.query).length) return res.sendStatus(400);
    try {
      const date = new Intl.DateTimeFormat("sv-SE", {timeZone: aggregateTimeZone()}).format(new Date());
      await db.collection(dailyCounters).doc(date).set({date, counts: {[event]: FieldValue.increment(1)}}, {merge: true});
      return res.status(204).end();
    } catch {
      return res.sendStatus(503);
    }
  });
}

// Existing GA4 exports cover older clients. New clients never send the same
// action to GA4, so the two sources can be summed without replaying prior days.
export function addAnonymousCounts(legacy: ImpactEvents, days: Record<string, unknown>[]): ImpactEvents {
  const events = {...emptyImpactEvents(), ...legacy};
  for (const day of days) {
    for (const [event, field] of Object.entries(IMPACT_EVENT_FIELD_MAP)) {
      const n = day[event];
      if (typeof n === "number" && Number.isSafeInteger(n) && n > 0) events[field] += n;
    }
  }
  return events;
}
