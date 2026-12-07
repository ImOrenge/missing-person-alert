import type {Express} from "express";
import {Timestamp, type Firestore, type Query, type QueryDocumentSnapshot} from "firebase-admin/firestore";
import {getPublicRegionForAddress, PUBLIC_REGIONS} from "../missingPersonSeo";
import {isOfficialCaseSearchable} from "../search/official-cases";
import {koreanDay, sourceDeadline} from "../display/policy";

const day = 86400000;
type Counts = {active: number; added: number; removed: number};
type Data = Record<string, any>;
export function period(now: number) {
  const through = koreanDay(now);
  const since = koreanDay(now - 6 * day);
  return {through, since, start: Date.parse(since + "T00:00:00+09:00")};
}
export function newTotals(): Record<string, Counts> {
  return Object.fromEntries(
    ["all", ...PUBLIC_REGIONS.map((region) => region.slug)].map((slug) => [
      slug,
      {active: 0, added: 0, removed: 0},
    ]),
  );
}
const millis = (value: any) =>
  typeof value?.toMillis === "function" ? value.toMillis() : typeof value === "string" ? Date.parse(value) : NaN;
export function count(
  totals: Record<string, Counts>,
  data: Data,
  start: number,
  end: number,
  kind: "current" | "removed",
) {
  const inWindow = (value: unknown) => {
    const n = millis(value);
    return n >= start && n <= end;
  };
  const active = isOfficialCaseSearchable(data);
  if (kind === "current" && !active) return;
  if (
    kind === "removed" &&
    (active ||
      data.source !== "api" ||
      data.foundReason !== "official_source_removed" ||
      !inWindow(data.removedFromSourceAt))
  )
    return;
  const region =
    typeof data.location?.address === "string" ? getPublicRegionForAddress(data.location.address) : undefined;
  for (const target of region ? [totals.all, totals[region.slug]] : [totals.all]) {
    if (kind === "removed") target.removed++;
    else {
      target.active++;
      if (inWindow(data.sourceTrace?.firstIngestedAt)) target.added++;
    }
  }
}

async function scan(query: Query, visit: (doc: Data) => void) {
  let last: QueryDocumentSnapshot | undefined;
  const projected = query
    .select(
      "source",
      "status",
      "seoVisible",
      "visibility",
      "location.address",
      "sourceTrace.firstIngestedAt",
      "foundReason",
      "removedFromSourceAt",
    )
    .limit(400);
  for (;;) {
    const page = await (last ? projected.startAfter(last) : projected).get();
    for (const row of page.docs) visit(row.data());
    if (page.size < 400) return;
    last = page.docs[page.size - 1];
  }
}

const revision = (sync: Data) => sync.snapshotFingerprint || sync.lastRunId || String(millis(sync.lastCheckedAt));
export function registerBriefingRoutes(app: Express, db: Firestore) {
  const source = db.doc("syncMetadata/safe182MissingPersons");
  const summary = db.doc("regionalBriefings/latest");
  const cases = db.collection("missingPersons");
  let pending: {key: string; result: Promise<Data>} | undefined;
  async function rebuild(key: string, now: number) {
    const {since, through, start} = period(now);
    const totals = newTotals();
    await Promise.all([
      scan(cases.where("seoVisible", "==", true).orderBy("__name__"), (data) =>
        count(totals, data, start, now, "current"),
      ),
      scan(
        cases
          .where("removedFromSourceAt", ">=", Timestamp.fromMillis(start))
          .orderBy("removedFromSourceAt")
          .orderBy("__name__"),
        (data) => count(totals, data, start, now, "removed"),
      ),
    ]);
    const result = {key, since, through, totals, generatedAt: new Date(now).toISOString()};
    // Store only aggregates. Do not publish a mixed snapshot during a multi-batch import.
    await db.runTransaction(async (tx) => {
      const sync = (await tx.get(source)).data();
      const end = Date.now();
      if (!sync || sourceDeadline(sync, end) <= end || key !== koreanDay(end) + ":" + revision(sync))
        throw Error("source changed");
      tx.set(summary, result);
    });
    return result;
  }
  app.get("/api/v2/briefing", async (_req, res) => {
    res.set("Cache-Control", "no-store");
    try {
      const [syncDoc, summaryDoc] = await db.getAll(source, summary);
      const sync = syncDoc.data();
      const now = Date.now();
      if (!sync || sourceDeadline(sync, now) <= now) throw Error("stale source");
      const key = koreanDay(now) + ":" + revision(sync);
      let data = summaryDoc.data();
      // Reuse across cold starts, with bounded lag for manual public visibility edits.
      if (!data || data.key !== key || !(now - Date.parse(data.generatedAt) < 3600000)) {
        if (!pending || pending.key !== key) {
          const result = rebuild(key, now).finally(() => {
            if (pending?.result === result) pending = undefined;
          });
          pending = {key, result};
        }
        data = await pending.result;
      }
      const maxAge = Math.max(
        0,
        Math.min(120, Math.floor((sourceDeadline(sync, Date.now()) - Date.now()) / 1000)),
      );
      return res.set("Cache-Control", "public, max-age=0, s-maxage=" + maxAge + ", must-revalidate").json({
        since: data.since,
        through: data.through,
        generatedAt: data.generatedAt,
        checkedAt: new Date(millis(sync.lastCheckedAt)).toISOString(),
        totals: data.totals,
      });
    } catch {
      return res.status(503).json({error: "지역 브리핑을 갱신하고 있습니다."});
    }
  });
}
