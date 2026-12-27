import {test} from "node:test";
import assert from "node:assert/strict";
import {once} from "node:events";
import type {AddressInfo} from "node:net";
import axios, {AxiosError} from "axios";
import express from "express";
import sharp from "sharp";
import {registerCasePhotos} from "./casePublication";
import {createPhotoFetcher, officialPhotoSource} from "./officialPhotoSource";
import {officialPhotoPrefix} from "./publicEligibility";

test("transient failures can switch instances, but redirects, bad IDs and missing originals cannot", async () => {
  const calls: string[] = [];
  const bytes = Buffer.from("fixture");
  const primary = async (id: string) => {
    calls.push("primary-" + id);
    if (id === "1") throw new AxiosError("timeout", "ECONNABORTED");
    return bytes;
  };
  const backup = async (id: string) => {
    calls.push("backup-" + id);
    if (id === "3") throw new AxiosError("reset", "ECONNRESET");
    return bytes;
  };
  const load = createPhotoFetcher(primary, backup);
  const url = officialPhotoPrefix + "1";
  await assert.rejects(load("https://example.org/1"));
  await assert.rejects(load(url + "&other=1"));
  const pair = await Promise.all([load(url), load(url)]);
  assert.deepEqual(pair, [bytes, bytes]);
  await load(officialPhotoPrefix + "2");
  await load(officialPhotoPrefix + "3");
  await load(officialPhotoPrefix + "4");
  assert.deepEqual(calls, ["primary-1", "backup-1", "backup-2", "backup-3", "primary-3", "primary-4"]);
  for (const status of [301, 403, 404, 410]) {
    const fail = createPhotoFetcher(async () => {
      throw new AxiosError("unavailable", undefined, undefined, undefined, {status} as any);
    }, backup);
    await assert.rejects(fail(url));
  }
  assert.equal(calls.length, 6);
});

test("the private relay accepts only IDs, never forwards headers or follows redirects", async t => {
  const endpoint = (officialPhotoSource as any).__endpoint;
  assert.match(endpoint.httpsTrigger.invoker.join(""), /^\d+-compute@developer\.gserviceaccount\.com$/);
  const original = process.env.GCLOUD_PROJECT;
  t.after(() => {
    if (original === undefined) delete process.env.GCLOUD_PROJECT;
    else process.env.GCLOUD_PROJECT = original;
  });
  const upstream = t.mock.method(axios, "get", async () => ({data: Buffer.from("fixture")}));
  const app = express();
  app.use(express.json(), officialPhotoSource);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {server.close();});
  const origin = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
  const post = (id: unknown) => fetch(origin, {method: "POST",
    headers: {"Content-Type": "application/json", Authorization: "Bearer test"}, body: JSON.stringify({id})});
  process.env.GCLOUD_PROJECT = "demo-test";
  assert.equal((await post("42")).status, 404);
  process.env.GCLOUD_PROJECT = "missing-person-alram";
  assert.equal((await fetch(origin)).status, 404);
  for (const id of ["https://example.org", "../42", "42&x=1", ["42"], ""]) {
    assert.equal((await post(id)).status, 404);
  }
  assert.equal(upstream.mock.callCount(), 0);
  const response = await post("42");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("cache-control")!, /no-store/);
  const [url, options] = upstream.mock.calls[0].arguments;
  assert.equal(url, officialPhotoPrefix + "42");
  assert.equal(options.headers, undefined);
  assert.equal(options.maxRedirects, 0);
  assert.equal(options.maxContentLength, 6 * 1024 * 1024);
});

test("concurrent thumbnails share both live checks and re-encode GIF without retaining a permission or image", async t => {
  const row = {source:"api", status:"active", seoVisible:true, photo: officialPhotoPrefix + "42"};
  const gif = await sharp({create:{width:256, height:128, channels:3, background:"green"}}).gif().toBuffer();
  let reads = 0, downloads = 0, received = 0, held = false;
  const db = {doc: (path: string) => path, getAll: async () => {
    reads++;
    return [{data: () => row}, {exists: held}];
  }};
  let release!: () => void;
  const bothReceived = new Promise<void>(resolve => {release = resolve;});
  const app = express();
  app.use((_req, _res, next) => {
    if (++received === 2) release();
    next();
  });
  registerCasePhotos(app, db as any, async () => {
    downloads++;
    await bothReceived;
    return gif;
  });
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {server.close();});
  const origin = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
  const get = (legacy = false) => fetch(origin + (legacy ? "/api/safe182/photo/" : "/api/public/case-photo/") +
    "42?size=160", {headers:{Accept:"image/webp"}});
  const responses = await Promise.all([get(), get(true)]);
  for (const response of responses) {
    assert.equal(response.status, 200);
    const meta = await sharp(Buffer.from(await response.arrayBuffer())).metadata();
    assert.deepEqual([meta.format, meta.width], ["webp", 160]);
  }
  assert.deepEqual([reads, downloads], [2, 1]);
  held = true;
  assert.equal((await get()).status, 410);
  assert.deepEqual([reads, downloads], [3, 1]);
  held = false;
  assert.equal((await get()).status, 200);
  assert.deepEqual([reads, downloads], [5, 2]);
});
