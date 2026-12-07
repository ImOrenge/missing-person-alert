import {randomUUID} from "node:crypto";
import {FieldPath, Firestore} from "firebase-admin/firestore";
import {PUBLIC_REGIONS} from "../missingPersonSeo";
import {buildReports} from "./analytics";
import {createGoogleClient, GoogleFailure} from "./google";
import type {Dashboard, RangeDays, Report} from "./contracts";

export const jobPath = "searchConsole/current";
const ranges: RangeDays[] = [7, 28, 90];
const reportPath = (range: RangeDays) => jobPath + "/periods/" + range;
const leaseMs = 12 * 60_000;
const errors: Record<string, string> = {
  permission: "Search Console 속성 권한과 Google API 사용 설정을 확인해 주세요.",
  auth: "실행 계정의 인증과 서비스 계정 토큰 발급 권한을 확인해 주세요.",
  quota: "조회 한도에 도달했습니다. 잠시 후 다시 시도해 주세요.",
  invalid: "Search Console 속성 주소 또는 요청 설정을 확인해 주세요.",
  empty: "확정된 검색 실적이 없습니다. 속성과 데이터 수집 기간을 확인해 주세요.",
  expired: "동기화가 완료되지 않았습니다. 다시 실행해 주세요.",
  unavailable: "Search Console 데이터를 가져오지 못했습니다. 잠시 후 다시 시도해 주세요.",
};
export const errorCode = (e: unknown) => e instanceof GoogleFailure && Object.prototype.hasOwnProperty.call(errors, e.code)
  ? e.code : "unavailable";
export const message = (code: string) => errors[code] || errors.unavailable;

type State = {site: string; id: string; phase: "queued" | "running" | "done";
  lastAttempt: string; lastSuccess: string | null; error: string | null};
const fresh = (s: State, now: Date) => now.getTime() - Date.parse(s.lastAttempt) < leaseMs;

export async function enqueue(db: Firestore, site: string, now = new Date()) {
  const ref = db.doc(jobPath);
  return db.runTransaction(async tx => {
    const old = (await tx.get(ref)).data() as State | undefined;
    if (old?.site === site) {
      if (old.phase !== "done" && fresh(old, now)) return;
      if (now.getTime() - Date.parse(old.lastAttempt) < 60_000) throw new Error("cooldown");
    }
    const state: State = {site, id: randomUUID(), phase: "queued", lastAttempt: now.toISOString(),
      lastSuccess: old?.site === site ? old.lastSuccess : null, error: null};
    tx.set(ref, state);
  });
}

const safeCount = (n: unknown) => typeof n === "number" && Number.isSafeInteger(n) && n > 0 ? n : 0;
export function regionalActions(days: FirebaseFirestore.DocumentData[], report: Report) {
  const selected = days.filter(d => d.date >= report.current.start && d.date <= report.current.end);
  return PUBLIC_REGIONS.map(({slug}) => ({
    slug,
    entries: selected.reduce((sum, d) => sum + safeCount(d.regionViews?.[slug]), 0),
    subscriptions: selected.reduce((sum, d) => sum + safeCount(d.regionSubscriptions?.[slug]), 0),
  }));
}

// The HTTP handler only enqueues work. A transaction claims each delivery once,
// and publishes all ranges together only if this worker still owns the job.
export async function runJob(db: Firestore, site: string, id: string,
  collect = () => buildReports(createGoogleClient(site).query, new Date())) {
  const ref = db.doc(jobPath);
  const claimed = await db.runTransaction(async tx => {
    const state = (await tx.get(ref)).data() as State | undefined;
    if (state?.site !== site || state.id !== id || state.phase !== "queued") return false;
    tx.update(ref, {phase: "running"});
    return true;
  });
  if (!claimed) return;
  let error: string | null = null;
  const snapshots = new Map<RangeDays, {site: string; report: Report; regionalActions: Dashboard["regionalActions"]}>();
  try {
    const reports = await collect();
    if (!reports) error = "empty";
    else {
      const {start, end} = reports[90].current;
      const rows = await db.collection("seoMetrics").where(FieldPath.documentId(), ">=", start)
        .where(FieldPath.documentId(), "<=", end).select("regionViews", "regionSubscriptions").get();
      const days = rows.docs.map(d => ({...d.data(), date: d.id}));
      for (const range of ranges) {
        const report = reports[range];
        snapshots.set(range, {site, report, regionalActions: regionalActions(days, report)});
      }
    }
  } catch (e) { error = errorCode(e); }
  await db.runTransaction(async tx => {
    const state = (await tx.get(ref)).data();
    if (state?.id !== id || state.phase !== "running") return;
    if (!error) {
      for (const [range, snapshot] of snapshots) tx.set(db.doc(reportPath(range)), snapshot);
    }
    tx.update(ref, {phase: "done", error, ...(!error && {lastSuccess: new Date().toISOString()})});
  });
  return error;
}

export async function dashboard(db: Firestore, site: string | null, range: RangeDays): Promise<Dashboard> {
  const blank: Dashboard = {configured: !!site, site, syncing: false, lastSuccess: null,
    lastAttempt: null, error: null, report: null, regionalActions: null};
  if (!site) return blank;
  const [job, period] = await db.getAll(db.doc(jobPath), db.doc(reportPath(range)));
  const state = job.data() as State | undefined;
  if (state?.site !== site) return blank;
  const snapshot = period.data();
  const busy = state.phase !== "done";
  const expired = busy && !fresh(state, new Date());
  return {...blank, syncing: busy && !expired, lastSuccess: state.lastSuccess, lastAttempt: state.lastAttempt,
    error: expired ? message("expired") : state.error ? message(state.error) : null,
    ...(state.lastSuccess && snapshot?.site === site && {report: snapshot.report, regionalActions: snapshot.regionalActions})};
}
