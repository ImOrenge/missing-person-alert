import {test} from "node:test";
import assert from "node:assert/strict";
import {officialUpdateKind, planOfficialSync, readPendingOfficialCases} from "./officialSync";

const item = (id: string, contentFingerprint = "same") => ({id, contentFingerprint});
const record = (id: string, fields = {}) => ({
  id,
  data: () => ({...item(id), source: "api", status: "active", ...fields}),
});

function projectedCollection(docs: ReturnType<typeof record>[]) {
  let scans = 0;
  const collection = {
    where(...args: unknown[]) {
      assert.deepEqual(args, ["seoVisible", "==", true]);
      return this;
    },
    select(...fields: string[]) {
      assert.deepEqual(fields.sort(), ["contentFingerprint", "foundReason", "source", "status"]);
      return this;
    },
    async get() {
      scans++;
      return {docs};
    },
  };
  return {collection: collection as any, scans: () => scans};
}

test("a complete changed poll scans once and only rereads changed or unlisted IDs", async () => {
  const incoming = Array.from({length: 1000}, (_, i) => item(String(i)));
  const db = projectedCollection(incoming.map(row => record(row.id)));
  incoming[542].contentFingerprint = "edited";
  const {pending, noLongerPublished} = await planOfficialSync(db.collection, incoming, true);
  assert.equal(db.scans(), 1);
  assert.deepEqual(pending, [incoming[542]]);
  assert.deepEqual(noLongerPublished, []);
  assert.equal(incoming.length, 1000);
});

test("hidden and new cases require a live read, only absent official cases are closed", async () => {
  const removed = {status: "found", foundReason: "official_source_removed"};
  const db = projectedCollection([
    record("stable"), record("reappeared", removed), record("absent"), record("other", {source: "report"}),
  ]);
  const incoming = [item("new"), item("stable"), item("hidden"), item("reappeared")];
  const {pending, noLongerPublished} = await planOfficialSync(db.collection, incoming, true);
  assert.deepEqual(noLongerPublished.map(doc => doc.id), ["absent"]);
  assert.deepEqual(pending.map(row => row.id), ["new", "hidden", "reappeared"]);
  const hidden = {visibility: {photo: false}, seoVisible: false, status: "private",
    sourceTrace: {firstIngestedAt: new Date(1)}, contentFingerprint: "old"};
  const tx = {getAll: async (...args: any[]) => {
    const {fieldMask} = args.pop();
    assert.deepEqual(args.map(ref => ref.id), ["new", "hidden", "reappeared"]);
    assert.deepEqual(fieldMask.sort(), [
      "contentFingerprint", "foundReason", "seoVisible", "source", "sourceTrace.firstIngestedAt", "status", "visibility",
    ]);
    return [{data: () => undefined}, record("hidden", hidden), record("reappeared", removed)];
  }};
  const snapshots = await readPendingOfficialCases(tx as any, pending as any);
  assert.deepEqual(snapshots.map((doc, i) => officialUpdateKind(doc.data(), pending[i].contentFingerprint, true)),
    ["update", "update", "restore"]);
});

test("partial polls skip the visibility scan and never authorize closures or restoration", async () => {
  const db = projectedCollection([record("absent")]);
  const incoming = [item("seen")];
  const {pending, noLongerPublished} = await planOfficialSync(db.collection, incoming, false);
  assert.equal(db.scans(), 0);
  assert.deepEqual(pending, incoming);
  assert.deepEqual(noLongerPublished, []);
  const former = record("seen", {status: "found", foundReason: "official_source_removed"});
  assert.equal(officialUpdateKind(former.data(), "same", false), "unchanged");
});
