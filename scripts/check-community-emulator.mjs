import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { initializeApp as initializeClientApp, deleteApp as deleteClientApp } from 'firebase/app';
import { connectAuthEmulator, getAuth as getClientAuth, signInWithCustomToken } from 'firebase/auth';

const requireFromFunctions = createRequire(new URL('../functions/package.json', import.meta.url));
const { initializeApp: initializeAdminApp, deleteApp: deleteAdminApp } = requireFromFunctions('firebase-admin/app');
const { getAuth: getAdminAuth } = requireFromFunctions('firebase-admin/auth');
const { getFirestore, Timestamp } = requireFromFunctions('firebase-admin/firestore');

const projectId = process.env.GCLOUD_PROJECT || process.env.GCP_PROJECT || 'demo-missingalert';
const functionsHost = process.env.FUNCTIONS_EMULATOR_HOST || '127.0.0.1:5001';
const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
const baseUrl = `http://${functionsHost}/${projectId}/asia-northeast3/api`;
const runId = `community-flow-${Date.now()}`;
const caseId = `${runId}-case`;
const closedCaseId = `${runId}-closed`;
const reportId = `${runId}-report`;
const keepData = process.env.COMMUNITY_EMULATOR_KEEP_DATA === '1';
const adminApp = initializeAdminApp({projectId}, runId);
const adminAuth = getAdminAuth(adminApp);
const adminDb = getFirestore(adminApp);
let clientApp;
let uid;

const forbiddenKeys = new Set([
  'userId', 'likedBy', 'reportedBy', 'reportCount', 'isHidden', 'isDeleted',
  'imageUrls', 'nickname', 'exactLocation', 'contact', 'ownerUid',
]);

const assertNoForbiddenKeys = (value, path = '$') => {
  if (Array.isArray(value)) return value.forEach((item, index) => assertNoForbiddenKeys(item, `${path}[${index}]`));
  if (!value || typeof value !== 'object') return;
  for (const [key, child] of Object.entries(value)) {
    assert.equal(forbiddenKeys.has(key), false, `forbidden public key ${path}.${key}`);
    assertNoForbiddenKeys(child, `${path}.${key}`);
  }
};

const requestJson = async (path, {token, ...init} = {}) => {
  const headers = new Headers(init.headers || {});
  if (token) headers.set('authorization', `Bearer ${token}`);
  const response = await fetch(`${baseUrl}${path}`, {...init, headers});
  const body = await response.json().catch(() => ({}));
  return {response, body};
};

