import {test} from "node:test";
import assert from "node:assert/strict";
import {Timestamp, type Firestore} from "firebase-admin/firestore";
import {createSummaryRefresh} from "./summaryRefresh";

const version = (n: number) => new Timestamp(100, n * 1000);

function fixture() {
  let summary: Record<string, unknown> | undefined = {updatedAt: Timestamp.now()};
  const counts = {reads: 0, writes: 0};
  const ref = {get: async () => {counts.reads++; return {data: () => summary};}};
  const db = {
    doc(path: string) {assert.equal(path, "stats/summary"); return ref;},
    runTransaction: async (action: Function) => action({
      get: (target: unknown) => {assert.equal(target, ref); return ref.get();},
      set: (target: unknown, data: Record<string, unknown>) => {
        assert.equal(target, ref);
        counts.writes++;
        summary = data;
      },
    }),
  } as unknown as Firestore;
  return {db, counts};
}

test("one scan covers a burst and subsequent instances can skip covered writes", async () => {
  const {db, counts} = fixture();
  let scans = 0;
  const scan = async () => ({sourceReadTime: version(20), scans: ++scans});
  const refresh = createSummaryRefresh(db, scan);
  await Promise.all(Array.from({length: 80}, (_, i) => refresh(version(1 + i % 20))));
  assert.deepEqual(counts, {reads: 2, writes: 1});
  await createSummaryRefresh(db, scan)(version(20));
  assert.equal(scans, 1);
  assert.equal(counts.reads, 3);
});

test("a write after the query needs another scan even within the same millisecond", async () => {
  const {db, counts} = fixture();
  let scans = 0;
  const refresh = createSummaryRefresh(db, async () => ({
    sourceReadTime: version(++scans), updatedAt: Timestamp.now(),
  }));
  await Promise.all([refresh(version(1)), refresh(version(2)), refresh(version(2))]);
  assert.equal(scans, 2);
  assert.equal(counts.writes, 2);
});

test("deletes and manual rebuilds always scan, and a late older result cannot overwrite them", async () => {
  const {db, counts} = fixture();
  let finish!: () => void;
  const running = new Promise<void>(resolve => {finish = resolve;});
  const slow = createSummaryRefresh(db, async () => {
    await running;
    return {sourceReadTime: version(1), total: 3};
  });
  const stale = slow(version(1));
  await Promise.resolve();
  let scans = 0;
  const refresh = createSummaryRefresh(db, async () => ({sourceReadTime: version(2 + scans++), total: 2}));
  await refresh();
  await refresh();
  finish();
  assert.equal((await stale).total, 2);
  assert.equal(scans, 2);
  assert.equal(counts.writes, 2);
});

test("a failed scan leaves the next trigger free to retry", async () => {
  const {db, counts} = fixture();
  let attempts = 0;
  const refresh = createSummaryRefresh(db, async () => {
    if (++attempts === 1) throw Error("unavailable");
    return {sourceReadTime: version(2)};
  });
  await assert.rejects(refresh(version(1)), /unavailable/);
  await refresh(version(1));
  assert.equal(counts.writes, 1);
});
