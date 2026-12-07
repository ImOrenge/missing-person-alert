import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import express from "express";
import type {AddressInfo} from "node:net";
import * as admin from "firebase-admin";
import {closedTransition, snapshotClosure, stillClosed} from "./closure";
import {
  buildNotificationContent,
  deliverNotificationTask,
  materializeNotificationEvent,
  subscriptionMatchesEvent,
} from "./dispatcher";
import {projectShare, registerShareStatus} from "../share/status";
import {renderSharePage} from "../share/renderSharePage";

const id = "fixture";
const active = {
  name: "가상인물",
  source: "api",
  status: "active",
  seoVisible: true,
  missingDate: "2018-01-01",
  visibility: {public: true, shareable: true},
  location: {address: "서울특별시 비공개주소"},
  photo: "https://www.safe182.go.kr/api/lcm/imgView.do?msspsnIdntfccd=" + id,
};
const removed = {...active, status: "found", foundReason: "official_source_removed", seoVisible: false};
const now = Date.now();
const fresh = {lastSnapshotComplete: true, lastCheckedAt: {toMillis: () => now - 1000}};

test("only public-to-unavailable transitions close, with no inference of discovery", () => {
  for (const after of [
    removed,
    undefined,
    {...active, visibility: {public: false}},
    {...active, seoVisible: false},
  ]) {
    assert.equal(closedTransition(active, after), true);
    assert.equal(stillClosed(after), true);
    assert.equal(closedTransition(removed, after), false);
  }
  assert.equal(closedTransition(active, active), false);
  assert.equal(stillClosed(active), false);
  assert.equal(closedTransition(undefined, removed), false);
  for (const type of ["case_found", "case_closed"]) {
    const content = buildNotificationContent({type, caseId: id});
    assert.equal(content.link, "/shares");
    assert.doesNotMatch(JSON.stringify(content), /발견|가상인물|fixture/);
    assert.match(content.body, /전단지/);
    assert.equal(
      subscriptionMatchesEvent({pushEnabled: true, userId: "wrong", caseIds: [id]}, {type, caseId: id}),
      false,
    );
  }
});

test("share status separates withdrawal from temporary uncertainty and never releases stale metadata", () => {
  const current = projectShare(id, active, false, {}, fresh, now);
  assert.equal(current.status.flyerAllowed, true);
  assert.equal(current.preview?.photo, null);
  assert.equal(current.status.photoAllowed, false);
  const flyerOnly = projectShare(id, active, false, {flyerPhotosEnabled: true}, fresh, now);
  assert.equal(flyerOnly.status.photoAllowed, true);
  assert.equal(flyerOnly.preview?.photo, null);
  const previewOnly = projectShare(id, active, false, {photosEnabled: true, flyerPhotosEnabled: false}, fresh, now);
  assert.equal(previewOnly.status.photoAllowed, false);
  assert.equal(previewOnly.preview?.photo, active.photo);
  assert.equal(projectShare(id, active, false, {photosEnabled: true}, fresh, now).status.photoAllowed, true);
  assert.doesNotMatch(JSON.stringify(current), /비공개주소/);
  assert.equal(projectShare(id, active, false, {photosEnabled: true}, fresh, now).preview?.photo, active.photo);
  assert.equal(projectShare(id, active, false, {flyer: true}, fresh, now).status.flyerState, "unknown");
  assert.equal(
    projectShare(id, {...active, visibility: {...active.visibility, flyer: false}}, false, {}, fresh, now).status
      .flyerState,
    "closed",
  );
  for (const row of [
    projectShare(id, removed, false, {}, fresh, now),
    projectShare(id, active, true, {}, fresh, now),
  ]) {
    assert.equal(row.status.state, "closed");
    assert.doesNotMatch(JSON.stringify(row), /가상인물|imgView/);
  }
  for (const row of [
    projectShare(id, undefined, false, {}, fresh, now),
    projectShare(id, active, false, {paused: true}, fresh, now),
    projectShare(id, active, false, {}, fresh, now + 91 * 60000),
    projectShare(id, active, false, {}, undefined, now),
  ]) {
    assert.equal(row.status.state, "unknown");
    assert.equal(row.status.flyerAllowed, false);
    assert.equal(row.preview, undefined);
    assert.equal(row.status.name, undefined);
  }
});

