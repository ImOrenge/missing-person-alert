import assert from "node:assert/strict";
import type {AddressInfo} from "node:net";
import {test, type TestContext} from "node:test";
import express from "express";
import {Timestamp, type Firestore} from "firebase-admin/firestore";
import {registerPublicSearchRoutes} from "./routes";

const person = {
  source: "api", status: "active", seoVisible: true, name: "김예시",
  missingDate: "2020-01-01", location: {address: "서울특별시 강남구 비공개주소 123호"},
  contact: "비공개번호", description: "네이비 바지와 백팩",
};

// Keep the publication revision fixed so privacy tests exercise a genuinely stale index.
async function fixture(t: TestContext) {
  const records = new Map<string, Record<string, unknown>>([
    ["runtimeConfig/reporting", {reports_public_indexing_enabled: true}],
    ["missingPersons/901", person],
    ["missingPersons/902", {...person, name: "김예시가", missingDate: "2024-04-02"}],
    ["missingPersons/903", {...person, name: "김예시나", missingDate: "2024-04-02"}],
  ]);
  const failures = new Set<string>();
  const snap = (path: string) => {
    const data = records.get(path);
    return {id: path.split("/")[1], exists: !!data, data: () => data, get: (key: string) => data?.[key]};
  };
  const doc = (path: string) => ({path, get: async () => snap(path)});
  const db = {
    doc,
    getAll: async (...refs: Array<{path?: string}>) => refs.flatMap(ref => ref.path ? [snap(ref.path)] : []),
    collection(name: string) {
      let after = "", limit = Infinity;
      const predicates: Array<(path: string) => boolean> = [];
      return {
        doc: (id: string) => doc(name + "/" + id),
        where(field: string, op: string, value: unknown) {
          assert.equal(op, "==");
          predicates.push(path => records.get(path)?.[field] === value);
          return this;
        },
        select() {return this;},
        orderBy() {return this;},
        limit(n: number) {limit = n; return this;},
        startAfter(last: {id: string}) {after = last.id; return this;},
        async get() {
          if (failures.has(name)) throw new Error("simulated source outage");
          const docs = [...records.keys()].sort()
            .filter(path => path.startsWith(name + "/") && path > name + "/" + after && predicates.every(p => p(path)))
            .slice(0, limit).map(snap);
          return {docs, size: docs.length};
        },
      };
    },
  };
  const app = express();
  app.use(express.json());
  registerPublicSearchRoutes(app, db as unknown as Firestore);
  const server = app.listen(0, "127.0.0.1");
  t.after(() => {server.close();});
  await new Promise<void>(resolve => server.once("listening", resolve));
  const url = "http://127.0.0.1:" + (server.address() as AddressInfo).port + "/api/search";
  const post = async (body: object, route = "query", status = 200) => {
    const response = await fetch(route === "home/region" ? url.replace(/search$/, route) : url + "/" + route, {
      method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(body),
    });
    assert.match(response.headers.get("cache-control")!, /no-store/);
    const json = await response.json() as any;
    assert.equal(response.status, status, JSON.stringify(json));
    return json;
  };
  return {records, failures, post, url};
}

test("unified HTTP search reaches beyond 500 records and paginates equal dates deterministically", async t => {
  const {records, post} = await fixture(t);
  for (let id = 100; id <= 600; id++) records.set("missingPersons/" + id, {...person, name: "다른이"});
  const filters = {q: "김 예시", tab: "cases", limit: 1};
  const first = await post(filters);
  assert.equal(first.total, 3);
  assert.equal(first.items[0].id, "901");
  assert.equal(first.page.hasMore, true);
  assert.doesNotMatch(JSON.stringify(first), /비공개/);
  assert.equal((await post({...filters, page: 2})).items[0].id, "902");
  const last = await post({...filters, page: 3});
  assert.equal(last.items[0].id, "903");
  assert.equal(last.page.hasMore, false);
  assert.equal((await post({...filters, sort: "date"})).items[0].id, "902");
  assert.equal((await post({q: "ㄱㅇㅅ 배낭", region: "서울시 강남", tab: "cases"})).total, 3);
  assert.equal((await post({region: "부산", tab: "cases"})).total, 0);
});

test("withdrawal removes stale suggestions and backfilled results do not repeat on the next page", async t => {
  const {records, post} = await fixture(t);
  const filters = {q: "김예시", tab: "cases", limit: 1};
  const before = await post(filters, "suggestions");
  assert.deepEqual(before.suggestions, [
    {id: "901", kind: "case", label: "김예시", regionLabel: "서울특별시 강남구", href: "/missing/901"},
  ]);
  records.set("missingPersons/901", {...person, visibility: {searchable: false}});
  const first = await post(filters);
  assert.equal(first.items[0].id, "902");
  assert.equal(first.total, 2);
  const second = await post({...filters, page: 2});
  assert.equal(second.items[0].id, "903");
  assert.equal(second.page.hasMore, false);
  records.delete("missingPersons/902");
  const after = await post({...filters, limit: 8}, "suggestions");
  assert.deepEqual(after.suggestions.map(item => item.id), ["903"]);
});

