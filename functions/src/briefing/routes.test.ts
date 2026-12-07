import {test} from "node:test";
import assert from "node:assert/strict";
import express from "express";
import {Timestamp} from "firebase-admin/firestore";
import {count, newTotals, period, registerBriefingRoutes} from "./routes";

const active = {
  source: "api",
  status: "active",
  seoVisible: true,
  location: {address: "서울특별시 종로구 비공개 주소"},
};
test("seven Korean calendar days include first midnight and separate ingestion from official withdrawal", () => {
  const now = Date.parse("2026-12-05T15:00:01Z");
  const {start, since, through} = period(now);
  assert.equal(since, "2026-11-30");
  assert.equal(through, "2026-12-06");
  const totals = newTotals();
  for (const time of [start, start - 1, now + 1])
    count(totals, {...active, sourceTrace: {firstIngestedAt: Timestamp.fromMillis(time)}}, start, now, "current");
  count(totals, {...active, location: null}, start, now, "current");
  count(totals, {...active, visibility: {public: false}}, start, now, "current");
  const removed = {
    ...active,
    status: "found",
    seoVisible: false,
    removedFromSourceAt: Timestamp.fromMillis(now),
    foundReason: "official_source_removed",
  };
  count(totals, removed, start, now, "removed");
  count(totals, {...removed, ...active}, start, now, "removed");
  count(totals, {...removed, foundReason: "other"}, start, now, "removed");
  assert.deepEqual(totals.seoul, {active: 3, added: 1, removed: 1});
  assert.deepEqual(totals.all, {active: 4, added: 1, removed: 1});
  assert.deepEqual(totals.busan, {active: 0, added: 0, removed: 0});
});

test("only anonymous counts leave the server, shared cache invalidates on source changes, incomplete imports fail closed", async (t) => {
  const sync = {lastCheckedAt: Timestamp.now(), lastSnapshotComplete: true, snapshotFingerprint: "first"};
  let summary: any,
    reads = 0;
  const rows = Array.from({length: 401}, (_, i) => ({id: i, data: () => active}));
  const source = {data: () => sync};
  const db = {
    doc: (path: string) => path,
    getAll: async () => [source, {data: () => summary}],
    runTransaction: async (fn: any) =>
      fn({
        get: async () => source,
        set: (_: any, data: any) => {
          summary = data;
        },
      }),
    collection: () => ({
      where: (field: string) => ({
        offset: 0,
        orderBy() {
          return this;
        },
        select() {
          return this;
        },
        limit() {
          return this;
        },
        startAfter(last: any) {
          this.offset = last.id + 1;
          return this;
        },
        async get() {
          reads++;
          const docs = field === "seoVisible" ? rows.slice(this.offset, this.offset + 400) : [];
          return {docs, size: docs.length};
        },
      }),
    }),
  };
  const app = express();
  registerBriefingRoutes(app, db as any);
  const server = app.listen(0, "127.0.0.1");
  t.after(() => {
    server.close();
  });
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const port = (server.address() as import("node:net").AddressInfo).port;
  const get = () => fetch("http://127.0.0.1:" + port + "/api/v2/briefing");
  const data: any = await (await get()).json();
  assert.equal(data.totals.seoul.active, 401);
  assert.doesNotMatch(JSON.stringify(data), /비공개|first/);
  await get();
  assert.equal(reads, 3);
  sync.snapshotFingerprint = "second";
  await get();
  assert.equal(reads, 6);
  sync.lastSnapshotComplete = false;
  assert.equal((await get()).status, 503);
});
