import assert from "node:assert/strict";
import test from "node:test";
import {BANNER_END_ROLES, BANNER_OPERATOR_ROLES, canApproveBanner} from "./policy";

test("all authenticated banner operator roles can approve", () => {
  for (const role of BANNER_OPERATOR_ROLES) {
    assert.equal(canApproveBanner({uid: `${role}-user`, [role]: true}), true, `${role} must be allowed`);
  }
});

test("a banner creator can approve their own submitted banner", () => {
  assert.equal(canApproveBanner({uid: "same-user", reportModerator: true}, "same-user"), true);
});

test("ordinary authenticated and anonymous users cannot approve", () => {
  assert.equal(canApproveBanner({uid: "ordinary-user"}), false);
  assert.equal(canApproveBanner(undefined), false);
});

test("ending a live banner remains limited to senior operators", () => {
  assert.deepEqual(BANNER_END_ROLES, ["seniorModerator", "systemAdmin"]);
});
