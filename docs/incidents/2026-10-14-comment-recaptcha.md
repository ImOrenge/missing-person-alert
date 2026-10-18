# Comment submission reCAPTCHA failure (2026-10-14)

## Current status (2026-10-18): API hotfix deployed and verified

The API hotfix supersedes the shared `comment` action described below. Each
server route now selects its action: `comment_create`, `comment_reply`,
`comment_report` (including admin reports), and `report_submit` for private reports.
The client header is no longer trusted. Frontend callers and regression tests
use these same route-specific actions so subsequent frontend builds remain compatible.

`RECAPTCHA_SECRET_KEY` version 1 is stored in Secret Manager and explicitly bound
to `api` through `defineSecret`. It is the existing public site's matching legacy
secret; never commit its value or put it in a frontend variable. Redeployment
preserves the binding through source configuration. SiteVerify remains in use.

The production API revision `api-00062-now` was deployed on 2026-10-18 from the
previous deployed source archive plus only the CAPTCHA changes. Live browser API
checks with real Google tokens returned 201 for create, 201 for reply, and 200 for
report. Wrong-action and missing-token requests returned 403. Test posts, report,
and account were removed. Six verifier regression tests, sixteen emulator flow
checks, and both builds passed. These are API-flow checks, not a claim that every
composer interaction was manually exercised.

Firebase Functions predeploy now runs `test:recaptcha` (including compilation).
Before a future release, run the frontend comment contract tests as well. Missing
configuration or upstream failure fails closed; scores, hostname and action are
validated. No token or secret value is logged.

**The production source-alignment gate remains necessary.** This isolated fix
commit does not import the newer community UI or other uncommitted features.
Do not deploy the entire repository to replace production until that separate
source-alignment work is complete. Keep `PRODUCTION_SOURCE_ALIGNED` disabled.
Hosting was not redeployed for the API hotfix.

## Historical status (2026-10-14): fix merged, production rollout reverted

PR #1 merged as 65d559c. Tests, preview and live Hosting deployment succeeded.
However, the live frontend before this work was newer than repository main:
after deployment the privacy-first community UI reverted to an older composer.
The deployment comparison should have been made before publishing.

At 2026-10-14 12:17 UTC the pre-incident Hosting version
sites/missing-person-alram/versions/ac803c6ff19eaecc was restored, using the
original observed main.4ea8c6ea.js as a required recovery check. The privacy-first
community screen was verified after restoration. Consequently the original
CAPTCHA defect is still present in production; the source fix is NOT currently
live and no resolution email was sent.

Automatic main Hosting deployment is paused unless repository variable
PRODUCTION_SOURCE_ALIGNED is explicitly true. Align the actual production
frontend source with this repository before re-enabling. The recovery workflow
and script are narrowly guarded to this incident's original bundle and release
window. No Functions deployment or live report/comment write was performed.
Firebase plugin installation was declined; do not request it again.

## Confirmed defect and fix

The community composer (`CommunityFeed.handleCreatePost`) and case comments
(`MissingPersonComments/CommentsPanel`) both call `createComment`. It generated a
`comment_create` token but sent `x-recaptcha-action: comment`. The Functions
`ensureRecaptcha` verifier expects the header value (default `comment`) and rejects
a different returned action. Replies, user reports and admin reports had the same
problem (`comment_reply`, `comment_report`, `comment_report_admin`). All four now
use `COMMENT_RECAPTCHA_ACTION = comment` for both token generation and the header.
This preserves compatibility with the currently deployed server contract and does
not bypass CAPTCHA, lower the score threshold, or change authentication.

The report wizard is a separate private-report path using `report_submit` and
`/api/v2/reports`. Its action already matches its header. `ReportModal` is a
legacy path calling `/api/reports`, which is retired in current Functions code;
it is not the active App report composer.

## Safe reproduction and validation

Run:

```
CI=true npm test --prefix frontend -- --watchAll=false --runInBand --runTestsByPath src/services/commentService.test.ts src/features/reports/ReportWizard.test.tsx
npm run build --prefix frontend
```

The comment service tests mock Google, Firebase auth and fetch. Before the fix,
all four submission cases rejected with the CAPTCHA failure. After the fix,
all four pass; token-generation failure still prevents any submission. No live
comments, reports, media uploads, notifications or database records are created.
Hosting CI now runs the regression test and rejects missing CAPTCHA site keys
before building, without printing secret values. The first PR run passed all
five regression tests but found REACT_APP_RECAPTCHA_SITE_KEY empty. The workflows
now resolve secret override, repository variable, then the existing public
production site key (verified from the live bundle). This is a public identifier,
not RECAPTCHA_SECRET_KEY; it is safe to keep in source. The job-level value is
shared by validation and build so an empty step-level override cannot erase it.

## Production observations before release

- `https://missingalert.kr` returned HTTP 200, Last-Modified 2026-08-28.
- Served bundle `/static/js/main.4ea8c6ea.js` contained a nonempty CAPTCHA site
  key, Enterprise script URL, and the same `comment_create` / `comment` mismatch.
  Missing frontend key is therefore not the observed deployment's cause.
- `/community` renders the public community feed; writing requires sign-in.
  This investigation did not sign in or submit a public test post.
- The bundle uses `https://api-oueta2xr6q-du.a.run.app` for the API.
  A read-only CORS OPTIONS request to `/api/comments` returned 204 and allowed
  authorization, content-type, x-recaptcha-token and x-recaptcha-action.
  The repository CORS list omits the last header, but this is NOT reproduced
  against that live endpoint and is not asserted as the incident cause.
- GitHub's latest main Hosting run was successful for `deecd08` (2026-08-26).
  The Hosting workflows do not deploy Functions; source and live backend
  configuration must not be assumed identical.

## Remaining operational verification

The following require Firebase/Google Cloud access and an authenticated test
session; they are not established by local tests or a Hosting deployment:

1. Check the key's permitted domains include the actual serving hosts
   (`missingalert.kr`, and `www.missingalert.kr` if served). Check key type,
   ownership/project, quota, billing and domain-verification settings. Do not
   disable domain verification to work around failures.
2. Check `RECAPTCHA_SECRET_KEY` and `RECAPTCHA_MIN_SCORE` on the deployed API.
   Functions currently uses legacy SiteVerify; the separate Render backend uses
   Enterprise assessments. Confirm which is actually serving each request and
   that its secret/assessment site key matches the frontend key. Enterprise
   JavaScript plus SiteVerify alone is not proof of a mismatch: migrated keys
   can retain SiteVerify support (Google migration documentation).
3. Inspect sanitized verifier logs for missing config, invalid token, action
   mismatch, score rejection and upstream failures. Never log tokens/secrets.
   Existing Functions code also trusts the caller action and can fail open on
   upstream exceptions when NODE_ENV is not production; hardening requires a
   separately tested server deployment, not a speculative frontend hotfix.
4. On the released build, use an authenticated session to generate a fresh
   `comment` token and send an empty body to `/api/comments`. Confirm the known
   validation-only 400 (`missingPersonId가 필요합니다`) *after* CAPTCHA succeeds.
   The route validates that field before any Firestore writes. Do not use a real
   person ID, content, or report payload. This checks auth + CAPTCHA + handler
   without creating a public comment; inspect logs to distinguish rejection
   stages. Do not bypass CAPTCHA or reuse consumed tokens.
5. Confirm normal UI and production bundle after release. Only report the
   incident resolved to the reporter once production verification passes.

Official references:
- https://docs.cloud.google.com/recaptcha/docs/migrate-recaptcha
- https://docs.cloud.google.com/recaptcha/docs/verify
