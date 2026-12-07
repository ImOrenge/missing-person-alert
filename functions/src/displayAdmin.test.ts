import {test} from "node:test";
import assert from "node:assert/strict";
import type {AddressInfo} from "node:net";
import express from "express";
import {registerDisplayAdmin} from "./displayAdmin";

test("flyer photo permissions, inheritance and audit history", async (t) => {
  const settings: Record<string, unknown> = {photosEnabled: true};
  const audits: any[] = [];
  const snapshot = {get: (key: string) => settings[key], data: () => settings};
  const global = {path: "displayControls/global", get: async () => snapshot};
  const db = {
    doc: () => global,
    collection: () => ({get: async () => ({docs: []}), doc: () => ({})}),
    runTransaction: (run: Function) => run({
      get: global.get,
      set: (ref: unknown, patch: object, options: object) => {
        assert.equal(ref, global);
        assert.deepEqual(options, {merge: true});
        Object.assign(settings, patch);
      },
      create: (_ref: unknown, entry: object) => audits.push(entry),
    }),
  };
  const app = express();
  app.use(express.json());
  registerDisplayAdmin(app, db as any, (req, _res, next) => {
    const roles = req.get("role")!.split(",").map(role => [role, true]);
    Object.assign(req, {user: {uid: "test", ...Object.fromEntries(roles)}});
    next();
  });
  const server = app.listen(0, "127.0.0.1");
  t.after(() => {server.close();});
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const url = "http://127.0.0.1:" + (server.address() as AddressInfo).port + "/api/v2/admin/display";
  const get = async (role: string) => (await fetch(url, {headers: {role}})).json() as Promise<any>;
  const post = async (role: string, value: boolean, target = "flyerPhotosEnabled", reason = "review") =>
    (await fetch(url, {
      method: "POST",
      headers: {role, "Content-Type": "application/json"},
      body: JSON.stringify({target, value, reason}),
    })).status;
  const initial = await get("privacyOfficer");
  assert.equal(initial.controls.flyerPhotosEnabled, true);
  assert.equal(initial.flyerPhotosInherited, true);
  assert.equal(initial.canEnablePhotos, false);
  assert.equal(await post("viewer", false), 403);
  assert.equal(await post("privacyOfficer", true), 403);
  assert.equal(await post("privacyOfficer", true, "photosEnabled"), 403);
  assert.equal(await post("systemAdmin", true, "flyerPhotosEnabled", " "), 400);
  assert.equal(audits.length, 0);
  assert.equal(await post("privacyOfficer", false), 200);
  assert.equal(audits[0].action, "display.flyerPhotosEnabled");
  assert.equal(audits[0].actorRole, "privacyOfficer");
  assert.equal(audits[0].reason, "review");
  assert.deepEqual(audits[0].before, {value: true, inherited: true});
  assert.deepEqual(audits[0].after, {value: false, inherited: false});
  const independent = await get("systemAdmin");
  assert.equal(independent.canEnablePhotos, true);
  assert.equal(independent.flyerPhotosInherited, false);
  assert.equal(independent.controls.photosEnabled, true);
  assert.equal(independent.controls.flyerPhotosEnabled, false);
  assert.equal(await post("systemAdmin", true), 200);
  assert.equal(await post("privacyOfficer", false, "photosEnabled"), 200);
  assert.equal((await get("systemAdmin")).controls.flyerPhotosEnabled, true);
  assert.equal(audits[1].actorRole, "systemAdmin");
  assert.deepEqual(audits[1].after, {value: true, inherited: false});
  const publisher = "privacyOfficer,flyerPhotoPublisher";
  assert.equal((await get(publisher)).canEnableFlyerPhotos, true);
  assert.equal((await get(publisher)).canEnablePhotos, false);
  assert.equal((await get("privacyOfficer")).canEnableFlyerPhotos, false);
  assert.equal(await post("flyerPhotoPublisher", true), 403);
  assert.equal(await post(publisher, true, "photosEnabled"), 403);
  assert.equal(await post(publisher, false), 200);
  assert.equal(await post(publisher, true), 200);
  assert.equal(settings.photosEnabled, false);
  assert.equal(settings.flyerPhotosEnabled, true);
  assert.equal(audits.at(-1).actorRole, "privacyOfficer");
  const common = "privacyOfficer,displayPhotoPublisher";
  assert.equal((await get(common)).canEnablePhotos, true);
  assert.equal((await get(common)).canEnableFlyerPhotos, false);
  assert.equal(await post(common, true), 403);
  assert.equal(await post("displayPhotoPublisher", true, "photosEnabled"), 403);
  assert.equal(await post(common, true, "photosEnabled"), 200);
  delete settings.flyerPhotosEnabled;
  settings.photosEnabled = false;
  assert.equal(await post(common, true, "photosEnabled"), 403);
  assert.equal(settings.photosEnabled, false);
  assert.equal(await post(common + ",flyerPhotoPublisher", true, "photosEnabled"), 200);
});
