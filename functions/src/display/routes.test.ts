import {test} from "node:test";
import assert from "node:assert/strict";
import express from "express";
import axios, {AxiosError} from "axios";
import sharp from "sharp";
import {AddressInfo} from "node:net";
import {candidate, koreanDay, officialPhoto, order, parseOptions, project, sourceDeadline, yearsSince} from "./policy";
import {registerDisplayRoutes} from "./routes";

const person = {
  source: "api",
  status: "active",
  seoVisible: true,
  visibility: {public: true, shareable: true},
  name: "가상 예시",
  age: 44,
  ageAtMissing: 12,
  location: {address: "서울특별시 강남구 비공개 상세 주소", lat: 37},
  photo: "https://www.safe182.go.kr/api/lcm/imgView.do?msspsnIdntfccd=12",
  missingDate: "2000-02-29T00:00:00.000Z",
  description: "비공개 원문",
};
const sync = {lastSnapshotComplete: true, lastCheckedAt: {toMillis: () => Date.now() - 10_000}};

test("Korean midnight, leap anniversaries and strict filters", () => {
  assert.equal(koreanDay(Date.parse("2025-02-27T15:00Z")), "2025-02-28");
  assert.equal(yearsSince("2024-02-29", "2025-02-27"), 0);
  assert.equal(yearsSince("2024-02-29", "2025-02-28"), 1);
  assert.equal(yearsSince("2024-02-29", "2028-02-28"), 3);
  for (const invalid of [
    {region: "unknown"},
    {size: "31"},
    {years: ["1"]},
    {feed: "bad"},
    {page: "0"},
    {channel: "__proto__"},
  ]) {
    assert.equal(parseOptions({channel: "board", ...invalid}), null);
  }
  assert.equal(sourceDeadline({...sync, lastSnapshotComplete: false}, Date.now()), 0);
  assert.ok(
    sourceDeadline({...sync, lastCheckedAt: {toMillis: () => Date.now() - 91 * 60_000}}, Date.now()) < Date.now()
  );
});

test("deny incomplete permissions and omit sensitive data, current age and original photo URL", () => {
  for (const patch of [
    {status: "found"},
    {source: "user"},
    {seoVisible: false},
    {visibility: {public: true}},
    {visibility: {public: true, shareable: false}},
    {missingDate: "2019-02-29"},
  ]) {
    assert.equal(candidate("12", {...person, ...patch}), null);
  }
  assert.equal(officialPhoto("12", {photo: person.photo + "&redirect=elsewhere"}), null);
  assert.equal(officialPhoto("13", person), null);
  const row = candidate("12", person)!;
  const item = project(row, person, "widget", "2026-01-01", false);
  assert.equal(item.photoUrl, null);
  assert.equal(item.age, "12");
  assert.match(item.region, /강남구/);
  assert.doesNotMatch(JSON.stringify(item), /비공개|safe182|44/);
});

test("daily rotation reaches beyond 5000, no duplicate slots, board 4:1 and widget 2:1", () => {
  const old = Array.from({length: 5004}, (_, i) => ({...candidate("12", person)!, id: String(i)}));
  const spotlight = parseOptions({channel: "spotlight"})!;
  const seen = new Set<string>();
  for (let i = 0; i < 8; i++) {
    const day = "2026-01-0" + (i + 1);
    const ordered = order(old, spotlight, day, false);
    assert.equal(ordered.length, 5004);
    for (const row of ordered.slice(0, 3)) seen.add(row.id);
  }
  assert.equal(seen.size, 24);
  const rows = [...old.slice(0, 4), ...old.slice(4, 12).map((row) => ({...row, date: "2025-11-20"}))];
  const board = parseOptions({channel: "board"})!;
  assert.equal(order(rows, board, "2026-01-01", false).length, 0);
  assert.equal(order(rows, board, "2026-01-01", true)[4].date, "2000-02-29");
  assert.equal(order(rows, {...board, channel: "widget"}, "2026-01-01", true)[2].date, "2000-02-29");
});

test("legacy latest widget includes long cases by date and rejects invalid dates", () => {
  const widget = parseOptions({channel: "widget", feed: "latest"})!;
  assert.equal(parseOptions({channel: "board", feed: "latest"}), null);
  const rows = ["2008-01-01", "2025-12-01", "2030-01-01", "2015-02-01"].map((date, i) => ({
    ...candidate("12", person)!,
    id: String(i),
    date,
  }));
  assert.deepEqual(
    order(rows, widget, "2026-01-01", false).map((r) => r.id),
    ["1", "3", "0"]
  );
  assert.deepEqual(
    order(rows, {...widget, years: "10"}, "2026-01-01", false).map((r) => r.id),
    ["3", "0"]
  );
});

