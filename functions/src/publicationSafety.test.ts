import {test} from "node:test";
import assert from "node:assert/strict";
import {once} from "node:events";
import type {AddressInfo} from "node:net";
import express from "express";
import sharp from "sharp";
import {registerCasePhotos} from "./casePublication";
import {revisionCache} from "./revisionCache";
import {projectPublicMissingPerson} from "./publicMissingPersons";
import {probeWithdrawal} from "./withdrawalAudit";
import {buildActiveShareHtml, SHARE_FALLBACK_IMAGE} from "./share/sharePage";

const person = {source: "api", status: "active", seoVisible: true, name: "fixture",
  photo: "https://www.safe182.go.kr/api/lcm/imgView.do?msspsnIdntfccd=42"};

test("public projection and social previews never publish permanent photo URLs", () => {
  assert.equal(projectPublicMissingPerson("42", person)?.photo, "/api/public/case-photo/42");
  assert.equal(projectPublicMissingPerson("42", {...person, visibility: {photo: false}})?.photo, null);
  for (const change of [{status: "found"}, {seoVisible: undefined}, {visibility: {public: false}}, {visibility: {searchable: false}}]) {
    assert.equal(projectPublicMissingPerson("42", {...person, ...change}), null);
  }
  const html = buildActiveShareHtml({...person, id: "42"});
  assert.ok(html.includes(SHARE_FALLBACK_IMAGE));
  assert.ok(!html.includes(person.photo));
});

test("concurrent cache reads coalesce, discard a withdrawn snapshot and recover after errors", async () => {
  let revision = "one", calls = 0;
  const load = revisionCache(async () => {
    calls++;
    if (calls === 1) {revision = "two"; return ["removed"];}
    if (calls === 3) throw Error("offline");
    return [];
  });
  const read = async () => revision;
  const responses = await Promise.all([load(read),load(read)]);
  assert.deepEqual(responses.map(x => x.value), [[], []]);
  assert.equal(calls, 2);
  revision = "three";
  await assert.rejects(load(read));
  assert.deepEqual((await load(read)).value, []);
});

test("photo routes reject holds, closure during download and unsafe sources, and strip metadata", async () => {
  const bytes = await sharp({create: {width: 500, height: 400, channels: 3, background: "red"}}).jpeg().withMetadata().toBuffer();
  let row: any = person, held = false, closeDuringDownload = false, downloads = 0;
  const db = {doc: (id: string) => id, getAll: async () => [{data: () => row}, {exists: held}]};
  const app = express();
  registerCasePhotos(app, db as any, async () => {
    downloads++;
    if (closeDuringDownload) row = {...person, status: "found"};
    return bytes;
  });
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
  try {
    const photo = () => fetch(origin + "/api/public/case-photo/42?size=thumb");
    const response = await photo();
    assert.equal(response.status, 200);
    assert.match(response.headers.get("cache-control")!, /no-store/);
    const metadata = await sharp(Buffer.from(await response.arrayBuffer())).metadata();
    assert.equal(metadata.width, 320);
    assert.equal(metadata.exif, undefined);
    const full = await fetch(origin + "/api/public/case-photo/42");
    assert.equal((await sharp(Buffer.from(await full.arrayBuffer())).metadata()).width, 500);
    held = true;
    assert.equal((await photo()).status, 410);
    held = false;
    row = {...person, photo: "https://example.com/42"};
    assert.equal((await photo()).status, 410);
    row = person;
    closeDuringDownload = true;
    assert.equal((await photo()).status, 410);
    assert.equal((await fetch(origin + "/api/safe182/photo/42")).status, 410);
    assert.equal(downloads, 3);
  } finally { server.close(); }
});

test("photo sizes negotiate WebP, preserve orientation, and stop serving every size after withdrawal", async () => {
  // Deterministic, non-personal fixture with enough texture to measure transfer savings.
  const width = 1200, height = 900;
  const pixels = Buffer.alloc(width * height * 3);
  for (let i = 0; i < pixels.length; i++) pixels[i] = (i * 37 + Math.floor(i / 103)) % 256;
  const original = await sharp(pixels, {raw: {width, height, channels: 3}})
    .jpeg({quality: 92}).withMetadata({orientation: 6}).toBuffer();
  let visible = true, downloads = 0;
  const db = {doc: (id: string) => id, getAll: async () => [
    {data: () => ({...person, visibility: {photo: visible}})}, {exists: false},
  ]};
  const app = express();
  registerCasePhotos(app, db as any, async () => {downloads++; return original;});
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
  const photo = (query: string, accept = "image/avif,image/webp,image/*,*/*;q=0.8") =>
    fetch(origin + "/api/public/case-photo/42" + query, {headers: {accept}});
  try {
    assert.equal((await photo("?size=99999")).status, 400);
    assert.equal((await photo("?size=160&size=320")).status, 400);
    assert.equal((await photo("", "text/plain")).status, 406);
    assert.equal(downloads, 0);
    for (const [query, accept, format, size] of [
      ["?size=160", undefined, "webp", 160],
      ["?size=320", undefined, "webp", 320],
      ["?size=thumb", "image/webp;q=0,image/*", "jpeg", 320],
      ["?size=thumb?size=thumb", "*/*", "jpeg", 320],
      ["", undefined, "webp", 960],
      ["?size=full", "image/jpeg", "jpeg", 960],
    ] as const) {
      const response = await photo(query, accept);
      assert.equal(response.status, 200);
      assert.match(response.headers.get("cache-control")!, /no-store/);
      assert.match(response.headers.get("vary")!, /Accept/);
      assert.equal(response.headers.get("content-type"), "image/" + format);
      const bytes = Buffer.from(await response.arrayBuffer());
      const metadata = await sharp(bytes).metadata();
      assert.equal(metadata.format, format);
      assert.equal(metadata.height, size);
      assert.equal(metadata.width, size * 3 / 4);
      assert.equal(metadata.exif, undefined);
      if (size < 960) assert.ok(bytes.length < original.length / 4);
    }
    visible = false;
    for (const query of ["?size=160", "?size=320", ""]) assert.equal((await photo(query)).status, 410);
    assert.equal(downloads, 6);
  } finally { server.close(); }
});

test("audit distinguishes closed, exposed and unavailable endpoints", async () => {
  const statuses = [410, 503, 200, 404];
  const result = await probeWithdrawal("https://example.org", "42", async (_url, init) => {
    assert.equal(init?.redirect, "manual");
    assert.equal(init?.method, "HEAD");
    return new Response(null, {status: statuses.shift(), headers: {"X-Robots-Tag": "noindex"}});
  });
  assert.deepEqual(result.map(r => r.blocked), [true,false,false,true]);
});
