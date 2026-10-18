import assert from "node:assert/strict";
import {test} from "node:test";
import {recaptchaActionForRoute, verifyRecaptcha} from "./recaptcha";

const input = {token: "fresh-token", expectedAction: "comment_create", secret: "test-secret", minScore: "0.5", emulator: false};
const response = {success: true, action: "comment_create", score: 0.9, hostname: "missingalert.kr"};
const reply = (data: unknown) => (async () => ({data})) as any;

for (const [route, action] of Object.entries({
  "/api/comments": "comment_create",
  "/api/comments/:commentId/replies": "comment_reply",
  "/api/comments/:commentId/report": "comment_report",
  "/api/v2/reports": "report_submit",
})) {
  test(`${action}: accepts correct token and rejects another action`, async () => {
    const expectedAction = recaptchaActionForRoute(route);
    assert.equal(expectedAction, action);
    assert.equal((await verifyRecaptcha({...input, expectedAction}, reply({...response, action}))).ok, true);
    assert.equal((await verifyRecaptcha({...input, expectedAction}, reply({...response, action: "comment"}))).code, "RECAPTCHA_ACTION_MISMATCH");
  });
}

test("rejects missing configuration, expired tokens, low scores and wrong hosts", async () => {
  assert.equal((await verifyRecaptcha({...input, secret: ""}, reply(response))).code, "RECAPTCHA_UNAVAILABLE");
  assert.equal((await verifyRecaptcha({...input, token: ""}, reply(response))).code, "RECAPTCHA_TOKEN_MISSING");
  for (const [data, code] of [
    [{...response, success: false, "error-codes": ["timeout-or-duplicate"]}, "RECAPTCHA_TOKEN_INVALID"],
    [{...response, score: 0.1}, "RECAPTCHA_LOW_SCORE"],
    [{...response, score: undefined}, "RECAPTCHA_LOW_SCORE"],
    [{...response, hostname: "attacker.example"}, "RECAPTCHA_HOST_MISMATCH"],
  ] as const) assert.equal((await verifyRecaptcha(input, reply(data))).code, code);
  assert.equal((await verifyRecaptcha({...input, minScore: "NaN"}, reply(response))).ok, false);
});

test("network errors fail closed and secrets are sent in POST body", async () => {
  assert.equal((await verifyRecaptcha(input, (async () => {throw new Error("timeout");}) as any)).code, "RECAPTCHA_UNAVAILABLE");
  await verifyRecaptcha(input, (async (url: string, body: string, config: any) => {
    assert.equal(new URL(url).search, "");
    assert.equal(new URLSearchParams(body).get("secret"), "test-secret");
    assert.equal(config.timeout, 10000);
    return {data: response};
  }) as any);
});
