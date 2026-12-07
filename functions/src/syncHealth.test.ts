import test from "node:test";
import {once} from "node:events";
import assert from "node:assert/strict";
import express from "express";
import type {AddressInfo} from "node:net";
import {adminSyncHealth, completeBaseline, monitorSync, publicSyncHealth, registerSyncHealth, SYNC_PATH} from "./syncHealth";
import {uniqueOfficialRows} from "./officialSync";
import {renderHomeSnapshot} from "./publicHome";

const now = Date.parse("2026-12-07T00:00:00Z");
const healthy = {lastSnapshotComplete: true, lastCheckedAt: {toMillis: () => now}, lastCollectedCount: 200};

test("legacy metadata, exact delay boundary and unknown clock", () => {
  assert.equal(publicSyncHealth(healthy, now + 75 * 60_000 - 1).status, "healthy");
  assert.equal(publicSyncHealth(healthy, now + 75 * 60_000).status, "delayed");
  assert.equal(publicSyncHealth(healthy, now - 1).status, "unknown");
  assert.equal(publicSyncHealth(undefined, now).status, "unknown");
  assert.equal(completeBaseline(healthy).lastCompleteCount, 200);
});

test("partial and failed imports retain the complete baseline without disclosing internal fields", () => {
  const state = {...completeBaseline(healthy), lastSnapshotComplete: false, lastCheckedAt: new Date(now + 1000),
    rawStoragePath:"private", lastRunId:"internal", lastAttemptCount:80, previousCompleteCount:200};
  const report = publicSyncHealth(state, now + 2000);
  assert.equal(report.status, "partial");
  assert.equal(report.completeAt, new Date(now).toISOString());
  assert.notEqual(report.checkedAt, report.completeAt);
  assert.deepEqual(Object.keys(report).sort(), ["checkedAt","completeAt","message","status"]);
  const html = renderHomeSnapshot([], new Date(now), null, report);
  assert.match(html,/data-sync-status="partial"/);
  assert.match(html,/https:\/\/www.safe182.go.kr/);
  assert.doesNotMatch(html,/private|internal/);
  assert.deepEqual(adminSyncHealth({...state,lastOutcome:"failed",lastReason:"empty"}, now + 80 * 60_000).issues,
    ["failed","stalled","count_drop","empty"]);
});

test("drop detection requires both the relative and absolute thresholds", () => {
  const issues = (previous:number, received:number) =>
    adminSyncHealth({...healthy, previousCompleteCount:previous,lastAttemptCount:received}, now).issues;
  assert.deepEqual(issues(40,30), ["count_drop"]);
  assert.deepEqual(issues(40,31), []);
  assert.deepEqual(issues(10,1), []);
});

test("watchdog persists incidents only on transitions, records recovery and separates scheduler heartbeat", async () => {
  const docs = new Map<string,any>();
  const db:any = {
    doc:(path:string)=>({path,collection:()=>({doc:()=>({path:'history/'+docs.size})})}),
    runTransaction:(fn:any)=>fn({
      get:({path}:any)=>({data:()=>docs.get(path)}),
      set:({path}:any,data:any)=>docs.set(path,{...docs.get(path),...data}),
    }),
  };
  docs.set(SYNC_PATH,{lastSnapshotComplete:false,lastOutcome:"failed",lastAttemptAt:new Date()});
  await monitorSync(db);
  assert.equal(docs.get("syncHealthAlerts/safe182").watchdogAt,undefined);
  await monitorSync(db,true);
  assert.ok(docs.get("syncHealthAlerts/safe182").watchdogAt);
  docs.set(SYNC_PATH,{lastSnapshotComplete:true,lastCheckedAt:new Date()});
  await monitorSync(db);
  assert.deepEqual([...docs.entries()].filter(([path])=>path.startsWith("history/")).map(([,row])=>row.key),["failed","healthy"]);
});

test("public status is uncached, unavailable reads return 503, admin history requires authorization",async () => {
  const app=express();
  let fail=false;
  registerSyncHealth(app,{doc:()=>({get:async()=>{if(fail) throw Error("private");return {data:()=>healthy};}})} as any,
    [(_req,res)=>{res.sendStatus(403);}]);
  const server=app.listen(0,"127.0.0.1");
  await once(server,"listening");
  try {
    const url="http://127.0.0.1:"+(server.address() as AddressInfo).port+"/api/";
    const response=await fetch(url+"public/sync-health");
    assert.equal(response.status,200);
    assert.match(response.headers.get("cache-control") || "",/no-store/);
    assert.equal((await fetch(url+"admin/sync-health")).status,403);
    assert.equal((await (await fetch(url+"public/sync-health?monitor=1")).json()).operational,false);
    fail=true;
    const unavailable=await fetch(url+"public/sync-health");
    assert.equal(unavailable.status,503);
    assert.doesNotMatch(await unavailable.text(),/private/);
  } finally {server.close();}
});

test("invalid identifiers never use names as keys or authorize bulk closures", () => {
  assert.deepEqual(uniqueOfficialRows([{msspsnIdntfccd:123}]), {rows:[{msspsnIdntfccd:"123"}],complete:true});
  assert.deepEqual(uniqueOfficialRows([{nm:"private",age:12},{msspsnIdntfccd:"a/b"},null]),{rows:[],complete:false});
  const duplicate=uniqueOfficialRows([{msspsnIdntfccd:"123"},{msspsnIdntfccd:123}]);
  assert.equal(duplicate.rows.length,1);
  assert.equal(duplicate.complete,false);
});
