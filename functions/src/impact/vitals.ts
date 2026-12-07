import {FieldValue, Firestore} from "firebase-admin/firestore";
import type {Express} from "express";

const screens = ["small", "large"];
const names = ["LCP", "INP", "CLS"];
const grades = ["good", "needs-improvement", "poor"];
const day = new Intl.DateTimeFormat("sv-SE", {timeZone: "Asia/Seoul"});

export function parseVitals(body: unknown) {
  if (!body || typeof body !== "object" || Object.keys(body).length !== 2) return null;
  const {screen, grades: values} = body as Record<string, unknown>;
  if (typeof screen !== "string" || !screens.includes(screen) || !values || typeof values !== "object") return null;
  const entries = Object.entries(values);
  if (!entries.length || entries.some(([name, value]) => !names.includes(name) ||
    typeof value !== "string" || !grades.includes(value))) return null;
  return {screen, entries: entries as [string, string][]};
}

export function summarizeVitals(days: Record<string, any>[]) {
  return screens.flatMap(screen => names.map(name => {
    const count = (grade: string) => days.reduce((sum, data) => {
      const n = data.vitals?.[screen]?.[name]?.[grade];
      return sum + (Number.isSafeInteger(n) && n > 0 ? n : 0);
    }, 0);
    return {screen, name, good: count("good"), improve: count("needs-improvement"), poor: count("poor")};
  }));
}

export function registerVitals(app: Express, db: Firestore) {
  // Bound writes per warm instance without storing client IPs or identifiers.
  let minute = 0;
  let writes = 0;
  app.post("/api/public/metrics/vitals", async (req, res) => {
    res.set("Cache-Control", "no-store");
    const input = parseVitals(req.body);
    const site = req.get("Sec-Fetch-Site");
    if (!input || !req.is("application/json") || Object.keys(req.query).length ||
      (site && site !== "same-origin")) return res.sendStatus(400);
    const now = new Date();
    const current = Math.floor(now.getTime() / 60000);
    if (current !== minute) { minute = current; writes = 0; }
    if (++writes > 120) return res.sendStatus(429);
    const counts = Object.fromEntries(input.entries.map(([name, grade]) => [name, {[grade]: FieldValue.increment(1)}]));
    try {
      await db.collection("seoMetrics").doc(day.format(now)).set({vitals: {[input.screen]: counts}}, {merge: true});
      return res.status(204).end();
    } catch {
      return res.sendStatus(503);
    }
  });
}
