import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, Timestamp } from 'firebase/firestore';
import { getBytes, ref, uploadBytes } from 'firebase/storage';

const projectId = process.env.GCLOUD_PROJECT || 'demo-missingalert';
const splitHost = (value, fallbackPort) => {
  const [host = '127.0.0.1', rawPort = String(fallbackPort)] = (value || '').split(':');
  return { host, port: Number(rawPort) };
};

const firestore = splitHost(process.env.FIRESTORE_EMULATOR_HOST, 8080);
const storage = splitHost(process.env.FIREBASE_STORAGE_EMULATOR_HOST, 9199);
let testEnvironment;

before(async () => {
  testEnvironment = await initializeTestEnvironment({
    projectId,
    firestore,
    storage,
  });
  await testEnvironment.clearFirestore();
  await testEnvironment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, 'missingPersons', 'closed-case'), {source: 'api', status: 'found', seoVisible: false, photo: 'private'});
    await setDoc(doc(db, 'missingPersons', 'linked-case'), {source: 'api', status: 'active', seoVisible: true});
    await setDoc(doc(db, 'publicReports', 'linked-report'), {caseId:'linked-case', visibility:'public', status:'approved'});
    await uploadBytes(ref(context.storage(), 'report-public/linked-report/image.webp'), new Uint8Array([1]), {contentType:'image/webp'});
    await setDoc(doc(db, 'publicReports', 'approved-report'), {
      visibility: 'public',
      status: 'approved',
      publicDescription: '검토 완료 공개 문구',
    });
    await setDoc(doc(db, 'publicReports', 'pending-report'), {
      visibility: 'private',
      status: 'pending',
    });
    await setDoc(doc(db, 'publicReports', 'forwarded-report'), {
      visibility: 'public',
      status: 'forwarded',
      publicDescription: '관계기관 전달 공개 문구',
    });
    await setDoc(doc(db, 'publicReports', 'withdrawn-report'), {
      visibility: 'public',
      status: 'withdrawn',
      publicDescription: '공개되면 안 되는 취소 제보',
    });
    await setDoc(doc(db, 'sightingReports', 'private-report'), {
      ownerUid: 'user-a',
      exactLocation: { lat: 37.5, lng: 127 },
    });
    await setDoc(doc(db, 'missingPersonComments', 'private-comment'), {
      userId: 'user-a',
      content: 'API에서만 공개 투영할 원본 댓글입니다.',
    });
    await setDoc(doc(db, 'commentReports', 'private-comment-report'), {
      reportedBy: 'user-a',
      reason: 'spam',
    });
    await setDoc(doc(db, 'statistics_yearly', '2025'), {published: true, totals: {reports: 1}});
    await setDoc(doc(db, 'statistics_yearly', '2024'), {published: false, totals: {reports: 1}});
    await setDoc(doc(db, 'public_sources', 'police-statistics'), {published: true, agency: '경찰청'});
    await setDoc(doc(db, 'public_sources', 'draft-source'), {published: false, agency: '경찰청'});
    await setDoc(doc(db, 'impact_monthly', '2026-08'), {published: true, review: {state: 'approved'}, events: {caseViews: 1}});
    await setDoc(doc(db, 'impact_monthly', '2026-07'), {published: false, review: {state: 'draft'}, events: {caseViews: 1}});
    await setDoc(doc(db, 'impact_monthly_drafts', '2026-08'), {review: {state: 'draft'}});
    await setDoc(doc(db, 'impact_daily', '2026-08-25'), {events: {caseViews: 1}});
    await setDoc(doc(db, 'sync_runs', 'run-a'), {type: 'statistics', status: 'success'});
    await setDoc(doc(db, 'data_quality_issues', 'issue-a'), {status: 'open'});
    await setDoc(doc(db, 'admin_audit_logs', 'audit-a'), {action: 'statistics.import'});
    await uploadBytes(
      ref(context.storage(), 'report-public/approved-report/image.webp'),
      new Uint8Array([0x52, 0x49, 0x46, 0x46]),
      { contentType: 'image/webp' }
    );
    await uploadBytes(
      ref(context.storage(), 'report-public/orphan-report/image.webp'),
      new Uint8Array([0x52, 0x49, 0x46, 0x46]),
      { contentType: 'image/webp' }
    );
    await uploadBytes(
      ref(context.storage(), 'community/user-a/legacy-image.jpg'),
      new Uint8Array([0xff, 0xd8, 0xff]),
      { contentType: 'image/jpeg' }
    );
  });
});