try {
  await adminDb.collection('missingPersons').doc(caseId).set({
    name: '공개 사건', source: 'api', status: 'active', seoVisible: true,
    type: 'missing_child', age: 10, gender: '여성',
    visibility: {public: true, searchable: true, shareable: true},
    location: {address: '서울특별시 중구', lat: 37.5665, lng: 126.978},
    missingDate: '2026-08-25', updatedAt: Timestamp.now(),
  });
  await adminDb.collection('missingPersons').doc(closedCaseId).set({
    name: '종료 사건', source: 'api', status: 'found', seoVisible: true,
    visibility: {public: true}, location: {address: '서울특별시 중구'}, updatedAt: Timestamp.now(),
  });
  await adminDb.collection('publicReports').doc(reportId).set({
    caseId, visibility: 'public', status: 'approved',
    occurredAt: '2026-08-25T09:00:00.000Z', publishedAt: Timestamp.now(),
    publicDescription: '운영 검토를 마친 공개 목격 정보입니다.', publicLocationText: '서울특별시 중구 일대',
  });

  uid = `${runId}-user`;
  await adminAuth.createUser({uid, email: `${uid}@example.test`, emailVerified: true});
  const customToken = await adminAuth.createCustomToken(uid);
  clientApp = initializeClientApp({projectId, apiKey: 'demo-key'}, `${runId}-client`);
  const clientAuth = getClientAuth(clientApp);
  connectAuthEmulator(clientAuth, `http://${authHost}`, {disableWarnings: true});
  const credential = await signInWithCustomToken(clientAuth, customToken);
  const token = await credential.user.getIdToken(true);

  const invalidProfile = await requestJson('/api/v2/community/profile', {
    token, method: 'PATCH', headers: {'content-type': 'application/json'},
    body: JSON.stringify({publicNickname: 'person@example.com'}),
  });
  assert.equal(invalidProfile.response.status, 400);
  const profile = await requestJson('/api/v2/community/profile', {
    token, method: 'PATCH', headers: {'content-type': 'application/json'},
    body: JSON.stringify({publicNickname: '함께 찾는 이웃'}),
  });
  assert.equal(profile.response.status, 200);

  const rejectedSighting = await requestJson('/api/comments', {
    token, method: 'POST', headers: {'content-type': 'application/json', 'x-recaptcha-action': 'comment'},
    body: JSON.stringify({missingPersonId: caseId, content: '목격 내용을 공개 댓글로 작성합니다.', type: 'sighting', isAnonymous: true}),
  });
  assert.equal(rejectedSighting.response.status, 400);
  const rejectedImage = await requestJson('/api/comments', {
    token, method: 'POST', headers: {'content-type': 'application/json', 'x-recaptcha-action': 'comment'},
    body: JSON.stringify({missingPersonId: caseId, content: '이미지를 포함하려는 안전 문의 글입니다.', type: 'question', isAnonymous: true, imageUrls: ['https://example.test/photo.jpg']}),
  });
  assert.equal(rejectedImage.response.status, 400);
  const rejectedPii = await requestJson('/api/comments', {
    token, method: 'POST', headers: {'content-type': 'application/json', 'x-recaptcha-action': 'comment'},
    body: JSON.stringify({missingPersonId: caseId, content: '제 번호는 010-1234-5678 입니다.', type: 'question', isAnonymous: true}),
  });
  assert.equal(rejectedPii.response.status, 400);

  const created = await requestJson('/api/comments', {
    token, method: 'POST', headers: {'content-type': 'application/json', 'x-recaptcha-action': 'comment'},
    body: JSON.stringify({missingPersonId: caseId, content: '공식 정보의 갱신 시각을 확인하고 싶습니다.', type: 'question', isAnonymous: false, imageUrls: []}),
  });
  assert.equal(created.response.status, 201);
  assert.equal(created.body.comment.authorLabel, '함께 찾는 이웃');
  assertNoForbiddenKeys(created.body);
  const commentId = created.body.comment.id;

  const reply = await requestJson(`/api/comments/${commentId}/replies`, {
    token, method: 'POST', headers: {'content-type': 'application/json', 'x-recaptcha-action': 'comment'},
    body: JSON.stringify({content: '확인해 주셔서 감사합니다. 함께 기다리겠습니다.', isAnonymous: true, imageUrls: []}),
  });
  assert.equal(reply.response.status, 201);
  assert.equal(reply.body.comment.authorLabel, '익명');
  assertNoForbiddenKeys(reply.body);

  const liked = await requestJson(`/api/comments/${commentId}/like`, {token, method: 'POST'});
  assert.equal(liked.response.status, 200);
  assert.equal(liked.body.liked, true);

  const feed = await requestJson(`/api/v2/community/feed?caseId=${encodeURIComponent(caseId)}&limit=20`, {token});
  assert.equal(feed.response.status, 200);
  assert.equal(feed.body.items.some((item) => item.kind === 'verified_sighting'), true);
  assert.equal(feed.body.items.find((item) => item.id === commentId).viewer.liked, true);
  assertNoForbiddenKeys(feed.body);

  const legacyFeed = await requestJson(`/api/community/feed?missingPersonId=${encodeURIComponent(caseId)}`);
  assert.equal(legacyFeed.response.status, 200);
  assertNoForbiddenKeys(legacyFeed.body);

  const summaries = await requestJson(`/api/v2/community/case-summaries?caseIds=${encodeURIComponent(caseId)}`);
  assert.equal(summaries.response.status, 200);
  assert.equal(summaries.body.summaries[0].questionCount, 1);
  assert.equal(summaries.body.summaries[0].verifiedSightingCount, 1);
  assert.equal(summaries.body.latestItems.length <= 2, true);
  assertNoForbiddenKeys(summaries.body);

  const closedCreate = await requestJson('/api/comments', {
    token, method: 'POST', headers: {'content-type': 'application/json', 'x-recaptcha-action': 'comment'},
    body: JSON.stringify({missingPersonId: closedCaseId, content: '종료 사건에는 새 글을 작성하지 않습니다.', type: 'support', isAnonymous: true}),
  });
  assert.equal(closedCreate.response.status, 404);

  const report = await requestJson(`/api/comments/${commentId}/report`, {
    token, method: 'POST', headers: {'content-type': 'application/json', 'x-recaptcha-action': 'comment'},
    body: JSON.stringify({reason: 'other', description: '운영 검토가 필요한지 확인해 주세요.'}),
  });
  assert.equal(report.response.status, 200);

  const write = async (path, data, method = 'POST', auth = token) => requestJson(path, {
    token: auth, method, headers: {'content-type': 'application/json'}, body: JSON.stringify(data),
  });
  const detail = (id, auth) => requestJson(`/api/v2/community/posts/${id}`, {token: auth});
  const draft = {title: '  함께   나누는 이야기 ', content: '공개 게시판에서 함께 이야기를 나눕니다.', type: 'free'};
  for (const title of ['', '가'.repeat(81), '010-1234-5678', 'https://example.test']) {
    assert.equal((await write('/api/comments', {...draft, title})).response.status, 400);
  }
  const standalone = await write('/api/comments', draft);
  assert.equal(standalone.response.status, 201);
  const post = standalone.body.comment;
  assert.equal(post.caseId, '');
  assert.equal(post.title, '함께 나누는 이야기');
  assertNoForbiddenKeys(post);
  const path = `/api/comments/${post.id}`;
  const edited = await write(path, {...draft, title: '수정한 제목'}, 'PATCH');
  assert.equal(edited.body.comment.title, '수정한 제목');
  assert.equal((await write(path, {...draft, title: 'person@example.com'}, 'PATCH')).response.status, 400);
  assert.equal((await write(path, {content: draft.content}, 'PATCH')).body.comment.title, '수정한 제목');
  assert.equal((await write(`${path}/like`, {})).body.liked, true);
  assert.equal((await write(`${path}/report`, {reason: 'other'})).response.status, 200);
  const info = await write('/api/comments', {...draft, missingPersonId: caseId, type: 'info'});
  assert.equal(info.response.status, 201);
  assert.equal((await requestJson(`/api/v2/community/case-summaries?caseIds=${caseId}`)).body.summaries[0].infoCount, 1);
  const otherUid = `${runId}-other`;
  await adminAuth.createUser({uid: otherUid});
  const other = await signInWithCustomToken(clientAuth, await adminAuth.createCustomToken(otherUid));
  const otherToken = await other.user.getIdToken(true);
  assert.equal((await write(path, draft, 'PATCH', otherToken)).response.status, 403);
  const response = await write(`${path}/replies`, {content: '별도 사건이 없어도 답글을 작성합니다.'}, 'POST', otherToken);
  assert.equal(response.response.status, 201);
  const replyId = response.body.comment.id;
  const notification = await adminDb.collection('commentNotifications').where('replyCommentId', '==', replyId).get();
  assert.equal(notification.docs[0].data().missingPersonId, '');
  const thread = await detail(replyId, token);
  assert.equal(thread.body.item.id, post.id);
  assert.equal(thread.body.item.viewer.canEdit, true);
  assert.equal(thread.body.item.viewer.liked, true);
  assert.equal(thread.body.replies[0].viewer.canEdit, false);
  assertNoForbiddenKeys(thread.body);
  assert.equal((await requestJson('/api/comment-reports', {token})).response.status, 403);
  await adminAuth.setCustomUserClaims(otherUid, {reportModerator: true});
  const moderator = await other.user.getIdToken(true);
  assert.equal((await write(`${path}/moderation`, {isHidden: true}, 'POST', moderator)).response.status, 200);
  assert.equal((await detail(replyId)).response.status, 404);
  const moderation = await requestJson('/api/comment-reports', {token: moderator});
  assert.equal(moderation.response.status, 200);
  assert.deepEqual(moderation.body.reports.find(row => row.commentId === post.id).comment, {
    title: '수정한 제목', content: draft.content, type: 'free', nickname: '익명', reportCount: 1, isHidden: true,
  });
  assert.equal((await write(`${path}/moderation`, {isHidden: false}, 'POST', moderator)).response.status, 200);
  for (const hidden of [true, true, false]) {
    assert.equal((await write(`/api/comments/${replyId}/moderation`, {isHidden: hidden}, 'POST', moderator)).response.status, 200);
    const parent = await adminDb.collection('missingPersonComments').doc(post.id).get();
    assert.equal(parent.data().replyCount, hidden ? 0 : 1);
    assert.equal((await detail(replyId)).response.status, hidden ? 404 : 200);
  }
  assert.equal((await detail(post.id)).body.item.viewer, undefined);
  assert.equal((await detail(reportId)).body.item.kind, 'verified_sighting');
  assert.equal((await detail(commentId)).body.item.title, undefined);
  const collection = adminDb.collection('missingPersonComments');
  const rawReply = (await collection.doc(replyId).get()).data();
  const orphanId = `${runId}-orphan`;
  await collection.doc(orphanId).set({...rawReply, standalone: false, parentCommentId: null});
  assert.equal((await detail(orphanId)).response.status, 404);
  const busy = adminDb.batch();
  for (let i = 0; i < 201; i++) {
    busy.set(collection.doc(`${runId}-busy-${i}`), {...rawReply, createdAt: Timestamp.fromMillis(Date.now() + i)});
  }
  await busy.commit();
  const board = await requestJson('/api/v2/community/feed?board=true&limit=1&kind=free');
  assert.equal(board.body.items[0].id, post.id);
  assert.equal(board.body.items.length, 5);
  assert.equal(board.body.items.slice(1).every(item => item.parentId === post.id), true);
  assertNoForbiddenKeys(board.body);
  const linkedBoard = await requestJson(`/api/v2/community/feed?board=true&order=popular&caseId=${caseId}`);
  assert.equal(linkedBoard.body.items.every(item => item.caseId === caseId), true);
  assert.equal((await write(path, {}, 'DELETE')).response.status, 200);
  assert.equal((await detail(replyId)).response.status, 404);
  assert.equal((await detail(post.id)).response.status, 404);
  assert.equal((await write(`${path}/like`, {})).response.status, 404);
  assert.equal((await requestJson('/api/v2/community/feed?board=true&kind=free')).body.items.length, 0);
  await adminDb.collection('missingPersons').doc(caseId).update({status: 'found'});
  assert.equal((await detail(commentId)).response.status, 404);
  assert.equal((await detail(reportId)).response.status, 404);
  process.stdout.write(JSON.stringify({success: true, caseId, board: true, detail: true}) + '\n');
} finally {
  if (clientApp) await deleteClientApp(clientApp).catch(() => undefined);
  if (!keepData) {
    const batch = adminDb.batch();
    if (uid) {
      for (const [name, key] of [['missingPersonComments', 'userId'], ['commentNotifications', 'userId'], ['commentReports', 'reportedBy']]) {
        const docs = await adminDb.collection(name).where(key, 'in', [uid, `${runId}-other`]).get();
        docs.forEach(document => batch.delete(document.ref));
      }
      await adminAuth.deleteUser(`${runId}-other`).catch(() => undefined);
    }
    batch.delete(adminDb.collection('missingPersons').doc(caseId));
    batch.delete(adminDb.collection('missingPersons').doc(closedCaseId));
    batch.delete(adminDb.collection('publicReports').doc(reportId));
    if (uid) batch.delete(adminDb.collection('users').doc(uid));
    await batch.commit().catch(() => undefined);
    if (uid) await adminAuth.deleteUser(uid).catch(() => undefined);
  }
  await deleteAdminApp(adminApp).catch(() => undefined);
}