test("HTTP rechecks holds, controls, photo permissions and source even with warm candidate cache", async (t) => {
  const docs = new Map<string, any>([
    ["missingPersons/12", person],
    ["syncMetadata/safe182MissingPersons", sync],
  ]);
  const snap = (key: string) => ({id: key.split("/")[1], exists: docs.has(key), data: () => docs.get(key)});
  const db = {
    doc: (path: string) => path,
    getAll: async (...args: string[]) => args.slice(0, -1).map(snap),
    collection: (name: string) => ({
      select() {
        return this;
      },
      where() {
        return this;
      },
      orderBy() {
        return this;
      },
      limit() {
        return this;
      },
      async get() {
        const rows = [...docs.keys()].filter((key) => key.startsWith(name + "/")).map(snap);
        return {size: rows.length, docs: rows};
      },
    }),
  };
  const app = express();
  registerDisplayRoutes(app, db as any);
  const server = app.listen(0, "127.0.0.1");
  t.after(() => {
    server.close();
  });
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const url = "http://127.0.0.1:" + (server.address() as AddressInfo).port + "/api/v2/display/";
  const get = (path: string) => fetch(url + path);
  const feed = async () => (await (await get("feed?channel=board")).json()) as any;
  assert.equal((await feed()).state, "photos-disabled");
  const flyer = "case/12?channel=flyer";
  const flyerData = "case/12/data?channel=flyer";
  const textOnly = await (await get(flyerData)).json() as any;
  assert.equal(textOnly.item.photoUrl, null);
  assert.equal(textOnly.item.photoDisabled, true);
  assert.equal(textOnly.item.detailUrl, "/api/v2/display/" + flyer);
  assert.equal((await get("feed?channel=flyer")).status, 400);
  const photoPath = "case/12/photo?channel=flyer";
  const photoUrl = async () => ((await (await get(flyerData)).json()) as any).item.photoUrl;
  docs.set("displayControls/global", {flyerPhotosEnabled: true});
  assert.equal(await photoUrl(), "/api/v2/display/" + photoPath);
  assert.equal((await feed()).state, "photos-disabled");
  const jpeg = await sharp({create: {width: 8, height: 8, channels: 3, background: "white"}}).jpeg().toBuffer();
  let attempts = 0;
  const upstream = t.mock.method(axios, "get", async () => {
    if (++attempts === 1) throw new AxiosError("connection reset", "ECONNRESET");
    return {data: jpeg};
  });
  assert.equal((await get(photoPath)).status, 200);
  assert.equal(attempts, 2);
  upstream.mock.mockImplementation(async () => {
    attempts++;
    throw new AxiosError("timeout", "ETIMEDOUT");
  });
  assert.equal((await get(photoPath)).status, 503);
  assert.equal(attempts, 4);
  upstream.mock.mockImplementation(async () => {
    docs.set("displayControls/global", {flyerPhotosEnabled: false});
    return {data: jpeg};
  });
  assert.equal((await get(photoPath)).status, 410);
  docs.set("displayControls/global", {flyerPhotosEnabled: true});
  assert.equal((await get("case/12/photo?channel=widget")).status, 410);
  docs.set("missingPersons/12", {...person, visibility: {...person.visibility, photo: false}});
  assert.equal(await photoUrl(), null);
  assert.equal((await get(photoPath)).status, 410);
  docs.set("missingPersons/12", person);
  for (const value of [false, null, "true"]) {
    docs.set("displayControls/global", {photosEnabled: true, flyerPhotosEnabled: value});
    assert.equal(await photoUrl(), null);
    assert.equal((await get(photoPath)).status, 410);
  }
  docs.set("displayControls/global", {photosEnabled: true});
  assert.equal(await photoUrl(), "/api/v2/display/" + photoPath);
  docs.set("displayControls/global", {flyer: true, photosEnabled: true});
  for (const path of [flyer, flyerData, "case/12/photo?channel=flyer"]) assert.equal((await get(path)).status, 410);
  docs.set("displayControls/global", {});
  docs.set("missingPersons/12", {...person, visibility: {...person.visibility, flyer: false}});
  assert.equal((await get(flyer)).status, 410);
  docs.set("missingPersons/12", person);
  docs.set("displayControls/global", {photosEnabled: true});
  const data = await feed();
  assert.equal(data.items.length, 1);
  assert.ok(Date.parse(data.expiresAt) - Date.parse(data.checkedAt) <= 120000);
  const detail = "case/12?channel=board";
  const response = await get(detail);
  assert.match(response.headers.get("cache-control")!, /no-store/);
  assert.doesNotMatch(await response.text(), /가상 예시/);
  assert.equal((await get("case/12/data?channel=board")).status, 200);
  docs.set("displayHolds/12", {});
  assert.equal((await get(flyer)).status, 410);
  assert.equal((await feed()).items.length, 0);
  for (const path of [detail, "case/12/data?channel=board", "case/12/photo?channel=board"]) {
    assert.equal((await get(path)).status, 410);
  }
  docs.delete("displayHolds/12");
  docs.set("displayControls/global", {holdRevision: 2, photosEnabled: true});
  assert.equal((await feed()).items.length, 1);
  docs.set("displayControls/global", {board: true, photosEnabled: true});
  assert.equal((await feed()).state, "paused");
  assert.equal((await get(detail)).status, 410);
  docs.set("displayControls/global", {paused: true});
  assert.equal((await get("case/12?channel=widget")).status, 410);
  docs.delete("displayControls/global");
  docs.delete("syncMetadata/safe182MissingPersons");
  assert.equal((await get("feed?channel=widget")).status, 503);
  assert.equal((await get("case/12?channel=widget")).status, 503);
});