after(async () => {
  await testEnvironment?.cleanup();
});

describe('Firestore reporting security boundary', () => {
  test('session heartbeats reject identity fields and direct analytics writes', async () => {
    const db = testEnvironment.unauthenticatedContext().firestore();
    const sessionId = 'sess_12345678-1234-4234-8234-123456789abc';
    const now = Date.now();
    const session = {sessionId, createdAt: now, updatedAt: now, lastActive: now, isActive: true, authenticated: false};
    const ref = doc(db, 'activeSessions', sessionId);
    await assertSucceeds(setDoc(ref, session));
    for (const key of ['userId', 'userEmail', 'displayName', 'platform', 'userAgent']) {
      await assertFails(setDoc(ref, {...session, [key]: 'private'}));
    }
    await assertFails(setDoc(ref, {...session, lastActive: now + 3600000, updatedAt: now + 3600000}));
    await assertFails(getDoc(ref));
    await assertFails(setDoc(doc(db, 'anonymousActionDaily', '2026-12-07'), {counts: {case_view: 9}}));
  });

  test('anonymous users read only approved public projections', async () => {
    const db = testEnvironment.unauthenticatedContext().firestore();
    const approved = await assertSucceeds(getDoc(doc(db, 'publicReports', 'approved-report')));
    assert.equal(approved.exists(), true);
    const forwarded = await assertSucceeds(getDoc(doc(db, 'publicReports', 'forwarded-report')));
    assert.equal(forwarded.exists(), true);
    await assertFails(getDoc(doc(db, 'publicReports', 'pending-report')));
    await assertFails(getDoc(doc(db, 'publicReports', 'withdrawn-report')));
  });

  test('private reports are inaccessible even to their owner', async () => {
    const db = testEnvironment.authenticatedContext('user-a').firestore();
    await assertFails(getDoc(doc(db, 'sightingReports', 'private-report')));
    await assertFails(setDoc(doc(db, 'sightingReports', 'new-report'), { ownerUid: 'user-a' }));
  });

  test('community source documents and report records are Functions-only', async () => {
    const anonymousDb = testEnvironment.unauthenticatedContext().firestore();
    const ownerDb = testEnvironment.authenticatedContext('user-a').firestore();
    await assertFails(getDoc(doc(anonymousDb, 'missingPersonComments', 'private-comment')));
    await assertFails(getDoc(doc(ownerDb, 'missingPersonComments', 'private-comment')));
    await assertFails(setDoc(doc(ownerDb, 'missingPersonComments', 'client-comment'), {userId: 'user-a'}));
    await assertFails(getDoc(doc(ownerDb, 'commentReports', 'private-comment-report')));
    await assertFails(setDoc(doc(ownerDb, 'commentReports', 'client-report'), {reportedBy: 'user-a'}));
  });

  test('linked report and photo stop being readable before asynchronous closure cleanup', async () => {
    const anonymous = testEnvironment.unauthenticatedContext();
    const item = doc(anonymous.firestore(), 'publicReports', 'linked-report');
    const image = ref(anonymous.storage(), 'report-public/linked-report/image.webp');
    await assertSucceeds(getDoc(item));
    await assertSucceeds(getBytes(image));
    await testEnvironment.withSecurityRulesDisabled(async context => {
      await setDoc(doc(context.firestore(), 'missingPersons', 'linked-case'), {source:'api',status:'found',seoVisible:false});
    });
    await assertFails(getDoc(item));
    await assertFails(getBytes(image));
  });

  test('official cases and public projections cannot be changed by client SDKs', async () => {
    const userDb = testEnvironment.authenticatedContext('user-a').firestore();
    const adminDb = testEnvironment.authenticatedContext('admin-a', { admin: true }).firestore();
    await assertFails(getDoc(doc(testEnvironment.unauthenticatedContext().firestore(), 'missingPersons', 'closed-case')));
    await assertFails(getDoc(doc(userDb, 'missingPersons', 'closed-case')));
    await assertFails(setDoc(doc(userDb, 'missingPersons', 'case-a'), { name: 'client write' }));
    await assertFails(setDoc(doc(adminDb, 'missingPersons', 'case-a'), { name: 'admin client write' }));
    await assertFails(setDoc(doc(adminDb, 'publicReports', 'approved-report'), { visibility: 'public', status: 'approved' }));
  });

  test('hardcoded identity and legacy admin claim have no authority while an approved role does', async () => {
    const hardcodedDb = testEnvironment.authenticatedContext('legacy-admin', {
      email: 'jmgi1024@gmail.com',
    }).firestore();
    const legacyClaimDb = testEnvironment.authenticatedContext('legacy-claim-admin', { admin: true }).firestore();
    const claimedDb = testEnvironment.authenticatedContext('claimed-admin', { systemAdmin: true }).firestore();
    await assertFails(setDoc(doc(hardcodedDb, 'announcements', 'blocked'), { text: 'blocked' }));
    await assertFails(setDoc(doc(legacyClaimDb, 'announcements', 'legacy-blocked'), { text: 'blocked' }));
    await assertSucceeds(setDoc(doc(claimedDb, 'announcements', 'allowed'), { text: 'allowed' }));
  });

  test('runtime, subscription, preference, media, and banner records stay server-only', async () => {
    const db = testEnvironment.authenticatedContext('user-a').firestore();
    for (const [collectionName, id] of [
      ['runtimeConfig', 'reporting'],
      ['reportRateLimits', 'user-a-window'],
      ['notificationSubscriptions', 'user-a'],
      ['dashboardPreferences', 'user-a'],
      ['reportMediaDrafts', 'draft-a'],
      ['siteBanners', 'banner-a'],
    ]) {
      await assertFails(getDoc(doc(db, collectionName, id)));
      await assertFails(setDoc(doc(db, collectionName, id), { ownerUid: 'user-a' }));
    }
  });

  test('FCM token documents stay server-only', async () => {
    const ownerDb = testEnvironment.authenticatedContext('user-a').firestore();
    const otherDb = testEnvironment.authenticatedContext('user-b').firestore();
    const now = Timestamp.now();
    const token = 'browser-token:example_value';
    const validDocument = {
      userId: 'user-a',
      tokens: {
        [token]: {
          token,
          createdAt: now,
          lastSeenAt: now,
          userAgent: 'Zen Browser test',
          platform: 'windows',
        },
      },
      updatedAt: now,
      lastPrunedAt: now,
    };

    await assertFails(setDoc(doc(ownerDb, 'userTokens', 'user-a'), validDocument));
    await assertFails(getDoc(doc(ownerDb, 'userTokens', 'user-a')));
    await assertFails(setDoc(doc(otherDb, 'userTokens', 'user-a'), validDocument));
    await assertFails(setDoc(doc(ownerDb, 'userTokens', 'user-a'), {
      ...validDocument,
      unexpectedField: true,
    }));
  });
});

