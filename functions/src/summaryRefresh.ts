import {Timestamp, type DocumentData, type Firestore} from "firebase-admin/firestore";

// Compare server versions at full precision. A generation or commit timestamp
// could include writes that the earlier collection query never saw.
function covers(summary: DocumentData | undefined, version: Timestamp) {
  const read = summary?.sourceReadTime;
  return read instanceof Timestamp && (read.seconds > version.seconds ||
    (read.seconds === version.seconds && read.nanoseconds >= version.nanoseconds));
}

export function createSummaryRefresh(db: Firestore, scan: () => Promise<DocumentData & {sourceReadTime: Timestamp}>) {
  const ref = db.doc("stats/summary");
  let pending: Promise<DocumentData> | undefined;

  async function rebuild() {
    const next = await scan();
    // A concurrent instance can publish a newer result while this scan runs.
    // Only lock the single summary document, never the source collection.
    return db.runTransaction(async tx => {
      const current = (await tx.get(ref)).data();
      if (current && covers(current, next.sourceReadTime)) return current;
      tx.set(ref, next);
      return next;
    });
  }

  async function ensureCurrent(version: Timestamp) {
    const current = (await ref.get()).data();
    return current && covers(current, version) ? current : rebuild();
  }

  return async (version?: Timestamp) => {
    // Manual refreshes and deletions have no reliable after.updateTime.
    if (!version) return rebuild();
    while (pending) {
      const result = await pending;
      if (covers(result, version)) return result;
    }
    pending = ensureCurrent(version).finally(() => {pending = undefined;});
    return pending;
  };
}
