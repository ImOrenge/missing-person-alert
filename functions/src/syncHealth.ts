import type {Firestore} from "firebase-admin/firestore";
import {FieldValue} from "firebase-admin/firestore";
import type {Express, RequestHandler} from "express";
import * as logger from "firebase-functions/logger";

export const SYNC_PATH = "syncMetadata/safe182MissingPersons";
const ALERT_PATH = "syncHealthAlerts/safe182";
const staleMs = 75 * 60_000; // Two missed half-hour polls plus a 15-minute grace period.
type State = Record<string, any> | undefined;
const notices = {
  healthy: "공식 자료 전체를 확인했습니다.",
  delayed: "공식 자료 갱신이 지연되고 있습니다. 최신 정보는 안전Dream에서 확인해 주세요.",
  partial: "공식 자료를 일부만 확인했습니다. 누락되거나 공개가 종료된 정보가 있을 수 있습니다.",
  failed: "공식 자료 수집에 실패했습니다. 최신 정보는 안전Dream에서 확인해 주세요.",
  unknown: "공식 자료의 최신 확인 시각을 확인할 수 없습니다.",
};
const iso = (value: any): string | null => {
  const ms = value instanceof Date ? value.getTime() : value?.toMillis?.();
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
};
const count = (value: unknown): number | null =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;

// Preserve the previous complete baseline when upgrading legacy metadata or
// temporarily marking the display lease invalid during a multi-batch write.
export function completeBaseline(state: State) {
  return {
    lastCompleteAt: state?.lastCompleteAt ?? (state?.lastSnapshotComplete ? state.lastCheckedAt ?? null : null),
    lastCompleteCount: count(state?.lastCompleteCount) ?? (state?.lastSnapshotComplete ? count(state.lastCollectedCount) : null),
  };
}

export function publicSyncHealth(state: State, now = Date.now()) {
  const checkedAt = iso(state?.lastCheckedAt);
  const completeAt = iso(completeBaseline(state).lastCompleteAt);
  let status: keyof typeof notices = "unknown";
  if (state?.lastOutcome === "failed") status = "failed";
  else if (state?.lastSnapshotComplete === false) status = "partial";
  else if (state?.lastSnapshotComplete === true && completeAt && Date.parse(completeAt) <= now) {
    status = now - Date.parse(completeAt) >= staleMs ? "delayed" : "healthy";
  }
  return {status, checkedAt, completeAt, message: notices[status]};
}

export function adminSyncHealth(state: State, now = Date.now()) {
  const health = publicSyncHealth(state, now);
  const previous = count(state?.previousCompleteCount);
  const received = count(state?.lastAttemptCount);
  const dropped = previous !== null && received !== null &&
    previous - received >= 10 && received <= previous * 0.75;
  const attemptedAt = iso(state?.lastAttemptAt) ?? health.checkedAt;
  const stalled = !attemptedAt || now - Date.parse(attemptedAt) >= staleMs || Date.parse(attemptedAt) > now;
  const issues: string[] = [];
  if (health.status !== "healthy") issues.push(health.status);
  if (stalled && health.status !== "delayed") issues.push("stalled");
  if (dropped) issues.push("count_drop");
  if (state?.lastReason === "empty") issues.push("empty");
  return {...health, previous, received, attemptedAt, issues};
}

// Record transitions (including recovery) once. The watchdog reads the source
// inside the transaction so a concurrent successful poll cannot be overwritten.
export async function monitorSync(db: Firestore, watchdog = false) {
  const alert = db.doc(ALERT_PATH);
  const transition = await db.runTransaction(async tx => {
    const [state, current] = await Promise.all([tx.get(db.doc(SYNC_PATH)), tx.get(alert)]);
    const report = adminSyncHealth(state.data());
    const key = report.issues.join(",") || "healthy";
    const changed = current.data()?.key !== key;
    const timestamp = FieldValue.serverTimestamp();
    tx.set(alert, {key, ...report, evaluatedAt: timestamp, ...(watchdog ? {watchdogAt: timestamp} : {}), ...(changed ? {changedAt: timestamp} : {})}, {merge: true});
    if (!changed) return null;
    tx.set(alert.collection("history").doc(), {...report, key, changedAt: timestamp});
    return {key, issues: report.issues, received: report.received, previous: report.previous};
  });
  if (transition) {
    if (transition.issues.length) logger.error("official_sync_incident", transition);
    else logger.info("official_sync_healthy", transition);
  }
}

export function registerSyncHealth(app: Express, db: Firestore, requireAdmin: RequestHandler[]) {
  app.get("/api/public/sync-health", async (req, res) => {
    res.set("Cache-Control", "private, no-store");
    try {
      const state = (await db.doc(SYNC_PATH).get()).data();
      const health = publicSyncHealth(state);
      if (req.query.monitor === "1") {
        const heartbeat = iso((await db.doc(ALERT_PATH).get()).data()?.watchdogAt);
        const age = heartbeat ? Date.now() - Date.parse(heartbeat) : Infinity;
        const operational = age >= 0 && age < 35 * 60_000 && adminSyncHealth(state).issues.length === 0;
        return res.json({...health, operational});
      }
      return res.json(health);
    } catch {
      return res.status(503).json(publicSyncHealth(undefined));
    }
  });
  app.get("/api/admin/sync-health", requireAdmin, async (_req, res) => {
    res.set("Cache-Control", "private, no-store");
    try {
      const alert = db.doc(ALERT_PATH);
      const [state, current, history] = await Promise.all([
        db.doc(SYNC_PATH).get(), alert.get(), alert.collection("history").orderBy("changedAt", "desc").limit(10).get(),
      ]);
      const evaluatedAt = iso(current.data()?.watchdogAt);
      return res.json({...adminSyncHealth(state.data()), evaluatedAt,
        monitorStale: !evaluatedAt || Date.now() - Date.parse(evaluatedAt) >= 35 * 60_000,
        history: history.docs.map(doc => {
          const data = doc.data();
          return {at: iso(data.changedAt), issues: data.issues, previous: count(data.previous), received: count(data.received)};
        }),
      });
    } catch {
      return res.status(503).json({error: "수집 상태 조회 실패"});
    }
  });
}
