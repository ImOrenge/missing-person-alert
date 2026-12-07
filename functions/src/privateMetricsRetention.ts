import type {Firestore} from "firebase-admin/firestore";
import {Timestamp} from "firebase-admin/firestore";
import {onSchedule} from "firebase-functions/v2/scheduler";
import {getFirestore} from "firebase-admin/firestore";
import * as logger from "firebase-functions/logger";

const day = 86400000;

// A refreshed heartbeat must survive cleanup. Read the matching page inside
// the transaction so a concurrent update forces Firestore to retry the query.
async function expire(db: Firestore, collection: string, field: string, before: number | Timestamp) {
  let total = 0;
  for (let page = 0; page < 20; page++) {
    const count = await db.runTransaction(async tx => {
      const rows = await tx.get(db.collection(collection).where(field, ">=", typeof before === "number" ? 0 : Timestamp.fromMillis(0))
        .where(field, "<", before).limit(200));
      rows.docs.forEach(row => tx.delete(row.ref));
      return rows.size;
    });
    total += count;
    if (count < 200) break;
  }
  return total;
}

export async function pruneMetrics(db: Firestore, now = Date.now()) {
  const sessions = await expire(db, "activeSessions", "lastActive", now - day);
  const legacyViews = await expire(db, "viewLogs", "lastViewed", now - 30 * day) +
    await expire(db, "viewLogs", "lastViewed", Timestamp.fromMillis(now - 30 * day));
  // Keep daily aggregate reports. Delete only their case-specific subdocuments.
  const cutoff = new Date(now + 9 * 3600000 - 90 * day).toISOString().slice(0, 10);
  const progress = db.doc("maintenance/privateMetrics");
  const cursor = (await progress.get()).get("day");
  let query = db.collection("seoMetrics").orderBy("__name__").endBefore(cutoff).limit(30);
  if (typeof cursor === "string" && cursor < cutoff) query = query.startAfter(cursor);
  const days = await query.get();
  let cases = 0;
  let last = cursor || null;
  for (const row of days.docs) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(row.id)) continue;
    while (cases < 4000) {
      const page = await row.ref.collection("cases").limit(200).get();
      if (page.empty) break;
      const batch = db.batch();
      page.docs.forEach(item => batch.delete(item.ref));
      await batch.commit();
      cases += page.size;
    }
    if (cases >= 4000) break;
    last = row.id;
  }
  await progress.set({day: days.size < 30 && cases < 4000 ? null : last,
    completedAt: Timestamp.fromMillis(now), sessions, legacyViews, cases});
  return {sessions, legacyViews, cases};
}

export const prunePrivateMetrics = onSchedule({
  schedule: "17 4 * * *", timeZone: "Asia/Seoul", region: "asia-northeast3",
  timeoutSeconds: 540, maxInstances: 1, retryCount: 2,
}, async () => {
  logger.info("Private metrics cleanup completed", await pruneMetrics(getFirestore()));
});