test("mixed results expose source counts and recheck both approved reports and linked cases", async t => {
  const {records, post} = await fixture(t);
  const report = {visibility: "public", status: "approved", title: "김예시 제보", publicLocationText: "서울 강남구"};
  records.set("publicReports/linked", {...report, caseId: "901"});
  records.set("publicReports/standalone", report);
  records.set("publicReports/pending", {...report, status: "pending"});
  records.set("newsArticles/article", {
    title: "서울 김예시 소식", link: "https://example.org/story", pubDate: "2025-05-01",
    expiresAt: Timestamp.fromMillis(Date.now() + 86400000),
  });
  const mixed = await post({q: "김예시", sort: "date"});
  assert.deepEqual(mixed.counts, {cases: 3, reports: 2, news: 1});
  assert.equal(mixed.items[0].kind, "news");
  assert.equal(mixed.total, 6);
  assert.deepEqual(mixed.unavailableSources, []);
  records.set("missingPersons/901", {...person, status: "found"});
  records.set("publicReports/standalone", {...report, visibility: "private"});
  assert.deepEqual((await post({q: "김예시", tab: "reports"})).items, []);
});

test("legacy GET projects corrected public fields and stops matching a previous name", async t => {
  const {records, url} = await fixture(t);
  const search = async () => {
    const response = await fetch(url + "?" + new URLSearchParams({q: "김예시", tab: "cases"}));
    assert.equal(response.status, 200);
    assert.match(response.headers.get("cache-control")!, /no-store/);
    return (await response.json() as any).items;
  };
  assert.equal((await search())[0].title, "김예시");
  records.set("missingPersons/901", {...person, name: "김 예시"});
  assert.equal((await search())[0].title, "김 예시");
  records.set("missingPersons/901", {...person, name: "다른이"});
  assert.deepEqual((await search()).map(item => item.id), ["902", "903"]);
});

test("unified search signals partial outages, fails a directly unavailable tab, and rejects sensitive input", async t => {
  const {failures, post} = await fixture(t);
  failures.add("newsArticles");
  const result = await post({q: "김예시"});
  assert.deepEqual(result.unavailableSources, ["news"]);
  assert.equal(result.items.length, 3);
  await post({q: "김예시", tab: "news"}, "query", 503);
  await post({q: "０１０-１２３４-５６７８"}, "suggestions", 400);
  await post({q: "김예시", region: "private@example.org"}, "query", 400);
  await post({q: "김예시", page: 0}, "query", 400);
});

test("home region limits previews, isolates districts and rechecks withdrawn and moved cases", async t => {
  const {records, post} = await fixture(t);
  const home = (district = "") => post({region: "seoul", district}, "home/region");
  const other = {...person, location: {address: "서울 강서구 비공개주소 123호"}, missingDate: "2025-01-01"};
  records.set("missingPersons/904", other);
  records.set("missingPersons/905", {...other, location: {address: "부산 강서구"}});
  const first = await home();
  assert.equal(first.order, "missingDate");
  assert.equal(first.total, 4);
  assert.equal(first.items.length, 3);
  assert.equal(first.items[0].id, "904");
  assert.deepEqual(first.districts, ["강남구", "강서구"]);
  assert.doesNotMatch(JSON.stringify(first), /비공개주소|비공개번호|123호/);
  assert.equal((await home("강서구")).total, 1);
  records.set("missingPersons/904", {...other, status: "found"});
  records.set("missingPersons/902", {...person, location: {address: "부산 강서구"}});
  const refreshed = await home();
  assert.equal(refreshed.total, 2);
  assert.deepEqual(refreshed.districts, ["강남구"]);
  assert.deepEqual((await home("강서구")).items, []);
  await post({region: "all"}, "home/region", 400);
  await post({region: "seoul", district: "상세주소 123호"}, "home/region", 400);
});

test("regional home prioritizes first ingestion over missing day without exposing internal timestamps", async t => {
  const {records, post} = await fixture(t);
  records.set("missingPersons/901", {...person, missingDate: "1999-12-01",
    sourceTrace: {firstIngestedAt: Timestamp.fromMillis(1700000000000)}});
  const result = await post({region: "seoul"}, "home/region");
  assert.equal(result.order, "firstIngested");
  assert.equal(result.items[0].id, "901");
  assert.equal(result.items[0].missingDate, "1999-12-01");
  assert.doesNotMatch(JSON.stringify(result.items), /firstIngested|sourceTrace/);
});
