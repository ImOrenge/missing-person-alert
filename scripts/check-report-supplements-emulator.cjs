const assert = require('node:assert/strict');
const { createRequire } = require('node:module');
const { randomUUID } = require('node:crypto');
const fromFunctions = createRequire(require('node:path').resolve(__dirname, '../functions/package.json'));
assert.match(process.env.FIRESTORE_EMULATOR_HOST || '', /^(127\.0\.0\.1|localhost):\d+$/);
process.env.GCLOUD_PROJECT = 'demo-supplement';
process.env.FIREBASE_CONFIG = JSON.stringify({
  projectId: 'demo-supplement',
  storageBucket: 'demo-supplement.appspot.com',
});
const admin = fromFunctions('firebase-admin');
admin.initializeApp({ projectId: 'demo-supplement', storageBucket: 'demo-supplement.appspot.com' });
const db = admin.firestore();
const removed = [];
admin.storage().bucket = () => ({
  deleteFiles: async ({ prefix }) => removed.push(prefix),
  file: path => ({delete:async()=>removed.push(path), download: async () => [Buffer.from('test-image')] }),
});
const express = fromFunctions('express');
const app = express();
app.use(express.json());
const next = (_req, _res, n) => n();
const authenticate = (req, res, n) => {
  req.user = { uid: req.headers.actor, reportModerator: req.headers.actor === 'reviewer' };
  n();
};
fromFunctions('./lib/reports/routes').registerReportRoutesV2(app, {
  db,
  authenticate,
  ensureRecaptcha: next,
  rateLimit: next,
});
fromFunctions('./lib/reports/admin-routes').registerAdminReportRoutes(app, { db, authenticate });
const {pendingUpload}=fromFunctions('./lib/reports/supplements');
const { purgeExpiredReports,purgePendingSupplements } = fromFunctions('./lib/reports/retention');
async function run(base) {
  await db.doc('runtimeConfig/reporting').set({ reports_submission_enabled: true, reports_media_enabled: true });
  const request = async (path, actor = 'owner', body, code = 200) => {
    const res = await fetch(base + '/api/v2/' + path, {
      method: body ? 'POST' : 'GET',
      headers: { actor, 'content-type': 'application/json', 'x-access-purpose': 'moderation_review' },
      body: JSON.stringify(body),
    });
    const text = await res.text();
    assert.equal(res.status, code, path + ' ' + text);
    assert.match(res.headers.get('cache-control'), /no-store/);
    return res.headers.get('content-type').includes('json') ? JSON.parse(text) : text;
  };
  const caseId = randomUUID();
  const person = db.doc('missingPersons/' + caseId);
  const input = {
    caseId,
    clientRequestId: randomUUID(),
    reportType: 'sighting',
    occurredAt: new Date().toISOString(),
    description: 'Fictional observation for testing only',
    location: { lat: 37, lng: 127, address: 'fixture' },
    consent: { processing: true, accuracy: true, sensitiveLocation: true },
  };
  await person.set({
    source: 'api',
    status: 'active',
    seoVisible: true,
    visibility: { public: true, searchable: false },
  });
  assert.equal((await request('reports', 'owner', input, 400)).error, 'CASE_NOT_ACTIVE');
  await person.update({ 'visibility.searchable': true });
  const { reportId } = await request('reports', 'owner', input, 201);
  const ref = db.doc('sightingReports/' + reportId),
    path = 'reports/' + reportId,
    submit = path + '/additional-information';
  const draft = 'supp_' + randomUUID().replaceAll('-', ''),
    media = 'a'.repeat(32);
  const post = {
    message: 'Private supplemental information',
    expectedVersion: 1,
    clientRequestId: draft,
    mediaIds: [media],
  };
  await request(submit, 'other', post, 403);
  await request(submit, 'owner', { ...post, mediaIds: [media, media] }, 400);
  await request(submit, 'owner', post, 422);
  const attachment = db.doc('reportMediaDrafts/' + draft + '/media/' + media);
  const marker=pendingUpload(db,'owner',draft,media);
  await marker.set({ownerUid:'owner',draftId:draft,mediaId:media,expiresAt:new Date(Date.now()+60000)});
  await attachment.set({
    ownerUid: 'other',
    draftId: draft,
    scanStatus: 'normalized',
    exifStripped: true,
    normalizedPath: 'report-private/owner/normalized/' + draft + '/' + media + '.webp',
  });
  await request(submit, 'owner', post, 422);
  await attachment.update({ ownerUid: 'owner' });
  await Promise.all([request(submit, 'owner', post), request(submit, 'owner', post)]);
  assert.equal((await ref.collection('additionalInformation').get()).size, 1);
  assert.equal((await marker.get()).exists,false);
  const orphan='b'.repeat(32);
  const orphanMarker=pendingUpload(db,'owner',draft,orphan);
  await orphanMarker.set({ownerUid:'owner',draftId:draft,mediaId:orphan,expiresAt:new Date(0)});
  await purgePendingSupplements(db);
  assert.equal((await orphanMarker.get()).exists,false);
  assert.ok(removed.includes('report-private/owner/drafts/'+draft+'/'+orphan));
  assert.equal((await attachment.get()).exists,true);
  assert.equal((await ref.get()).get('status'), 'submitted');
  assert.deepEqual((await ref.get()).get('mediaIds'), []);
  assert.equal((await db.doc('publicReports/' + reportId).get()).exists, false);
  await request(submit, 'owner', { ...post, message: 'different private text' }, 409);
  await request('reports', 'owner', { ...input, clientRequestId: draft, mediaIds: [media] }, 400);
  assert.equal((await request(path)).report.additionalInformation[0].mediaCount, 1);
  await request(path, 'other', undefined, 403);
  const detail = (await request('admin/' + path, 'reviewer')).report;
  assert.deepEqual(detail.additionalInformation[0].mediaIds, [media]);
  const image = 'admin/' + submit + '/' + draft + '/media/' + media;
  await request(image, 'owner', undefined, 403);
  assert.equal(await request(image, 'reviewer'), 'test-image');
  await ref.update({ status: 'needs_information' });
  await request(submit, 'owner', { message: 'Reply to moderator', expectedVersion: 2 });
  assert.equal((await ref.get()).get('status'), 'triage');
  await request(path + '/withdraw', 'owner', {});
  await request(submit, 'owner', { message: 'Closed report attempt', expectedVersion: 4 }, 422);
  await request(image, 'reviewer', undefined, 404);
  await ref.update({ purgeAfter: new Date(0) });
  await purgeExpiredReports(db);
  assert.equal((await attachment.get()).exists, false);
  assert.equal((await ref.collection('additionalInformation').get()).size, 0);
  assert.ok(removed.includes('report-private/owner/normalized/' + draft + '/'+media+'.webp'));
  console.log(
    'Supplement, case revalidation, review and retention checks passed (local Firestore; simulated auth/storage).',
  );
}
const server = app.listen(0, '127.0.0.1', async () => {
  try {
    await run('http://127.0.0.1:' + server.address().port);
  } catch (e) {
    console.error(e);
    process.exitCode = 1;
  } finally {
    server.close();
    server.closeAllConnections();
    await db.terminate();
  }
});
