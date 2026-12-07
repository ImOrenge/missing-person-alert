import {test, beforeEach, afterEach} from "node:test";
import assert from "node:assert/strict";
import {configuredSite, createGoogleClient, GoogleFailure} from "./google";

const json = (body: unknown, init?: ResponseInit) => new Response(JSON.stringify(body), init);
const site = "https://missingalert.kr/";
const readonly = "https://www.googleapis.com/auth/webmasters.readonly";
const target = "reader@example.iam.gserviceaccount.com";
const credentials = async () => ({Authorization: "Bearer fixture", "x-goog-user-project": "example", Cookie: "secret"});
const env = ["SEARCH_CONSOLE_SITE_URL", "SEARCH_CONSOLE_SERVICE_ACCOUNT"];
const saved = env.map(name => process.env[name]);
beforeEach(() => {for (const name of env) delete process.env[name];});
afterEach(() => env.forEach((name, i) => {
  if (saved[i] === undefined) delete process.env[name];
  else process.env[name] = saved[i];
}));

test("configuration is disabled by default and only accepts the production property and a service account", () => {
  assert.equal(configuredSite(), null);
  process.env.SEARCH_CONSOLE_SITE_URL = site.slice(0, -1);
  assert.equal(configuredSite(), site);
  process.env.SEARCH_CONSOLE_SITE_URL = "sc-domain:missingalert.kr";
  assert.equal(configuredSite(), "sc-domain:missingalert.kr");
  for (const value of ["http://missingalert.kr/", site + "private", "https://missingalert.kr.example/"]) {
    assert.throws(() => createGoogleClient(value), {code: "invalid"});
  }
  process.env.SEARCH_CONSOLE_SERVICE_ACCOUNT = target + "/other";
  assert.throws(configuredSite, {code: "invalid"});
});

test("direct ADC requests only read scope and sends only auth and quota headers to the fixed query API", async () => {
  const row = {clicks: 2, impressions: 4, ctr: 0.5, position: 1.2};
  const client = createGoogleClient(site, {
    credentials: scope => {assert.equal(scope, readonly); return credentials();},
    request: async (url, init) => {
      assert.equal(url, "https://www.googleapis.com/webmasters/v3/sites/https%3A%2F%2Fmissingalert.kr%2F/searchAnalytics/query");
      assert.equal(init?.method, "POST");
      assert.equal(init?.redirect, "error");
      assert.ok(init?.signal);
      assert.deepEqual(init?.headers, {Authorization: "Bearer fixture", "x-goog-user-project": "example",
        "Content-Type": "application/json"});
      assert.deepEqual(JSON.parse(String(init?.body)), {dataState: "final"});
      return json({rows: [row]});
    },
  });
  assert.deepEqual(await client.query({dataState: "final"}), {rows: [row]});
});

test("concurrent requests share one delegated read-only token and discard inspection URLs and extra fields", async () => {
  process.env.SEARCH_CONSOLE_SERVICE_ACCOUNT = target;
  let exchanges = 0;
  const siteUrl = "sc-domain:missingalert.kr";
  const client = createGoogleClient(siteUrl, {
    credentials: scope => {assert.equal(scope, "https://www.googleapis.com/auth/cloud-platform"); return credentials();},
    request: async (url, init) => {
      const token = (init?.headers as Record<string, string>).Authorization;
      const body = JSON.parse(String(init?.body));
      if (String(url).includes("iamcredentials.")) {
        exchanges++;
        assert.equal(url, "https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/" + target + ":generateAccessToken");
        assert.equal(token, "Bearer fixture");
        assert.deepEqual(body, {scope: [readonly], lifetime: "600s"});
        return json({accessToken: "delegated"});
      }
      assert.equal(token, "Bearer delegated");
      if (String(url).includes("/searchAnalytics/")) return json({});
      assert.equal(url, "https://searchconsole.googleapis.com/v1/urlInspection/index:inspect");
      assert.deepEqual(body, {siteUrl, inspectionUrl: site + "missing/42", languageCode: "ko-KR"});
      return json({inspectionResult: {inspectionResultLink: "private", indexStatusResult: {
        verdict: "PASS", coverageState: "Indexed", lastCrawlTime: "2026-01-01T01:00:00Z", referringUrls: ["private"],
      }}});
    },
  });
  const [inspection, report] = await Promise.all([client.inspect(site + "missing/42"), client.query({})]);
  assert.equal(exchanges, 1);
  assert.deepEqual(report, {rows: []});
  assert.deepEqual(inspection, {verdict: "PASS", coverageState: "Indexed", lastCrawlTime: "2026-01-01T01:00:00.000Z",
    robotsTxtState: "", indexingState: "", pageFetchState: ""});
});

test("inspection rejects external, credential-bearing and query URLs before requesting authentication", async () => {
  let touched = false;
  const client = createGoogleClient(site, {credentials: () => {touched = true; return credentials();},
    request: async () => {throw Error("unexpected request");}});
  for (const url of ["https://example.org/", "https://secret@missingalert.kr/", site + "?q=secret", site + "#secret", "/"]) {
    await assert.rejects(client.inspect(url), {code: "invalid"});
  }
  assert.equal(touched, false);
});

test("only bounded failure codes escape transport, quota, authorization and malformed response failures", async () => {
  for (const [status, code] of [[400, "invalid"], [401, "auth"], [403, "permission"], [429, "quota"], [503, "unavailable"]] as const) {
    const client = createGoogleClient(site, {credentials, request: async () =>
      json({error: {message: "private URL and access token"}}, {status})});
    await assert.rejects(client.query({}), error =>
      error instanceof GoogleFailure && error.code === code && error.message === code && !JSON.stringify(error).includes("private"));
  }
  const quota = createGoogleClient(site, {credentials, request: async () =>
    json({error: {errors: [{reason: "userRateLimitExceeded"}]}}, {status: 403})});
  await assert.rejects(quota.query({}), {code: "quota"});
  const broken = createGoogleClient(site, {credentials, request: async () => json({rows: [{}]})});
  await assert.rejects(broken.query({}), {code: "unavailable"});
  await assert.rejects(broken.inspect(site), {code: "unavailable"});
  const offline = createGoogleClient(site, {credentials, request: async () => {throw Error("private");}});
  await assert.rejects(offline.query({}), {message: "unavailable"});
  const denied = createGoogleClient(site, {credentials: async () => {throw Error("private");}});
  await assert.rejects(denied.query({}), {message: "auth"});
});

test("an IAM denial reports runtime auth and a later request can refresh the token", async () => {
  process.env.SEARCH_CONSOLE_SERVICE_ACCOUNT = target;
  let attempts = 0;
  const client = createGoogleClient(site, {credentials, request: async url => {
    if (!String(url).includes("iamcredentials.")) return json({});
    return ++attempts === 1 ? json({error: {message: "private"}}, {status: 403}) : json({accessToken: "retry"});
  }});
  await assert.rejects(client.query({}), {code: "auth"});
  assert.deepEqual(await client.query({}), {rows: []});
});