describe('Firestore public-data security boundary', () => {
  test('anonymous users read only published public statistics, sources, and approved impact', async () => {
    const db = testEnvironment.unauthenticatedContext().firestore();
    await assertSucceeds(getDoc(doc(db, 'statistics_yearly', '2025')));
    await assertFails(getDoc(doc(db, 'statistics_yearly', '2024')));
    await assertSucceeds(getDoc(doc(db, 'public_sources', 'police-statistics')));
    await assertFails(getDoc(doc(db, 'public_sources', 'draft-source')));
    await assertSucceeds(getDoc(doc(db, 'impact_monthly', '2026-08')));
    await assertFails(getDoc(doc(db, 'impact_monthly', '2026-07')));
    await assertFails(getDoc(doc(db, 'impact_monthly_drafts', '2026-08')));
    await assertFails(getDoc(doc(db, 'sync_runs', 'run-a')));
  });

  test('reporting roles may read internal operations while privacyOfficer alone may not', async () => {
    const analystDb = testEnvironment.authenticatedContext('analyst-a', {reportModerator: true}).firestore();
    const privacyDb = testEnvironment.authenticatedContext('privacy-a', {privacyOfficer: true}).firestore();
    for (const [collectionName, id] of [
      ['impact_daily', '2026-08-25'],
      ['impact_monthly_drafts', '2026-08'],
      ['sync_runs', 'run-a'],
      ['data_quality_issues', 'issue-a'],
      ['admin_audit_logs', 'audit-a'],
    ]) {
      await assertSucceeds(getDoc(doc(analystDb, collectionName, id)));
      await assertFails(getDoc(doc(privacyDb, collectionName, id)));
    }
  });

  test('even systemAdmin clients cannot write public-data collections', async () => {
    const db = testEnvironment.authenticatedContext('system-admin-a', {systemAdmin: true}).firestore();
    for (const [collectionName, id] of [
      ['statistics_yearly', '2026'],
      ['impact_monthly', '2026-09'],
      ['impact_monthly_drafts', '2026-09'],
      ['data_quality_issues', 'issue-b'],
      ['admin_audit_logs', 'audit-b'],
      ['sync_locks', 'lock-a'],
    ]) await assertFails(setDoc(doc(db, collectionName, id), {published: true}));
  });
});

