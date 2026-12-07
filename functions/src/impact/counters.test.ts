import {test} from "node:test";
import assert from "node:assert/strict";
import {addAnonymousCounts, readAction} from "./counters";
import {emptyImpactEvents} from "./model";

test("anonymous analytics accepts a single known action only", () => {
  assert.equal(readAction({event: "case_view"}), "case_view");
  for (const value of [null, [], {}, {event: "constructor"}, {event: "private"}, {event: "login", uid: "private"}]) {
    assert.equal(readAction(value), null);
  }
});

test("rebuilding public impact adds first-party counts once and leaves legacy values intact", () => {
  const legacy = {...emptyImpactEvents(), caseViews: 4};
  const days = [{case_view: 3, case_impression: 8}, {case_view: 2, share_click: -1}];
  const result = addAnonymousCounts(legacy, days);
  assert.equal(result.caseViews, 9);
  assert.equal(result.caseImpressions, 8);
  assert.equal(result.shareClicks, 0);
  assert.equal(legacy.caseViews, 4);
  assert.deepEqual(addAnonymousCounts(legacy, days), result);
});
