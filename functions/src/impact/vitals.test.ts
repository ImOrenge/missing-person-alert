import {test} from "node:test";
import assert from "node:assert/strict";
import express from "express";
import type {AddressInfo} from "node:net";
import {parseVitals, registerVitals, summarizeVitals} from "./vitals";

test("only bounded viewport and grade enums are accepted", () => {
  for (const input of [null, {}, {screen: "small", grades: {}}, {screen: "390", grades: {CLS: "good"}},
    {screen: "small", grades: {CLS: 0.03}}, {screen: "small", grades: {url: "good"}},
    {screen: "small", grades: {LCP: "good"}, uid: "sensitive"}]) assert.equal(parseVitals(input), null);
});

test("the public route only merges increments and rejects cross-site writes", async t => {
  const app = express();
  app.use(express.json());
  const writes: any[] = [];
  registerVitals(app, {collection: (collection: string) => ({doc: (date: string) => ({
    set: (data: unknown, options: unknown) => writes.push({collection, date, data, options}),
  })})} as any);
  const server = app.listen(0, "127.0.0.1");
  t.after(() => {server.close();});
  await new Promise<void>(resolve => server.once("listening", resolve));
  const url = "http://127.0.0.1:" + (server.address() as AddressInfo).port + "/api/public/metrics/vitals";
  const send = (suffix = "", site = "same-origin") => fetch(url + suffix, {
    method: "POST", headers: {"Content-Type": "application/json", "Sec-Fetch-Site": site},
    body: JSON.stringify({screen: "small", grades: {LCP: "good", CLS: "needs-improvement"}}),
  });
  assert.equal((await send("?private=1")).status, 400);
  assert.equal((await send("", "cross-site")).status, 400);
  assert.equal((await send()).status, 204);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].collection, "seoMetrics");
  assert.match(writes[0].date, /^\d{4}-\d{2}-\d{2}$/);
  assert.deepEqual(writes[0].options, {merge: true});
  assert.deepEqual(Object.keys(writes[0].data.vitals.small.CLS), ["needs-improvement"]);
  assert.deepEqual(Object.keys(writes[0].data.vitals.small.LCP), ["good"]);
});

test("admin totals combine days, ignore unknown fields and distinguish unavailable metrics", () => {
  const rows = summarizeVitals([{}, {vitals: {small: {LCP: {good: 3, poor: -1, url: "secret"}}}},
    {vitals: {small: {LCP: {good: 1, "needs-improvement": 2}}}}]);
  assert.equal(rows.length, 6);
  assert.deepEqual(rows[0], {screen: "small", name: "LCP", good: 4, improve: 2, poor: 0});
  assert.deepEqual(rows[5], {screen: "large", name: "CLS", good: 0, improve: 0, poor: 0});
});