describe('Storage reporting security boundary', () => {
  test('legacy and new community media are not directly readable or writable', async () => {
    const ownerStorage = testEnvironment.authenticatedContext('user-a').storage();
    const anonymousStorage = testEnvironment.unauthenticatedContext().storage();
    await assertFails(getBytes(ref(anonymousStorage, 'community/user-a/legacy-image.jpg')));
    await assertFails(getBytes(ref(ownerStorage, 'community/user-a/legacy-image.jpg')));
    await assertFails(uploadBytes(
      ref(ownerStorage, 'community/user-a/new-image.jpg'),
      new Uint8Array([0xff, 0xd8, 0xff]),
      {contentType: 'image/jpeg'}
    ));
  });

  test('owners may upload only to their exact private draft path', async () => {
    const ownerStorage = testEnvironment.authenticatedContext('user-a').storage();
    await assertSucceeds(uploadBytes(
      ref(ownerStorage, 'report-private/user-a/drafts/draft-a/media-a'),
      new Uint8Array([0xff, 0xd8, 0xff]),
      { contentType: 'image/jpeg' }
    ));
    const otherStorage = testEnvironment.authenticatedContext('user-b').storage();
    await assertFails(uploadBytes(
      ref(otherStorage, 'report-private/user-a/drafts/draft-a/media-b'),
      new Uint8Array([0xff, 0xd8, 0xff]),
      { contentType: 'image/jpeg' }
    ));
  });

  test('supplement photos are write-once and cannot be read directly', async () => {
    const store = testEnvironment.authenticatedContext('user-a').storage();
    const photo = ref(store, 'report-private/user-a/drafts/supp_' + 'a'.repeat(32) + '/' + 'b'.repeat(32));
    const upload = () => uploadBytes(photo, new Uint8Array([0xff, 0xd8, 0xff]), {contentType: 'image/jpeg'});
    await assertSucceeds(upload());
    await assertFails(upload());
    await assertFails(getBytes(photo));
  });

  test('private originals stay unreadable and public approved media stays readable', async () => {
    const ownerStorage = testEnvironment.authenticatedContext('user-a').storage();
    await assertFails(getBytes(ref(ownerStorage, 'report-private/user-a/drafts/draft-a/media-a')));
    const anonymousStorage = testEnvironment.unauthenticatedContext().storage();
    const bytes = await assertSucceeds(getBytes(ref(anonymousStorage, 'report-public/approved-report/image.webp')));
    assert.equal(bytes.byteLength, 4);
    await assertFails(getBytes(ref(anonymousStorage, 'report-public/orphan-report/image.webp')));
  });

  test('clients cannot write normalized, quarantine, or public media', async () => {
    const ownerStorage = testEnvironment.authenticatedContext('user-a').storage();
    for (const target of [
      'report-private/user-a/normalized/image.webp',
      'report-quarantine/user-a/image.jpg',
      'report-public/approved-report/client.webp',
    ]) {
      await assertFails(uploadBytes(ref(ownerStorage, target), new Uint8Array([1]), { contentType: 'image/webp' }));
    }
  });
});

test('Search Console reports and sync requests are accessible only through the server', async () => {
  for (const context of [testEnvironment.unauthenticatedContext(), testEnvironment.authenticatedContext('reader'),
    testEnvironment.authenticatedContext('operator', {admin: true})]) {
    const db = context.firestore();
    for (const path of ['searchConsole/current', 'searchConsole/current/periods/28', 'serviceQuotas/searchConsoleInspection']) {
      await assertFails(getDoc(doc(db, path)));
      await assertFails(setDoc(doc(db, path), {phase: 'queued'}));
    }
  }
});
