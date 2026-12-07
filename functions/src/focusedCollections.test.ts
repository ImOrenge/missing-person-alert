import {test} from "node:test";
import assert from "node:assert/strict";
import {once} from "node:events";
import type {AddressInfo} from "node:net";
import express from "express";
import type {Firestore} from "firebase-admin/firestore";
import {toPublicMissingPerson} from "./missingPersonSeo";
import {elapsed, focusPaths, matchesFocus, parseFocus, registerFocusedCollections} from "./focusedCollections";

const base = {source: "api", status: "active", seoVisible: true, age: 65, missingDate: "2000-01-01",
  name: "가상인물", location: {address: "서울특별시 강서구 비공개주소 123호"}};
const person = (date: string) => toPublicMissingPerson("1", {...base, missingDate: date});
const today = "2025-02-28";

test("anniversaries use Korean days, inclusive leap anniversaries and exclusive Spotlight buckets", () => {
  const all = parseFocus("long-term", {}, today)!;
  assert.equal(elapsed(person("2024-02-29"), today), 1);
  assert.equal(elapsed(person("2024-02-28T15:00:00Z"), "2025-02-27"), 0);
  assert.equal(elapsed(person("2024-03-01T00:00:00+09:00"), today), 0);
  assert.equal(elapsed(person("2024-02-30"), today), null);
  assert.equal(elapsed(person("2030-01-01"), today), null);
  for (const [date, bucket] of [["2024-02-29","1"],["2020-02-28","5"],["2015-02-28","10"]]) {
    for (const years of ["1","5","10"]) assert.equal(matchesFocus(person(date), {...all, years}), years === bucket);
  }
  assert.equal(matchesFocus(person(""), all), false);
  assert.equal(parseFocus("elderly", {years:"5"}, today), null);
  assert.equal(parseFocus("long-term", {region:["seoul"]}, today), null);
});

test("older age uses public current age, independent of diagnosis and age at disappearance", () => {
  const senior = parseFocus("elderly", {}, today)!;
  for (const age of [null, 64, 65, 126]) {
    assert.equal(matchesFocus({...person(""), age, ageAtMissing: 70, type:"dementia"}, senior), age === 65);
  }
  assert.deepEqual(focusPaths([person("2001-01-01")], today), ["/missing/long-term","/missing/elderly"]);
  assert.deepEqual(focusPaths([], today), []);
});

test("HTTP filters preserve paging, recheck stale cards, omit held cases and fail closed", async t => {
  const records = new Map(["1","2","3","4"].map(id => [id, {...base, name:"테스트" + id}]));
  const snapshot = [...records].map(([id,data]) => toPublicMissingPerson(id,data));
  const held = new Set<string>();
  let fail = false;
  const db = {
    collection: () => ({select: () => ({get: async () => ({docs:[...held].map(id => ({id}))})})}),
    doc: (path: string) => path,
    getAll: async (...refs: string[]) => {
      if (fail) throw Error("unavailable");
      return refs.slice(0,-1).map(path => {
        const [collection,id] = path.split("/");
        return {exists: collection === "displayHolds" ? held.has(id) : records.has(id), data: () => records.get(id)};
      });
    },
  };
  const app = express();
  registerFocusedCollections(app, db as unknown as Firestore, async () => snapshot, 1);
  const server = app.listen(0,"127.0.0.1");
  t.after(() => {server.close();});
  await once(server,"listening");
  const get = (suffix:string) => fetch("http://127.0.0.1:" + (server.address() as AddressInfo).port + "/missing/" + suffix);
  const first = await get("long-term");
  assert.match(first.headers.get("x-robots-tag")!, /^index/);
  assert.match(first.headers.get("cache-control")!, /no-store/);
  assert.match(await first.text(), /테스트1/);
  records.delete("1");
  held.add("2");
  const filtered = await get("long-term?region=seoul&years=10");
  assert.match(filtered.headers.get("x-robots-tag")!, /^noindex/);
  const html = await filtered.text();
  assert.match(html, /테스트3/);
  assert.doesNotMatch(html, /테스트[12]|비공개주소|123호/);
  assert.match(html, /region=seoul&amp;years=10&amp;page=2/);
  assert.match(html, /\/participate\?region=seoul/);
  assert.match(html, /\/spotlight\?region=seoul&amp;years=10/);
  assert.match(html, /실종 후 \d+년 경과/);
  // Even before the revision changes, the replacement must not repeat on page two.
  assert.match(await (await get("long-term?region=seoul&years=10&page=2")).text(), /테스트4/);
  assert.match(await (await get("elderly")).text(), /테스트3/);
  assert.equal((await get("elderly?page=99")).status,404);
  assert.equal((await get("long-term?region=unknown")).status,400);
  const empty = await get("long-term?region=busan");
  assert.match(empty.headers.get("x-robots-tag")!, /^noindex/);
  assert.match(await empty.text(), /조건 초기화/);
  fail = true;
  const unavailable = await get("long-term");
  assert.equal(unavailable.status,503);
  assert.doesNotMatch(await unavailable.text(), /테스트/);
});
