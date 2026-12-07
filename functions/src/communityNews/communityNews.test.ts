import {test} from "node:test";
import assert from "node:assert/strict";
import {createServer} from "node:http";
import * as admin from "firebase-admin";
import axios from "axios";
import {postUrl, readFeed, validFeed} from "./feed";
import {collectCommunityNews} from "./service";

const dcPost = "https://gall.dcinside.com/board/view/?id=missing2009&no=123";
const googleFeed = "https://www.google.com/alerts/feeds/123/456";
const atom = (url: string) => '<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>&lt;b&gt;실종&lt;/b&gt; 공고</title>' +
  '<link rel="alternate" href="https://www.google.com/url?url=' + encodeURIComponent(url) + '&amp;ct=ga"/>' +
  '<updated>2026-11-29T01:00:00Z</updated><content type="html">검토 전 원문</content></entry></feed>';

test("Google Atom과 RSS의 허용 게시물만 같은 원문 주소로 정규화한다", () => {
  const item = readFeed(atom("https://m.dcinside.com/board/missing2009/123"), "dcinside")[0];
  assert.equal(item.url, dcPost);
  assert.equal(item.title, "실종 공고");
  assert.equal(item.snippet, "검토 전 원문");
  assert.deepEqual(readFeed(atom(dcPost.replace("missing2009", "napolitan")), "dcinside"), []);
  const rss = "<rss><channel><item><title>후속</title><link>https://theqoo.net/square/456?m=1</link></item></channel></rss>";
  assert.equal(readFeed(rss, "theqoo")[0].url, "https://theqoo.net/square/456");
  assert.equal(postUrl("bobaedream", "https://m.bobaedream.co.kr/board/bbs_view/freeb/789/2"), "https://www.bobaedream.co.kr/view?code=freeb&No=789");
  assert.equal(postUrl("theqoo", "https://theqoo.net.example.org/square/123"), undefined);
  assert.equal(validFeed("https://www.google.com/alerts/feeds/1/2?secret=no"), false);
  assert.throws(() => readFeed("<html>login</html>", "dcinside"));
});

const emulator = process.env.FIRESTORE_EMULATOR_HOST && process.env.FIREBASE_AUTH_EMULATOR_HOST;
test("수집 → 검토 → 사건 연결 → 회수, 권한 검사와 원문 수정 재검토", {skip: !emulator}, async t => {
  assert.match(process.env.GCLOUD_PROJECT || "", /^demo-/);
  const {api} = await import("../index");
  const db = admin.firestore();
  const server = createServer(api);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise<void>(resolve => server.close(() => resolve())));
  const base = "http://127.0.0.1:" + (server.address() as {port: number}).port + "/api";
  const authUrl = "http://" + process.env.FIREBASE_AUTH_EMULATOR_HOST + "/identitytoolkit.googleapis.com/v1/accounts:";
  const email = "community-review-" + Date.now() + "@example.test";
  const sign = async (method: string) => (await fetch(authUrl + method + "?key=demo", {
    method: "POST", headers: {"Content-Type": "application/json"},
    body: JSON.stringify({email, password: "test-password", returnSecureToken: true}),
  })).json() as Promise<{localId: string; idToken: string}>;
  const user = await sign("signUp");
  const request = (path: string, method = "GET", body?: unknown, token?: string) => fetch(base + path, {
    method, headers: {"Content-Type": "application/json", ...(token ? {Authorization: "Bearer " + token} : {})},
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const staff = "/admin/community-news";
  assert.equal((await request(staff + "/queue")).status, 401);
  assert.equal((await request(staff + "/queue", "GET", undefined, user.idToken)).status, 403);
  await admin.auth().setCustomUserClaims(user.localId, {reportModerator: true});
  const {idToken} = await sign("signInWithPassword");
  const settings = (source: string, urls: string[]) => request(staff + "/feeds/" + source, "PUT", {urls}, idToken);
  assert.equal((await settings("dcinside", ["https://example.org/feed"])).status, 400);
  assert.equal((await settings("dcinside", [googleFeed])).status, 204);
  assert.equal((await settings("theqoo", [googleFeed + "7"])).status, 204);
  let bodyText = "찾고 있습니다";
  const get = axios.get;
  t.after(() => { axios.get = get; });
  axios.get = (async (url: string) => ({data: url === googleFeed ? atom(dcPost) :
    url === googleFeed + "7" ? atom("https://theqoo.net/square/789") : '<div class="writing_view_box">' + bodyText + '</div>'})) as typeof get;
  const queue = async () => ((await (await request(staff + "/queue", "GET", undefined, idToken)).json()) as any).items;
  const published = async () => ((await (await request("/community-news")).json()) as any).stories;
  const review = (id: string, input: any) => request(staff + "/" + id + "/review", "POST", input, idToken);
  await collectCommunityNews(db);
  await collectCommunityNews(db);
  assert.deepEqual(await published(), []);
  const items = await queue();
  assert.equal(items.length, 2);
  const first = items.find(i => i.source === "dcinside");
  const second = items.find(i => i.source === "theqoo");
  const publish = {action: "publish", kind: "initial", postDate: "2026-11-28", title: "검토한 제목", summary: "검토한 내용", version: first.version};
  assert.equal((await review(first.id, publish)).status, 204);
  assert.equal((await review(first.id, publish)).status, 409);
  assert.equal((await review(second.id, {...publish, kind: "followup", storyId: first.id, version: second.version})).status, 204);
  let cards = await published();
  assert.equal(cards.length, 1);
  assert.equal(cards[0].items.length, 2);
  assert.ok(!JSON.stringify(cards).includes("검토 전 원문"));
  await db.collection("communityNewsCandidates").doc(first.id).update({nextCheck: 1});
  bodyText = "찾았습니다";
  await collectCommunityNews(db);
  const [updated] = await queue();
  assert.equal(updated.originalExcerpt, bodyText);
  assert.equal((await review(first.id, {action: "reject", version: updated.version})).status, 204);
  assert.equal((await queue()).length, 0);
  for (const item of cards[0].items) {
    assert.equal((await review(item.id, {action: "withdraw", publishedAt: item.publishedAt})).status, 204);
  }
  assert.deepEqual(await published(), []);
});