test(
  "local Firestore closure lifecycle, history endpoint and mocked push delivery",
  {skip: !/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || "")},
  async (t) => {
    admin.initializeApp({projectId: "demo-closure"});
    const db = admin.firestore();
    const messages: any[] = [];
    admin.messaging().sendEachForMulticast = async (payload) => {
      messages.push(payload);
      return {successCount: 1, failureCount: 0, responses: [{success: true, messageId: "fake"}]};
    };
    process.env.NOTIFICATION_DELIVERY_ENABLED = "true";
    const app = express();
    app.use(express.json());
    registerShareStatus(app, db);
    app.use(renderSharePage);
    const server = app.listen(0, "127.0.0.1");
    await new Promise<void>((resolve) => server.once("listening", resolve));
    t.after(async () => {
      server.close();
      server.closeAllConnections();
      await db.terminate();
      await admin.app().delete();
    });
    const url = "http://127.0.0.1:" + (server.address() as AddressInfo).port + "/api/v2/shares/status";
    const post = (ids: string[]) =>
      fetch(url, {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify({ids})});
    const caseId = randomUUID();
    const subject = db.doc("missingPersons/" + caseId);
    await db.doc("runtimeConfig/reporting").set({reports_notifications_enabled: true});
    await db
      .doc("syncMetadata/safe182MissingPersons")
      .set({lastSnapshotComplete: true, lastCheckedAt: new Date(Date.now() - 1000)});
    await subject.set(active);
    assert.equal((await post(["bad/id"])).status, 400);
    assert.equal((await post(Array(51).fill(caseId))).status, 400);
    const result = await post([caseId]);
    assert.match(result.headers.get("cache-control")!, /no-store/);
    assert.equal(((await result.json()) as any).items[0].state, "active");
    const preview = () => fetch(new URL("/share/" + caseId, url));
    const activePreview = await preview();
    assert.equal(activePreview.status, 200);
    assert.match(activePreview.headers.get("cache-control")!, /no-store/);
    assert.match(await activePreview.text(), /가상인물/);
    await db.doc("displayHolds/" + caseId).set({reason: "test"});
    const heldPreview = await preview();
    assert.equal(heldPreview.status, 410);
    assert.doesNotMatch(await heldPreview.text(), /가상인물/);
    assert.equal(((await (await post([caseId])).json()) as any).items[0].state, "closed");
    const sub = db.doc("notificationSubscriptions/" + randomUUID());
    await db.doc("userTokens/" + sub.id).set({tokens: {a: {token: "fixture-token"}}});
    async function close(sourceEvent: string) {
      await sub.set({caseIds: [caseId], pushEnabled: true});
      await subject.set(removed);
      await Promise.all([
        snapshotClosure(db, caseId, sourceEvent, true),
        snapshotClosure(db, caseId, sourceEvent, true),
      ]);
      assert.deepEqual((await sub.get()).get("caseIds"), []);
    }
    await close("first");
    const events = () => db.collection("notificationEvents").where("caseId", "==", caseId).get();
    const first = await events();
    assert.equal(first.size, 1);
    const makeTask = async (eventId: string) => {
      const deliveries: any[] = [];
      await materializeNotificationEvent(db, eventId, async (e, d) => {
        deliveries.push({eventId: e, deliveryId: d});
      });
      assert.equal(deliveries.length, 1);
      return () => deliverNotificationTask.run({data: deliveries[0]} as any);
    };
    const deliver = await makeTask(first.docs[0].id);
    await subject.set(active);
    await deliver();
    assert.equal(messages.length, 0);
    await close("second");
    const next = await events();
    assert.equal(next.size, 2);
    const send = await makeTask(next.docs.find((doc) => doc.id !== first.docs[0].id)!.id);
    await send();
    await send();
    assert.equal(messages.length, 1);
    assert.equal(messages[0].data.link, "/shares");
    assert.match(messages[0].webpush.fcmOptions.link, /^https:\/\/.+\/shares$/);
    await subject.set(active);
    await close("third");
    const last = (await events()).docs.find((doc) => !next.docs.some((prior) => prior.id === doc.id))!;
    const disabled = await makeTask(last.id);
    await sub.update({pushEnabled: false});
    await disabled();
    assert.equal(messages.length, 1);
  },
);
