import {test} from "node:test";
import assert from "node:assert/strict";
import {Timestamp, type Firestore} from "firebase-admin/firestore";
import {getPublicSnapshot} from "./publicSnapshot";
import {getFinderIndex} from "./search/official-cases";
import {revisionCache} from "./revisionCache";
import {SYNC_PATH} from "./syncHealth";

test("pages, map and finder share a scan and read one fresh metadata document on a warm hit", async () => {
  const row = {source: "api", status: "active", seoVisible: true, contact: "private"};
  const records: Record<string, any> = {
    one: {...row, missingDate: "2025-01-01", updatedAt: Timestamp.fromMillis(200),
      photo: "https://www.safe182.go.kr/api/lcm/imgView.do?msspsnIdntfccd=one"},
    two: {...row, missingDate: "2026-01-01", updatedAt: Timestamp.fromMillis(100),
      visibility: {photo: false}, photo: "https://www.safe182.go.kr/api/lcm/imgView.do?msspsnIdntfccd=two"},
    closed: {...row, status: "found"},
    hidden: {...row, visibility: {searchable: false}},
  };
  const state = {publicationChangedAt: Timestamp.fromMillis(1), lastCheckedAt: Timestamp.fromMillis(10),
    lastSnapshotComplete: true};
  let reads = 0, scans = 0;
  const db = {
    doc(path: string) {
      assert.equal(path, SYNC_PATH);
      return {get: async () => {reads++; return {data: () => state};}};
    },
    collection(name: string) {
      assert.equal(name, "missingPersons");
      return {
        where(...args: unknown[]) {assert.deepEqual(args, ["seoVisible", "==", true]); return this;},
        select(...fields: string[]) {
          for (const field of ["photo", "visibility", "location.lat", "sourceTrace.firstIngestedAt"]) {
            assert.ok(fields.includes(field));
          }
          assert.ok(!fields.includes("contact"));
          return this;
        },
        orderBy() {return this;},
        limit() {return this;},
        async get() {
          scans++;
          const docs = Object.entries(records).map(([id, data]) => ({id, data: () => data}));
          return {docs, size: docs.length};
        },
      };
    },
  } as unknown as Firestore;

  const [page, finder] = await Promise.all([getPublicSnapshot(db), getFinderIndex(db)]);
  assert.equal(scans, 1);
  assert.deepEqual(page.persons.map(p => p.id), ["two", "one"]);
  assert.deepEqual(page.api.map(p => p.id), ["one", "two"]);
  assert.deepEqual([...finder.keys()], ["one", "two"]);
  assert.equal(finder.get("one")?.item.photoUrl, "/api/public/case-photo/one");
  assert.equal(page.api[0].photo, "/api/public/case-photo/one");
  assert.equal(page.api[1].photo, null);
  assert.equal(page.persons[0].photo, null);
  assert.equal(finder.get("two")?.item.photoUrl, null);
  assert.doesNotMatch(JSON.stringify([page.api, page.persons, [...finder.values()]]), /private|imgView/);

  const coldReads = reads;
  state.lastCheckedAt = Timestamp.fromMillis(20);
  const warm = await getPublicSnapshot(db);
  assert.equal(warm.hit, true);
  assert.equal(warm.checkedAt?.getTime(), 20);
  assert.equal(reads, coldReads + 1);
  assert.equal(await getFinderIndex(db), finder);
  assert.equal(reads, coldReads + 2);
  assert.equal(scans, 1);

  records.one.status = "found";
  state.publicationChangedAt = Timestamp.fromMillis(2);
  assert.equal((await getFinderIndex(db)).has("one"), false);
  assert.deepEqual((await getPublicSnapshot(db)).api.map(p => p.id), ["two"]);
  assert.equal(scans, 2);
});

test("delayed metadata and scan responses cannot restore an older publication", async () => {
  for (const delay of ["metadata", "scan"]) {
    let release!: () => void;
    const pending = new Promise<void>(resolve => {release = resolve;});
    let revision = "before", scans = 0;
    const read = async () => {
      const seen = revision;
      if (seen === "before" && delay === "metadata") await pending;
      return seen;
    };
    const load = revisionCache(async () => {
      scans++;
      const seen = revision;
      if (seen === "before" && delay === "scan") await pending;
      return seen;
    });
    const slow = load(read);
    await Promise.resolve();
    revision = "after";
    assert.equal((await load(read)).value, "after");
    release();
    assert.equal((await slow).value, "after");
    assert.equal((await load(read)).value, "after");
    assert.equal(scans, delay === "metadata" ? 1 : 2);
  }
});

test("failed verification discards the scan and expired entries must be verified again", async () => {
  let scans = 0, reads = 0;
  const load = revisionCache(async () => ++scans);
  const read = async () => {
    if (++reads === 2) throw Error("unavailable");
    return "same";
  };
  await assert.rejects(load(read), /unavailable/);
  assert.deepEqual(await load(read), {value: 2, hit: false});
  assert.deepEqual(await load(read), {value: 2, hit: true});
  assert.equal(reads, 5);
  const expired = revisionCache(async () => ++scans, 0);
  await expired(read);
  assert.deepEqual(await expired(read), {value: 4, hit: false});
  assert.equal(reads, 9);
});
